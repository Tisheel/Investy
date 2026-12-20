'use strict';

/** Round to whole rupees. */
function roundRupees(value) {
  return Math.round(value);
}

/**
 * Split an integer total into integer parts proportional to weights, using the
 * largest-remainder method so the parts always add up exactly to the total.
 * Ties on the remainder go to the earlier index (deterministic).
 */
function allocateByWeights(total, weights) {
  if (!Number.isInteger(total) || total < 0) {
    throw new RangeError(`total must be a non-negative integer, got ${total}`);
  }
  const sum = weights.reduce((a, w) => a + w, 0);
  if (total === 0 || sum <= 0) return weights.map(() => 0);

  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let remainder = total - parts.reduce((a, p) => a + p, 0);

  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; remainder > 0; k++, remainder--) parts[order[k % order.length].i] += 1;
  return parts;
}

/** Percentages with one decimal that add up to exactly 100.0 (or all 0). */
function percentages(amounts) {
  const total = amounts.reduce((a, x) => a + x, 0);
  if (total <= 0) return amounts.map(() => 0);
  return allocateByWeights(1000, amounts).map((p) => p / 10);
}

/** Rupees for user-facing messages, Indian digit grouping: ₹5,20,000. */
function inr(value) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

module.exports = { roundRupees, allocateByWeights, percentages, inr };
