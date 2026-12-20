const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** Parse a number from a string like "1,234.50", "7.05*" or "6.5%". Returns null for "-", "N.A." etc. */
export function toNumber(value) {
  if (value == null) return null;
  const cleaned = String(value).replace(/[,%*\s]/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Convert "18-Dec-2026", "18-DEC-2026" or "08-Jan-02" to "2026-12-18". Returns null if unparseable. */
export function toIsoDate(value) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const month = MONTHS[m[2].toLowerCase()];
  if (!month) return null;
  let year = m[3];
  // Two-digit years in NSE listing dates: 00-49 -> 20xx, 50-99 -> 19xx.
  if (year.length === 2) year = (Number(year) < 50 ? '20' : '19') + year;
  return `${year}-${month}-${m[1].padStart(2, '0')}`;
}

/** Today's calendar date in India (IST), regardless of the server's timezone. */
export function todayInIndia() {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000);
}
