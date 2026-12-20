'use strict';

const { GoogleGenAI, ApiError } = require('@google/genai');
const { DECISION_SCHEMA } = require('./schema');
const { SYSTEM_PROMPT } = require('./prompt');

class GeminiNotConfiguredError extends Error {}
class GeminiTimeoutError extends Error {}

const RETRY_SAME = new Set([500, 502, 503, 504]); // overloaded or transient: wait and retry, then try the next model
const NEXT_MODEL = new Set([404, 429]); // model missing for this key, or its quota used up: try the next model now
const statusOf = (e) => (typeof e?.status === 'number' ? e.status : null);

/** Gemini 2.x models take a thinking budget; 3.x and later take a thinking level. */
function thinkingFor(model, level) {
  return /^gemini-2\./.test(model) ? { thinkingBudget: -1 } : { thinkingLevel: level };
}

const REFUSAL_REASONS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE', 'IMAGE_SAFETY']);

/**
 * Gemini version of the advisor call; same contract as claude.js:
 * call(messages) -> { content, stopReason, model, usage, decision, parseError }
 *   messages: [{ role: 'user', content: string } | { role: 'assistant', content: <the content returned earlier> }]
 *   stopReason: 'end_turn' | 'max_tokens' | 'refusal' | other
 * The API key comes from GEMINI_API_KEY (or GOOGLE_API_KEY), read by the SDK.
 */
function createGeminiCaller(config, client = null, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} } = {}) {
  let c = client;
  const models = [config.geminiModel, ...(config.geminiFallbackModels || [])].filter((m, i, a) => m && a.indexOf(m) === i);
  const delays = config.geminiRetryDelaysMs || [1500, 4000];
  const budgetMs = config.geminiBudgetMs || 120000; // hard cap for one call, retries and fallbacks included
  const minAttemptMs = config.geminiMinAttemptMs ?? 15000; // don't start an attempt with less time than this left

  /** One request with a hard deadline (abort signal plus a race, so a stuck request can't hang the caller). */
  async function once(model, contents, ms) {
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new GeminiTimeoutError(`Gemini ${model} did not answer within ${Math.round(ms / 1000)} s`));
      }, ms);
    });
    try {
      return await Promise.race([
        getClient().models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            responseJsonSchema: DECISION_SCHEMA,
            maxOutputTokens: config.geminiMaxTokens,
            thinkingConfig: thinkingFor(model, config.geminiThinking),
            abortSignal: controller.signal,
            httpOptions: { timeout: ms },
          },
        }),
        deadline,
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Try each model in order; retry a model while it is overloaded; stop when the time budget runs out. */
  async function generate(contents) {
    const start = Date.now();
    let lastErr;
    for (const model of models) {
      for (let attempt = 0; attempt <= delays.length; attempt++) {
        const left = budgetMs - (Date.now() - start);
        if (left < minAttemptMs) throw lastErr || new GeminiTimeoutError('No time left for the AI call');
        const t0 = Date.now();
        log('info', `Gemini ${model}: asking (up to ${Math.round(left / 1000)} s)`);
        try {
          const response = await once(model, contents, left);
          log('info', `Gemini ${model}: answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
          return { response, model };
        } catch (e) {
          lastErr = e;
          if (e instanceof GeminiTimeoutError) {
            log('warn', e.message);
            throw e;
          }
          const s = statusOf(e);
          if (e instanceof GeminiNotConfiguredError || !(RETRY_SAME.has(s) || NEXT_MODEL.has(s))) throw e;
          if (RETRY_SAME.has(s) && attempt < delays.length) {
            log('warn', `Gemini ${model} returned ${s}; retrying in ${delays[attempt]} ms`);
            await sleep(delays[attempt]);
            continue;
          }
          log('warn', `Gemini ${model} returned ${s}; trying the next model`);
          break;
        }
      }
    }
    throw lastErr;
  }
  const getClient = () => {
    if (!c) {
      if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) throw new GeminiNotConfiguredError('GEMINI_API_KEY is not set');
      c = new GoogleGenAI({});
    }
    return c;
  };

  return async function call(messages) {
    const contents = messages.map((m) =>
      m.role === 'assistant'
        ? m.content // the model's own Content (keeps any thought signatures)
        : { role: 'user', parts: [{ text: m.content }] }
    );
    const { response, model } = await generate(contents);

    const candidate = response.candidates?.[0];
    const finish = candidate?.finishReason;
    let stopReason;
    if (response.promptFeedback?.blockReason || REFUSAL_REASONS.has(finish)) stopReason = 'refusal';
    else if (finish === 'STOP') stopReason = 'end_turn';
    else if (finish === 'MAX_TOKENS') stopReason = 'max_tokens';
    else stopReason = String(finish || 'unknown').toLowerCase();

    let decision = null;
    let parseError = null;
    if (stopReason === 'end_turn') {
      try {
        decision = JSON.parse(response.text || '');
      } catch (e) {
        parseError = e.message;
      }
    }
    const u = response.usageMetadata;
    return {
      content: candidate?.content || { role: 'model', parts: [{ text: response.text || '' }] },
      stopReason,
      model: response.modelVersion || model,
      usage: u ? { input_tokens: u.promptTokenCount, output_tokens: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), cache_read_input_tokens: u.cachedContentTokenCount || 0 } : null,
      decision,
      parseError,
    };
  };
}

const SUFFIX = 'so the rules engine chose your roadmap.';

function describeGeminiError(e) {
  if (e instanceof GeminiNotConfiguredError) return { code: 'AI_NOT_CONFIGURED', message: `The AI advisor is not set up on this server (no Gemini API key), ${SUFFIX}` };
  if (e instanceof ApiError || typeof e?.status === 'number') {
    const s = e.status;
    const msg = String(e.message || '');
    if (s === 401 || (s === 400 && /api key/i.test(msg))) return { code: 'AI_NOT_CONFIGURED', message: `The Gemini API key was not accepted, ${SUFFIX}` };
    if (s === 403) return { code: 'AI_PERMISSION', message: `The Gemini API key is not allowed to use this model, ${SUFFIX}` };
    if (s === 404) return { code: 'AI_BAD_REQUEST', message: `The Gemini model name was not found, ${SUFFIX}` };
    if (RETRY_SAME.has(s)) return { code: 'AI_BUSY', message: `Gemini is overloaded right now (Google's servers, not INVESTY), ${SUFFIX} Try again in a few minutes.` };
    if (s === 429) return { code: 'AI_BUSY', message: `The AI advisor hit its usage limit for now (Gemini free-tier limits are low), ${SUFFIX} Try again later.` };
    if (s === 400) return { code: 'AI_BAD_REQUEST', message: `The AI advisor rejected the request, ${SUFFIX}` };
    return { code: 'AI_ERROR', message: `The AI advisor had an error, ${SUFFIX}` };
  }
  if (e instanceof GeminiTimeoutError || e?.name === 'AbortError' || /timed? ?out/i.test(String(e?.message))) return { code: 'AI_TIMEOUT', message: `The AI advisor took too long, ${SUFFIX}` };
  if (e instanceof TypeError && /fetch/i.test(String(e.message))) return { code: 'AI_UNREACHABLE', message: `The AI advisor could not be reached, ${SUFFIX}` };
  return { code: 'AI_ERROR', message: `The AI advisor had an unexpected problem, ${SUFFIX}` };
}

module.exports = { createGeminiCaller, describeGeminiError, GeminiNotConfiguredError, GeminiTimeoutError };
