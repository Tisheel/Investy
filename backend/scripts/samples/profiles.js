'use strict';

/** Sample survey answers used by the demo script and integration tests. Fictional people. */

const base = {
  residency: 'RESIDENT',
  taxRegime: 'NEW',
  taxSlabPercent: 20,
  family: { maritalStatus: 'SINGLE', spouseEarning: null, dependents: 0, children: [], dependentParents: false },
  assets: { bankSavings: 0, emergencyFund: 0, investments: [], epfNpsBalance: 0 },
  loans: [],
  creditCardRevolving: false,
  protection: { healthInsurance: true, healthCover: 500000, termInsurance: false },
  upcomingExpenses: [],
  preferences: { lockInTolerance: 'UP_TO_5Y', governmentBackedOnly: false, avoidInterest: false, involvement: 'HANDS_OFF' },
};

module.exports = {
  /** Spec example "User A": ₹80k income, low commitments, good emergency fund. */
  userA: {
    profile: {
      ...base,
      age: 29,
      employmentType: 'PRIVATE_SALARIED',
      incomeStability: 'FIXED',
      cashflow: { monthlyIncome: 80000, otherIncome: 0, monthlyExpenses: 25000, monthlyEmis: 5000, otherCommitments: 0 },
      assets: { bankSavings: 300000, emergencyFund: 200000, investments: [{ category: 'MUTUAL_FUND', amount: 150000 }], epfNpsBalance: 250000 },
      risk: { preference: 'HIGH', scenarioAnswers: ['HOLD', 'BUY_MORE'], experience: ['MUTUAL_FUND', 'FD'] },
    },
    request: { horizonYears: 15 },
  },

  /** Spec example "User B": same income, heavy EMIs, 2 dependents, thin emergency fund. */
  userB: {
    profile: {
      ...base,
      age: 38,
      employmentType: 'PRIVATE_SALARIED',
      incomeStability: 'MOSTLY_STABLE',
      taxRegime: 'OLD',
      family: { maritalStatus: 'MARRIED', spouseEarning: false, dependents: 2, children: [{ age: 6, gender: 'F' }], dependentParents: false },
      cashflow: { monthlyIncome: 80000, otherIncome: 0, monthlyExpenses: 45000, monthlyEmis: 20000, otherCommitments: 0 },
      assets: { bankSavings: 20000, emergencyFund: 20000, investments: [], epfNpsBalance: 400000 },
      loans: [{ type: 'Home', outstanding: 2500000, emi: 20000, interestRate: 8.5, monthsRemaining: 180 }],
      protection: { healthInsurance: true, healthCover: 500000, termInsurance: true },
      risk: { preference: 'HIGH', scenarioAnswers: ['SELL', 'HOLD'], experience: ['FD'] },
      preferences: { lockInTolerance: 'UP_TO_15Y', governmentBackedOnly: false, avoidInterest: false, involvement: 'HANDS_OFF' },
    },
    request: { horizonYears: 15 },
  },

  /** Retiree: SCSS eligible, government-backed only, lump sum to invest. */
  retiree: {
    profile: {
      ...base,
      age: 62,
      employmentType: 'RETIRED',
      incomeStability: 'FIXED',
      taxSlabPercent: 5,
      family: { maritalStatus: 'MARRIED', spouseEarning: false, dependents: 1, children: [], dependentParents: false },
      cashflow: { monthlyIncome: 45000, otherIncome: 0, monthlyExpenses: 30000, monthlyEmis: 0, otherCommitments: 0 },
      assets: { bankSavings: 2500000, emergencyFund: 400000, investments: [{ category: 'FD', amount: 1000000 }], epfNpsBalance: 0 },
      protection: { healthInsurance: true, healthCover: 1000000, termInsurance: false },
      risk: { preference: 'LOW', scenarioAnswers: ['SELL'], experience: ['FD'] },
      preferences: { lockInTolerance: 'UP_TO_5Y', governmentBackedOnly: true, avoidInterest: false, involvement: 'HANDS_OFF' },
    },
    request: { horizonYears: 5, lumpSumAmount: 1500000 },
  },
};
