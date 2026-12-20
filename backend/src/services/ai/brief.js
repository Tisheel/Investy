'use strict';

const { inr } = require('../../utils/money');

/**
 * The user message for the advisor: the person's situation, the engine's analysis and the
 * decision space (eligible instruments, allowed mixes, baseline). No names or contact details
 * exist in the profile, and none are added.
 */
function buildBrief(profile, request, plan, decisionSpace) {
  const s = plan.summary;
  const pct = (r) => (r === null || r === undefined ? null : Math.round(r * 1000) / 10);
  const money = (n) => (n === null || n === undefined ? null : inr(n));
  const brief = {
    person: {
      age: profile.age,
      employment: profile.employmentType,
      incomeStability: profile.incomeStability,
      taxRegime: profile.taxRegime,
      taxSlabPercent: profile.taxSlabPercent,
      family: profile.family,
      monthly: {
        takeHome: money(profile.cashflow.monthlyIncome),
        otherIncome: money(profile.cashflow.otherIncome),
        expenses: money(profile.cashflow.monthlyExpenses),
        emis: money(profile.cashflow.monthlyEmis),
        otherCommitments: money(profile.cashflow.otherCommitments),
      },
      savings: {
        bank: money(profile.assets.bankSavings),
        emergencyFund: money(profile.assets.emergencyFund),
        existingInvestments: profile.assets.investments.map((i) => ({ category: i.category, amount: money(i.amount) })),
        epfNps: money(profile.assets.epfNpsBalance),
      },
      loans: profile.loans.map((l) => ({ type: l.type, outstanding: money(l.outstanding), emi: money(l.emi), interestRatePercent: l.interestRate, monthsRemaining: l.monthsRemaining })),
      insurance: profile.protection,
      upcomingExpenses: profile.upcomingExpenses.map((u) => ({ purpose: u.purpose, amount: money(u.amount), monthsFromNow: u.monthsFromNow })),
      risk: profile.risk,
      preferences: profile.preferences,
    },
    request: {
      horizonYears: request.horizonYears,
      monthlyAmountWanted: money(request.monthlyAmount),
      oneTimeAmountWanted: money(request.lumpSumAmount),
    },
    engineAnalysis: {
      monthlySurplus: money(s.monthlySurplus),
      cashCushionKeptAside: money(s.cashBuffer),
      monthlyInvestableCapacity: money(s.monthlyCapacity),
      savingsRatePercent: pct(s.savingsRate),
      emiToIncomePercent: pct(s.emiToIncome),
      emergencyFund: { target: money(s.emergencyFund.target), current: money(s.emergencyFund.current), gap: money(s.emergencyFund.gap), months: s.emergencyFund.months, why: s.emergencyFund.reasons },
      risk: plan.riskProfile,
      warnings: plan.flags.map((f) => ({ severity: f.severity, message: f.message })),
    },
    buckets: decisionSpace.map((b) => ({
      bucketId: b.bucketId,
      type: b.type,
      label: b.label,
      monthly: money(b.monthly),
      lumpSum: money(b.lumpSum),
      horizonMonths: b.horizonMonths,
      contributionTypesUsed: ['monthly', 'lumpSum'].filter((t) => b[t] > 0),
      allowedMix: b.mixBounds,
      baseline: {
        mix: b.baselineMix,
        picks: b.baselinePicks.map((p) => ({ instrumentId: p.instrumentId, assetClass: p.assetClass })),
      },
      eligibleInstruments: b.eligible.map((e) => ({ ...e, limits: { maxPerYear: money(e.limits.maxPerYear), maxTotal: money(e.limits.maxTotal) } })),
    })),
  };
  return brief;
}

function briefMessage(brief) {
  return `Here is the brief for one person. Decide their roadmap.\n\n<brief>\n${JSON.stringify(brief, null, 1)}\n</brief>`;
}

module.exports = { buildBrief, briefMessage };
