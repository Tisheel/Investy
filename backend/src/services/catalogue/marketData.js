'use strict';

const fs = require('fs');
const path = require('path');

const DATASETS = ['small-savings', 'fixed-deposits', 'mutual-funds', 'mutual-fund-returns', 'etfs', 'government-securities', 'sovereign-gold-bonds'];
const DEFAULT_DIR = path.resolve(__dirname, '../../../../scraper/data');

/** Map an AMFI scheme to one of the fund types the catalogue uses, or null. */
function classifyScheme(r) {
  const cat = r.category || '';
  const name = r.schemeName || '';
  // Closed-ended and interval schemes cannot be bought now; overseas FoFs hold foreign shares (e.g. gold miners), not gold.
  if (/close ended|interval/i.test(r.schemeType || '')) return null;
  if (/elss|tax saver/i.test(cat) || /elss|tax saver/i.test(name)) return /index/i.test(name) ? null : 'ELSS';
  if (/index/i.test(cat) && /nifty\s*50\b/i.test(name) && /index/i.test(name) && !/next|equal|value|momentum|quality|alpha|low vol|arbitrage|shariah|200|500|100/i.test(name)) {
    return 'NIFTY50_INDEX';
  }
  if (/liquid fund/i.test(cat)) return 'LIQUID';
  if (/short duration fund|short term fund/i.test(cat) && !/ultra/i.test(cat)) return 'SHORT_DURATION';
  if (/corporate bond/i.test(cat)) return 'CORPORATE_BOND';
  if (/flexi cap/i.test(cat)) return 'FLEXI_CAP';
  if (/mid cap fund/i.test(cat) && !/large & mid/i.test(cat)) return 'MID_CAP';
  if (/small cap fund/i.test(cat)) return 'SMALL_CAP';
  if (/fund of funds|fof/i.test(cat) && !/overseas/i.test(cat) && /gold/i.test(name) && !/silver|mining|equity/i.test(name)) return 'GOLD_FUND';
  return null;
}

function isDirectGrowth(r) {
  return r.isActive === true && r.plan === 'Direct Plan' && /growth/i.test(r.option || '');
}

/**
 * Build a market-data accessor from already-parsed datasets (keyed by dataset id).
 * Missing datasets are tolerated: lookups return null/empty and a warning is recorded.
 */
