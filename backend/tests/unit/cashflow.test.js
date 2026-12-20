'use strict';

const A = require('../../src/config/assumptions');
const { analyseCashflow, emergencyTarget } = require('../../src/services/financial/cashflow');
const { makeProfile } = require('../fixtures/profiles');

describe('analyseCashflow', () => {
  test('spec User A vs User B: same income, very different capacity', () => {
    const a = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 80000, monthlyExpenses: 25000, monthlyEmis: 5000, otherCommitments: 0 } }), A);
    const b = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 80000, monthlyExpenses: 45000, monthlyEmis: 20000, otherCommitments: 0 } }), A);
    expect(a.monthlySurplus).toBe(50000);
    expect(a.cashBuffer).toBe(5000);
    expect(a.monthlyCapacity).toBe(45000);
    expect(b.monthlySurplus).toBe(15000);
    expect(b.monthlyCapacity).toBe(13500);
    expect(b.emiToIncome).toBeCloseTo(0.25, 10);
  });

  test('other income counts towards surplus', () => {
    const c = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 50000, otherIncome: 10000, monthlyExpenses: 30000, monthlyEmis: 0, otherCommitments: 0 } }), A);
    expect(c.monthlyIncome).toBe(60000);
    expect(c.monthlySurplus).toBe(30000);
  });

  test('zero surplus gives zero capacity', () => {
    const c = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 50000, monthlyExpenses: 40000, monthlyEmis: 10000, otherCommitments: 0 } }), A);
    expect(c.monthlySurplus).toBe(0);
    expect(c.monthlyCapacity).toBe(0);
    expect(c.cashBuffer).toBe(0);
  });

  test('negative surplus never gives negative capacity', () => {
    const c = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 30000, monthlyExpenses: 25000, monthlyEmis: 15000, otherCommitments: 0 } }), A);
    expect(c.monthlySurplus).toBe(-10000);
    expect(c.monthlyCapacity).toBe(0);
  });

  test('zero income does not divide by zero', () => {
    const c = analyseCashflow(makeProfile({ cashflow: { monthlyIncome: 0, monthlyExpenses: 10000, monthlyEmis: 0, otherCommitments: 0 } }), A);
    expect(c.emiToIncome).toBeNull();
    expect(c.savingsRate).toBeNull();
  });
});

describe('emergencyTarget', () => {
  const outflow = 50000;
  test('stable income, no dependents: 6 months', () => {
    const e = emergencyTarget(makeProfile({ assets: { emergencyFund: 100000 } }), outflow, A);
    expect(e.months).toBe(6);
    expect(e.target).toBe(300000);
    expect(e.gap).toBe(200000);
    expect(e.coverageMonths).toBe(2);
  });
  test('variable income: 9 months', () => {
    expect(emergencyTarget(makeProfile({ incomeStability: 'VARIABLE' }), outflow, A).months).toBe(9);
  });
  test('dependents add 2 months', () => {
    expect(emergencyTarget(makeProfile({ family: { dependents: 2 } }), outflow, A).months).toBe(8);
  });
  test('retired with dependents is capped at 12', () => {
    const e = emergencyTarget(makeProfile({ employmentType: 'RETIRED', family: { dependents: 1 } }), outflow, A);
    expect(e.months).toBe(12);
    expect(e.reasons.join(' ')).toMatch(/Capped/);
  });
  test('fund above target: no gap', () => {
    expect(emergencyTarget(makeProfile({ assets: { emergencyFund: 900000 } }), outflow, A).gap).toBe(0);
  });
});
