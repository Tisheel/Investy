'use strict';

/**
 * Connects catalogue instruments to scraped market data (products: see products.js):
 * - resolveReturn: the annual return scenarios to use, and where they came from
 */

const DAYS_PER_MONTH = 30.44;

function fdTenureDays(bucket) {
  if (bucket.type === 'EMERGENCY') return 365; // a 1-year FD, breakable when needed
  return Math.min(3650, Math.max(7, Math.round(bucket.horizonMonths * DAYS_PER_MONTH)));
}

const flat = (r) => ({ low: r, base: r, high: r });

/** Returns { annualReturn, basis, note } or null when the needed data is missing. */
function resolveReturn(inst, { profile, bucket, md, A, now }) {
  const src = inst.returnSource;
  const senior = profile.age >= 60;

  if (src.type === 'ASSUMPTION') {
    return { annualReturn: A.returns[src.key], basis: 'ILLUSTRATIVE_ASSUMPTION', note: `Illustrative ${src.key} scenario from assumptions v${A.version}` };
  }
  if (src.type === 'SMALL_SAVINGS') {
    const rec = md.smallSavings(src.id);
    if (!rec || typeof rec.rate !== 'number') return null;
    return {
      annualReturn: flat(rec.rate / 100),
      basis: 'OFFICIAL_RATE',
      note: `${rec.rate}% p.a. notified for ${rec.effectiveFrom} to ${rec.effectiveTo}; the government can revise it each quarter`,
    };
  }
  if (src.type === 'FD') {
    const rates = md.fdRatesForTenure(fdTenureDays(bucket), senior);
    if (rates.length === 0) return null;
    const best = rates[0];
    return {
      annualReturn: flat(best.rate / 100),
      basis: 'BANK_PUBLISHED_RATE',
      note: `${best.rate}% p.a. (${senior ? 'senior citizen' : 'general'}) at ${best.bankName} for ${best.tenure}; renewal rates may differ`,
    };
  }
  if (src.type === 'GSEC') {
    const year = now.getFullYear();
    const list = md.gsecs(year + Math.round(bucket.horizonMonths / 12), year, 1);
    if (list.examples.length === 0) return null;
    const g = list.examples[0];
    const y = Math.round(g.currentYield * 100) / 100;
    return { annualReturn: flat(y / 100), basis: 'EXCHANGE_PRICE', note: `Current yield ${y}% on ${g.symbol} (coupon ${g.couponRate}%, price ₹${g.price})` };
  }
  throw new Error(`Unknown return source for ${inst.id}`);
}

/** Post-tax return, used only to rank instruments within an asset class. Simplified; not tax advice. */
function postTaxReturn(inst, annualReturn, profile, A) {
  const slab = profile.taxSlabPercent / 100;
  switch (inst.tax) {
    case 'EEE':
      return annualReturn;
    case 'SLAB':
      return annualReturn * (1 - slab);
    case 'EQUITY':
      return annualReturn * (1 - A.tax.equityLtcgRate);
    case 'GOLD':
      return annualReturn * (1 - A.tax.goldLtcgRate);
    default:
      throw new Error(`Unknown tax treatment ${inst.tax}`);
  }
}

module.exports = { resolveReturn, postTaxReturn, fdTenureDays };
