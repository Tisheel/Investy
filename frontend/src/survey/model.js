/**
 * Survey answers (form-friendly: numbers are kept as strings while typing) and their
 * conversion to the engine's { profile, request }. Field list follows
 * docs/user-survey-requirements.md and backend/src/validators/profileSchema.js.
 * The engine re-validates everything; these checks only give faster, friendlier feedback.
 */

export const INVESTMENT_CATEGORIES = [
  ['FD', 'Fixed deposits'],
  ['MUTUAL_FUND', 'Mutual funds'],
  ['PPF', 'PPF'],
  ['EPF', 'EPF'],
  ['NPS', 'NPS'],
  ['GOLD', 'Gold'],
  ['STOCKS', 'Stocks'],
  ['OTHER', 'Other'],
];

export const EXPERIENCE_OPTIONS = [...INVESTMENT_CATEGORIES.slice(0, 7), ['BONDS', 'Bonds'], ['OTHER', 'Other']];

export const SCENARIOS = [
  {
    key: 'scenario1',
    question: 'You invested ₹1,00,000. A month later it is worth ₹80,000. What would you do?',
    options: [
      ['SELL', 'Sell, to stop losing more'],
      ['HOLD', 'Wait for it to recover'],
      ['BUY_MORE', 'Invest more while prices are low'],
    ],
  },
  {
    key: 'scenario2',
    question: 'Markets have been falling for a year and your investments are 15% below what you put in. What would you do?',
    options: [
      ['SELL', 'Move my money somewhere safe'],
      ['HOLD', 'Stay invested and keep going'],
      ['BUY_MORE', 'Increase my monthly investment'],
    ],
  },
];

export function emptyAnswers() {
  return {
    // 1. About you
    age: '',
    residency: 'RESIDENT',
    employmentType: '',
    incomeStability: '',
    taxRegime: '',
    taxSlabPercent: null,
    // 2. Family
    maritalStatus: '',
    spouseEarning: null,
    dependents: '0',
    children: [],
    dependentParents: false,
    // 3. Monthly money
    monthlyIncome: '',
    otherIncome: '',
    monthlyExpenses: '',
    monthlyEmis: '',
    otherCommitments: '',
    // 4. Savings
    bankSavings: '',
    emergencyFund: '',
    investments: Object.fromEntries(INVESTMENT_CATEGORIES.map(([k]) => [k, ''])),
    epfNpsBalance: '',
    // 5. Debts and protection
    creditCardRevolving: null,
    loans: [],
    healthInsurance: null,
    healthCover: '',
    termInsurance: null,
    // 6. Upcoming
    hasUpcoming: null,
    upcomingExpenses: [],
    // 7. Risk
    riskPreference: '',
    scenario1: '',
    scenario2: '',
    experience: [],
    // 8. Preferences and plan
    lockInTolerance: '',
    governmentBackedOnly: false,
    avoidInterest: false,
    involvement: null,
    horizonYears: '10',
    monthlyAmount: '',
    lumpSumAmount: '',
  };
}

/** Rupee strings may contain commas or spaces ("1,20,000"). */
export const toNum = (v) => {
  if (v === null || v === undefined) return NaN;
  const s = String(v).replace(/[,\s₹]/g, '');
  return s === '' ? NaN : Number(s);
};
const orZero = (v) => (Number.isFinite(toNum(v)) ? toNum(v) : 0);
const isBlank = (v) => v === '' || v === null || v === undefined;
export const needsTermQuestion = (a) => orZero(a.dependents) > 0 || a.children.length > 0;

