const UNIT_DAYS = { day: 1, month: 30, year: 365 };
const UNIT_RE = /(\d+(?:\.\d+)?)\s*(day|month|year|yr)s?\b/gi;
// "<=" / "≤" join a range inclusively ("90 days <= 6 months"); a bare "<" after "to" means "less than".
const SEPARATOR = /\s*(?:\bto\b|\bup\s*to\b|\bupto\b|<=|≤|–|—|-)\s*/i;

function normaliseUnit(unit) {
  const u = unit.toLowerCase();
  return u === 'yr' ? 'year' : u;
}

/** Sum every "<n> <unit>" in a fragment, e.g. "1 year 1 day" -> 366. */
function fragmentDays(fragment, fallbackUnit) {
  let total = 0;
  let found = false;
  for (const [, n, unit] of fragment.matchAll(UNIT_RE)) {
    total += Number(n) * UNIT_DAYS[normaliseUnit(unit)];
    found = true;
  }
  if (found) return total;
  // A bare number borrows its unit from the other side: "7 - 14 days".
  const bare = /(\d+(?:\.\d+)?)/.exec(fragment);
  if (bare && fallbackUnit) return Number(bare[1]) * UNIT_DAYS[fallbackUnit];
  return null;
}

function lastUnit(fragment) {
  const matches = [...fragment.matchAll(UNIT_RE)];
  return matches.length ? normaliseUnit(matches.at(-1)[2]) : null;
}

/**
 * Convert a bank tenure label to a day range, for filtering/matching FDs by horizon.
 * Months count as 30 days and years as 365, so treat the result as approximate.
 *   "7 days to 45 days"            -> { minDays: 7,   maxDays: 45 }
 *   "1 Year to less than 2 years"  -> { minDays: 365, maxDays: 729 }
 *   "444 days"                     -> { minDays: 444, maxDays: 444 }
 */
export function parseTenure(label) {
  // Drop asides like "(35 months)", which restate the same tenure.
  const text = String(label ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const [first, ...rest] = text.split(SEPARATOR);
  const second = rest.join(' ');

  if (!second) {
    const days = fragmentDays(first, null);
    if (days == null) return { minDays: null, maxDays: null };
    if (/less than|below|</i.test(first)) return { minDays: 1, maxDays: days - 1 };
    if (/above|over|more than|>/i.test(first)) return { minDays: days + 1, maxDays: null };
    return { minDays: days, maxDays: days };
  }

  const minDays = fragmentDays(first, lastUnit(second));
  let maxDays = fragmentDays(second, lastUnit(first));
  if (maxDays != null && /less than|below|</i.test(second)) maxDays -= 1;
  return { minDays, maxDays };
}
