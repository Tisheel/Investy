'use strict';

const { roundRupees, inr } = require('../../utils/money');

/**
 * A BUCKET is a pot of money with one purpose, one horizon and one liquidity need.
 * Funding (monthly and/or lump sum) flows into buckets in a fixed, documented order:
 *
 *   1. EMERGENCY  - top up the emergency fund (idle cash first, then up to
 *                   emergency.monthlyShareOfCapacity of monthly capacity)
 *   2. NEAR_TERM  - one bucket per expense due within nearTermHorizonMonths,
 *                   earliest first
 *   3. (future)   - GOAL buckets (retirement, child education, ...) by priority
 *   4. LONG_TERM_GROWTH - whatever monthly capacity is left, plus the requested lump sum
 *
 * Adding a goal type later means adding a builder between steps 2 and 4 that
 * emits buckets of the same shape; allocation and ranking need no changes.
 */
function buildBuckets({ profile, request, cash, emergency, risk, A }) {
  const flags = [];
  const buckets = [];

  const capacity = cash.monthlyCapacity;
  let investable = capacity;
  if (request.monthlyAmount !== null) {
    if (request.monthlyAmount > capacity) {
      flags.push({
        code: 'REQUESTED_ABOVE_CAPACITY',
        severity: 'WARNING',
        message: `You asked to invest ${inr(request.monthlyAmount)}/month, but your realistic capacity is ${inr(capacity)}/month. The plan uses ${inr(capacity)}.`,
      });
    } else {
      investable = request.monthlyAmount;
    }
  }

  let monthlyLeft = investable;
  let idleLeft = Math.max(0, profile.assets.bankSavings - profile.assets.emergencyFund);

  // 1. Emergency fund
  if (emergency.gap > 0) {
    const fromIdle = Math.min(emergency.gap, idleLeft);
    idleLeft -= fromIdle;
    const gapAfterIdle = emergency.gap - fromIdle;
    const monthly = Math.min(roundRupees(investable * A.emergency.monthlyShareOfCapacity), gapAfterIdle);
    monthlyLeft -= monthly;
    const durationMonths = monthly > 0 ? Math.ceil(gapAfterIdle / monthly) : gapAfterIdle > 0 ? null : 0;

    if (monthly > 0 || fromIdle > 0) buckets.push({
      id: 'emergency',
      type: 'EMERGENCY',
      label: 'Emergency fund top-up',
      horizonMonths: 1,
      liquidityNeed: 'HIGH',
      monthly,
      lumpSum: fromIdle,
      durationMonths,
      target: emergency.target,
      notes: [
        `Target ${inr(emergency.target)} (${emergency.months} months of essential expenses); you have ${inr(emergency.current)}.`,
        ...(fromIdle > 0 ? [`${inr(fromIdle)} of your idle bank savings moves here first.`] : []),
        ...(monthly > 0 ? [`${inr(monthly)}/month for about ${durationMonths} month(s), then this amount goes to long-term growth.`] : []),
      ],
    });
    if (gapAfterIdle > 0 && monthly === 0) {
      flags.push({ code: 'EMERGENCY_UNFUNDED', severity: 'WARNING', message: `Your emergency fund is ${inr(gapAfterIdle)} short and there is no monthly surplus to build it.` });
    }
  }

  // 2. Near-term expenses
  const upcoming = [...profile.upcomingExpenses].sort((a, b) => a.monthsFromNow - b.monthsFromNow);
  upcoming.forEach((exp, i) => {
    if (exp.monthsFromNow > A.nearTermHorizonMonths) {
      flags.push({
        code: 'LONG_DATED_EXPENSE',
        severity: 'INFO',
        message: `"${exp.purpose}" (${inr(exp.amount)} in ${exp.monthsFromNow} months) is beyond ${A.nearTermHorizonMonths} months and is not planned separately yet. Goal-based planning will cover it.`,
      });
      return;
    }
    const fromIdle = Math.min(exp.amount, idleLeft);
    idleLeft -= fromIdle;
    const need = exp.amount - fromIdle;
    const required = Math.ceil(need / exp.monthsFromNow);
    const monthly = Math.min(required, monthlyLeft);
    monthlyLeft -= monthly;
    // Ignores returns on purpose: a conservative estimate for short horizons.
    const shortfall = Math.max(0, need - monthly * exp.monthsFromNow);

    buckets.push({
      id: `near_term_${i + 1}`,
      type: 'NEAR_TERM',
      label: `Upcoming: ${exp.purpose}`,
      horizonMonths: exp.monthsFromNow,
      liquidityNeed: 'MEDIUM',
      monthly,
      lumpSum: fromIdle,
      target: exp.amount,
      shortfall,
      notes: [
        `${inr(exp.amount)} needed in ${exp.monthsFromNow} months.`,
        ...(fromIdle > 0 ? [`${inr(fromIdle)} comes from idle bank savings.`] : []),
        ...(need > 0 ? [`Needs ${inr(required)}/month; the plan sets aside ${inr(monthly)}/month.`] : []),
      ],
    });
    if (shortfall > 0) {
      flags.push({
        code: 'NEAR_TERM_SHORTFALL',
        severity: 'WARNING',
        message: `"${exp.purpose}": about ${inr(shortfall)} short by month ${exp.monthsFromNow} at the current capacity. Consider delaying it, reducing it, or cutting other expenses.`,
      });
    }
  });

  // 3. Goal buckets will slot in here.

  // 4. Long-term growth
  const lumpRequested = request.lumpSumAmount || 0;
  const lumpSum = Math.min(lumpRequested, idleLeft);
  if (lumpRequested > lumpSum) {
    flags.push({
      code: 'LUMP_SUM_REDUCED',
      severity: 'WARNING',
      message: `You asked to invest a ${inr(lumpRequested)} lump sum, but after the emergency fund and near-term needs only ${inr(lumpSum)} of your savings is free. The plan uses ${inr(lumpSum)}.`,
    });
  }
  idleLeft -= lumpSum;

  if (monthlyLeft > 0 || lumpSum > 0) {
    const emergencyBucket = buckets.find((b) => b.type === 'EMERGENCY');
    const afterEmergency = emergencyBucket && emergencyBucket.monthly > 0 ? monthlyLeft + emergencyBucket.monthly : null;
    buckets.push({
      id: 'long_term_growth',
      type: 'LONG_TERM_GROWTH',
      label: 'Long-term wealth growth',
      horizonMonths: request.horizonYears * 12,
      liquidityNeed: 'LOW',
      monthly: monthlyLeft,
      lumpSum,
      notes: [
        `Invested for ${request.horizonYears} years at your ${risk.effective} risk level.`,
        ...(afterEmergency ? [`Rises to about ${inr(afterEmergency)}/month once the emergency fund is complete.`] : []),
      ],
    });
  }

  if (idleLeft > 0) {
    flags.push({
      code: 'IDLE_CASH',
      severity: 'INFO',
      message: `${inr(idleLeft)} of your bank savings is not needed for emergencies or near-term expenses. You can add it as a lump sum to invest.`,
    });
  }

  return { buckets, flags, investableMonthly: investable, idleCashRemaining: idleLeft };
}

/** Strategic asset mix (percent) for a bucket. Short-term and emergency money is 100% debt. */
function assetMixFor(bucket, risk, A) {
  if (bucket.type === 'EMERGENCY' || bucket.type === 'NEAR_TERM') return { EQUITY: 0, DEBT: 100, GOLD: 0 };
  const row = A.assetMix.find((r) => bucket.horizonMonths <= r.maxHorizonMonths);
  return { ...row[risk.effective] };
}

module.exports = { buildBuckets, assetMixFor };
