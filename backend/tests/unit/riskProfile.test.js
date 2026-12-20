'use strict';

const A = require('../../src/config/assumptions');
const { analyseCashflow, emergencyTarget } = require('../../src/services/financial/cashflow');
const { assessRisk, assessTolerance } = require('../../src/services/suitability/riskProfile');
const { makeProfile } = require('../fixtures/profiles');

function risk(profile) {
  const cash = analyseCashflow(profile, A);
  return assessRisk(profile, cash, emergencyTarget(profile, cash.essentialOutflow, A), A);
}

describe('risk tolerance', () => {
  test('HIGH preference confirmed by scenarios and experience stays HIGH', () => {
    const p = makeProfile({ risk: { preference: 'HIGH', scenarioAnswers: ['BUY_MORE', 'BUY_MORE'], experience: ['STOCKS'] } });
    expect(assessTolerance(p).level).toBe('HIGH');
  });
  test('scenario answers lower an overstated preference', () => {
    const p = makeProfile({ risk: { preference: 'HIGH', scenarioAnswers: ['SELL', 'SELL'], experience: ['STOCKS'] } });
    const t = assessTolerance(p);
    expect(t.level).toBe('LOW');
    expect(t.reasons[0]).toMatch(/suggest LOW/);
  });
  test('a split scenario answer rounds down', () => {
    const p = makeProfile({ risk: { preference: 'HIGH', scenarioAnswers: ['HOLD', 'BUY_MORE'], experience: ['STOCKS'] } });
    expect(assessTolerance(p).level).toBe('MODERATE');
  });
  test('scenarios never RAISE tolerance above stated preference', () => {
    const p = makeProfile({ risk: { preference: 'LOW', scenarioAnswers: ['BUY_MORE'], experience: ['STOCKS'] } });
    expect(assessTolerance(p).level).toBe('LOW');
  });
  test('no market experience caps tolerance at MODERATE', () => {
    const p = makeProfile({ risk: { preference: 'HIGH', scenarioAnswers: ['BUY_MORE'], experience: ['FD'] } });
    expect(assessTolerance(p).level).toBe('MODERATE');
  });
});

describe('risk capacity and effective risk', () => {
  const highTolerance = { preference: 'HIGH', scenarioAnswers: ['BUY_MORE'], experience: ['STOCKS'] };

  test('no constraints: capacity HIGH', () => {
    expect(risk(makeProfile({ risk: highTolerance })).capacity).toBe('HIGH');
  });

  test('HIGH preference with unstable income, big EMIs and no emergency fund → LOW effective', () => {
    const p = makeProfile({
      risk: highTolerance,
      incomeStability: 'VARIABLE',
      cashflow: { monthlyIncome: 100000, monthlyExpenses: 30000, monthlyEmis: 45000, otherCommitments: 0 },
      assets: { bankSavings: 0, emergencyFund: 0 },
    });
    const r = risk(p);
    expect(r.tolerance).toBe('HIGH');
    expect(r.capacity).toBe('LOW');
    expect(r.effective).toBe('LOW');
    expect(r.reasons.join(' ')).toMatch(/Your finances support LOW risk/);
  });

  test('multiple dependents on a single income reduce capacity; an earning spouse does not', () => {
    const single = risk(makeProfile({ risk: highTolerance, family: { maritalStatus: 'MARRIED', spouseEarning: false, dependents: 3 } }));
    const dual = risk(makeProfile({ risk: highTolerance, family: { maritalStatus: 'MARRIED', spouseEarning: true, dependents: 3 } }));
    expect(single.capacity).toBe('MODERATE');
    expect(dual.capacity).toBe('HIGH');
  });

  test('age 60+ reduces capacity', () => {
    expect(risk(makeProfile({ risk: highTolerance, age: 65 })).capacity).toBe('MODERATE');
  });

  test('capacity never goes below LOW', () => {
    const p = makeProfile({
      risk: highTolerance,
      age: 70,
      incomeStability: 'VARIABLE',
      family: { maritalStatus: 'MARRIED', spouseEarning: false, dependents: 3 },
      cashflow: { monthlyIncome: 50000, monthlyExpenses: 40000, monthlyEmis: 25000, otherCommitments: 0 },
      assets: { bankSavings: 0, emergencyFund: 0 },
    });
    expect(risk(p).capacity).toBe('LOW');
  });

  test('effective risk is the lower of tolerance and capacity', () => {
    const r = risk(makeProfile({ risk: { preference: 'LOW', scenarioAnswers: ['SELL'], experience: [] } }));
    expect(r.capacity).toBe('HIGH');
    expect(r.effective).toBe('LOW');
  });
});
