'use strict';

const crypto = require('crypto');
const { recommend } = require('../recommendation/engine');
const { validateInputs } = require('../../validators/profileSchema');
const { buildBrief, briefMessage } = require('./brief');
const { validateDecision, rupeesIn } = require('./validate');
const { describeError } = require('./claude');
const { STRATEGY_LABEL } = require('./schema');

/**
 * AI-first recommendation.
 *
 *   1. The engine analyses the person and builds the decision space: buckets and amounts,
 *      eligible instruments with real rates, allowed asset-mix ranges, and a rule-based baseline.
 *   2. Claude chooses the roadmap: the mix per bucket, which instruments, which products, and why.
 *   3. The engine checks the decision against the hard rules. On failure Claude gets the errors
 *      and one chance to fix them.
 *   4. The engine applies the accepted decision and computes every rupee and projection.
 *
 * If the plan is on hold (debt first, nothing to invest, NRI), AI is turned off, or anything
 * fails, the rule-based plan is returned with ai.used = false and the reason.
 *
 * deps: { marketData, now?, ai: { enabled, model, call, cache?, logger? } }
 */
async function recommendWithAI(profileInput, requestInput, deps) {
  const { marketData, ai } = deps;
  const now = deps.now || new Date();
  const started = Date.now();
  const log = ai?.logger || (() => {});

  // Throws ValidationError for bad input, exactly like the rules path.
  const { profile, request } = validateInputs(profileInput, requestInput);
  const full = recommend(profile, request, { marketData, now, collectDecisionSpace: true });
  const { decisionSpace, ...baseline } = full;

  const rules = (code, message, extra = {}) => ({ ...baseline, ai: { used: false, mode: 'rules', code, reason: message, ...extra } });

  if (baseline.status !== 'READY') return rules('PLAN_ON_HOLD', 'Your plan is on hold until the issue above is sorted, so there was nothing for the AI advisor to choose yet.');
  if (!ai || !ai.enabled || !ai.call) return rules('AI_OFF', 'The AI advisor is turned off on this server, so the rules engine chose your roadmap.');

  const brief = buildBrief(profile, request, baseline, decisionSpace);
  const allowedRupees = rupeesIn(brief);

  const key = cacheKey(profile, request, marketData, ai.model);
  const cached = ai.cache?.get(key);
  if (cached) {
    const plan = applyDecision(profile, request, { marketData, now }, cached.normalized, cached.decision, baseline);
    plan.ai = { ...plan.ai, provider: ai.providerLabel || null, model: cached.model, attempts: cached.attempts, cached: true, latencyMs: Date.now() - started };
    return plan;
  }

  const messages = [{ role: 'user', content: briefMessage(brief) }];
  let lastErrors = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    let res;
    try {
      res = await ai.call(messages);
    } catch (e) {
      const d = (ai.describeError || describeError)(e);
      log('warn', `AI call failed (${d.code}): ${e.message}`);
      return rules(d.code, d.message);
    }

    if (res.stopReason === 'refusal') return rules('AI_DECLINED', 'The AI advisor declined this request, so the rules engine chose your roadmap.');
    if (res.stopReason !== 'end_turn' || !res.decision) {
      log('warn', `AI returned no usable decision (stop_reason=${res.stopReason}${res.parseError ? `, parse error: ${res.parseError}` : ''})`);
      return rules('AI_NO_DECISION', 'The AI advisor did not return a usable decision, so the rules engine chose your roadmap.');
    }

    const check = validateDecision(res.decision, decisionSpace, { allowedRupees });
    if (check.ok) {
      ai.cache?.set(key, { normalized: check.normalized, decision: res.decision, model: res.model, attempts: attempt });
      const plan = applyDecision(profile, request, { marketData, now }, check.normalized, res.decision, baseline);
      plan.ai = { ...plan.ai, provider: ai.providerLabel || null, model: res.model, attempts: attempt, cached: false, latencyMs: Date.now() - started, usage: summariseUsage(res.usage) };
      return plan;
    }

    lastErrors = check.errors;
    if (ai.repairCutoffMs && Date.now() - started > ai.repairCutoffMs) {
      log('info', 'AI decision rejected and too little time left for a repair turn');
      break;
    }
    log('info', `AI decision rejected on attempt ${attempt}: ${check.errors.join(' | ')}`);
    messages.push({ role: 'assistant', content: res.content });
    messages.push({
      role: 'user',
      content: `The planning engine rejected that decision:\n${check.errors.map((x) => `- ${x}`).join('\n')}\n\nReturn the complete corrected decision. Keep everything that was valid.`,
    });
  }
  return rules('AI_INVALID', 'The AI advisor\'s roadmap broke one of the safety rules twice, so the rules engine chose your roadmap.', { rejectedFor: lastErrors.slice(0, 5) });
}

/** Re-run the engine with the AI's choices and attach the AI's explanation. */
function applyDecision(profile, request, deps, normalized, decision, baseline) {
  const plan = recommend(profile, request, { ...deps, strategy: normalized });
  plan.ai = {
    used: true,
    mode: 'ai',
    strategy: decision.strategy,
    strategyLabel: STRATEGY_LABEL[decision.strategy],
    summary: decision.strategySummary,
    keyFactors: decision.keyFactors,
    deviationsFromBaseline: decision.deviationsFromBaseline,
    caveats: decision.caveats,
    // The rule-based plan, for comparison
    baseline: {
      byAssetClass: baseline.totals.byAssetClass,
      buckets: baseline.buckets.map((b) => ({ id: b.id, assetMix: b.assetMix, instruments: b.allocations.map((a) => a.name) })),
      projection: baseline.buckets.find((b) => b.projection)?.projection?.scenarios || null,
    },
  };
  return plan;
}

function summariseUsage(u) {
  if (!u) return null;
  return { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens || 0 };
}

function cacheKey(profile, request, md, model) {
  const data = md.sources().map((s) => `${s.dataset}:${s.asOf}`).join('|');
  return crypto.createHash('sha256').update(JSON.stringify({ profile, request, data, model })).digest('hex');
}

/** Small in-memory TTL cache so recalculating identical answers doesn't call Claude again. */
function createDecisionCache({ ttlMs, max }) {
  const m = new Map();
  return {
    get(k) {
      const v = m.get(k);
      if (!v) return null;
      if (Date.now() - v.at > ttlMs) { m.delete(k); return null; }
      return v.value;
    },
    set(k, value) {
      m.set(k, { at: Date.now(), value });
      while (m.size > max) m.delete(m.keys().next().value);
    },
  };
}

module.exports = { recommendWithAI, createDecisionCache };
