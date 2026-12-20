'use strict';

const { createMarketData } = require('../../src/services/catalogue/marketData');

/** Small, fixed datasets so unit tests don't depend on what the scraper fetched today. */
const ss = (id, name, rate, extra = {}) => ({ id, name, rate, tenure: 'x', effectiveFrom: '2026-07-01', effectiveTo: '2026-09-30', ...extra });
const fd = (bankId, bankName, minDays, maxDays, generalRate, seniorCitizenRate) => ({ bankId, bankName, tenure: `${minDays}-${maxDays} days`, minDays, maxDays, generalRate, seniorCitizenRate, sourceUrl: `https://${bankId}.example` });
let nextCode = 1000;
const mf = (schemeName, category, extra = {}) => ({ schemeCode: nextCode++, schemeName, fundHouse: 'HDFC Mutual Fund', category, plan: 'Direct Plan', option: 'Growth', nav: 10, navDate: '2026-12-18', isActive: true, ...extra });
const price = (close, turnoverLakhs, trades = 50) => ({ date: '2026-12-18', close, turnoverLakhs, trades });

function fixtureDatasets() {
  nextCode = 1000;
  const d = {
    'small-savings': {
      asOf: '2026-07-01',
      records: [
        ss('td-1y', 'PO TD 1y', 6.9),
        ss('td-3y', 'PO TD 3y', 7.1),
        ss('td-5y', 'PO TD 5y', 7.5),
        ss('rd', 'PO RD', 6.7),
        ss('nsc', 'NSC', 7.7),
        ss('ppf', 'PPF', 7.1),
        ss('scss', 'SCSS', 8.2),
        ss('ssy', 'SSY', 8.2),
      ],
    },
    'fixed-deposits': {
      asOf: '2026-12-20',
      records: [
        fd('a', 'Bank A', 7, 364, 5.0, 5.5),
        fd('a', 'Bank A', 365, 729, 6.5, 7.0),
        fd('a', 'Bank A', 730, 3650, 6.4, 6.9),
        fd('b', 'Bank B', 365, 729, 6.8, 7.3),
        fd('b', 'Bank B', 300, 400, 6.9, 7.4), // overlapping range: best rate per bank wins
        fd('b', 'Bank B', 730, 3650, 6.2, 6.7),
      ],
    },
    'mutual-funds': {
      asOf: '2026-12-20',
      records: [
        mf('Acme Nifty 50 Index Fund', 'Other Scheme - Index Funds'),
        mf('Beta Nifty 50 Index Fund', 'Index Funds - Equity Funds'),
        mf('Beta Nifty Next 50 Index Fund', 'Index Funds - Equity Funds'),
        mf('Navi ELSS Tax Saver Nifty50 Index Fund', 'Equity Scheme - ELSS'),
        mf('Gamma Flexi Cap Fund', 'Equity Scheme - Flexi Cap Fund'),
        mf('Gamma Flexi Cap Fund', 'Equity Scheme - Flexi Cap Fund', { plan: 'Regular Plan' }),
        mf('Delta Liquid Fund', 'Debt Scheme - Liquid Fund'),
        mf('Old Liquid Fund', 'Debt Scheme - Liquid Fund', { isActive: false }),
        mf('Eps Short Duration Fund', 'Debt Scheme - Short Duration Fund'),
        mf('Eps Ultra Short Fund', 'Debt Scheme - Ultra Short Duration Fund'),
        mf('Zeta Corporate Bond Fund', 'Debt Scheme - Corporate Bond Fund'),
        mf('Eta Mid Cap Fund', 'Equity Scheme - Mid Cap Fund'),
        mf('Eta Large & Mid Cap Fund', 'Equity Scheme - Large & Mid Cap Fund'),
        mf('Theta Small Cap Fund', 'Equity Scheme - Small Cap Fund'),
        mf('Iota ELSS Tax Saver Fund', 'Equity Scheme - ELSS'),
        mf('Kappa Gold ETF FOF', 'Fund of Funds Scheme (Domestic) - Fund of Funds Scheme (Domestic)'),
        mf('Kappa Gold Silver FOF', 'Other Scheme - FoF Domestic'),
      ],
    },
    etfs: {
      asOf: '2026-12-18',
      records: [
        { symbol: 'SMALLNIFTY', name: 'S', underlying: 'Nifty 50', underlyingIndex: 'Nifty 50', assetClass: 'EQUITY', price: price(290, 50) },
        { symbol: 'BIGNIFTY', name: 'B', underlying: 'Nifty 50', underlyingIndex: 'Nifty 50', assetClass: 'EQUITY', price: price(290, 5000) },
        { symbol: 'GOLDX', name: 'G', underlying: 'Gold', underlyingIndex: 'GOLD', assetClass: 'COMMODITY', price: price(80, 900) },
        { symbol: 'SILVX', name: 'S', underlying: 'Silver', underlyingIndex: 'SILVER', assetClass: 'COMMODITY', price: price(90, 9000) },
      ],
    },
    'government-securities': {
      asOf: '2026-12-18',
      records: [
        { symbol: '700GS2031', couponRate: 7.0, maturityYear: 2031, price: price(100, 1) },
        { symbol: '650GS2041', couponRate: 6.5, maturityYear: 2041, price: price(97.5, 1) },
        { symbol: 'BAD', couponRate: 7, maturityYear: 0, price: price(100, 1) },
      ],
    },
    'sovereign-gold-bonds': { asOf: '2026-12-18', records: [{ symbol: 'SGBX', price: price(12500, 10) }] },
  };
  // Past returns by scheme name (decimal, annualised). Missing = no history.
  const RETURNS = {
    'Acme Nifty 50 Index Fund': [0.01, 0.078, 0.102],
    'Beta Nifty 50 Index Fund': [0.012, 0.081, null],
    'Gamma Flexi Cap Fund': [0.05, 0.15, 0.18],
    'Delta Liquid Fund': [0.065, 0.062, 0.055],
    'Kappa Gold ETF FOF': [0.2, 0.18, 0.12],
  };
  const byName = new Map();
  for (const r of d['mutual-funds'].records) if (!byName.has(r.schemeName)) byName.set(r.schemeName, r.schemeCode);
  d['mutual-fund-returns'] = {
    asOf: '2026-12-18',
    records: Object.entries(RETURNS).map(([name, [r1, r3, r5]]) => ({ schemeCode: byName.get(name), return1y: r1, return3y: r3, return5y: r5 })),
  };
  return d;
}

module.exports = { fixtureDatasets, fixtureMarketData: (overrides = {}) => createMarketData({ ...fixtureDatasets(), ...overrides }) };
