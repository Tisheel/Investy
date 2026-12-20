'use strict';

const express = require('express');
const { recommend, ENGINE_VERSION } = require('./services/recommendation/engine');
const { INSTRUMENTS, BY_ID } = require('./services/catalogue/instruments');
const { buildProducts } = require('./services/catalogue/products');
const { ValidationError } = require('./validators/profileSchema');
const samples = require('../scripts/samples/profiles');
const aiConfig = require('./config/ai');
const { recommendWithAI, createDecisionCache } = require('./services/ai/advisor');
const { createClaudeCaller, describeError: describeClaudeError } = require('./services/ai/claude');
const { createGeminiCaller, describeGeminiError } = require('./services/ai/gemini');

/** The configured AI provider (Gemini by default) as the advisor's { model, call, describeError, providerLabel }. */
function defaultProvider(cfg) {
  if (cfg.provider === 'claude') return { providerLabel: 'Claude', model: cfg.model, call: createClaudeCaller(cfg), describeError: describeClaudeError };
  return { providerLabel: 'Gemini', model: cfg.geminiModel, repairCutoffMs: 60000, call: createGeminiCaller(cfg, null, { log: (level, msg) => console[level === 'warn' ? 'warn' : 'log'](`[ai] ${msg}`) }), describeError: describeGeminiError };
}

/**
 * Express app around the recommendation engine. No database or auth yet.
 * Responses: { success: true, data } or { success: false, error: { code, message, details? } }.
 *
 * @param {object} deps { marketData, now?, ai? }
 *   now: optional () => Date, for tests
 *   ai:  optional { enabled, model, call, cache?, logger? }; defaults to Claude from config/ai.js.
 *        Tests pass a fake call; ai: null turns the AI advisor off.
 */
function createApp({ marketData, now, ai } = {}) {
  if (!marketData) throw new Error('createApp needs marketData');
  const advisor =
    ai === undefined
      ? {
          enabled: aiConfig.enabled,
          ...defaultProvider(aiConfig),
          cache: createDecisionCache({ ttlMs: aiConfig.cacheTtlMs, max: aiConfig.cacheMax }),
          logger: (level, msg) => console[level === 'warn' ? 'warn' : 'log'](`[ai] ${msg}`),
        }
      : ai;
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

  app.get('/api/health', (req, res) =>
    ok(res, { status: 'ok', engineVersion: ENGINE_VERSION, ai: { enabled: Boolean(advisor?.enabled), provider: advisor?.enabled ? advisor.providerLabel || null : null, model: advisor?.enabled ? advisor.model : null }, dataSources: marketData.sources().map((s) => ({ dataset: s.dataset, asOf: s.asOf })), dataWarnings: marketData.warnings })
  );

  // Catalogue without internal functions (eligibility rules are described in the README).
  app.get('/api/instruments', (req, res) =>
    ok(
      res,
      INSTRUMENTS.map(({ eligibility, returnSource, ...rest }) => ({ ...rest, returnBasis: returnSource.type, hasExtraEligibilityRule: Boolean(eligibility) }))
    )
  );

  // Every ranked product for one instrument type, for "see all" and comparison.
  // Query: horizonMonths (FD tenure / G-Sec maturity, default 60), senior=true for senior-citizen FD rates.
  // A flag rather than an age, so no personal detail ends up in URLs or logs.
  app.get('/api/instruments/:id/products', (req, res) => {
    const inst = BY_ID[req.params.id];
    if (!inst) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `Unknown instrument "${req.params.id}"` } });
    const int = (v, d, min, max) => {
      if (v === undefined) return d;
      const n = Number(v);
      return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
    };
    const horizonMonths = int(req.query.horizonMonths, 60, 1, 600);
    const senior = req.query.senior === undefined ? false : req.query.senior === 'true' ? true : req.query.senior === 'false' ? false : null;
    if (Number.isNaN(horizonMonths) || senior === null) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'horizonMonths must be a whole number from 1 to 600; senior must be true or false.' } });
    }
    const ctx = { profile: { age: senior ? 60 : 30 }, bucket: { type: 'LONG_TERM_GROWTH', horizonMonths }, md: marketData, now: now ? now() : new Date() };
    const instrument = { id: inst.id, name: inst.name, assetClass: inst.assetClass, riskLevel: inst.riskLevel, lockInMonths: inst.lockInMonths, liquidity: inst.liquidity, governmentBacked: inst.governmentBacked };
    return ok(res, { instrumentId: inst.id, name: inst.name, instrument, ...buildProducts(inst, ctx, Infinity) });
  });

  app.get('/api/samples', (req, res) => ok(res, samples));

  // AI-first: Claude chooses the roadmap inside the engine's limits; the engine computes every number.
  // ?mode=rules skips the AI and returns the rule-based plan.
  app.post('/api/recommendations', async (req, res, next) => {
    const body = req.body || {};
    const at = now ? now() : new Date();
    try {
      if (req.query.mode === 'rules') {
        const plan = recommend(body.profile, body.request, { marketData, now: at });
        return ok(res, { ...plan, ai: { used: false, mode: 'rules', code: 'RULES_REQUESTED', reason: 'You asked for the rule-based plan.' } });
      }
      const plan = await recommendWithAI(body.profile, body.request, { marketData, now: at, ai: advisor });
      return ok(res, plan);
    } catch (err) {
      return next(err);
    }
  });

  app.use((req, res) => res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Some inputs are missing or invalid.', details: err.details } });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ success: false, error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' } });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ success: false, error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
    }
    console.error(err);
    return res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
  });

  return app;
}

module.exports = { createApp };
