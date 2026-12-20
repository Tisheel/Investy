'use strict';

const { recommend } = require('../../src/services/recommendation/engine');
const { ValidationError } = require('../../src/validators/profileSchema');
const { fixtureMarketData } = require('../fixtures/marketData');
const { makeProfile } = require('../fixtures/profiles');

const NOW = new Date('2026-12-20T00:00:00Z');
const md = fixtureMarketData();
const run = (profile, request = { horizonYears: 15 }, deps = {}) => recommend(profile, request, { marketData: md, now: NOW, ...deps });
const bucketOf = (plan, type) => plan.buckets.find((b) => b.type === type);
const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);

/** Invariants every READY plan must satisfy. */
function expectConsistent(plan) {
  for (const b of plan.buckets) {
    const unM = sum(b.unallocated.filter((u) => u.fundingType === 'monthly'), 'amount');
    const unL = sum(b.unallocated.filter((u) => u.fundingType === 'lumpSum'), 'amount');
    expect(sum(b.allocations, 'monthly') + unM).toBe(b.monthly);
    expect(sum(b.allocations, 'lumpSum') + unL).toBe(b.lumpSum);
    const mp = sum(b.allocations, 'monthlyPercent');
    const lp = sum(b.allocations, 'lumpSumPercent');
    if (sum(b.allocations, 'monthly') > 0) expect(mp).toBeCloseTo(100, 6);
    if (sum(b.allocations, 'lumpSum') > 0) expect(lp).toBeCloseTo(100, 6);
    for (const a of b.allocations) {
      expect(a.whySuitable.length).toBeGreaterThan(0);
      expect(a.risks.length).toBeGreaterThan(0);
      expect(a.description).toEqual(expect.any(String));
    }
  }
  for (const e of plan.exclusions || []) expect(e.description).toEqual(expect.any(String));
  expect(plan.totals.monthly + plan.totals.unallocatedMonthly).toBeLessThanOrEqual(plan.summary.monthlyCapacity);
  expect(plan.totals.monthly + plan.totals.unallocatedMonthly).toBe(plan.summary.investableMonthly);
}

describe('input validation', () => {
  test('missing required fields are reported with paths', () => {
    const p = makeProfile();
    delete p.age;
    delete p.cashflow.monthlyIncome;
    try {
      run(p);
      throw new Error('expected ValidationError');
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      const fields = e.details.map((d) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['profile.age', 'profile.cashflow.monthlyIncome']));
    }
  });

  test('wrong types and invalid values are rejected (no silent coercion)', () => {
    expect(() => run(makeProfile({ age: '30' }))).toThrow(ValidationError);
    expect(() => run(makeProfile({ cashflow: { monthlyIncome: -5 } }))).toThrow(ValidationError);
    expect(() => run(makeProfile({ risk: { preference: 'YOLO' } }))).toThrow(ValidationError);
    expect(() => run(makeProfile({ age: 12 }))).toThrow(ValidationError);
  });

  test('request is validated too', () => {
    expect(() => run(makeProfile(), {})).toThrow(ValidationError);
    expect(() => run(makeProfile(), { horizonYears: 0 })).toThrow(ValidationError);
  });

  test('market data is required', () => {
    expect(() => recommend(makeProfile(), { horizonYears: 10 }, {})).toThrow(/marketData/);
  });
});

describe('gatekeeping statuses', () => {
  test('NRIs get a clear unsupported message', () => {
    const plan = run(makeProfile({ residency: 'NRI' }));
    expect(plan.status).toBe('UNSUPPORTED_RESIDENCY');
    expect(plan.buckets).toEqual([]);
  });

  test('revolving credit card debt: clear it first, no investments', () => {
    const plan = run(makeProfile({ creditCardRevolving: true }));
    expect(plan.status).toBe('DEBT_FIRST');
    expect(plan.buckets).toEqual([]);
    expect(plan.flags.map((f) => f.code)).toContain('CREDIT_CARD_DEBT');
    expect(plan.nextStep).toMatch(/credit card/);
  });

  test('zero surplus and no savings: NO_CAPACITY with explanation', () => {
    const plan = run(makeProfile({ cashflow: { monthlyIncome: 50000, monthlyExpenses: 50000, monthlyEmis: 0, otherCommitments: 0 }, assets: { bankSavings: 0, emergencyFund: 0 } }));
    expect(plan.status).toBe('NO_CAPACITY');
    expect(plan.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['NO_SURPLUS', 'EMERGENCY_UNFUNDED', 'NOTHING_TO_INVEST']));
  });
});

