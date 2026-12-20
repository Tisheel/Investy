import { csvToObjects } from '../lib/csv.js';
import { fetchText, HttpError } from '../lib/http.js';
import { toIsoDate, toNumber, todayInIndia } from '../lib/parse.js';

export const NSE_ARCHIVE = 'https://nsearchives.nseindia.com';
const MAX_DAYS_BACK = 10;

let bhavcopyPromise;

/**
 * Latest NSE full bhavcopy (end-of-day prices for every security traded on the cash market).
 * Walks back from today (IST) past weekends and holidays until a published file is found.
 * Cached for the life of the process, so all NSE scrapers in one run share one download.
 */
export function getLatestBhavcopy() {
  bhavcopyPromise ??= findLatestBhavcopy().catch((err) => {
    bhavcopyPromise = undefined; // let a later run retry
    throw err;
  });
  return bhavcopyPromise;
}

async function findLatestBhavcopy() {
  const today = todayInIndia();
  for (let back = 0; back <= MAX_DAYS_BACK; back++) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - back);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;

    const ddmmyyyy =
      String(d.getUTCDate()).padStart(2, '0') + String(d.getUTCMonth() + 1).padStart(2, '0') + d.getUTCFullYear();
    const url = `${NSE_ARCHIVE}/products/content/sec_bhavdata_full_${ddmmyyyy}.csv`;
    try {
      const rows = csvToObjects(await fetchText(url, { retries: 1 }));
      return { url, rows, date: toIsoDate(rows[0]?.DATE1) };
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) continue; // not a trading day / not yet published
      throw err;
    }
  }
  throw new Error(`No NSE bhavcopy found in the last ${MAX_DAYS_BACK} days`);
}

/** Map a raw bhavcopy row to a clean price object. */
export function toPrice(row) {
  if (!row) return null;
  return {
    date: toIsoDate(row.DATE1),
    series: row.SERIES,
    open: toNumber(row.OPEN_PRICE),
    high: toNumber(row.HIGH_PRICE),
    low: toNumber(row.LOW_PRICE),
    close: toNumber(row.CLOSE_PRICE),
    lastPrice: toNumber(row.LAST_PRICE),
    prevClose: toNumber(row.PREV_CLOSE),
    avgPrice: toNumber(row.AVG_PRICE),
    volume: toNumber(row.TTL_TRD_QNTY),
    turnoverLakhs: toNumber(row.TURNOVER_LACS),
    trades: toNumber(row.NO_OF_TRADES),
    deliveryQty: toNumber(row.DELIV_QTY),
    deliveryPct: toNumber(row.DELIV_PER),
  };
}

/** Index bhavcopy rows by symbol; when a symbol trades in several series, prefer EQ. */
export function indexBySymbol(rows) {
  const map = new Map();
  for (const row of rows) {
    const existing = map.get(row.SYMBOL);
    if (!existing || (row.SERIES === 'EQ' && existing.SERIES !== 'EQ')) map.set(row.SYMBOL, row);
  }
  return map;
}
