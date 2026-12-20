import { fetchText } from '../lib/http.js';
import { toIsoDate, toNumber } from '../lib/parse.js';

const SOURCE_URL = 'https://www.amfiindia.com/spages/NAVAll.txt';

// Section header, e.g. "Open Ended Schemes(Equity Scheme - Large Cap Fund)"
const SECTION_RE = /^(.*?Schemes?)\s*\((.*)\)\s*$/;

/**
 * Parse AMFI's NAVAll.txt. The file is ';'-separated scheme rows interleaved with
 * section headers (scheme type + SEBI category) and fund-house name lines.
 * Column positions are read from the header line, so the parser tolerates AMFI
 * adding or reordering columns (the Plan/Option columns are a recent addition).
 */
export function parseNavAll(text) {
  const lines = text.split(/\r?\n/);
  const header = lines.find((l) => l.includes(';'))?.split(';').map((h) => h.trim().toLowerCase()) ?? [];
  const col = (pred) => header.findIndex(pred);
  const idx = {
    code: col((h) => h === 'scheme code'),
    isinGrowth: col((h) => h.includes('payout') || h.includes('isin growth')),
    isinReinvest: col((h) => h.includes('reinvestment')),
    name: col((h) => h === 'scheme name'),
    plan: col((h) => h === 'plan'),
    option: col((h) => h === 'option'),
    nav: col((h) => h.includes('net asset value')),
    date: col((h) => h === 'date'),
  };
  if (idx.code < 0 || idx.name < 0 || idx.nav < 0) {
    throw new Error(`Unrecognised AMFI header: ${header.join(';')}`);
  }

  const get = (cells, i) => (i >= 0 ? (cells[i] ?? '').trim() : '');
  const isin = (v) => (/^IN[A-Z0-9]{10}$/.test(v) ? v : null);

  const records = [];
  let schemeType = null;
  let category = null;
  let fundHouse = null;
  let latestDate = null;

  for (const raw of lines.slice(lines.findIndex((l) => l.includes(';')) + 1)) {
    const line = raw.trim();
    if (!line) continue;

    if (!line.includes(';')) {
      const section = SECTION_RE.exec(line);
      if (section) {
        schemeType = section[1].trim();
        category = section[2].trim();
      } else {
        fundHouse = line;
      }
      continue;
    }

    const cells = line.split(';');
    const schemeCode = Number(get(cells, idx.code));
    if (!Number.isInteger(schemeCode)) continue;

    const navDate = toIsoDate(get(cells, idx.date));
    if (navDate && (!latestDate || navDate > latestDate)) latestDate = navDate;

    const [assetClass, subCategory] = splitCategory(category);
    records.push({
      schemeCode,
      schemeName: get(cells, idx.name),
      fundHouse,
      schemeType,
      category,
      assetClass,
      subCategory,
      plan: get(cells, idx.plan) || null,
      option: get(cells, idx.option) || null,
      isinGrowth: isin(get(cells, idx.isinGrowth)),
      isinDivReinvestment: isin(get(cells, idx.isinReinvest)),
      nav: toNumber(get(cells, idx.nav)),
      navDate,
    });
  }
  // AMFI keeps matured/merged schemes in the file with their last NAV, sometimes years old.
  const cutoff = latestDate ? new Date(Date.parse(latestDate) - ACTIVE_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10) : null;
  for (const r of records) r.isActive = Boolean(cutoff && r.navDate && r.navDate >= cutoff);

  return { records, latestDate };
}

const ACTIVE_WINDOW_DAYS = 30;

/** "Equity Scheme - Large Cap Fund" -> ["Equity Scheme", "Large Cap Fund"] */
function splitCategory(category) {
  if (!category) return [null, null];
  const i = category.indexOf(' - ');
  return i < 0 ? [category, null] : [category.slice(0, i).trim(), category.slice(i + 3).trim()];
}

export default {
  id: 'mutual-funds',
  description: 'All mutual fund schemes with latest NAV (AMFI)',
  async run() {
    const { records, latestDate } = parseNavAll(await fetchText(SOURCE_URL));
    if (records.length < 1000) throw new Error(`Only ${records.length} schemes parsed; AMFI format may have changed`);
    const inactive = records.filter((r) => !r.isActive).length;
    return {
      records,
      asOf: latestDate,
      sources: [SOURCE_URL],
      warnings: [`${inactive} schemes have no NAV in the last ${ACTIVE_WINDOW_DAYS} days (isActive: false; likely matured or merged)`],
    };
  },
};
