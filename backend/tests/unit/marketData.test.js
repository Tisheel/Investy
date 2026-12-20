'use strict';

const { createMarketData, classifyScheme } = require('../../src/services/catalogue/marketData');
const { fixtureMarketData } = require('../fixtures/marketData');

describe('classifyScheme', () => {
  const c = (schemeName, category) => classifyScheme({ schemeName, category });

  test('leaves out funds you cannot buy or that do not track gold', () => {
    expect(classifyScheme({ schemeName: 'SBI Long Term Advantage Fund - Series V', category: 'ELSS', schemeType: 'Close Ended Schemes' })).toBeNull();
    expect(c('DSP World Gold Mining Overseas Equity Omni FoF', 'Other Scheme - FoF Overseas')).toBeNull();
    expect(c('UTI Gold ETF Fund of Fund', 'Other Scheme - FoF Domestic')).toBe('GOLD_FUND');
  });
  test('maps AMFI categories (both naming styles) to fund types', () => {
    expect(c('X Flexi Cap Fund', 'Equity Scheme - Flexi Cap Fund')).toBe('FLEXI_CAP');
    expect(c('X Flexi Cap Fund', 'Equity Schemes - Flexi Cap Fund')).toBe('FLEXI_CAP');
    expect(c('X Liquid Fund', 'Income/Debt Oriented Schemes - Liquid Fund')).toBe('LIQUID');
    expect(c('X ELSS', 'Equity Schemes - ELSS- Tax Saver Fund')).toBe('ELSS');
  });
  test('distinguishes look-alikes', () => {
    expect(c('X Large & Mid Cap Fund', 'Equity Scheme - Large & Mid Cap Fund')).toBeNull();
    expect(c('X Ultra Short Fund', 'Debt Scheme - Ultra Short Duration Fund')).toBeNull();
    expect(c('X Nifty Next 50 Index Fund', 'Index Funds - Equity Funds')).toBeNull();
    expect(c('Navi ELSS Tax Saver Nifty50 Index Fund', 'Equity Scheme - ELSS')).toBeNull();
    expect(c('X Gold Silver FOF', 'Other Scheme - FoF Domestic')).toBeNull();
    expect(c('X Nifty 50 Index Fund', 'Other Scheme - Index Funds')).toBe('NIFTY50_INDEX');
  });
});

describe('market data accessors', () => {
  const md = fixtureMarketData();

  test('FD: best rate per bank for the tenure, highest first; senior rates when asked', () => {
    const r = md.fdRatesForTenure(365, false);
    expect(r.map((x) => [x.bankName, x.rate])).toEqual([
      ['Bank B', 6.9],
      ['Bank A', 6.5],
    ]);
    expect(md.fdRatesForTenure(365, true)[0].rate).toBe(7.4);
    expect(md.fdRatesForTenure(5000, false)).toEqual([]);
  });

  test('funds: only active direct-growth schemes, de-duplicated, alphabetical', () => {
    const f = md.funds('NIFTY50_INDEX');
    expect(f.count).toBe(2);
    expect(f.examples.map((e) => e.name)).toEqual(['Acme Nifty 50 Index Fund', 'Beta Nifty 50 Index Fund']);
    expect(md.funds('LIQUID').count).toBe(1); // inactive scheme dropped
    expect(md.funds('FLEXI_CAP').count).toBe(1); // regular plan dropped
    expect(md.funds('NOPE')).toEqual({ count: 0, examples: [] });
  });

  test('ETFs ranked by traded value; gold excludes silver', () => {
    expect(md.etfs('NIFTY50').examples.map((e) => e.symbol)).toEqual(['BIGNIFTY', 'SMALLNIFTY']);
    expect(md.etfs('GOLD').examples.map((e) => e.symbol)).toEqual(['GOLDX']);
  });

  test('G-Secs: closest maturity first, invalid maturities dropped, current yield computed', () => {
    const g = md.gsecs(2040, 2026);
    expect(g.examples.map((x) => x.symbol)).toEqual(['650GS2041', '700GS2031']);
    expect(g.examples[0].currentYield).toBeCloseTo((6.5 / 97.5) * 100, 10);
  });

  test('missing datasets are tolerated and reported', () => {
    const empty = createMarketData({});
    expect(empty.warnings).toHaveLength(7);
    expect(empty.smallSavings('ppf')).toBeNull();
    expect(empty.fdRatesForTenure(365, false)).toEqual([]);
    expect(empty.sources()).toEqual([]);
  });
});
