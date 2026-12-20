export const inr = (n) => (n === null || n === undefined ? '-' : `₹${Math.round(n).toLocaleString('en-IN')}`);

/** Compact Indian notation for headline numbers: ₹1.62 Cr, ₹68.0 L. */
export function inrShort(n) {
  if (n === null || n === undefined) return '-';
  const a = Math.abs(n);
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  return inr(n);
}

export const pct = (x, digits = 1) => (x === null || x === undefined ? '-' : `${(x * 100).toFixed(digits)}%`);

export const months = (m) => {
  if (m === null || m === undefined) return '-';
  if (m % 12 === 0) return `${m / 12} yr${m === 12 ? '' : 's'}`;
  return `${m} mo`;
};

export const ASSET_CLASSES = ['EQUITY', 'DEBT', 'GOLD'];
export const ASSET_LABEL = { EQUITY: 'Equity', DEBT: 'Debt', GOLD: 'Gold' };
export const ASSET_COLOR = { EQUITY: 'var(--series-1)', DEBT: 'var(--series-2)', GOLD: 'var(--series-3)' };

export const SEVERITY = {
  BLOCKER: { label: 'Blocker', icon: '!', color: 'var(--critical)' },
  WARNING: { label: 'Warning', icon: '!', color: 'var(--warning)' },
  INFO: { label: 'Info', icon: 'i', color: 'var(--neutral-mark)' },
};

export const STATUS = {
  READY: { label: 'Plan ready', color: 'var(--good)' },
  DEBT_FIRST: { label: 'Clear debt first', color: 'var(--critical)' },
  NO_CAPACITY: { label: 'Nothing to invest yet', color: 'var(--serious)' },
  UNSUPPORTED_RESIDENCY: { label: 'Not supported', color: 'var(--critical)' },
};

export const BASIS_LABEL = {
  OFFICIAL_RATE: 'Official rate (scraped)',
  BANK_PUBLISHED_RATE: 'Bank published rate (scraped)',
  EXCHANGE_PRICE: 'Exchange price (scraped)',
  ILLUSTRATIVE_ASSUMPTION: 'Illustrative assumption',
};
