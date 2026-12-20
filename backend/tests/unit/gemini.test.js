'use strict';

const { ApiError } = require('@google/genai');
const { createGeminiCaller, describeGeminiError } = require('../../src/services/ai/gemini');
const { DECISION_SCHEMA } = require('../../src/services/ai/schema');
const { SYSTEM_PROMPT } = require('../../src/services/ai/prompt');
const { recommendWithAI } = require('../../src/services/ai/advisor');
const { fixtureMarketData } = require('../fixtures/marketData');
const { makeProfile } = require('../fixtures/profiles');

const CFG = { geminiModel: 'gemini-3.8-flash', geminiThinking: 'HIGH', geminiMaxTokens: 32768, timeoutMs: 1000 };

function fakeClient(response) {
  const seen = [];
  return {
    seen,
    models: {
      generateContent: async (params) => {
        seen.push(JSON.parse(JSON.stringify(params)));
        if (response instanceof Error) throw response;
        return response;
      },
    },
  };
}
const reply = (text, finishReason = 'STOP', extra = {}) => ({
  text,
  modelVersion: 'gemini-3.8-flash-001',
  candidates: [{ finishReason, content: { role: 'model', parts: [{ text, thoughtSignature: 'sig' }] } }],
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30 },
  ...extra,
});

describe('Gemini caller', () => {
  test('sends the schema, system prompt and thinking level, and parses the JSON', async () => {
    const client = fakeClient(reply('{"strategy":"BALANCED_GROWTH"}'));
    const call = createGeminiCaller(CFG, client);
    const res = await call([{ role: 'user', content: 'brief' }]);

    const p = client.seen[0];
    expect(p.model).toBe('gemini-3.8-flash');
    expect(p.contents).toEqual([{ role: 'user', parts: [{ text: 'brief' }] }]);
    expect(p.config).toMatchObject({
      systemInstruction: SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      responseJsonSchema: DECISION_SCHEMA,
      maxOutputTokens: 32768,
      thinkingConfig: { thinkingLevel: 'HIGH' },
      httpOptions: { timeout: 120000 },
    });
    expect(res).toMatchObject({ stopReason: 'end_turn', decision: { strategy: 'BALANCED_GROWTH' }, model: 'gemini-3.8-flash-001' });
    expect(res.usage).toEqual({ input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0 });
  });

  test('a repair turn sends the model content back unchanged (thought signatures kept)', async () => {
    const client = fakeClient(reply('{}'));
    const call = createGeminiCaller(CFG, client);
    const first = await call([{ role: 'user', content: 'brief' }]);
    await call([{ role: 'user', content: 'brief' }, { role: 'assistant', content: first.content }, { role: 'user', content: 'fix it' }]);
    const contents = client.seen[1].contents;
    expect(contents[1]).toEqual({ role: 'model', parts: [{ text: '{}', thoughtSignature: 'sig' }] });
    expect(contents[2]).toEqual({ role: 'user', parts: [{ text: 'fix it' }] });
  });

  test('safety stops and blocked prompts are refusals; MAX_TOKENS is truncation; bad JSON is reported', async () => {
    expect((await createGeminiCaller(CFG, fakeClient(reply('', 'SAFETY')))([])).stopReason).toBe('refusal');
    expect((await createGeminiCaller(CFG, fakeClient({ promptFeedback: { blockReason: 'OTHER' }, candidates: [] }))([])).stopReason).toBe('refusal');
    const cut = await createGeminiCaller(CFG, fakeClient(reply('{"a"', 'MAX_TOKENS')))([]);
    expect(cut).toMatchObject({ stopReason: 'max_tokens', decision: null });
    const bad = await createGeminiCaller(CFG, fakeClient(reply('not json')))([]);
    expect(bad.decision).toBeNull();
    expect(bad.parseError).toEqual(expect.any(String));
  });

  test('no API key: a clear "not set up" error without any network call', async () => {
    const saved = { g: process.env.GEMINI_API_KEY, o: process.env.GOOGLE_API_KEY };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    try {
      const err = await createGeminiCaller(CFG)([]).catch((e) => e);
      expect(describeGeminiError(err).code).toBe('AI_NOT_CONFIGURED');
    } finally {
      if (saved.g !== undefined) process.env.GEMINI_API_KEY = saved.g;
      if (saved.o !== undefined) process.env.GOOGLE_API_KEY = saved.o;
    }
  });

  test('API errors map to plain reasons', () => {
    const e = (status, message = 'x') => new ApiError({ status, message });
    expect(describeGeminiError(e(400, 'API key not valid. Please pass a valid API key.')).code).toBe('AI_NOT_CONFIGURED');
    expect(describeGeminiError(e(403)).code).toBe('AI_PERMISSION');
    expect(describeGeminiError(e(404)).code).toBe('AI_BAD_REQUEST');
    expect(describeGeminiError(e(429)).code).toBe('AI_BUSY');
    expect(describeGeminiError(e(500)).code).toBe('AI_BUSY');
    expect(describeGeminiError(e(418)).code).toBe('AI_ERROR');
    expect(describeGeminiError(Object.assign(new Error('aborted'), { name: 'AbortError' })).code).toBe('AI_TIMEOUT');
  });

  test('the advisor uses the provider error mapping and labels the plan', async () => {
    const md = fixtureMarketData();
    const ai = { enabled: true, model: 'gemini-3.8-flash', providerLabel: 'Gemini', describeError: describeGeminiError, call: async () => { throw new ApiError({ status: 429, message: 'quota' }); } };
    const plan = await recommendWithAI(makeProfile(), { horizonYears: 15 }, { marketData: md, now: new Date('2026-12-20'), ai });
    expect(plan.ai).toMatchObject({ used: false, code: 'AI_BUSY' });
    expect(plan.ai.reason).toMatch(/free-tier/);
  });
});

