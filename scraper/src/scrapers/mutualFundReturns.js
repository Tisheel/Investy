import { fetchText } from '../lib/http.js';
import { parseNavAll } from './mutualFunds.js';

const LATEST_URL = 'https://www.amfiindia.com/spages/NAVAll.txt';
const historyUrl = (date) => `https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?frmdt=${amfiDate(date)}`;

/** Look-back periods. Each return is annualised (CAGR) using the actual NAV dates. */
export const PERIODS = [
  { key: '1y', years: 1 },
  { key: '3y', years: 3 },
  { key: '5y', years: 5 },
];

/** A history file with fewer rows than this is a holiday/weekend; step back a day. */
const MIN_ROWS = 3000;
const MAX_STEP_BACK_DAYS = 6;
/** Annualised returns outside this range almost always mean a NAV reset (split, merger), not performance. */
const SANE_RANGE = { min: -0.9, max: 1.5 };

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function amfiDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}-${MON[Number(m) - 1]}-${y}`;
}

/** Same calendar day N years before an ISO date (29 Feb → 28 Feb). */
export function yearsBefore(iso, years) {
  const [y, m, d] = iso.split('-').map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${y - years}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dayBefore(iso) {
  return new Date(Date.parse(iso) - 86_400_000).toISOString().slice(0, 10);
}

/** CAGR between two NAVs on two ISO dates; null if inputs are unusable or the result is implausible. */
export function annualisedReturn(navStart, dateStart, navEnd, dateEnd) {
  if (!(navStart > 0) || !(navEnd > 0) || !dateStart || !dateEnd) return null;
  const years = (Date.parse(dateEnd) - Date.parse(dateStart)) / (365.25 * 86_400_000);
  if (years <= 0) return null;
  const r = Math.pow(navEnd / navStart, 1 / years) - 1;
  if (r < SANE_RANGE.min || r > SANE_RANGE.max) return null;
  return Math.round(r * 1e6) / 1e6;
}

/**
 * Combine latest NAVs with NAVs from earlier dates into per-scheme returns.
 * latest: records from parseNavAll (active only are used)
 * history: { '1y': Map(code -> { nav, navDate }), ... }
 */
export function buildReturns(latest, history) {
  let rejected = 0;
  const records = [];
  for (const r of latest) {
    if (!r.isActive || !(r.nav > 0)) continue;
    const out = { schemeCode: r.schemeCode, nav: r.nav, navDate: r.navDate };
    let any = false;
    for (const { key } of PERIODS) {
      const past = history[key]?.get(r.schemeCode);
      const ret = past ? annualisedReturn(past.nav, past.navDate, r.nav, r.navDate) : null;
      if (past && ret === null) rejected += 1;
      out[`return${key}`] = ret;
      out[`navDate${key}`] = ret === null ? null : past.navDate;
      if (ret !== null) any = true;
    }
    if (any) records.push(out);
  }
  return { records, rejected };
}

/** Fetch the history file for the closest trading day on or before `iso`. */
async function fetchHistory(iso) {
  let date = iso;
  for (let i = 0; i <= MAX_STEP_BACK_DAYS; i++) {
    const { records } = parseNavAll(await fetchText(historyUrl(date), { timeoutMs: 120_000 }));
    if (records.length >= MIN_ROWS) {
      return { date, navs: new Map(records.filter((r) => r.nav > 0).map((r) => [r.schemeCode, { nav: r.nav, navDate: r.navDate || date }])) };
    }
    date = dayBefore(date);
  }
  throw new Error(`No AMFI NAV history found within ${MAX_STEP_BACK_DAYS} days before ${iso}`);
}

export default {
  id: 'mutual-fund-returns',
  description: 'Annualised 1/3/5-year returns per mutual fund scheme, from AMFI NAV history',
  async run() {
    const { records: latest, latestDate } = parseNavAll(await fetchText(LATEST_URL));
    if (!latestDate) throw new Error('Could not determine the latest NAV date');

    const history = {};
    const sources = [LATEST_URL];
    const dates = {};
    // Sequential on purpose: keeps load on AMFI's portal low.
    for (const { key, years } of PERIODS) {
      const h = await fetchHistory(yearsBefore(latestDate, years));
      history[key] = h.navs;
      dates[key] = h.date;
      sources.push(historyUrl(h.date));
    }

    const { records, rejected } = buildReturns(latest, history);
    if (records.length < 1000) throw new Error(`Only ${records.length} schemes with returns; AMFI format may have changed`);
    const warnings = [
      `Returns are past performance (annualised from NAVs on ${PERIODS.map((p) => `${dates[p.key]}`).join(', ')} to ${latestDate}). They do not predict future returns.`,
      'Expense ratios and risk measures are not included (no free official machine-readable source).',
    ];
    if (rejected) warnings.push(`${rejected} period returns dropped as implausible (likely NAV resets from splits or mergers)`);
    return { records, asOf: latestDate, sources, warnings };
  },
};
