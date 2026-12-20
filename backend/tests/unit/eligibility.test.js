'use strict';

const A = require('../../src/config/assumptions');
const { BY_ID } = require('../../src/services/catalogue/instruments');
const { checkEligibility } = require('../../src/services/suitability/eligibility');
const { makeProfile } = require('../fixtures/profiles');

const longTerm = (months = 180, extra = {}) => ({ type: 'LONG_TERM_GROWTH', horizonMonths: months, liquidityNeed: 'LOW', monthly: 10000, lumpSum: 100000, ...extra });
const emergency = { type: 'EMERGENCY', horizonMonths: 1, liquidityNeed: 'HIGH', monthly: 5000, lumpSum: 0 };
const check = (id, { profile = makeProfile(), bucket = longTerm(), effective = 'HIGH' } = {}) =>
  checkEligibility(BY_ID[id], { profile, bucket, risk: { effective }, A });

describe('hard eligibility rules', () => {
  test('a long-horizon, high-risk, 15-year-tolerant user can use PPF and equity', () => {
    const profile = makeProfile({ preferences: { lockInTolerance: 'UP_TO_15Y' } });
    expect(check('ppf', { profile })).toEqual([]);
    expect(check('nifty50_index_fund', { profile })).toEqual([]);
    expect(check('mid_cap_fund', { profile })).toEqual([]);
  });

  test('SCSS needs age 60+, or 55+ if retired', () => {
    expect(check('scss', { profile: makeProfile({ age: 45 }), bucket: longTerm(60) }).join()).toMatch(/60\+/);
    expect(check('scss', { profile: makeProfile({ age: 61 }), bucket: longTerm(60) })).toEqual([]);
    expect(check('scss', { profile: makeProfile({ age: 56, employmentType: 'RETIRED' }), bucket: longTerm(60) })).toEqual([]);
    expect(check('scss', { profile: makeProfile({ age: 56 }), bucket: longTerm(60) }).length).toBe(1);
  });

  test('ELSS only under the old tax regime', () => {
    expect(check('elss_fund', { profile: makeProfile({ taxRegime: 'NEW' }) }).join()).toMatch(/old tax regime/);
    expect(check('elss_fund', { profile: makeProfile({ taxRegime: 'OLD' }) })).toEqual([]);
  });

  test('SSY is never used in a general bucket, even when eligible', () => {
    const profile = makeProfile({ family: { children: [{ age: 4, gender: 'F' }] }, preferences: { lockInTolerance: 'UP_TO_15Y' } });
    const r = check('ssy', { profile, bucket: longTerm(300) });
    expect(r).toEqual(expect.arrayContaining([expect.stringMatching(/Reserved/)]));
    expect(r.join()).not.toMatch(/daughter under 10/);
  });

  test('government-backed-only preference', () => {
    const profile = makeProfile({ preferences: { governmentBackedOnly: true } });
    expect(check('nifty50_index_fund', { profile }).join()).toMatch(/government-backed/);
    expect(check('nsc', { profile, bucket: longTerm(60) })).toEqual([]);
  });

  test('avoid-interest preference excludes interest-paying instruments, keeps equity and gold funds', () => {
    const profile = makeProfile({ preferences: { avoidInterest: true } });
    expect(check('bank_fd', { profile }).join()).toMatch(/interest-based/);
    expect(check('sgb', { profile }).join()).toMatch(/interest-based/);
    expect(check('nifty50_index_fund', { profile })).toEqual([]);
    expect(check('gold_fund', { profile })).toEqual([]);
  });

  test('risk level above the profile cap is excluded', () => {
    expect(check('mid_cap_fund', { effective: 'MODERATE' }).join()).toMatch(/above what your MODERATE/);
    expect(check('flexi_cap_fund', { effective: 'LOW' }).join()).toMatch(/LOW/);
    expect(check('nifty50_index_fund', { effective: 'LOW' })).toEqual([]);
  });

  test('lock-in beyond tolerance is excluded', () => {
    expect(check('ppf', { profile: makeProfile({ preferences: { lockInTolerance: 'UP_TO_5Y' } }) }).join()).toMatch(/comfortable with up to 5 years/);
    expect(check('nsc', { profile: makeProfile({ preferences: { lockInTolerance: 'NONE' } }), bucket: longTerm(60) }).join()).toMatch(/no lock-in/);
  });

  test('lock-in longer than the horizon is excluded (short horizon)', () => {
    expect(check('nsc', { bucket: longTerm(36) }).join()).toMatch(/longer than this money/);
  });

  test('equity needs a long enough horizon', () => {
    expect(check('nifty50_index_fund', { bucket: longTerm(36) }).join()).toMatch(/Needs at least 5 years/);
    expect(check('small_cap_fund', { bucket: longTerm(96) }).join()).toMatch(/10 years/);
  });

  test('emergency money excludes illiquid instruments but allows liquid funds', () => {
    expect(check('liquid_fund', { bucket: emergency })).toEqual([]);
    expect(check('po_rd', { bucket: emergency }).join()).toMatch(/longer than|reachable/);
  });

  test('funding type must match: lump-sum-only instruments need lump-sum money', () => {
    const monthlyOnly = longTerm(60, { lumpSum: 0 });
    expect(check('nsc', { bucket: monthlyOnly }).join()).toMatch(/one-time deposits only/);
    const lumpOnly = longTerm(60, { monthly: 0 });
    expect(check('po_rd', { bucket: lumpOnly }).join()).toMatch(/monthly contributions/);
  });
});