describe('Gemini retries and model fallback', () => {
  const cfg = { ...CFG, geminiFallbackModels: ['gemini-3.6-flash', 'gemini-2.5-flash'], geminiRetryDelaysMs: [1, 1] };
  const scripted = (plan) => {
    const seen = [];
    return {
      seen,
      models: {
        generateContent: async (p) => {
          seen.push({ model: p.model, thinking: p.config.thinkingConfig });
          const next = plan.shift();
          if (typeof next === 'number') throw new ApiError({ status: next, message: 'busy' });
          return reply('{"strategy":"BALANCED_GROWTH"}');
        },
      },
    };
  };

  test('503 is retried on the same model, then succeeds', async () => {
    const client = scripted([503, 'ok']);
    const res = await createGeminiCaller(cfg, client, { sleep: async () => {} })([{ role: 'user', content: 'x' }]);
    expect(client.seen.map((s) => s.model)).toEqual(['gemini-3.8-flash', 'gemini-3.8-flash']);
    expect(res.decision).toEqual({ strategy: 'BALANCED_GROWTH' });
  });

  test('still overloaded after retries: moves to the next model; 429/404 skip straight on', async () => {
    const client = scripted([503, 503, 503, 429, 'ok']);
    await createGeminiCaller(cfg, client, { sleep: async () => {} })([{ role: 'user', content: 'x' }]);
    expect(client.seen.map((s) => s.model)).toEqual(['gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash']);
    expect(client.seen[3].thinking).toEqual({ thinkingLevel: 'HIGH' });
    expect(client.seen[4].thinking).toEqual({ thinkingBudget: -1 });
  });

  test('every model busy: the last error surfaces as "Gemini is overloaded"', async () => {
    const client = scripted([503, 503, 503, 503, 503, 503, 503, 503, 503]);
    const err = await createGeminiCaller(cfg, client, { sleep: async () => {} })([]).catch((e) => e);
    expect(client.seen).toHaveLength(9);
    expect(describeGeminiError(err)).toMatchObject({ code: 'AI_BUSY' });
    expect(describeGeminiError(err).message).toMatch(/overloaded/);
  });

  test('other errors (e.g. bad key) are not retried', async () => {
    const client = scripted([400, 'ok']);
    await expect(createGeminiCaller(cfg, client, { sleep: async () => {} })([])).rejects.toBeInstanceOf(ApiError);
    expect(client.seen).toHaveLength(1);
  });
});

describe('Gemini time budget', () => {
  test('a request that never answers is cut off at the budget and reported as a timeout', async () => {
    let signal;
    const client = { models: { generateContent: (p) => { signal = p.config.abortSignal; return new Promise(() => {}); } } };
    const cfg = { ...CFG, geminiFallbackModels: ['gemini-3.6-flash'], geminiBudgetMs: 60, geminiMinAttemptMs: 0 };
    const t0 = Date.now();
    const err = await createGeminiCaller(cfg, client)([]).catch((e) => e);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(signal.aborted).toBe(true);
    expect(describeGeminiError(err).code).toBe('AI_TIMEOUT');
  });

  test('retries stop when too little time is left', async () => {
    const seen = [];
    const client = { models: { generateContent: async (p) => { seen.push(p.model); throw new ApiError({ status: 503, message: 'busy' }); } } };
    const cfg = { ...CFG, geminiFallbackModels: ['gemini-3.6-flash'], geminiBudgetMs: 1000, geminiMinAttemptMs: 900, geminiRetryDelaysMs: [200, 200] };
    const err = await createGeminiCaller(cfg, client)([]).catch((e) => e);
    expect(seen.length).toBeLessThan(3);
    expect(describeGeminiError(err).code).toBe('AI_BUSY');
  });
});
