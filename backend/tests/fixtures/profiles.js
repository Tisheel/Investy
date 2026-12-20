'use strict';

/** Build a valid profile with overrides (shallow per top-level section). */
function makeProfile(overrides = {}) {
  const base = {
    age: 30,
    residency: 'RESIDENT',
    employmentType: 'PRIVATE_SALARIED',
    incomeStability: 'FIXED',
    taxRegime: 'NEW',
    taxSlabPercent: 20,
    family: { maritalStatus: 'SINGLE', spouseEarning: null, dependents: 0, children: [], dependentParents: false },
    cashflow: { monthlyIncome: 100000, otherIncome: 0, monthlyExpenses: 40000, monthlyEmis: 0, otherCommitments: 10000 },
    assets: { bankSavings: 300000, emergencyFund: 300000, investments: [], epfNpsBalance: 0 },
    loans: [],
    creditCardRevolving: false,
    protection: { healthInsurance: true, healthCover: 500000, termInsurance: true },
    upcomingExpenses: [],
    risk: { preference: 'MODERATE', scenarioAnswers: ['HOLD', 'HOLD'], experience: ['MUTUAL_FUND'] },
    preferences: { lockInTolerance: 'UP_TO_5Y', governmentBackedOnly: false, avoidInterest: false, involvement: 'HANDS_OFF' },
  };
  const out = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) ? { ...base[k], ...v } : v;
  }
  return out;
}

module.exports = { makeProfile };
