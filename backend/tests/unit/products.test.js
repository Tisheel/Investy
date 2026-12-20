'use strict';

const { BY_ID } = require('../../src/services/catalogue/instruments');
const { buildProducts } = require('../../src/services/catalogue/products');
const { fundLink, FUND_HOUSE_SITES, SITES } = require('../../src/config/links');
const { fixtureMarketData } = require('../fixtures/marketData');

const NOW = new Date('2026-12-20T00:00:00Z');
const ctx = (over = {}) => ({ profile: { age: 30 }, bucket: { type: 'LONG_TERM_GROWTH', horizonMonths: 180 }, md: fixtureMarketData(), now: NOW, ...over });
const ids = (r) => r.items.map((i) => i.name);

describe('mutual fund ranking', () => {
  test('index funds rank by 3-year return; every item has a link and figures', () => {
    const r = buildProducts(BY_ID.nifty50_index_fund, ctx());
    expect(r.selection).toBe('BY_PAST_RETURNS');
    expect(ids(r)).toEqual(['Beta Nifty 50 Index Fund', 'Acme Nifty 50 Index Fund']); // 8.1% > 7.8%
    expect(r.items[0]).toEqual(
      expect.objectContaining({ rank: 1, best: true, kind: 'MUTUAL_FUND', headline: expect.objectContaining({ key: 'return3y', value: 0.081 }) })
    );
    expect(r.items[1].best).toBe(false);
    expect(r.items[0].figures).toEqual(expect.objectContaining({ return1y: 0.012, return3y: 0.081, return5y: null }));
    expect(r.items[0].link.url).toBe(FUND_HOUSE_SITES['HDFC Mutual Fund']);
    expect(r.caveat).toMatch(/Past returns/);
  });

  test('active funds need both 3- and 5-year history to be ranked first', () => {
    const md = fixtureMarketData();
    const extra = {
      'mutual-funds': { records: [
        { schemeCode: 1, schemeName: 'Old Flexi Cap Fund', fundHouse: 'SBI Mutual Fund', category: 'Equity Scheme - Flexi Cap Fund', plan: 'Direct Plan', option: 'Growth', nav: 50, isActive: true },
        { schemeCode: 2, schemeName: 'New Flexi Cap Fund', fundHouse: 'Unknown Mutual Fund', category: 'Equity Scheme - Flexi Cap Fund', plan: 'Direct Plan', option: 'Growth', nav: 12, isActive: true },
      ] },
      'mutual-fund-returns': { records: [
        { schemeCode: 1, return1y: 0.02, return3y: 0.12, return5y: 0.14 },
        { schemeCode: 2, return1y: 0.3, return3y: 0.25, return5y: null }, // great but short history
      ] },
    };
    const r = buildProducts(BY_ID.flexi_cap_fund, ctx({ md: require('../../src/services/catalogue/marketData').createMarketData({ ...md, ...extra }) }));
    expect(ids(r)).toEqual(['Old Flexi Cap Fund', 'New Flexi Cap Fund']);
    expect(r.items[0].best).toBe(true);
    expect(r.items[1].note).toMatch(/Shorter track record/);
    expect(r.items[1].link).toEqual({ label: 'AMFI (scheme code 2)', url: SITES.AMFI });
  });

  test('funds without any returns are left out; limit applies', () => {
    const r = buildProducts(BY_ID.mid_cap_fund, ctx()); // fixture mid cap has no returns
    expect(r.items).toEqual([]);
    expect(r.total).toBe(1);
    expect(buildProducts(BY_ID.nifty50_index_fund, ctx(), 1).items).toHaveLength(1);
  });
});

describe('other product types', () => {
  test('bank FDs: highest rate for the tenure is best, with the bank\'s rate page as link', () => {
    const r = buildProducts(BY_ID.bank_fd, ctx({ bucket: { type: 'NEAR_TERM', horizonMonths: 12 } }));
    expect(r.items[0]).toEqual(expect.objectContaining({ provider: 'Bank B', best: true, link: expect.objectContaining({ url: 'https://b.example' }) }));
    expect(r.items[0].figures.rate).toBeCloseTo(0.069, 10);
    const senior = buildProducts(BY_ID.bank_fd, ctx({ profile: { age: 65 }, bucket: { type: 'NEAR_TERM', horizonMonths: 12 } }));
    expect(senior.items[0].figures.rate).toBeCloseTo(0.074, 10);
    expect(senior.items[0].headline.label).toMatch(/senior/);
  });

  test('SGBs: cheapest among actively traded series is best; thinly traded ones go last', () => {
    const base = require('../fixtures/marketData').fixtureDatasets();
    base['sovereign-gold-bonds'] = { records: [
      { symbol: 'SGBA', price: { close: 12500, trades: 40, date: 'd' } },
      { symbol: 'SGBB', price: { close: 12300, trades: 15, date: 'd' } },
      { symbol: 'SGBTHIN', price: { close: 11000, trades: 2, date: 'd' } },
    ] };
    const md = require('../../src/services/catalogue/marketData').createMarketData(base);
    const r = buildProducts(BY_ID.sgb, ctx({ md }), Infinity);
    expect(r.items.map((i) => i.id)).toEqual(['sgb:SGBB', 'sgb:SGBA', 'sgb:SGBTHIN']);
    expect(r.items[0].best).toBe(true);
    expect(r.items[2].note).toMatch(/Only 2 trades/);
    expect(r.items[0].link.url).toMatch(/nseindia\.com\/get-quotes\/equity\?symbol=SGBB/);
  });

  test('ETFs rank by traded value', () => {
    expect(buildProducts(BY_ID.nifty50_etf, ctx()).items.map((i) => i.id)).toEqual(['etf:BIGNIFTY', 'etf:SMALLNIFTY']);
  });

  test('G-Secs: maturity closest to the horizon end first', () => {
    const r = buildProducts(BY_ID.gsec, ctx({ bucket: { type: 'LONG_TERM_GROWTH', horizonMonths: 60 } }));
    expect(r.items[0].figures.maturityYear).toBe(2031);
    expect(r.items[0].link.url).toBe(SITES.RBI_RETAIL_DIRECT);
  });

  test('small savings: one official scheme, not marked best, post office vs NSI link', () => {
    const rd = buildProducts(BY_ID.po_rd, ctx());
    expect(rd.items).toHaveLength(1);
    expect(rd.items[0]).toEqual(expect.objectContaining({ best: false, kind: 'SMALL_SAVINGS', link: { label: 'India Post', url: SITES.INDIA_POST } }));
    expect(buildProducts(BY_ID.ppf, ctx()).items[0].link.url).toBe(SITES.NSI);
  });
});

describe('links', () => {
  test('known fund houses link to their site, unknown ones to AMFI', () => {
    expect(fundLink('SBI Mutual Fund', 1).url).toBe('https://www.sbimf.com/');
    expect(fundLink('SBI Mutual Fund', 1).label).toBe('SBI website');
    expect(fundLink('Brand New Mutual Fund', 42)).toEqual({ label: 'AMFI (scheme code 42)', url: SITES.AMFI });
  });
  test('every configured link is https', () => {
    for (const url of [...Object.values(FUND_HOUSE_SITES), ...Object.values(SITES)]) expect(url).toMatch(/^https:\/\//);
  });
});
