'use strict';

const DEFAULT_ASSUMPTIONS = require('../../config/assumptions');
const { validateInputs } = require('../../validators/profileSchema');
const { analyseCashflow, emergencyTarget } = require('../financial/cashflow');
const { projectAllocations } = require('../financial/projections');
const { assessRisk } = require('../suitability/riskProfile');
const { checkEligibility } = require('../suitability/eligibility');
const { scoreInstrument } = require('../suitability/scoring');
const { INSTRUMENTS } = require('../catalogue/instruments');
const { resolveReturn, postTaxReturn } = require('../catalogue/resolve');
const { buildProducts } = require('../catalogue/products');
const { buildBuckets, assetMixFor } = require('../allocation/buckets');
const { allocateBucket, createCapTracker } = require('../allocation/allocator');
const { percentages, inr } = require('../../utils/money');
const { profileFlags } = require('./flags');

const ENGINE_VERSION = '0.1.0';
const DISCLAIMERS = [
  'This is an educational planning prototype, not investment advice. INVESTY is not a SEBI-registered investment adviser.',
  'Market-linked returns are illustrative assumptions, not forecasts or guarantees. Investments can lose value.',
  'Rates come from the data sources listed and may have changed since. Confirm before investing.',
];

/**
 * Produce an investment plan from survey answers.
 *
 * @param {object} profileInput  survey answers (see validators/profileSchema.js)
 * @param {object} requestInput  { horizonYears, monthlyAmount?, lumpSumAmount? }
 * @param {object} deps          { marketData (required), assumptions?, now?, strategy?, collectDecisionSpace? }
 *   strategy: an AI decision already checked by services/ai/validate.js
 *     { strategy, buckets: { [bucketId]: { mix: {EQUITY,DEBT,GOLD}, picks: [{ instrumentId, role, preferredProductId, reason }], reasoning } } }
 *     The engine applies its asset mix and instrument picks, then computes every rupee itself.
 *   collectDecisionSpace: also return plan.decisionSpace (what the AI may choose from, with bounds).
 * @returns {object} plan, which is deterministic for the same inputs, data, `now` and strategy
 * @throws {ValidationError} on invalid input
 */