function createMarketData(datasets) {
  const warnings = [];
  for (const id of DATASETS) if (!datasets[id]) warnings.push(`Dataset "${id}" is not available; instruments that depend on it are skipped.`);

  const records = (id) => (datasets[id] && datasets[id].records) || [];

  // Index mutual funds once: direct-growth, active schemes grouped by fund type, de-duplicated by name.
  const funds = {};
  for (const r of records('mutual-funds')) {
    if (!isDirectGrowth(r)) continue;
    const key = classifyScheme(r);
    if (!key) continue;
    funds[key] = funds[key] || new Map();
    if (!funds[key].has(r.schemeName)) funds[key].set(r.schemeName, r);
  }

  const returnsByCode = new Map(records('mutual-fund-returns').map((r) => [r.schemeCode, r]));

  return {
    warnings,

    /** All direct-growth schemes of one fund type, each with its past returns (null where unknown). */
    fundsWithReturns(key) {
      const map = funds[key];
      if (!map) return [];
      return [...map.values()].map((r) => {
        const ret = returnsByCode.get(r.schemeCode);
        return {
          schemeCode: r.schemeCode,
          name: r.schemeName,
          fundHouse: r.fundHouse,
          category: r.category,
          nav: r.nav,
          navDate: r.navDate,
          return1y: ret ? ret.return1y : null,
          return3y: ret ? ret.return3y : null,
          return5y: ret ? ret.return5y : null,
        };
      });
    },

    /** SGBs with price and trading activity on the data date. */
    sgbsWithActivity() {
      return records('sovereign-gold-bonds')
        .filter((r) => r.price && r.price.close > 0)
        .map((r) => ({ symbol: r.symbol, price: r.price.close, priceDate: r.price.date, trades: r.price.trades || 0, volume: r.price.volume || 0 }));
    },

    sources() {
      return DATASETS.filter((id) => datasets[id]).map((id) => ({
        dataset: id,
        asOf: datasets[id].asOf || null,
        fetchedAt: datasets[id].fetchedAt || null,
        sources: datasets[id].sources || [],
      }));
    },

    smallSavings(id) {
      return records('small-savings').find((r) => r.id === id) || null;
    },

    /** Best FD rates for a tenure in days, one row per bank, highest first. */
    fdRatesForTenure(days, senior) {
      const best = new Map();
      for (const r of records('fixed-deposits')) {
        if (days < r.minDays || days > r.maxDays) continue;
        const rate = senior ? r.seniorCitizenRate : r.generalRate;
        if (typeof rate !== 'number') continue;
        const prev = best.get(r.bankId);
        if (!prev || rate > prev.rate) best.set(r.bankId, { bankName: r.bankName, rate, tenure: r.tenure, sourceUrl: r.sourceUrl });
      }
      return [...best.values()].sort((a, b) => b.rate - a.rate || a.bankName.localeCompare(b.bankName));
    },

    /** Direct-growth schemes of one fund type: total count and alphabetical examples (NOT a ranking). */
    funds(key, limit = 3) {
      const map = funds[key];
      if (!map) return { count: 0, examples: [] };
      const list = [...map.values()].sort((a, b) => a.schemeName.localeCompare(b.schemeName));
      return {
        count: list.length,
        examples: list.slice(0, limit).map((r) => ({ name: r.schemeName, fundHouse: r.fundHouse, schemeCode: r.schemeCode, nav: r.nav, navDate: r.navDate })),
      };
    },

    /** ETFs ranked by traded value on the data date (a liquidity measure, not a quality ranking). */
    etfs(kind, limit = 3) {
      const match = {
        NIFTY50: (r) => r.assetClass === 'EQUITY' && r.underlyingIndex === 'Nifty 50',
        GOLD: (r) => r.assetClass === 'COMMODITY' && /gold/i.test(r.underlying || ''),
      }[kind];
      const list = records('etfs')
        .filter((r) => match(r) && r.price && typeof r.price.turnoverLakhs === 'number')
        .sort((a, b) => b.price.turnoverLakhs - a.price.turnoverLakhs);
      return {
        count: list.length,
        examples: list.slice(0, limit).map((r) => ({ symbol: r.symbol, name: r.name, underlying: r.underlying, price: r.price.close, priceDate: r.price.date, turnoverLakhs: r.price.turnoverLakhs })),
      };
    },

    /** G-Secs maturing closest to the target year, with current yield = coupon / price × 100. */
    gsecs(targetYear, currentYear, limit = 3) {
      const list = records('government-securities')
        .filter((r) => r.maturityYear > currentYear && r.price && r.price.close > 0)
        .map((r) => ({ symbol: r.symbol, couponRate: r.couponRate, maturityYear: r.maturityYear, price: r.price.close, currentYield: (r.couponRate / r.price.close) * 100 }))
        .sort((a, b) => Math.abs(a.maturityYear - targetYear) - Math.abs(b.maturityYear - targetYear) || b.currentYield - a.currentYield);
      return { count: list.length, examples: list.slice(0, limit) };
    },

    sgbs(limit = 3) {
      const list = records('sovereign-gold-bonds')
        .filter((r) => r.price)
        .sort((a, b) => (b.price.turnoverLakhs || 0) - (a.price.turnoverLakhs || 0));
      return { count: list.length, examples: list.slice(0, limit).map((r) => ({ symbol: r.symbol, price: r.price.close, priceDate: r.price.date })) };
    },
  };
}

/** Load the scraper's JSON files from disk. */
function loadMarketData(dir = process.env.INSTRUMENT_DATA_DIR || DEFAULT_DIR) {
  const datasets = {};
  for (const id of DATASETS) {
    const file = path.join(dir, `${id}.json`);
    if (fs.existsSync(file)) datasets[id] = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return createMarketData(datasets);
}

module.exports = { createMarketData, loadMarketData, classifyScheme, DEFAULT_DIR };
