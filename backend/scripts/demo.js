'use strict';

/**
 * Print plans for the sample profiles using the real scraper data.
 *   npm run demo              summary for every sample
 *   npm run demo -- userA     one sample
 *   npm run demo -- userA --json   full JSON plan
 */
const { recommend } = require('../src/services/recommendation/engine');
const { loadMarketData } = require('../src/services/catalogue/marketData');
const samples = require('./samples/profiles');

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const names = args.filter((a) => !a.startsWith('--'));
const md = loadMarketData();
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

for (const name of names.length ? names : Object.keys(samples)) {
  const s = samples[name];
  if (!s) {
    console.error(`Unknown sample "${name}". Available: ${Object.keys(samples).join(', ')}`);
    process.exitCode = 1;
    continue;
  }
  const plan = recommend(s.profile, s.request, { marketData: md });
  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    continue;
  }

  console.log(`\n================ ${name} ================`);
  console.log(`Status: ${plan.status}`);
  if (plan.summary) {
    const x = plan.summary;
    console.log(`Surplus ${inr(x.monthlySurplus)}/mo, capacity ${inr(x.monthlyCapacity)}/mo, emergency target ${inr(x.emergencyFund.target)} (gap ${inr(x.emergencyFund.gap)})`);
  }
  if (plan.riskProfile) console.log(`Risk: stated ${plan.riskProfile.statedPreference}, tolerance ${plan.riskProfile.tolerance}, capacity ${plan.riskProfile.capacity} → effective ${plan.riskProfile.effective}`);
  for (const f of plan.flags) console.log(`  [${f.severity}] ${f.message}`);
  for (const b of plan.buckets) {
    console.log(`\n  ${b.label}: ${inr(b.monthly)}/mo + ${inr(b.lumpSum)} lump sum, horizon ${b.horizonMonths} mo, mix ${JSON.stringify(b.assetMix)}`);
    for (const a of b.allocations) {
      console.log(`    - ${a.name.padEnd(42)} ${inr(a.monthly).padStart(9)}/mo (${a.monthlyPercent}%)  ${inr(a.lumpSum).padStart(11)} (${a.lumpSumPercent}%)  ${(a.expectedReturn.base * 100).toFixed(2)}% ${a.expectedReturn.basis}`);
    }
    for (const u of b.unallocated) console.log(`    ! unallocated ${inr(u.amount)} ${u.fundingType} ${u.assetClass}: ${u.reason}`);
    if (b.projection) {
      const p = b.projection;
      console.log(`    Projection over ${p.months / 12} yrs, invested ${inr(p.totalInvested)}: low ${inr(p.scenarios.low.projectedValue)}, base ${inr(p.scenarios.base.projectedValue)}, high ${inr(p.scenarios.high.projectedValue)} (base in today's ₹: ${inr(p.scenarios.base.inTodaysRupees)})`);
    }
  }
  if (plan.exclusions) console.log(`\n  Excluded everywhere: ${plan.exclusions.map((e) => e.instrumentId).join(', ')}`);
}