/** Engine payload. Call only after validateStep passes for every step. */
export function toPayload(a) {
  const married = a.maritalStatus === 'MARRIED';
  const profile = {
    age: toNum(a.age),
    residency: a.residency,
    employmentType: a.employmentType,
    incomeStability: a.incomeStability,
    taxRegime: a.taxRegime,
    taxSlabPercent: a.taxSlabPercent,
    family: {
      maritalStatus: a.maritalStatus,
      spouseEarning: married ? a.spouseEarning : null,
      dependents: Math.max(orZero(a.dependents), a.children.length),
      children: a.children.map((c) => ({ age: toNum(c.age), gender: c.gender })),
      dependentParents: a.dependentParents,
    },
    cashflow: {
      monthlyIncome: toNum(a.monthlyIncome),
      otherIncome: orZero(a.otherIncome),
      monthlyExpenses: toNum(a.monthlyExpenses),
      monthlyEmis: orZero(a.monthlyEmis),
      otherCommitments: orZero(a.otherCommitments),
    },
    assets: {
      bankSavings: toNum(a.bankSavings),
      emergencyFund: orZero(a.emergencyFund),
      investments: INVESTMENT_CATEGORIES.filter(([k]) => orZero(a.investments[k]) > 0).map(([k]) => ({ category: k, amount: orZero(a.investments[k]) })),
      epfNpsBalance: orZero(a.epfNpsBalance),
    },
    loans: a.loans.map((l) => ({
      type: l.type.trim() || 'Loan',
      outstanding: orZero(l.outstanding),
      emi: orZero(l.emi),
      interestRate: Number.isFinite(toNum(l.interestRate)) ? toNum(l.interestRate) : null,
      monthsRemaining: Number.isFinite(toNum(l.monthsRemaining)) ? Math.round(toNum(l.monthsRemaining)) : null,
    })),
    creditCardRevolving: a.creditCardRevolving,
    protection: {
      healthInsurance: a.healthInsurance,
      healthCover: a.healthInsurance && Number.isFinite(toNum(a.healthCover)) ? toNum(a.healthCover) : null,
      termInsurance: needsTermQuestion(a) ? a.termInsurance : false,
    },
    upcomingExpenses: a.hasUpcoming
      ? a.upcomingExpenses.map((u) => ({ purpose: u.purpose.trim(), amount: toNum(u.amount), monthsFromNow: Math.round(toNum(u.months)) }))
      : [],
    risk: {
      preference: a.riskPreference,
      scenarioAnswers: [a.scenario1, a.scenario2],
      experience: a.experience,
    },
    preferences: {
      lockInTolerance: a.lockInTolerance,
      governmentBackedOnly: a.governmentBackedOnly,
      avoidInterest: a.avoidInterest,
      involvement: a.involvement,
    },
  };
  const request = {
    horizonYears: Math.round(toNum(a.horizonYears)),
    monthlyAmount: Number.isFinite(toNum(a.monthlyAmount)) && toNum(a.monthlyAmount) > 0 ? toNum(a.monthlyAmount) : null,
    lumpSumAmount: orZero(a.lumpSumAmount),
  };
  return { profile, request };
}

