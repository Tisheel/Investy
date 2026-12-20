'use strict';

const pct = (x) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;

/**
 * Rank an ELIGIBLE instrument within its asset class. Points are additive and
 * every adjustment carries a reason, so the result can be explained.
 *
 *   post-tax base return × 400      (7% → 28 points)
 *   +15 / +5  liquidity, when the bucket needs quick access (HIGH / MEDIUM liquidity)
 *   −15       horizon longer than the instrument's ideal maximum
 *   +15       diversified low-cost core holding (equity)
 *   +8 / +5   matches a HIGH (risk 5) / MODERATE (risk 4) equity profile
 *   +5        government-backed (debt and gold)
 *   +8        80C deduction under the old tax regime
 *   −10 / −5  needs a demat account (hands-off / involvement unknown); +3 for ETFs if hands-on
 */
function scoreInstrument(inst, { profile, bucket, risk, A }, ret, postTax) {
  const reasons = [];
  let score = postTax * 400;

  if (inst.tax === 'EEE') reasons.push(`Around ${pct(postTax)} a year, tax-free.`);
  else if (ret.basis === 'ILLUSTRATIVE_ASSUMPTION') reasons.push(`Illustrative ${pct(ret.annualReturn.base)} a year before tax (not guaranteed).`);
  else reasons.push(`${pct(ret.annualReturn.base)} a year, about ${pct(postTax)} after tax at your ${profile.taxSlabPercent}% slab.`);

  if (bucket.liquidityNeed === 'HIGH') {
    if (inst.liquidity === 'HIGH') {
      score += 15;
      reasons.push('Money can be withdrawn within a day.');
    } else if (inst.liquidity === 'MEDIUM') {
      score += 5;
      reasons.push('Can be broken early if needed, with a small interest penalty.');
    }
  }
  if (inst.idealMaxHorizonMonths && bucket.horizonMonths > inst.idealMaxHorizonMonths) {
    score -= 15;
    reasons.push('Better options usually exist for a horizon this long.');
  }
  if (inst.assetClass === 'EQUITY') {
    if (inst.coreHolding) {
      score += 15;
      reasons.push('Low-cost, diversified core holding across India\'s 50 largest companies.');
    }
    if (risk.effective === 'HIGH' && inst.riskLevel === 5) {
      score += 8;
      reasons.push('Adds growth potential that suits your HIGH risk profile.');
    } else if (risk.effective === 'MODERATE' && inst.riskLevel === 4) {
      score += 5;
      reasons.push('Diversified across company sizes, which suits a MODERATE risk profile.');
    }
  }
  if (inst.governmentBacked && inst.assetClass !== 'EQUITY') {
    score += 5;
    reasons.push('Backed by the Government of India.');
  }
  if (inst.section80C && profile.taxRegime === 'OLD') {
    score += 8;
    reasons.push('Qualifies for the 80C deduction under your old tax regime.');
  }
  if (inst.requiresDemat) {
    const involvement = profile.preferences.involvement;
    if (involvement === 'HANDS_OFF') {
      score -= 10;
    } else if (involvement === 'HANDS_ON' && inst.kind === 'ETF') {
      score += 3;
      reasons.push('Usually cheaper to hold than the equivalent mutual fund.');
    } else if (involvement !== 'HANDS_ON') {
      score -= 5;
    }
  }
  return { score: Math.round(score * 100) / 100, reasons };
}

module.exports = { scoreInstrument };