describe('spec example: same income, different situations', () => {
  const userA = makeProfile({
    cashflow: { monthlyIncome: 80000, monthlyExpenses: 25000, monthlyEmis: 5000, otherCommitments: 0 },
    assets: { bankSavings: 200000, emergencyFund: 200000 },
    risk: { preference: 'HIGH', scenarioAnswers: ['BUY_MORE'], experience: ['MUTUAL_FUND'] },
  });
  const userB = makeProfile({
    family: { maritalStatus: 'MARRIED', spouseEarning: false, dependents: 2 },
    cashflow: { monthlyIncome: 80000, monthlyExpenses: 45000, monthlyEmis: 20000, otherCommitments: 0 },
    assets: { bankSavings: 20000, emergencyFund: 20000 },
    risk: { preference: 'HIGH', scenarioAnswers: ['BUY_MORE'], experience: ['MUTUAL_FUND'] },
  });

  test('User A invests more, all of it long-term, at higher risk', () => {
    const a = run(userA);
    const b = run(userB);
    expectConsistent(a);
    expectConsistent(b);
    expect(a.summary.monthlyCapacity).toBe(45000);
    expect(b.summary.monthlyCapacity).toBe(13500);
    expect(a.riskProfile.effective).toBe('HIGH');
    expect(b.riskProfile.effective).toBe('LOW');
    expect(bucketOf(a, 'EMERGENCY')).toBeUndefined();
    expect(bucketOf(b, 'EMERGENCY').monthly).toBe(6750); // half of capacity until the fund is built
    expect(bucketOf(a, 'LONG_TERM_GROWTH').assetMix.EQUITY).toBeGreaterThan(bucketOf(b, 'LONG_TERM_GROWTH').assetMix.EQUITY);
  });

  test('a LOW effective profile gets no mid/small cap or active equity', () => {
    const ids = bucketOf(run(userB), 'LONG_TERM_GROWTH').allocations.map((x) => x.instrumentId);
    expect(ids).not.toEqual(expect.arrayContaining(['mid_cap_fund']));
    expect(ids).not.toContain('small_cap_fund');
    expect(ids).not.toContain('flexi_cap_fund');
    expect(ids).toContain('nifty50_index_fund');
  });
});