/** The reverse, for "try an example" and for editing answers from a sample. */
export function fromPayload({ profile: p, request: r }) {
  const a = emptyAnswers();
  const s = (n) => (n === null || n === undefined ? '' : String(n));
  Object.assign(a, {
    age: s(p.age),
    residency: p.residency,
    employmentType: p.employmentType,
    incomeStability: p.incomeStability,
    taxRegime: p.taxRegime,
    taxSlabPercent: p.taxSlabPercent,
    maritalStatus: p.family.maritalStatus,
    spouseEarning: p.family.spouseEarning ?? null,
    dependents: s(p.family.dependents),
    children: (p.family.children || []).map((c) => ({ age: s(c.age), gender: c.gender })),
    dependentParents: !!p.family.dependentParents,
    monthlyIncome: s(p.cashflow.monthlyIncome),
    otherIncome: p.cashflow.otherIncome ? s(p.cashflow.otherIncome) : '',
    monthlyExpenses: s(p.cashflow.monthlyExpenses),
    monthlyEmis: s(p.cashflow.monthlyEmis),
    otherCommitments: s(p.cashflow.otherCommitments),
    bankSavings: s(p.assets.bankSavings),
    emergencyFund: s(p.assets.emergencyFund),
    epfNpsBalance: p.assets.epfNpsBalance ? s(p.assets.epfNpsBalance) : '',
    creditCardRevolving: p.creditCardRevolving,
    loans: (p.loans || []).map((l) => ({ type: l.type, outstanding: s(l.outstanding), emi: s(l.emi), interestRate: s(l.interestRate), monthsRemaining: s(l.monthsRemaining) })),
    healthInsurance: p.protection.healthInsurance,
    healthCover: s(p.protection.healthCover),
    termInsurance: p.protection.termInsurance,
    hasUpcoming: (p.upcomingExpenses || []).length > 0,
    upcomingExpenses: (p.upcomingExpenses || []).map((u) => ({ purpose: u.purpose, amount: s(u.amount), months: s(u.monthsFromNow) })),
    riskPreference: p.risk.preference,
    scenario1: p.risk.scenarioAnswers[0] || '',
    scenario2: p.risk.scenarioAnswers[1] || p.risk.scenarioAnswers[0] || '',
    experience: p.risk.experience || [],
    lockInTolerance: p.preferences.lockInTolerance,
    governmentBackedOnly: !!p.preferences.governmentBackedOnly,
    avoidInterest: !!p.preferences.avoidInterest,
    involvement: p.preferences.involvement ?? null,
    horizonYears: s(r.horizonYears),
    monthlyAmount: r.monthlyAmount ? s(r.monthlyAmount) : '',
    lumpSumAmount: r.lumpSumAmount ? s(r.lumpSumAmount) : '',
  });
  for (const inv of p.assets.investments || []) a.investments[inv.category] = s(inv.amount);
  return a;
}

/* ---------- Validation ---------- */

function money(errors, key, v, { required = false, positive = false, label = 'an amount' } = {}) {
  if (isBlank(v)) {
    if (required) errors[key] = `Enter ${label} (0 if none).`;
    return;
  }
  const n = toNum(v);
  if (!Number.isFinite(n) || n < 0) errors[key] = 'Enter an amount in rupees, like 25000.';
  else if (positive && n <= 0) errors[key] = 'This needs to be more than 0.';
  else if (n > 1e10) errors[key] = 'That looks too large. Check the number of zeros.';
}

function int(errors, key, v, min, max, message) {
  const n = toNum(v);
  if (isBlank(v) || !Number.isInteger(n) || n < min || n > max) errors[key] = message;
}

function choice(errors, key, v, message) {
  if (v === '' || v === null || v === undefined) errors[key] = message;
}

