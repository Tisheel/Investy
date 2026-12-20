'use strict';

const { inr } = require('../../utils/money');

/**
 * Profile-level checks that don't depend on allocation.
 * BLOCKER: investing should wait. WARNING: fix soon. INFO: worth knowing.
 */
function profileFlags(profile, cash, emergency, A) {
  const flags = [];
  const f = (code, severity, message) => flags.push({ code, severity, message });

  if (profile.creditCardRevolving) {
    f('CREDIT_CARD_DEBT', 'BLOCKER', 'You carry a credit card balance from month to month. At roughly 36–42% a year, paying it off beats any investment. Clear it first.');
  }
  if (cash.monthlySurplus <= 0) {
    f('NO_SURPLUS', 'WARNING', `Your expenses and commitments use all your income (surplus ${inr(cash.monthlySurplus)}). Freeing up cash comes before investing.`);
  }
  if (!profile.protection.healthInsurance) {
    f('NO_HEALTH_INSURANCE', 'WARNING', 'You have no health insurance. One hospital stay could wipe out your savings. Consider cover before or alongside investing.');
  }
  const earningAge = profile.employmentType !== 'RETIRED' && profile.age < 60;
  if (earningAge && profile.family.dependents > 0 && !profile.protection.termInsurance) {
    f('NO_TERM_INSURANCE', 'WARNING', 'People depend on your income but you have no term life insurance. A term plan protects them at low cost.');
  }
  for (const loan of profile.loans) {
    if (loan.interestRate !== null && loan.interestRate >= A.highInterestLoanRate) {
      f('HIGH_INTEREST_LOAN', 'WARNING', `Your ${loan.type} loan charges ${loan.interestRate}%. Prepaying it is a guaranteed ${loan.interestRate}% return; compare that with investing.`);
    }
  }
  if (cash.emiToIncome !== null && cash.emiToIncome >= A.thresholds.emiToIncomeElevated) {
    f('HIGH_EMI_LOAD', 'WARNING', `EMIs take ${Math.round(cash.emiToIncome * 100)}% of your income. Avoid new loans until this comes down.`);
  }
  if (emergency.gap > 0) {
    f('EMERGENCY_GAP', 'INFO', `Your emergency fund is ${inr(emergency.gap)} below the ${inr(emergency.target)} target. The plan builds it first.`);
  }
  if (profile.taxRegime === 'UNKNOWN') {
    f('TAX_REGIME_UNKNOWN', 'INFO', 'You don\'t know your tax regime, so 80C tax benefits were not counted. Check your payslip or ITR.');
  }
  if (profile.family.children.some((c) => c.gender === 'F' && c.age < 10)) {
    f('SSY_ELIGIBLE', 'INFO', 'Your daughter qualifies for Sukanya Samriddhi Yojana (government-backed, tax-free). It will be used when child-future goals are added.');
  }
  return flags;
}

module.exports = { profileFlags };