function recommend(profileInput, requestInput, deps) {
  if (!deps || !deps.marketData) throw new Error('recommend() needs deps.marketData');
  const A = deps.assumptions || DEFAULT_ASSUMPTIONS;
  const md = deps.marketData;
  const now = deps.now || new Date();

  const { profile, request } = validateInputs(profileInput, requestInput);

  const base = {
    engineVersion: ENGINE_VERSION,
    assumptionsVersion: A.version,
    generatedAt: now.toISOString(),
    request,
    disclaimers: DISCLAIMERS,
  };

  if (profile.residency === 'NRI') {
    return {
      ...base,
      status: 'UNSUPPORTED_RESIDENCY',
      flags: [{ code: 'NRI_NOT_SUPPORTED', severity: 'BLOCKER', message: 'INVESTY currently plans for Indian residents only. Many instruments (PPF, NSC, SCSS) have different rules for NRIs.' }],
      buckets: [],
    };
  }

  const cash = analyseCashflow(profile, A);
  const emergency = emergencyTarget(profile, cash.essentialOutflow, A);
  const risk = assessRisk(profile, cash, emergency, A);
  const flags = profileFlags(profile, cash, emergency, A);

  const summary = {
    ...cash,
    emergencyFund: { target: emergency.target, current: emergency.current, gap: emergency.gap, months: emergency.months, coverageMonths: emergency.coverageMonths, reasons: emergency.reasons },
  };

  if (profile.creditCardRevolving) {
    return {
      ...base,
      status: 'DEBT_FIRST',
      summary,
      riskProfile: risk,
      flags,
      nextStep: `Put your ${inr(cash.monthlyCapacity)}/month investment capacity towards clearing the credit card balance, then generate a new plan.`,
      buckets: [],
    };
  }

  const built = buildBuckets({ profile, request, cash, emergency, risk, A });
  flags.push(...built.flags);

  const caps = createCapTracker();
  const decisionSpace = [];
  const excluded = new Map(); // instrumentId -> Set(reasons), across all buckets
  const usedSomewhere = new Set();

  const buckets = built.buckets.map((bucket) => {
    const ctx = { profile, bucket, risk, md, A, now };
    const mix = assetMixFor(bucket, risk, A);

    const candidates = [];
    const notEligible = [];
    for (const inst of INSTRUMENTS) {
      const reasons = checkEligibility(inst, ctx);
      let ret = null;
      if (reasons.length === 0) {
        ret = resolveReturn(inst, ctx);
        if (!ret) reasons.push('Current rate data is not available.');
      }
      if (reasons.length > 0) {
        notEligible.push({ instrumentId: inst.id, name: inst.name, description: inst.description, assetClass: inst.assetClass, reasons });
        continue;
      }
      usedSomewhere.add(inst.id);
      const postTax = postTaxReturn(inst, ret.annualReturn.base, profile, A);
      const { score, reasons: why } = scoreInstrument(inst, ctx, ret, postTax);
      candidates.push({ inst, ret, postTax, score, why });
    }
    candidates.sort((a, b) => b.score - a.score || INSTRUMENTS.indexOf(a.inst) - INSTRUMENTS.indexOf(b.inst));
    const bounds = mixBounds(bucket, mix, candidates, A);

    // AI decision for this bucket (already validated): its mix, and its picks first in line.
    const aiB = deps.strategy?.buckets?.[bucket.id] || null;
    let usedMix = mix;
    let ordered = candidates;
    let classPlan = null;
    if (aiB) {
      usedMix = { ...aiB.mix };
      const pos = new Map(aiB.picks.map((p, i) => [p.instrumentId, (p.role === 'PRIMARY' ? 0 : 100) + i]));
      const at = (c) => (pos.has(c.inst.id) ? pos.get(c.inst.id) : 1000 + candidates.indexOf(c));
      ordered = [...candidates].sort((a, b) => at(a) - at(b));
      classPlan = {};
      for (const p of aiB.picks) {
        const cls = candidates.find((c) => c.inst.id === p.instrumentId)?.inst.assetClass;
        if (cls) classPlan[cls] = { count: (classPlan[cls]?.count || 0) + 1 };
      }
    }
    for (const n of notEligible) {
      if (!excluded.has(n.instrumentId)) excluded.set(n.instrumentId, { name: n.name, description: n.description, assetClass: n.assetClass, reasons: new Set() });
      n.reasons.forEach((r) => excluded.get(n.instrumentId).reasons.add(r));
    }

    const { holdings, unallocated, redistributions } = allocateBucket(bucket, usedMix, ordered, A, caps, classPlan);
    const monthlyPct = percentages(holdings.map((h) => h.monthly));
    const lumpPct = percentages(holdings.map((h) => h.lumpSum));

    const allocations = holdings.map((h, i) => {
      const { inst, ret, postTax, score, why } = h.candidate;
      const pick = aiB?.picks.find((p) => p.instrumentId === inst.id) || null;
      const products = buildProducts(inst, { profile, bucket, md, now });
      return {
        instrumentId: inst.id,
        name: inst.name,
        description: inst.description,
        assetClass: inst.assetClass,
        monthly: h.monthly,
        lumpSum: h.lumpSum,
        monthlyPercent: monthlyPct[i],
        lumpSumPercent: lumpPct[i],
        expectedReturn: { ...ret.annualReturn, basis: ret.basis, note: ret.note },
        postTaxBaseReturn: Math.round(postTax * 10000) / 10000,
        riskLevel: inst.riskLevel,
        liquidity: inst.liquidity,
        lockInMonths: inst.lockInMonths,
        governmentBacked: inst.governmentBacked,
        score,
        whySuitable: why,
        risks: inst.risks,
        ai: aiB
          ? { picked: !!pick, role: pick?.role || null, reason: pick?.reason || null, note: pick ? null : 'Added by the engine: a limit or contribution rule needed another option here.' }
          : null,
        products: {
          ...products,
          aiChoiceId: pick?.preferredProductId && products.items.some((x) => x.id === pick.preferredProductId) ? pick.preferredProductId : null,
          // Reproduces the full list via GET /api/instruments/:id/products (emergency FDs use a 1-year tenure).
          query: { horizonMonths: bucket.type === 'EMERGENCY' ? 12 : bucket.horizonMonths, senior: profile.age >= 60 },
        },
      };
    });

    const chosenIds = new Set(allocations.map((a) => a.instrumentId));
    const alternatives = candidates
      .filter((c) => !chosenIds.has(c.inst.id))
      .slice(0, 3)
      .map((c) => ({ instrumentId: c.inst.id, name: c.inst.name, assetClass: c.inst.assetClass, score: c.score }));

    if (deps.collectDecisionSpace) {
      decisionSpace.push({
        bucketId: bucket.id,
        type: bucket.type,
        label: bucket.label,
        monthly: bucket.monthly,
        lumpSum: bucket.lumpSum,
        horizonMonths: bucket.horizonMonths,
        baselineMix: mix,
        mixBounds: bounds,
        baselinePicks: allocations.map((a) => ({ instrumentId: a.instrumentId, assetClass: a.assetClass, monthly: a.monthly, lumpSum: a.lumpSum })),
        eligible: candidates.map((c) => ({
          instrumentId: c.inst.id,
          name: c.inst.name,
          assetClass: c.inst.assetClass,
          group: c.inst.group || null,
          riskLevel: c.inst.riskLevel,
          liquidity: c.inst.liquidity,
          lockInMonths: c.inst.lockInMonths,
          governmentBacked: c.inst.governmentBacked,
          contributions: c.inst.contributions,
          limits: { maxPerYear: c.inst.maxAnnual ?? null, maxTotal: c.inst.maxTotal ?? null },
          expectedReturn: { ...c.ret.annualReturn, basis: c.ret.basis },
          postTaxBaseReturn: Math.round(c.postTax * 10000) / 10000,
          engineScore: c.score,
          engineReasons: c.why,
          risks: c.inst.risks,
          products: buildProducts(c.inst, { profile, bucket, md, now }).items.map((p) => ({ id: p.id, name: p.name, provider: p.provider, best: p.best, headline: p.headline, note: p.note })),
        })),
      });
    }

    const result = {
      ...bucket,
      assetMix: usedMix,
      ...(aiB ? { baselineAssetMix: mix, aiReasoning: aiB.reasoning } : {}),
      allocations,
      unallocated,
      redistributions,
      alternativesConsidered: alternatives,
    };
    if (bucket.type === 'LONG_TERM_GROWTH') {
      result.projection = projectAllocations(
        allocations.map((a) => ({ monthly: a.monthly, lumpSum: a.lumpSum, annualReturn: a.expectedReturn })),
        bucket.horizonMonths,
        A.inflation
      );
      result.projection.note =
        'Before tax. Assumes fixed rates stay at today\'s level, interest payouts (e.g. SCSS) are reinvested, and the monthly amount stays as shown for the whole period (it may rise once the emergency fund is complete).';
    }
    return result;
  });

  const exclusions = [...excluded.entries()]
    .filter(([id]) => !usedSomewhere.has(id))
    .map(([instrumentId, e]) => ({ instrumentId, name: e.name, description: e.description, assetClass: e.assetClass, reasons: [...e.reasons] }));

  const totals = { monthly: 0, lumpSum: 0, byAssetClass: { EQUITY: { monthly: 0, lumpSum: 0 }, DEBT: { monthly: 0, lumpSum: 0 }, GOLD: { monthly: 0, lumpSum: 0 } }, unallocatedMonthly: 0, unallocatedLumpSum: 0 };
  for (const b of buckets) {
    for (const a of b.allocations) {
      totals.monthly += a.monthly;
      totals.lumpSum += a.lumpSum;
      totals.byAssetClass[a.assetClass].monthly += a.monthly;
      totals.byAssetClass[a.assetClass].lumpSum += a.lumpSum;
    }
    for (const u of b.unallocated) totals[u.fundingType === 'monthly' ? 'unallocatedMonthly' : 'unallocatedLumpSum'] += u.amount;
  }

  const status = buckets.length === 0 ? 'NO_CAPACITY' : 'READY';
  if (status === 'NO_CAPACITY') {
    flags.push({ code: 'NOTHING_TO_INVEST', severity: 'WARNING', message: 'No monthly capacity or free savings to invest right now. The summary shows where your money goes.' });
  }

  return {
    ...base,
    status,
    summary: { ...summary, investableMonthly: built.investableMonthly, idleCashRemaining: built.idleCashRemaining },
    riskProfile: risk,
    flags,
    buckets,
    totals,
    exclusions,
    assumptions: {
      version: A.version,
      label: A.label,
      inflation: A.inflation,
      cashBufferShare: A.cashBufferShare,
      returns: A.returns,
      compounding: 'Effective annual rates converted to monthly; contributions at the end of each month.',
    },
    dataSources: md.sources(),
    dataWarnings: md.warnings,
    ...(deps.collectDecisionSpace ? { decisionSpace } : {}),
  };
}