/** Returns { fieldKey: message } for one step; empty means the step is complete. */
export function validateStep(step, a) {
  const e = {};
  switch (step) {
    case 0:
      int(e, 'age', a.age, 18, 100, 'Enter your age in years (18 to 100).');
      choice(e, 'employmentType', a.employmentType, 'Choose what you do for a living.');
      choice(e, 'incomeStability', a.incomeStability, 'Choose how steady your income is.');
      choice(e, 'taxRegime', a.taxRegime, 'Choose your tax regime, or "Not sure".');
      choice(e, 'taxSlabPercent', a.taxSlabPercent, 'Choose your tax rate (your best guess is fine).');
      break;
    case 1:
      choice(e, 'maritalStatus', a.maritalStatus, 'Choose one.');
      if (a.maritalStatus === 'MARRIED') choice(e, 'spouseEarning', a.spouseEarning, 'Does your spouse earn?');
      int(e, 'dependents', a.dependents, 0, 20, 'Enter a number from 0 to 20.');
      a.children.forEach((c, i) => {
        int(e, `children.${i}.age`, c.age, 0, 40, 'Age from 0 to 40.');
        choice(e, `children.${i}.gender`, c.gender, 'Choose one.');
      });
      break;
    case 2:
      money(e, 'monthlyIncome', a.monthlyIncome, { required: true, positive: true, label: 'your monthly take-home pay' });
      money(e, 'otherIncome', a.otherIncome);
      money(e, 'monthlyExpenses', a.monthlyExpenses, { required: true, label: 'your monthly expenses' });
      money(e, 'monthlyEmis', a.monthlyEmis);
      money(e, 'otherCommitments', a.otherCommitments);
      break;
    case 3:
      money(e, 'bankSavings', a.bankSavings, { required: true, label: 'your bank savings' });
      money(e, 'emergencyFund', a.emergencyFund);
      if (!e.bankSavings && !e.emergencyFund && orZero(a.emergencyFund) > orZero(a.bankSavings)) {
        e.emergencyFund = 'Your emergency fund is part of your bank savings, so it can\'t be more than that.';
      }
      for (const [k] of INVESTMENT_CATEGORIES) money(e, `investments.${k}`, a.investments[k]);
      money(e, 'epfNpsBalance', a.epfNpsBalance);
      break;
    case 4:
      choice(e, 'creditCardRevolving', a.creditCardRevolving, 'Choose yes or no.');
      choice(e, 'healthInsurance', a.healthInsurance, 'Choose yes or no.');
      if (a.healthInsurance) money(e, 'healthCover', a.healthCover);
      if (needsTermQuestion(a)) choice(e, 'termInsurance', a.termInsurance, 'Choose yes or no.');
      a.loans.forEach((l, i) => {
        money(e, `loans.${i}.outstanding`, l.outstanding, { required: true, label: 'the amount left to repay' });
        money(e, `loans.${i}.emi`, l.emi, { required: true, label: 'the EMI' });
        if (!isBlank(l.interestRate)) {
          const r = toNum(l.interestRate);
          if (!Number.isFinite(r) || r < 0 || r > 100) e[`loans.${i}.interestRate`] = 'A yearly rate like 9.5.';
        }
        if (!isBlank(l.monthsRemaining)) int(e, `loans.${i}.monthsRemaining`, l.monthsRemaining, 0, 600, 'Whole months, like 48.');
      });
      break;
    case 5:
      choice(e, 'hasUpcoming', a.hasUpcoming, 'Choose yes or no.');
      if (a.hasUpcoming) {
        if (a.upcomingExpenses.length === 0) e.hasUpcoming = 'Add the expense, or choose "No".';
        a.upcomingExpenses.forEach((u, i) => {
          if (!u.purpose.trim()) e[`upcoming.${i}.purpose`] = 'What is it for?';
          money(e, `upcoming.${i}.amount`, u.amount, { required: true, positive: true, label: 'roughly how much' });
          int(e, `upcoming.${i}.months`, u.months, 1, 36, 'In 1 to 36 months.');
        });
      }
      break;
    case 6:
      choice(e, 'riskPreference', a.riskPreference, 'Choose one.');
      for (const s of SCENARIOS) choice(e, s.key, a[s.key], 'Choose what you would most likely do.');
      break;
    case 7:
      choice(e, 'lockInTolerance', a.lockInTolerance, 'Choose how long you could leave money untouched.');
      int(e, 'horizonYears', a.horizonYears, 1, 50, 'Enter 1 to 50 years.');
      money(e, 'monthlyAmount', a.monthlyAmount);
      money(e, 'lumpSumAmount', a.lumpSumAmount);
      break;
    default:
      break;
  }
  return e;
}

/** Which step a server-side field path belongs to, e.g. "profile.cashflow.monthlyIncome" → 2. */
export function stepForField(path) {
  const p = path.replace(/^profile\./, '');
  if (/^family/.test(p)) return 1;
  if (/^cashflow/.test(p)) return 2;
  if (/^assets/.test(p)) return 3;
  if (/^(loans|creditCardRevolving|protection)/.test(p)) return 4;
  if (/^upcomingExpenses/.test(p)) return 5;
  if (/^risk/.test(p)) return 6;
  if (/^(preferences|request)/.test(path.replace(/^profile\./, '')) || path.startsWith('request')) return 7;
  return 0;
}
