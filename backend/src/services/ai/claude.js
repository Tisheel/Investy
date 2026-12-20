'use strict';

const sdk = require('@anthropic-ai/sdk');
const { DECISION_SCHEMA } = require('./schema');
const { SYSTEM_PROMPT } = require('./prompt');

const Anthropic = sdk.default;

/**
 * Creates the function the advisor uses to ask Claude for a roadmap decision.
 * call(messages) -> { content, stopReason, model, usage, decision, parseError }
 *   content: the full assistant content (passed back unchanged on a repair turn)
 *   decision: parsed JSON, or null
 * Throws SDK errors (authentication, rate limit, connection); the advisor handles them.
 */
function createClaudeCaller(config, client = null) {
  let c = client;
  const getClient = () => {
    if (!c) c = new Anthropic({ timeout: config.timeoutMs, maxRetries: 2 });
    return c;
  };

  return async function call(messages) {
    const params = {
      model: config.model,
      max_tokens: config.maxTokens,
      thinking: { type: 'adaptive' },
      output_config: {
        effort: config.effort,
        format: { type: 'json_schema', schema: DECISION_SCHEMA },
      },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages,
    };
    if (config.refusalFallbacks) {
      params.betas = ['server-side-fallback-2026-07-01'];
      params.fallbacks = 'default';
    }
    const message = await getClient().beta.messages.stream(params).finalMessage();

    let decision = null;
    let parseError = null;
    if (message.stop_reason === 'end_turn') {
      const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      try {
        decision = JSON.parse(text);
      } catch (e) {
        parseError = e.message;
      }
    }
    return { content: message.content, stopReason: message.stop_reason, stopDetails: message.stop_details || null, model: message.model, usage: message.usage, decision, parseError };
  };
}

/** Plain-language reason for an SDK failure, for the plan's ai.reason field and logs. */
function describeError(e) {
  if (e instanceof sdk.CredentialsError || e instanceof sdk.AuthenticationError) {
    return { code: 'AI_NOT_CONFIGURED', message: 'The AI advisor is not set up on this server (no valid Anthropic credentials), so the rules engine chose your roadmap.' };
  }
  if (e instanceof sdk.PermissionDeniedError) return { code: 'AI_PERMISSION', message: 'The AI advisor is not allowed to use this model with the current credentials, so the rules engine chose your roadmap.' };
  if (e instanceof sdk.RateLimitError) return { code: 'AI_BUSY', message: 'The AI advisor is busy right now, so the rules engine chose your roadmap. Try again in a minute.' };
  if (e instanceof sdk.APIConnectionTimeoutError) return { code: 'AI_TIMEOUT', message: 'The AI advisor took too long, so the rules engine chose your roadmap.' };
  if (e instanceof sdk.APIConnectionError) return { code: 'AI_UNREACHABLE', message: 'The AI advisor could not be reached, so the rules engine chose your roadmap.' };
  if (e instanceof sdk.BadRequestError) return { code: 'AI_BAD_REQUEST', message: 'The AI advisor rejected the request, so the rules engine chose your roadmap.' };
  if (e instanceof sdk.APIError) return { code: 'AI_ERROR', message: 'The AI advisor had an error, so the rules engine chose your roadmap.' };
  return { code: 'AI_ERROR', message: 'The AI advisor had an unexpected problem, so the rules engine chose your roadmap.' };
}

module.exports = { createClaudeCaller, describeError };
