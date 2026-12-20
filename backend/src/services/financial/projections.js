'use strict';

/**
 * Compounding convention (used everywhere):
 * - Annual rates are effective annual rates.
 * - Monthly rate r = (1 + annual)^(1/12) - 1, so 12 months of compounding
 *   reproduce the annual rate exactly.
 * - Monthly contributions are made at the END of each month (ordinary annuity).
 */

function annualToMonthlyRate(annualRate) {
  return Math.pow(1 + annualRate, 1 / 12) - 1;
}

/** FV = PV × (1 + r)^n */
function futureValueLumpSum(presentValue, monthlyRate, months) {
  return presentValue * Math.pow(1 + monthlyRate, months);
}

/** FV = P × ((1 + r)^n − 1) / r, and P × n when r = 0. */
function futureValueMonthly(monthlyAmount, monthlyRate, months) {
  if (monthlyRate === 0) return monthlyAmount * months;
  return monthlyAmount * ((Math.pow(1 + monthlyRate, months) - 1) / monthlyRate);
}

/** Monthly contribution needed to reach a target: inverse of futureValueMonthly. */
function requiredMonthlyContribution(target, monthlyRate, months) {
  if (months <= 0) throw new RangeError('months must be positive');
  if (monthlyRate === 0) return target / months;
  return (target * monthlyRate) / (Math.pow(1 + monthlyRate, months) - 1);
}

/** Express a future amount in today's rupees. */
function inflationAdjust(futureAmount, annualInflation, months) {
  return futureAmount / Math.pow(1 + annualInflation, months / 12);
}

/**
 * Project a set of allocations over a horizon under low/base/high scenarios.
 * Each allocation: { monthly, lumpSum, annualReturn: { low, base, high } }.
 */
function projectAllocations(allocations, months, annualInflation) {
  const invested = allocations.reduce((s, a) => s + a.monthly * months + a.lumpSum, 0);
  const scenarios = {};
  for (const key of ['low', 'base', 'high']) {
    const value = allocations.reduce((s, a) => {
      const r = annualToMonthlyRate(a.annualReturn[key]);
      return s + futureValueMonthly(a.monthly, r, months) + futureValueLumpSum(a.lumpSum, r, months);
    }, 0);
    scenarios[key] = {
      projectedValue: Math.round(value),
      inTodaysRupees: Math.round(inflationAdjust(value, annualInflation, months)),
    };
  }
  return { months, totalInvested: Math.round(invested), scenarios };
}

module.exports = {
  annualToMonthlyRate,
  futureValueLumpSum,
  futureValueMonthly,
  requiredMonthlyContribution,
  inflationAdjust,
  projectAllocations,
};
