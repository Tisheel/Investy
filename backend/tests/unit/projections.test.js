'use strict';

const P = require('../../src/services/financial/projections');

// Expected values below were calculated independently (by hand / spreadsheet):
//   1.01^12 = 1.12682503013197
describe('financial formulas', () => {
  test('lump sum: FV = PV × (1 + r)^n', () => {
    expect(P.futureValueLumpSum(100000, 0.01, 12)).toBeCloseTo(112682.503013, 4);
    expect(P.futureValueLumpSum(100000, 0, 120)).toBe(100000);
  });

  test('monthly contributions: FV = P × ((1 + r)^n − 1) / r', () => {
    expect(P.futureValueMonthly(1000, 0.01, 12)).toBeCloseTo(12682.503013, 4);
    // 10,000/month, 10 years at 1%/month: 10000 × (1.01^120 − 1)/0.01 = 2,300,386.89
    expect(P.futureValueMonthly(10000, 0.01, 120)).toBeCloseTo(2300386.89, 1);
  });

  test('zero return is handled without dividing by zero', () => {
    expect(P.futureValueMonthly(5000, 0, 24)).toBe(120000);
    expect(P.requiredMonthlyContribution(120000, 0, 24)).toBe(5000);
  });

  test('zero contribution or zero months gives zero', () => {
    expect(P.futureValueMonthly(0, 0.01, 120)).toBe(0);
    expect(P.futureValueMonthly(5000, 0.01, 0)).toBe(0);
  });

  test('required contribution is the inverse of FV of monthly contributions', () => {
    expect(P.requiredMonthlyContribution(12682.503013, 0.01, 12)).toBeCloseTo(1000, 4);
    expect(() => P.requiredMonthlyContribution(1000, 0.01, 0)).toThrow(RangeError);
  });

  test('annual → monthly rate compounds back to the annual rate', () => {
    const m = P.annualToMonthlyRate(0.12682503013197);
    expect(m).toBeCloseTo(0.01, 10);
    expect(Math.pow(1 + P.annualToMonthlyRate(0.1), 12) - 1).toBeCloseTo(0.1, 12);
    expect(P.annualToMonthlyRate(0)).toBe(0);
  });

  test('inflation adjustment', () => {
    expect(P.inflationAdjust(106000, 0.06, 12)).toBeCloseTo(100000, 6);
    expect(P.inflationAdjust(112360, 0.06, 24)).toBeCloseTo(100000, 6);
  });
});

describe('projectAllocations', () => {
  test('sums allocations per scenario and reports invested amount', () => {
    const annual = 0.12682503013197; // exactly 1%/month
    const res = P.projectAllocations(
      [
        { monthly: 1000, lumpSum: 0, annualReturn: { low: 0, base: annual, high: annual } },
        { monthly: 0, lumpSum: 100000, annualReturn: { low: 0, base: annual, high: annual } },
      ],
      12,
      0.06
    );
    expect(res.totalInvested).toBe(112000);
    expect(res.scenarios.low.projectedValue).toBe(112000);
    expect(res.scenarios.base.projectedValue).toBe(Math.round(12682.503013 + 112682.503013));
    expect(res.scenarios.base.inTodaysRupees).toBe(Math.round((12682.503013 + 112682.503013) / 1.06));
  });
});
