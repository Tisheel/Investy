'use strict';

const A = require('../../src/config/assumptions');
const { BY_ID } = require('../../src/services/catalogue/instruments');
const { allocateBucket, createCapTracker } = require('../../src/services/allocation/allocator');

const cand = (id, score) => ({ inst: BY_ID[id], score });
const sum = (hs, k) => hs.reduce((s, h) => s + h[k], 0);
const byId = (hs) => Object.fromEntries(hs.map((h) => [h.candidate.inst.id, h]));
const bucket = (monthly, lumpSum = 0) => ({ monthly, lumpSum });

describe('allocateBucket', () => {
  test('splits by asset mix, then 60/40 within a class; totals are exact', () => {
    const cands = [cand('nifty50_index_fund', 50), cand('flexi_cap_fund', 40), cand('po_rd', 30), cand('corporate_bond_fund', 20), cand('gold_fund', 25)];
    const { holdings, unallocated } = allocateBucket(bucket(45000), { EQUITY: 60, DEBT: 30, GOLD: 10 }, cands, A, createCapTracker());
    const h = byId(holdings);
    expect(h.nifty50_index_fund.monthly).toBe(16200);
    expect(h.flexi_cap_fund.monthly).toBe(10800);
    expect(h.po_rd.monthly).toBe(8100);
    expect(h.corporate_bond_fund.monthly).toBe(5400);
    expect(h.gold_fund.monthly).toBe(4500);
    expect(sum(holdings, 'monthly')).toBe(45000);
    expect(unallocated).toEqual([]);
  });

  test('never picks two substitutes from the same group', () => {
    const cands = [cand('nifty50_index_fund', 50), cand('nifty50_etf', 49), cand('flexi_cap_fund', 40)];
    const { holdings } = allocateBucket(bucket(10000), { EQUITY: 100, DEBT: 0, GOLD: 0 }, cands, A, createCapTracker());
    expect(Object.keys(byId(holdings)).sort()).toEqual(['flexi_cap_fund', 'nifty50_index_fund']);
  });

  test('small amounts go to a single instrument', () => {
    const cands = [cand('nifty50_index_fund', 50), cand('flexi_cap_fund', 40)];
    const { holdings } = allocateBucket(bucket(1500), { EQUITY: 100, DEBT: 0, GOLD: 0 }, cands, A, createCapTracker());
    expect(holdings).toHaveLength(1);
    expect(holdings[0].monthly).toBe(1500);
  });

  test('asset class with no eligible instrument falls back to debt and is reported', () => {
    const cands = [cand('po_rd', 30)];
    const { holdings, redistributions } = allocateBucket(bucket(10000), { EQUITY: 30, DEBT: 65, GOLD: 5 }, cands, A, createCapTracker());
    expect(byId(holdings).po_rd.monthly).toBe(10000);
    expect(redistributions.map((r) => [r.from, r.to, r.amount])).toEqual([
      ['EQUITY', 'DEBT', 3000],
      ['GOLD', 'DEBT', 500],
    ]);
  });

  test('debt with nowhere to go is reported as unallocated; totals still reconcile', () => {
    const cands = [cand('nifty50_index_fund', 50)];
    const { holdings, unallocated } = allocateBucket(bucket(10000), { EQUITY: 40, DEBT: 60, GOLD: 0 }, cands, A, createCapTracker());
    expect(sum(holdings, 'monthly')).toBe(4000);
    expect(unallocated).toEqual([expect.objectContaining({ assetClass: 'DEBT', amount: 6000, fundingType: 'monthly' })]);
  });

  test('PPF annual limit (₹1.5 lakh) is enforced; overflow moves to the next instrument', () => {
    const cands = [cand('ppf', 40), cand('po_rd', 30)];
    // 60% of 40,000 = 24,000/month for PPF, but the cap is 150000/12 = 12,500.
    const { holdings } = allocateBucket(bucket(40000), { EQUITY: 0, DEBT: 100, GOLD: 0 }, cands, A, createCapTracker());
    const h = byId(holdings);
    expect(h.ppf.monthly).toBe(12500);
    expect(h.po_rd.monthly).toBe(27500);
  });

  test('PPF lump sum room accounts for monthly contributions already planned', () => {
    const caps = createCapTracker();
    const cands = [cand('ppf', 40), cand('nsc', 30)];
    const { holdings } = allocateBucket(bucket(10000, 200000), { EQUITY: 0, DEBT: 100, GOLD: 0 }, cands, A, caps);
    const h = byId(holdings);
    expect(h.ppf.monthly).toBe(10000); // nsc takes no monthly money
    expect(h.ppf.lumpSum).toBe(150000 - 120000);
    expect(h.nsc.lumpSum).toBe(170000);
    expect(sum(holdings, 'lumpSum')).toBe(200000);
  });

  test('limits are shared across buckets through the cap tracker', () => {
    const caps = createCapTracker();
    allocateBucket(bucket(12500), { EQUITY: 0, DEBT: 100, GOLD: 0 }, [cand('ppf', 40)], A, caps);
    const second = allocateBucket(bucket(5000), { EQUITY: 0, DEBT: 100, GOLD: 0 }, [cand('ppf', 40)], A, caps);
    expect(second.holdings).toEqual([]);
    expect(second.unallocated[0]).toEqual(expect.objectContaining({ amount: 5000, reason: expect.stringMatching(/limits/) }));
  });

  test('monthly and lump sum are allocated independently, each to instruments accepting it', () => {
    const cands = [cand('nsc', 40), cand('po_rd', 30)];
    const { holdings } = allocateBucket(bucket(5000, 100000), { EQUITY: 0, DEBT: 100, GOLD: 0 }, cands, A, createCapTracker());
    const h = byId(holdings);
    expect(h.po_rd).toEqual(expect.objectContaining({ monthly: 5000, lumpSum: 0 }));
    expect(h.nsc).toEqual(expect.objectContaining({ monthly: 0, lumpSum: 100000 }));
  });
});
