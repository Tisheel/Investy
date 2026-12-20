import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvToObjects } from '../src/lib/csv.js';
import { toIsoDate, toNumber } from '../src/lib/parse.js';
import { parseTenure } from '../src/lib/tenure.js';
import { decodeGsec } from '../src/scrapers/exchangeSeries.js';
import { parseRateTable } from '../src/scrapers/fixedDeposits.js';
import { parseNavAll } from '../src/scrapers/mutualFunds.js';

test('parseTenure handles common bank tenure labels', () => {
  const cases = {
    '7 days to 45 days': [7, 45],
    '1 Year to less than 2 years': [365, 729],
    '211 days to less than 1 year': [211, 364],
    '5 years and up to 10 years': [1825, 3650],
    '7 - 14 days': [7, 14],
    '61 to 90 Days': [61, 90],
    '1 year 1 day - 15 months': [366, 450],
    '444 days': [444, 444],
    // HDFC-style labels
    '90 days <= 6 months': [90, 180],
    '6 months 1 day <=9 months': [181, 270],
    '1 Year to < 15 months': [365, 449],
    '2 Years 11 Months (35 months)': [1060, 1060],
    '2 Years 11 Months 1 day <= 3 Year': [1061, 1095],
  };
  for (const [label, [min, max]] of Object.entries(cases)) {
    assert.deepEqual(parseTenure(label), { minDays: min, maxDays: max }, label);
  }
});

test('parseRateTable reads rates before and after the tenure column', () => {
  const sbi = [
    ['Tenors', 'Public', 'Senior Citizen'],
    ['7 days to 45 days', '3.05', '3.55'],
    ['5 years and up to 10 years', '6.05', '7.05*'],
  ];
  assert.deepEqual(
    parseRateTable(sbi).map((r) => [r.generalRate, r.seniorCitizenRate]),
    [[3.05, 3.55], [6.05, 7.05]],
  );

  const icici = [['4.75%', '5.25%', '61 to 90 Days', '5.25%', '5.75%']];
  const [row] = parseRateTable(icici);
  assert.equal(row.tenure, '61 to 90 Days');
  assert.equal(row.generalRate, 4.75);
  assert.equal(row.seniorCitizenRate, 5.25);

  for (const [general, senior] of [['6.5% HIGHEST', '7.1% HIGHEST'], ['6.5%HIGHEST', '7.1%HIGHEST']]) {
    const [badged] = parseRateTable([[general, senior, '3 Years 1 Day to 5 Years', '6.55%', '6.55%']]);
    assert.equal(badged.generalRate, 6.5);
    assert.equal(badged.seniorCitizenRate, 7.1);
  }
});

test('parseNavAll parses sections, fund houses and the Plan/Option columns', () => {
  const text = [
    'Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date',
    ' ',
    "Open Ended Schemes(Children’s Fund - Childrens' Fund)",
    ' ',
    'Axis Mutual Fund',
    ' ',
    "135762;INF846K01WO1;-;Axis Children's Fund;Direct Plan;Growth Option;31.7989;18-Dec-2026",
    "135763;INF846K01WS2;INF846K01WQ6;Axis Children's Fund;Direct Plan;IDCW Option;N.A.;17-Dec-2026",
    '106290;INF109K01KM3;-;Old Interval Fund;;;10.7894;26-Sep-2017',
  ].join('\r\n');

  const { records, latestDate } = parseNavAll(text);
  assert.equal(records.length, 3);
  assert.deepEqual(records.map((r) => r.isActive), [true, true, false]);
  assert.equal(records[2].plan, null);
  assert.equal(latestDate, '2026-12-18');
  assert.deepEqual(records[0], {
    schemeCode: 135762,
    schemeName: "Axis Children's Fund",
    fundHouse: 'Axis Mutual Fund',
    schemeType: 'Open Ended Schemes',
    category: "Children’s Fund - Childrens' Fund",
    assetClass: 'Children’s Fund',
    subCategory: "Childrens' Fund",
    plan: 'Direct Plan',
    option: 'Growth Option',
    isinGrowth: 'INF846K01WO1',
    isinDivReinvestment: null,
    nav: 31.7989,
    navDate: '2026-12-18',
    isActive: true,
  });
  assert.equal(records[1].nav, null);
  assert.equal(records[1].isinDivReinvestment, 'INF846K01WQ6');
});

test('csvToObjects trims NSE headers and handles quoted commas', () => {
  const rows = csvToObjects('SYMBOL, NAME OF COMPANY, SERIES\r\nABC,"Foo, Bar Ltd",EQ\r\n\r\n');
  assert.deepEqual(rows, [{ SYMBOL: 'ABC', 'NAME OF COMPANY': 'Foo, Bar Ltd', SERIES: 'EQ' }]);
});

test('small parsing helpers', () => {
  assert.equal(toIsoDate('18-Dec-2026'), '2026-12-18');
  assert.equal(toIsoDate('08-Jan-02'), '2002-01-08');
  assert.equal(toNumber('1,234.50'), 1234.5);
  assert.equal(toNumber('-'), null);
  assert.deepEqual(decodeGsec('718GS2033'), { couponRate: 7.18, maturityYear: 2033 });
});

import { annualisedReturn, buildReturns, yearsBefore } from '../src/scrapers/mutualFundReturns.js';

test('yearsBefore handles leap days', () => {
  assert.equal(yearsBefore('2026-12-18', 3), '2023-12-18');
  assert.equal(yearsBefore('2028-02-29', 1), '2027-02-28');
});

test('annualisedReturn computes CAGR from actual dates', () => {
  // 100 -> 121 over exactly two years (731 days incl. a leap day ≈ 2.0014 yrs) ≈ 10%/yr
  assert.ok(Math.abs(annualisedReturn(100, '2024-01-01', 121, '2026-01-01') - 0.1) < 0.001);
  assert.equal(annualisedReturn(100, '2025-01-01', 100, '2026-01-01'), 0);
  assert.equal(annualisedReturn(0, '2025-01-01', 100, '2026-01-01'), null);
  assert.equal(annualisedReturn(10, '2025-01-01', 100, '2026-01-01'), null); // +900% in a year: NAV reset, rejected
});

test('buildReturns joins history by scheme code and skips inactive schemes', () => {
  const latest = [
    { schemeCode: 1, nav: 110, navDate: '2026-12-18', isActive: true },
    { schemeCode: 2, nav: 50, navDate: '2026-12-18', isActive: false },
    { schemeCode: 3, nav: 20, navDate: '2026-12-18', isActive: true },
  ];
  const history = { '1y': new Map([[1, { nav: 100, navDate: '2025-12-18' }], [2, { nav: 40, navDate: '2025-12-18' }]]), '3y': new Map(), '5y': new Map() };
  const { records } = buildReturns(latest, history);
  assert.equal(records.length, 1);
  assert.equal(records[0].schemeCode, 1);
  assert.ok(Math.abs(records[0].return1y - 0.1) < 0.001);
  assert.equal(records[0].return3y, null);
});
