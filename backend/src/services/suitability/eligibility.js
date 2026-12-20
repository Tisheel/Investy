'use strict';

const years = (m) => (m % 12 === 0 ? `${m / 12} year${m === 12 ? '' : 's'}` : `${m} month${m === 1 ? '' : 's'}`);

/**
 * Hard constraints. Returns the list of reasons an instrument is NOT suitable
 * for this bucket; an empty list means eligible. These are never overridden
 * by ranking or by the AI layer.
 */
function checkEligibility(inst, { profile, bucket, risk, A }) {
  const reasons = [];
  const prefs = profile.preferences;

  if (inst.eligibility) {
    const r = inst.eligibility({ profile, bucket });
    if (r) reasons.push(r);
  }
  if (inst.goalOnly && bucket.goalType !== inst.goalOnly) {
    reasons.push('Reserved for a dedicated goal (e.g. a daughter\'s future) and not used for general investing.');
  }
  if (prefs.governmentBackedOnly && !inst.governmentBacked) reasons.push('You asked for government-backed options only.');
  if (prefs.avoidInterest && inst.interestBased) reasons.push('You asked to avoid interest-based products.');

  const cap = A.riskLevelCap[risk.effective];
  if (inst.riskLevel > cap) reasons.push(`Risk level ${inst.riskLevel}/5 is above what your ${risk.effective} risk profile allows (${cap}/5).`);

  const tolerance = A.lockInToleranceMonths[prefs.lockInTolerance];
  if (inst.lockInMonths > tolerance) {
    reasons.push(`Locks money for ${years(inst.lockInMonths)}; you are comfortable with ${tolerance === 0 ? 'no lock-in' : `up to ${years(tolerance)}`}.`);
  }
  if (inst.lockInMonths > bucket.horizonMonths) {
    reasons.push(`Locks money for ${years(inst.lockInMonths)}, longer than this money's ${years(bucket.horizonMonths)} horizon.`);
  } else if (bucket.horizonMonths < inst.minHorizonMonths) {
    reasons.push(`Needs at least ${years(inst.minHorizonMonths)}; this money is needed in ${years(bucket.horizonMonths)}.`);
  }
  if (bucket.liquidityNeed === 'HIGH' && inst.liquidity === 'LOW') reasons.push('Emergency money must be reachable quickly.');

  const fitsFunding = (bucket.monthly > 0 && inst.contributions.monthly) || (bucket.lumpSum > 0 && inst.contributions.lumpSum);
  if (!fitsFunding) {
    reasons.push(inst.contributions.monthly ? 'Takes monthly contributions; this money is a one-time amount.' : 'Takes one-time deposits only; this money is a monthly contribution.');
  }
  return reasons;
}

module.exports = { checkEligibility };
