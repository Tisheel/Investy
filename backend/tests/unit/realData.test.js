'use strict';

/**
 * Runs the sample profiles against the REAL scraper output (scraper/data).
 * Checks invariants only, because the data changes daily. Skipped when the data folder is missing.
 */
const fs = require('fs');
const path = require('path');
const { recommend } = require('../../src/services/recommendation/engine');
const { loadMarketData, DEFAULT_DIR } = require('../../src/services/catalogue/marketData');
const samples = require('../../scripts/samples/profiles');

const dir = process.env.INSTRUMENT_DATA_DIR || DEFAULT_DIR;
const hasData = fs.existsSync(path.join(dir, 'small-savings.json'));
const maybe = hasData ? describe : describe.skip;

maybe('real scraper data', () => {
  const md = hasData ? loadMarketData(dir) : null;

  test.each(Object.keys(samples))('%s: plan is consistent and uses real rates', (name) => {
    const { profile, request } = samples[name];
    const plan = recommend(profile, request, { marketData: md });
    expect(plan.status).toBe('READY');
    for (const b of plan.buckets) {
      const un = (t) => b.unallocated.filter((u) => u.fundingType === t).reduce((s, u) => s + u.amount, 0);
      expect(b.allocations.reduce((s, a) => s + a.monthly, 0) + un('monthly')).toBe(b.monthly);
      expect(b.allocations.reduce((s, a) => s + a.lumpSum, 0) + un('lumpSum')).toBe(b.lumpSum);
      for (const a of b.allocations) {
        for (const k of ['low', 'base', 'high']) {
          expect(a.expectedReturn[k]).toBeGreaterThanOrEqual(0);
          expect(a.expectedReturn[k]).toBeLessThan(0.2);
        }
      }
    }
    expect(plan.totals.monthly).toBeLessThanOrEqual(plan.summary.monthlyCapacity);
    expect(plan.dataSources.length).toBeGreaterThan(0);
  });
});
