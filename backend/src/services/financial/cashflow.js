'use strict';

const { roundRupees } = require('../../utils/money');

/**
 * Monthly surplus and realistic investment capacity.
 *   surplus  = income + other income − expenses − EMIs − other commitments
 *   buffer   = cashBufferShare × surplus (kept as cash, never allocated)
 *   capacity = surplus − buffer (never negative)
 */
function analyseCashflow(profile, A) {
  const c = profile.cashflow;
  const income = c.monthlyIncome + (c.otherIncome || 0);
  const essentialOutflow = c.monthlyExpenses + c.monthlyEmis + c.otherCommitments;
  const surplus = income - essentialOutflow;
  const cashBuffer = surplus > 0 ? roundRupees(surplus * A.cashBufferShare) : 0;
  const capacity = Math.max(0, roundRupees(surplus) - cashBuffer);

  return {
    monthlyIncome: roundRupees(income),
    essentialOutflow: roundRupees(essentialOutflow),
    monthlySurplus: roundRupees(surplus),
    cashBuffer,
    monthlyCapacity: capacity,
    emiToIncome: income > 0 ? c.monthlyEmis / income : null,
    savingsRate: income > 0 ? surplus / income : null,
  };
}

/** Emergency fund target in months of essential outflow, with the reasons behind it. */
function emergencyTarget(profile, essentialOutflow, A) {
  const E = A.emergency;
  const reasons = [];
  let months = E.baseMonths;
  reasons.push(`Base of ${E.baseMonths} months of essential expenses.`);

  if (profile.employmentType === 'RETIRED') {
    months = Math.max(months, E.retiredMonths);
    reasons.push(`Retired: no salary to rebuild savings, so ${E.retiredMonths} months.`);
  } else if (profile.incomeStability === 'VARIABLE') {
    months = Math.max(months, E.variableIncomeMonths);
    reasons.push(`Variable income: raised to ${E.variableIncomeMonths} months.`);
  }
  if (profile.family.dependents > 0) {
    months += E.dependentExtraMonths;
    reasons.push(`${profile.family.dependents} dependent(s): +${E.dependentExtraMonths} months.`);
  }
  if (months > E.maxMonths) {
    months = E.maxMonths;
    reasons.push(`Capped at ${E.maxMonths} months.`);
  }

  const target = roundRupees(months * essentialOutflow);
  const current = profile.assets.emergencyFund;
  return {
    months,
    target,
    current,
    gap: Math.max(0, target - current),
    coverageMonths: essentialOutflow > 0 ? current / essentialOutflow : null,
    reasons,
  };
}

module.exports = { analyseCashflow, emergencyTarget };