/**
 * The asset-mix range the AI advisor may choose for a bucket (percent, inclusive).
 * Safety buckets are fixed at 100% debt. A class with no eligible option for one of
 * the bucket's contribution types (monthly / one-time) is fixed at 0.
 */
function mixBounds(bucket, baseMix, candidates, A) {
  if (bucket.type === 'EMERGENCY' || bucket.type === 'NEAR_TERM') {
    return { EQUITY: { min: 0, max: 0 }, GOLD: { min: 0, max: 0 }, DEBT: { min: 100, max: 100 } };
  }
  const g = A.aiGuardrails;
  const types = ['monthly', 'lumpSum'].filter((t) => bucket[t] > 0);
  const possible = (cls) => types.every((t) => candidates.some((c) => c.inst.assetClass === cls && c.inst.contributions[t]));
  const eq = possible('EQUITY')
    ? { min: Math.max(0, baseMix.EQUITY - g.equityBelow), max: Math.min(g.equityMax, baseMix.EQUITY + g.equityAbove) }
    : { min: 0, max: 0 };
  const gold = possible('GOLD') ? { min: 0, max: Math.max(baseMix.GOLD, g.goldMax) } : { min: 0, max: 0 };
  return { EQUITY: eq, GOLD: gold, DEBT: { min: Math.max(0, 100 - eq.max - gold.max), max: 100 - eq.min } };
}

module.exports = { recommend, mixBounds, ENGINE_VERSION };