describe('buckets and funding order', () => {
  test('emergency gap uses idle savings first, then monthly money', () => {
    const plan = run(makeProfile({ assets: { bankSavings: 150000, emergencyFund: 100000 } })); // target 300k, gap 200k, idle 50k
    const e = bucketOf(plan, 'EMERGENCY');
    expect(e.lumpSum).toBe(50000);
    expect(e.monthly).toBe(22500); // 50% of 45,000 capacity
    expect(e.durationMonths).toBe(Math.ceil(150000 / 22500));
    expect(e.allocations.every((a) => ['liquid_fund', 'bank_fd'].includes(a.instrumentId))).toBe(true);
    expect(bucketOf(plan, 'LONG_TERM_GROWTH').monthly).toBe(22500);
    expectConsistent(plan);
  });

  test('multiple near-term expenses: earliest funded first, shortfall flagged, never above capacity', () => {
    const plan = run(
      makeProfile({
        upcomingExpenses: [
          { purpose: 'Wedding', amount: 900000, monthsFromNow: 12 },
          { purpose: 'Laptop', amount: 60000, monthsFromNow: 6 },
        ],
      })
    );
    const near = plan.buckets.filter((b) => b.type === 'NEAR_TERM');
    expect(near.map((b) => b.label)).toEqual(['Upcoming: Laptop', 'Upcoming: Wedding']);
    expect(near[0].monthly).toBe(10000);
    expect(near[1].monthly).toBe(35000); // all that's left of 45,000
    expect(near[1].shortfall).toBe(900000 - 35000 * 12);
    expect(plan.flags.map((f) => f.code)).toContain('NEAR_TERM_SHORTFALL');
    expect(bucketOf(plan, 'LONG_TERM_GROWTH')).toBeUndefined();
    for (const b of near) for (const a of b.allocations) expect(a.assetClass).toBe('DEBT');
    expectConsistent(plan);
  });

  test('expenses beyond 3 years are flagged, not bucketed', () => {
    const plan = run(makeProfile({ upcomingExpenses: [{ purpose: 'Car', amount: 800000, monthsFromNow: 48 }] }));
    expect(plan.buckets.filter((b) => b.type === 'NEAR_TERM')).toHaveLength(0);
    expect(plan.flags.map((f) => f.code)).toContain('LONG_DATED_EXPENSE');
  });

  test('requested monthly amount above capacity is capped with a warning', () => {
    const plan = run(makeProfile(), { horizonYears: 10, monthlyAmount: 999999 });
    expect(plan.summary.investableMonthly).toBe(45000);
    expect(plan.flags.map((f) => f.code)).toContain('REQUESTED_ABOVE_CAPACITY');
  });

  test('requested monthly amount below capacity is respected', () => {
    const plan = run(makeProfile(), { horizonYears: 10, monthlyAmount: 10000 });
    expect(plan.totals.monthly).toBe(10000);
    expectConsistent(plan);
  });

  test('lump sum is limited to genuinely free savings', () => {
    const plan = run(makeProfile({ assets: { bankSavings: 400000, emergencyFund: 300000 } }), { horizonYears: 10, lumpSumAmount: 500000 });
    expect(bucketOf(plan, 'LONG_TERM_GROWTH').lumpSum).toBe(100000);
    expect(plan.flags.map((f) => f.code)).toContain('LUMP_SUM_REDUCED');
    expectConsistent(plan);
  });

  test('short horizon keeps long-term money out of equity', () => {
    const plan = run(makeProfile(), { horizonYears: 2 });
    expect(bucketOf(plan, 'LONG_TERM_GROWTH').allocations.every((a) => a.assetClass === 'DEBT')).toBe(true);
  });
});

