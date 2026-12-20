'use strict';

/**
 * Every number the recommendation engine relies on that is NOT user data or
 * scraped market data lives here, so it can be reviewed in one place and
 * versioned. All return figures are ILLUSTRATIVE planning assumptions, not
 * forecasts and not guarantees.
 */
module.exports = Object.freeze({
  version: '2026-12-20.1',
  label: 'Illustrative planning assumptions. Not forecasts, not guaranteed, not live market data.',

  /** Long-run consumer inflation used to express projections in today's rupees. */
  inflation: 0.06,

  /** Share of the monthly surplus kept back as a cash cushion and never allocated. */
  cashBufferShare: 0.1,

  emergency: {
    baseMonths: 6, // months of essential outflow
    variableIncomeMonths: 9,
    retiredMonths: 12,
    dependentExtraMonths: 2, // added when the user has any dependents
    maxMonths: 12,
    /** While the emergency fund is short, at most this share of monthly capacity goes to it. */
    monthlyShareOfCapacity: 0.5,
  },

  /** Upcoming expenses within this many months get their own low-risk bucket. */
  nearTermHorizonMonths: 36,

  /** Loans at or above this annual rate (%) trigger a "consider prepaying" warning. */
  highInterestLoanRate: 12,

  thresholds: {
    emiToIncomeHigh: 0.4,
    emiToIncomeElevated: 0.3,
    lowEmergencyCoverageMonths: 3,
  },

  /**
   * Annual return scenarios (decimal) for market-linked instruments.
   * Fixed-rate instruments (FDs, small savings, G-Secs) use their actual
   * scraped rates instead.
   */
  returns: {
    DEBT_LIQUID: { low: 0.05, base: 0.06, high: 0.07 },
    DEBT_SHORT: { low: 0.05, base: 0.065, high: 0.075 },
    DEBT_CORPORATE: { low: 0.055, base: 0.07, high: 0.08 },
    EQUITY_DIVERSIFIED: { low: 0.06, base: 0.1, high: 0.12 },
    EQUITY_MID_SMALL: { low: 0.03, base: 0.11, high: 0.15 },
    GOLD: { low: 0.03, base: 0.07, high: 0.1 },
  },

  /**
   * Simplified tax treatment used only for RANKING instruments within an asset
   * class (post-tax return comparison). Not tax advice.
   */
  tax: {
    equityLtcgRate: 0.125,
    goldLtcgRate: 0.125,
  },

  /**
   * Strategic asset mix (percent) by horizon and effective risk level.
   * Rows are checked in order; the first row whose maxHorizonMonths >= horizon wins.
   * Gold is capped at 10% so it never becomes the core holding.
   */
  assetMix: [
    {
      maxHorizonMonths: 36,
      LOW: { EQUITY: 0, DEBT: 100, GOLD: 0 },
      MODERATE: { EQUITY: 0, DEBT: 100, GOLD: 0 },
      HIGH: { EQUITY: 0, DEBT: 100, GOLD: 0 },
    },
    {
      maxHorizonMonths: 60,
      LOW: { EQUITY: 10, DEBT: 90, GOLD: 0 },
      MODERATE: { EQUITY: 30, DEBT: 65, GOLD: 5 },
      HIGH: { EQUITY: 40, DEBT: 55, GOLD: 5 },
    },
    {
      maxHorizonMonths: 120,
      LOW: { EQUITY: 25, DEBT: 70, GOLD: 5 },
      MODERATE: { EQUITY: 50, DEBT: 40, GOLD: 10 },
      HIGH: { EQUITY: 65, DEBT: 25, GOLD: 10 },
    },
    {
      maxHorizonMonths: Infinity,
      LOW: { EQUITY: 35, DEBT: 55, GOLD: 10 },
      MODERATE: { EQUITY: 60, DEBT: 30, GOLD: 10 },
      HIGH: { EQUITY: 75, DEBT: 15, GOLD: 10 },
    },
  ],

  /** When an asset class has no eligible instrument, its share moves here (if possible). */
  assetClassFallback: { EQUITY: 'DEBT', GOLD: 'DEBT', DEBT: null },

  /** Highest instrument risk level (1-5) allowed for each effective risk level. */
  riskLevelCap: { LOW: 3, MODERATE: 4, HIGH: 5 },

  split: {
    maxInstrumentsPerAssetClass: 2,
    weights: [0.6, 0.4], // top-ranked instrument gets 60%, second 40%
    minAmountPerInstrument: 1000, // below 2× this, an asset class uses a single instrument
  },

  /** Lock-in tolerance answers mapped to the longest acceptable lock-in, in months. */
  lockInToleranceMonths: { NONE: 0, UP_TO_3Y: 36, UP_TO_5Y: 60, UP_TO_15Y: 180 },

  /**
   * How far the AI advisor may move a growth bucket's asset mix away from the rule-based
   * mix (percentage points). Safety buckets (emergency, near-term) are always 100% debt.
   * The engine enforces these; the AI cannot exceed them.
   */
  aiGuardrails: {
    equityBelow: 20, // may cut equity by up to 20 points (to 0 at most)
    equityAbove: 10, // may add up to 10 points of equity
    equityMax: 80, // never above 80% equity
    goldMax: 15, // never above 15% gold (or the rule-based share, if higher)
  },
});
