'use strict';

/**
 * AI advisor settings (environment variables, all optional; backend/.env is loaded by server.js).
 *
 * INVESTY_AI_PROVIDER: 'gemini' (default) or 'claude'.
 *   Gemini credentials: GEMINI_API_KEY (or GOOGLE_API_KEY), from https://aistudio.google.com/apikey
 *   Claude credentials: ANTHROPIC_API_KEY, or a profile from `ant auth login`
 * Without credentials the app still works and uses the rules engine.
 */
const env = process.env;
const provider = (env.INVESTY_AI_PROVIDER || 'gemini').toLowerCase();

module.exports = Object.freeze({
  enabled: env.INVESTY_AI !== 'off',
  provider,
  timeoutMs: Number(env.INVESTY_AI_TIMEOUT_MS) || 180000,
  cacheTtlMs: 60 * 60 * 1000, // same answers within an hour reuse the AI decision
  cacheMax: 100,

  // Gemini
  geminiModel: env.INVESTY_GEMINI_MODEL || 'gemini-3.8-flash',
  // Tried in order when the main model is overloaded, out of quota or unavailable for the key.
  geminiFallbackModels: (env.INVESTY_GEMINI_FALLBACK_MODELS ?? 'gemini-3.7-flash,gemini-3.6-flash,gemini-2.5-flash').split(',').map((s) => s.trim()).filter(Boolean),
  geminiThinking: (env.INVESTY_GEMINI_THINKING || 'MEDIUM').toUpperCase(), // LOW | MEDIUM | HIGH: higher is slower
  geminiBudgetMs: Number(env.INVESTY_GEMINI_BUDGET_MS) || 120000, // hard cap per AI call, retries and fallbacks included
  geminiMaxTokens: Number(env.INVESTY_GEMINI_MAX_TOKENS) || 32768, // includes thinking tokens

  // Claude
  model: env.INVESTY_AI_MODEL || 'claude-opus-5-5',
  effort: env.INVESTY_AI_EFFORT || 'high', // planning decisions: thorough over fast
  maxTokens: Number(env.INVESTY_AI_MAX_TOKENS) || 16000,
  // Server-side refusal fallback (beta). Set INVESTY_AI_FALLBACKS=off if your account or platform rejects it.
  refusalFallbacks: env.INVESTY_AI_FALLBACKS !== 'off',
});
