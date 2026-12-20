'use strict';

const { allocateByWeights } = require('../../utils/money');

const CLASSES = ['EQUITY', 'DEBT', 'GOLD'];
// Fallback checks run on classes that can fall back first, so moved money is checked again.
const CHECK_ORDER = ['EQUITY', 'GOLD', 'DEBT'];

/** Tracks per-instrument contribution limits (₹ per financial year / lifetime) across buckets. */
function createCapTracker() {
  const usedAnnual = new Map();
  return {
    remaining(inst, fundingType) {
      const used = usedAnnual.get(inst.id) || 0;
      const limit = Math.min(inst.maxAnnual ?? Infinity, inst.maxTotal ?? Infinity);
      if (limit === Infinity) return Infinity;
      const left = Math.max(0, limit - used);
      return fundingType === 'monthly' ? Math.floor(left / 12) : left;
    },
    use(inst, fundingType, amount) {
      usedAnnual.set(inst.id, (usedAnnual.get(inst.id) || 0) + (fundingType === 'monthly' ? amount * 12 : amount));
    },
  };
}

/**
 * Split one bucket's monthly and lump-sum money across ranked, eligible candidates.
 *
 * 1. Split each funding type across asset classes by the bucket's mix (exact rupees).
 * 2. An asset class with no eligible instrument passes its share to its fallback class
 *    (EQUITY→DEBT, GOLD→DEBT); with nowhere to go, it is reported as unallocated.
 * 3. Within a class, take the top-ranked candidates (at most one per substitute group),
 *    up to maxInstrumentsPerAssetClass, weighted 60/40. Amounts too small to split
 *    use one instrument.
 * 4. Contribution limits (e.g. PPF ₹1.5 lakh/year) are enforced; overflow moves to the
 *    next candidate.
 *
 * candidates: [{ inst, score, ... }] sorted best-first.
 * classPlan (optional, from the AI advisor): { EQUITY: { count: 1 }, ... } caps how many
 * instruments a class uses (the AI's picks come first in `candidates`). Without it, the
 * default maxInstrumentsPerAssetClass applies.
 */
function allocateBucket(bucket, mix, candidates, A, caps, classPlan = null) {
  const holdings = new Map();
  const unallocated = [];
  const redistributions = [];

  const add = (cand, fundingType, amount) => {
    if (amount <= 0) return;
    const h = holdings.get(cand.inst.id) || { candidate: cand, monthly: 0, lumpSum: 0 };
    h[fundingType] += amount;
    holdings.set(cand.inst.id, h);
    caps.use(cand.inst, fundingType, amount);
  };

  for (const fundingType of ['monthly', 'lumpSum']) {
    const total = bucket[fundingType];
    if (!total) continue;

    const supports = (cls) => (c) => c.inst.assetClass === cls && c.inst.contributions[fundingType];
    const parts = allocateByWeights(total, CLASSES.map((c) => mix[c]));
    const amounts = Object.fromEntries(CLASSES.map((c, i) => [c, parts[i]]));

    for (const cls of CHECK_ORDER) {
      if (amounts[cls] === 0 || candidates.some(supports(cls))) continue;
      const fallback = A.assetClassFallback[cls];
      if (fallback && candidates.some(supports(fallback))) {
        redistributions.push({ fundingType, from: cls, to: fallback, amount: amounts[cls], reason: `No ${cls} option suits you, so this share goes to ${fallback}.` });
        amounts[fallback] += amounts[cls];
      } else {
        unallocated.push({ fundingType, assetClass: cls, amount: amounts[cls], reason: `None of the ${cls} options in our catalogue fit your constraints. Keep this money in savings for now.` });
      }
      amounts[cls] = 0;
    }

    for (const cls of CLASSES) {
      if (amounts[cls] > 0) distribute(amounts[cls], candidates.filter(supports(cls)), fundingType, cls);
    }
  }

  function distribute(amount, cands, fundingType, cls) {
    const { maxInstrumentsPerAssetClass, weights, minAmountPerInstrument } = A.split;
    const maxK = classPlan?.[cls]?.count ? Math.min(classPlan[cls].count, maxInstrumentsPerAssetClass) : maxInstrumentsPerAssetClass;
    const k = amount >= 2 * minAmountPerInstrument ? maxK : 1;

    const groups = new Set();
    const chosen = [];
    const rest = [];
    for (const c of cands) {
      if (c.inst.group && groups.has(c.inst.group)) continue;
      if (chosen.length < k) {
        chosen.push(c);
        if (c.inst.group) groups.add(c.inst.group);
      } else {
        rest.push(c);
      }
    }

    const parts = allocateByWeights(amount, weights.slice(0, chosen.length));
    let overflow = 0;
    chosen.forEach((c, i) => {
      const room = caps.remaining(c.inst, fundingType);
      const amt = Math.min(parts[i], room);
      overflow += parts[i] - amt;
      add(c, fundingType, amt);
    });

    // Overflow goes to chosen instruments with room left, then to the next-ranked candidates.
    for (const c of [...chosen, ...rest]) {
      if (overflow === 0) break;
      const amt = Math.min(overflow, caps.remaining(c.inst, fundingType));
      add(c, fundingType, amt);
      overflow -= amt;
    }
    if (overflow > 0) {
      unallocated.push({ fundingType, assetClass: cls, amount: overflow, reason: 'Contribution limits of the suitable options are already reached.' });
    }
  }

  return { holdings: [...holdings.values()], unallocated, redistributions };
}

module.exports = { allocateBucket, createCapTracker };
