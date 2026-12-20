'use strict';

const LEVELS = ['LOW', 'MODERATE', 'HIGH'];
const toScore = (level) => LEVELS.indexOf(level) + 1; // 1..3
const toLevel = (score) => LEVELS[Math.min(3, Math.max(1, score)) - 1];
const SCENARIO_SCORE = { SELL: 1, HOLD: 2, BUY_MORE: 3 };

/**
 * Risk TOLERANCE: what the user is willing to bear.
 * Stated preference, checked against scenario answers and experience.
 * The lower signal wins: people tend to overrate their own tolerance.
 */
function assessTolerance(profile) {
  const reasons = [];
  const stated = toScore(profile.risk.preference);
  const answers = profile.risk.scenarioAnswers;
  const scenarioAvg = answers.reduce((s, a) => s + SCENARIO_SCORE[a], 0) / answers.length;
  const scenario = Math.floor(scenarioAvg + 1e-9); // round down: a split answer counts as the lower level

  let score = Math.min(stated, scenario);
  if (scenario < stated) {
    reasons.push(
      `You chose ${profile.risk.preference} risk, but your answers to the market-fall scenarios suggest ${toLevel(scenario)}. We use ${toLevel(score)}.`
    );
  } else {
    reasons.push(`Your stated preference (${profile.risk.preference}) matches your scenario answers.`);
  }

  const marketLinked = ['MUTUAL_FUND', 'STOCKS', 'NPS', 'GOLD'];
  const hasMarketExperience = profile.risk.experience.some((e) => marketLinked.includes(e));
  if (!hasMarketExperience && score > 2) {
    score = 2;
    reasons.push('No experience with market-linked investments yet, so we start at MODERATE.');
  }
  return { level: toLevel(score), score, reasons };
}

/**
 * Risk CAPACITY: what the user's finances can absorb, regardless of preference.
 * Starts at HIGH (3) and steps down for each documented constraint.
 */
function assessCapacity(profile, cash, emergency, A) {
  const reasons = [];
  let score = 3;
  const down = (why) => {
    score -= 1;
    reasons.push(why);
  };

  if (profile.incomeStability === 'VARIABLE') down('Variable income reduces how much loss you can absorb.');
  if (cash.emiToIncome !== null && cash.emiToIncome >= A.thresholds.emiToIncomeHigh) {
    down(`EMIs take ${Math.round(cash.emiToIncome * 100)}% of income.`);
  }
  const supportersOnlyYou = profile.family.spouseEarning !== true;
  if (profile.family.dependents >= 2 && supportersOnlyYou) down(`${profile.family.dependents} dependents relying on a single income.`);
  if (emergency.coverageMonths !== null && emergency.coverageMonths < A.thresholds.lowEmergencyCoverageMonths) {
    down(`Emergency savings cover under ${A.thresholds.lowEmergencyCoverageMonths} months of expenses.`);
  }
  if (profile.age >= 60) down('At 60+, there is less time to recover from a fall.');
  if (cash.monthlySurplus <= 0) down('No monthly surplus to fall back on.');

  if (reasons.length === 0) reasons.push('No major constraints on your ability to take investment risk.');
  return { level: toLevel(score), score: Math.max(1, score), reasons };
}

/** Effective risk = the lower of tolerance and capacity. Preference never overrides capacity. */
function assessRisk(profile, cash, emergency, A) {
  const tolerance = assessTolerance(profile);
  const capacity = assessCapacity(profile, cash, emergency, A);
  const effectiveScore = Math.min(tolerance.score, capacity.score);
  const effective = toLevel(effectiveScore);
  const reasons = [...tolerance.reasons, ...capacity.reasons];
  if (capacity.score < tolerance.score) {
    reasons.push(`Your finances support ${capacity.level} risk, below your ${tolerance.level} tolerance, so the plan uses ${effective}.`);
  }
  return {
    statedPreference: profile.risk.preference,
    tolerance: tolerance.level,
    capacity: capacity.level,
    effective,
    reasons,
  };
}

module.exports = { assessRisk, assessTolerance, assessCapacity };
