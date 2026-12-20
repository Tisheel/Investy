'use strict';

const { fundLink, nseQuoteLink, SITES } = require('../../config/links');
const { fdTenureDays } = require('./resolve');

/**
 * Specific products for an instrument type, ranked by a documented method.
 *
 * Every product has the same shape so the UI can compare any two:
 *   { id, kind, name, provider, rank, best, figures, headline, link, note }
 * figures (all optional): return1y/3y/5y (decimal, past, annualised), rate (decimal p.a.),
 *   price (₹), tenure, maturityYear, currentYield, tradedValueLakhs, trades, schemeCode, nav, navDate
 */

const avg = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;

/** How to rank each mutual fund type. `keys`: returns averaged into the score; all are required to rank in the first group. */
const FUND_RANKING = {
  NIFTY50_INDEX: {
    keys: ['return3y'],
    headline: 'return3y',
    method: 'All these funds hold the same 50 companies, so a higher 3-year return mostly means lower costs and closer tracking of the index.',
  },
  GOLD_FUND: {
    keys: ['return3y'],
    headline: 'return3y',
    method: 'All these funds track the gold price, so a higher 3-year return mostly means lower costs.',
  },
  FLEXI_CAP: { keys: ['return3y', 'return5y'], headline: 'score', method: 'Highest average yearly return over the last 3 and 5 years.' },
  MID_CAP: { keys: ['return3y', 'return5y'], headline: 'score', method: 'Highest average yearly return over the last 3 and 5 years.' },
  SMALL_CAP: { keys: ['return3y', 'return5y'], headline: 'score', method: 'Highest average yearly return over the last 3 and 5 years.' },
  ELSS: { keys: ['return3y', 'return5y'], headline: 'score', method: 'Highest average yearly return over the last 3 and 5 years.' },
  LIQUID: { keys: ['return1y'], headline: 'return1y', method: 'Highest return over the last year. Liquid funds differ very little from each other.' },
  SHORT_DURATION: { keys: ['return1y', 'return3y'], headline: 'score', method: 'Highest average yearly return over the last 1 and 3 years.' },
  CORPORATE_BOND: { keys: ['return1y', 'return3y'], headline: 'score', method: 'Highest average yearly return over the last 1 and 3 years.' },
};
const PAST = 'Past returns do not guarantee future returns. Expense ratio and fund size are not in our data yet.';
const HEADLINE_LABEL = { return1y: '1-year return', return3y: '3-year return (per year)', return5y: '5-year return (per year)' };

function rankFunds(fundType, md) {
  const rule = FUND_RANKING[fundType];
  const all = md.fundsWithReturns(fundType);
  const full = [];
  const partial = [];
  for (const f of all) {
    const have = rule.keys.filter((k) => f[k] !== null);
    if (have.length === rule.keys.length) full.push({ f, score: avg(rule.keys.map((k) => f[k])) });
    else if (f.return1y !== null || f.return3y !== null) partial.push({ f, score: avg([f.return3y, f.return1y].filter((x) => x !== null)) });
  }
  const order = (a, b) => b.score - a.score || a.f.name.localeCompare(b.f.name);
  const ranked = [...full.sort(order), ...partial.sort(order)];
  const yrs = (k) => k.replace('return', '').replace('y', '');
  const scoreLabel = `Average yearly return (${rule.keys.map(yrs).join(' & ')} years)`;
  const items = ranked.map(({ f, score }, i) => {
    const shortHistory = !full.some((x) => x.f === f);
    let headline;
    if (rule.headline === 'score' && !shortHistory) headline = { label: scoreLabel, key: 'score', value: score };
    else {
      const k = rule.headline !== 'score' && f[rule.headline] !== null ? rule.headline : f.return3y !== null ? 'return3y' : 'return1y';
      headline = { label: HEADLINE_LABEL[k], key: k, value: f[k] };
    }
    return {
      id: `mf:${f.schemeCode}`,
      kind: 'MUTUAL_FUND',
      name: f.name,
      provider: f.fundHouse,
      rank: i + 1,
      best: i === 0 && !shortHistory,
      headline,
      figures: { return1y: f.return1y, return3y: f.return3y, return5y: f.return5y, schemeCode: f.schemeCode, nav: f.nav, navDate: f.navDate },
      link: fundLink(f.fundHouse, f.schemeCode),
      note: shortHistory ? 'Shorter track record: ranked after funds with full history.' : null,
    };
  });
  return { selection: 'BY_PAST_RETURNS', method: rule.method, caveat: PAST, total: all.length, items };
}

function rankFds(ctx) {
  const senior = ctx.profile.age >= 60;
  const rates = ctx.md.fdRatesForTenure(fdTenureDays(ctx.bucket), senior);
  const items = rates.map((r, i) => ({
    id: `fd:${r.bankName}:${r.tenure}`,
    kind: 'BANK_FD',
    name: `${r.bankName} fixed deposit`,
    provider: r.bankName,
    rank: i + 1,
    best: i === 0,
    headline: { label: `Interest rate${senior ? ' (senior citizen)' : ''}`, key: 'rate', value: r.rate / 100 },
    figures: { rate: r.rate / 100, tenure: r.tenure },
    link: { label: `${r.bankName} FD rates`, url: r.sourceUrl },
    note: null,
  }));
  return {
    selection: 'BY_RATE',
    method: `Highest published rate for this deposit length among the ${rates.length} banks we track.`,
    caveat: 'Rates are from the banks\' own pages on the data date and can change. Deposits are insured only up to ₹5 lakh per bank.',
    total: rates.length,
    items,
  };
}