describe('preferences and data', () => {
  test('government-backed only: equity share moves to debt and is reported', () => {
    const plan = run(makeProfile({ preferences: { governmentBackedOnly: true, lockInTolerance: 'UP_TO_15Y' } }), { horizonYears: 15, lumpSumAmount: 0 });
    const lt = bucketOf(plan, 'LONG_TERM_GROWTH');
    expect(lt.allocations.every((a) => a.governmentBacked)).toBe(true);
    expect(lt.redistributions.map((r) => r.from)).toContain('EQUITY');
    expectConsistent(plan);
  });

  test('avoid interest: debt share has no eligible option and is left unallocated, not hidden', () => {
    const plan = run(makeProfile({ preferences: { avoidInterest: true } }), { horizonYears: 15 });
    const lt = bucketOf(plan, 'LONG_TERM_GROWTH');
    expect(lt.unallocated.some((u) => u.assetClass === 'DEBT')).toBe(true);
    expect(lt.allocations.every((a) => a.assetClass !== 'DEBT')).toBe(true);
    expectConsistent(plan);
  });

  test('old regime + 30% slab + 15-year horizon prefers PPF for debt', () => {
    const plan = run(makeProfile({ taxRegime: 'OLD', taxSlabPercent: 30, preferences: { lockInTolerance: 'UP_TO_15Y' } }), { horizonYears: 15 });
    const debt = bucketOf(plan, 'LONG_TERM_GROWTH').allocations.filter((a) => a.assetClass === 'DEBT');
    expect(debt[0].instrumentId).toBe('ppf');
  });

  test('retiree: SCSS and senior FD rates become available', () => {
    const plan = run(makeProfile({ age: 62, employmentType: 'RETIRED', assets: { bankSavings: 2000000, emergencyFund: 800000 }, risk: { preference: 'LOW', scenarioAnswers: ['SELL'], experience: ['FD'] } }), {
      horizonYears: 5,
      lumpSumAmount: 1000000,
    });
    const lt = bucketOf(plan, 'LONG_TERM_GROWTH');
    expect(lt.allocations.map((a) => a.instrumentId)).toContain('scss');
    expectConsistent(plan);
  });

  test('missing small-savings data excludes those instruments with a reason', () => {
    const plan = run(makeProfile({ preferences: { lockInTolerance: 'UP_TO_15Y' } }), { horizonYears: 15 }, { marketData: fixtureMarketData({ 'small-savings': undefined }) });
    const ppf = plan.exclusions.find((e) => e.instrumentId === 'ppf');
    expect(ppf.reasons).toContain('Current rate data is not available.');
    expect(plan.dataWarnings.join()).toMatch(/small-savings/);
    expectConsistent(plan);
  });

  test('profile flags: insurance gaps and high-interest loans', () => {
    const plan = run(
      makeProfile({
        family: { dependents: 1 },
        protection: { healthInsurance: false, termInsurance: false },
        loans: [{ type: 'Personal', outstanding: 200000, emi: 8000, interestRate: 16 }],
      })
    );
    expect(plan.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['NO_HEALTH_INSURANCE', 'NO_TERM_INSURANCE', 'HIGH_INTEREST_LOAN']));
  });

  test('daughter under 10 is flagged for SSY but SSY is not allocated', () => {
    const plan = run(makeProfile({ family: { children: [{ age: 3, gender: 'F' }] }, preferences: { lockInTolerance: 'UP_TO_15Y' } }), { horizonYears: 25 });
    expect(plan.flags.map((f) => f.code)).toContain('SSY_ELIGIBLE');
    expect(plan.buckets.flatMap((b) => b.allocations).map((a) => a.instrumentId)).not.toContain('ssy');
  });
});

describe('output', () => {
  test('deterministic for the same inputs, data and time', () => {
    const p = makeProfile({ assets: { bankSavings: 150000, emergencyFund: 100000 } });
    expect(run(p)).toEqual(run(p));
  });

  test('projection, assumptions, sources and disclaimers are present', () => {
    const plan = run(makeProfile());
    const lt = bucketOf(plan, 'LONG_TERM_GROWTH');
    expect(lt.projection.scenarios.low.projectedValue).toBeLessThanOrEqual(lt.projection.scenarios.base.projectedValue);
    expect(lt.projection.scenarios.base.projectedValue).toBeLessThanOrEqual(lt.projection.scenarios.high.projectedValue);
    expect(lt.projection.totalInvested).toBe(lt.monthly * 180 + lt.lumpSum);
    expect(plan.assumptions.version).toBeDefined();
    expect(plan.dataSources.length).toBe(7);
    expect(plan.disclaimers.join(' ')).toMatch(/not investment advice/);
    expect(plan.generatedAt).toBe(NOW.toISOString());
  });

  test('each allocation names ranked products with links and says how they were ranked', () => {
    const plan = run(makeProfile());
    const idx = bucketOf(plan, 'LONG_TERM_GROWTH').allocations.find((a) => a.instrumentId === 'nifty50_index_fund');
    expect(idx.products.selection).toBe('BY_PAST_RETURNS');
    expect(idx.products.method).toEqual(expect.any(String));
    expect(idx.products.items[0]).toEqual(expect.objectContaining({ rank: 1, best: true, link: expect.objectContaining({ url: expect.stringMatching(/^https:/) }) }));
    expect(idx.products.items.length).toBeLessThanOrEqual(3);
  });
});