function rankEtfs(kind, md) {
  const e = md.etfs(kind, Infinity);
  const items = e.examples.map((x, i) => ({
    id: `etf:${x.symbol}`,
    kind: 'ETF',
    name: `${x.symbol} (${x.underlying})`,
    provider: 'NSE-listed ETF',
    rank: i + 1,
    best: i === 0,
    headline: { label: 'Traded on the data date', key: 'tradedValueLakhs', value: x.turnoverLakhs },
    figures: { price: x.price, priceDate: x.priceDate, tradedValueLakhs: x.turnoverLakhs },
    link: nseQuoteLink(x.symbol),
    note: null,
  }));
  return {
    selection: 'BY_TRADING_VOLUME',
    method: 'Most traded on the exchange, so the easiest to buy and sell close to its fair value.',
    caveat: 'Trading activity is from one day. Expense ratio and tracking error are not in our data yet.',
    total: e.count,
    items,
  };
}

const SGB_MIN_TRADES = 10;
function rankSgbs(md) {
  const all = md.sgbsWithActivity();
  const active = all.filter((s) => s.trades >= SGB_MIN_TRADES).sort((a, b) => a.price - b.price || b.trades - a.trades);
  const thin = all.filter((s) => s.trades < SGB_MIN_TRADES).sort((a, b) => a.price - b.price);
  const items = [...active, ...thin].map((s, i) => ({
    id: `sgb:${s.symbol}`,
    kind: 'SGB',
    name: `Sovereign Gold Bond ${s.symbol}`,
    provider: 'Government of India (RBI)',
    rank: i + 1,
    best: i === 0 && s.trades >= SGB_MIN_TRADES,
    headline: { label: 'Price per gram', key: 'price', value: s.price },
    figures: { price: s.price, priceDate: s.priceDate, trades: s.trades },
    link: nseQuoteLink(s.symbol),
    note: s.trades < SGB_MIN_TRADES ? `Only ${s.trades} trades on the data date: may be hard to buy at this price.` : null,
  }));
  return {
    selection: 'BY_PRICE',
    method: `Every bond is worth 1 gram of gold at maturity. Among series with at least ${SGB_MIN_TRADES} trades on the data date, the cheapest comes first.`,
    caveat: 'Series differ slightly in maturity date and in the 2.5% interest, which is paid on each series\' original issue price.',
    total: all.length,
    items,
  };
}

function rankGsecs(ctx) {
  const year = ctx.now.getFullYear();
  const g = ctx.md.gsecs(year + Math.round(ctx.bucket.horizonMonths / 12), year, Infinity);
  const items = g.examples.map((x, i) => ({
    id: `gsec:${x.symbol}`,
    kind: 'GSEC',
    name: `G-Sec ${x.couponRate}% ${x.maturityYear}`,
    provider: 'Government of India',
    rank: i + 1,
    best: i === 0,
    headline: { label: 'Current yield', key: 'currentYield', value: x.currentYield / 100 },
    figures: { currentYield: x.currentYield / 100, rate: x.couponRate / 100, maturityYear: x.maturityYear, price: x.price },
    link: { label: 'RBI Retail Direct', url: SITES.RBI_RETAIL_DIRECT },
    note: null,
  }));
  return {
    selection: 'BY_MATURITY_FIT',
    method: 'Matures closest to when you need the money, so you can hold it to the end and avoid price swings.',
    caveat: 'Current yield = coupon ÷ price; the yield to maturity can differ.',
    total: g.count,
    items,
  };
}

function smallSavingsProduct(inst, md) {
  const rec = md.smallSavings(inst.returnSource.id);
  if (!rec) return { selection: 'OFFICIAL_SCHEME', method: null, caveat: null, total: 0, items: [] };
  const viaPostOffice = /^(td-|rd|mis|posa|kvp)/.test(rec.id);
  return {
    selection: 'OFFICIAL_SCHEME',
    method: 'Government scheme: the same rate at every post office and authorised bank, so there is nothing to compare.',
    caveat: `Rate notified for ${rec.effectiveFrom} to ${rec.effectiveTo}; revised by the government each quarter.`,
    total: 1,
    items: [
      {
        id: `ss:${rec.id}`,
        kind: 'SMALL_SAVINGS',
        name: rec.name,
        provider: 'Government of India',
        rank: 1,
        best: false,
        headline: { label: 'Interest rate', key: 'rate', value: rec.rate / 100 },
        figures: { rate: rec.rate / 100, tenure: rec.tenure, taxBenefit: rec.taxBenefit, eligibility: rec.eligibility, minInvestment: rec.minInvestment, maxInvestment: rec.maxInvestment },
        link: viaPostOffice ? { label: 'India Post', url: SITES.INDIA_POST } : { label: 'National Savings Institute', url: SITES.NSI },
        note: null,
      },
    ],
  };
}

/**
 * Ranked products for an instrument in a bucket.
 * @param ctx { profile, bucket, md, now }
 * @param limit how many items to return (Infinity for all)
 */
function buildProducts(inst, ctx, limit = 3) {
  let result;
  if (inst.fundType) result = rankFunds(inst.fundType, ctx.md);
  else if (inst.etfKind) result = rankEtfs(inst.etfKind, ctx.md);
  else if (inst.returnSource.type === 'FD') result = rankFds(ctx);
  else if (inst.returnSource.type === 'GSEC') result = rankGsecs(ctx);
  else if (inst.id === 'sgb') result = rankSgbs(ctx.md);
  else if (inst.returnSource.type === 'SMALL_SAVINGS') result = smallSavingsProduct(inst, ctx.md);
  else result = { selection: 'NONE', method: null, caveat: null, total: 0, items: [] };
  return { ...result, items: result.items.slice(0, limit) };
}

module.exports = { buildProducts, FUND_RANKING, SGB_MIN_TRADES };
