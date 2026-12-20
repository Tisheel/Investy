import { BANKS } from '../config/banks.js';
import { extractTables } from '../lib/html.js';
import { fetchText } from '../lib/http.js';
import { parseTenure } from '../lib/tenure.js';

const TENURE_CELL = /\b(days?|months?|years?|yrs?)\b/i;
// "6.5", "6.50%", "7.05*", and rates with a badge after them like "6.5% HIGHEST".
const RATE_CELL = /^\s*(\d{1,2}(?:\.\d{1,2})?)\s*%?\s*\**\s*(?:[A-Za-z][A-Za-z ]*)?$/;

/**
 * Turn an FD rate table into rows. Works for layouts where each row has one
 * tenure cell and the first two rate cells are general and senior-citizen rates,
 * whether the rates come after the tenure (SBI, HDFC) or around it (ICICI).
 */
export function parseRateTable(rows) {
  const out = [];
  for (const cells of rows) {
    const tenureIdx = cells.findIndex((c) => TENURE_CELL.test(c));
    if (tenureIdx < 0) continue;

    const rates = cells
      .filter((_, i) => i !== tenureIdx)
      .map((c) => RATE_CELL.exec(c)?.[1])
      .filter(Boolean)
      .map(Number)
      .filter((n) => n > 0 && n < 15);
    if (rates.length === 0) continue;

    const tenure = cells[tenureIdx];
    out.push({
      tenure,
      ...parseTenure(tenure),
      generalRate: rates[0],
      seniorCitizenRate: rates[1] ?? null,
    });
  }
  return out;
}

async function scrapeBank(bank) {
  const tables = extractTables(await fetchText(bank.url));
  const table = tables[bank.tableIndex ?? 0];
  if (!table) throw new Error(`table #${bank.tableIndex ?? 0} not found (page has ${tables.length} tables)`);
  const rows = parseRateTable(table);
  if (rows.length === 0) throw new Error('no rate rows parsed; page layout may have changed');
  return rows.map((row) => ({
    bankId: bank.id,
    bankName: bank.name,
    bankType: bank.type,
    ...row,
    sourceUrl: bank.url,
  }));
}

export default {
  id: 'fixed-deposits',
  description: 'Retail FD interest rates (< ₹3 crore) by bank and tenure',
  async run() {
    const results = await Promise.allSettled(BANKS.map(scrapeBank));
    const records = [];
    const warnings = [];
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') records.push(...result.value);
      else warnings.push(`${BANKS[i].name}: ${result.reason.message}`);
    });
    if (records.length === 0) throw new Error(`All banks failed: ${warnings.join('; ')}`);
    return {
      records,
      asOf: new Date().toISOString().slice(0, 10),
      sources: BANKS.map((b) => b.url),
      warnings,
    };
  },
};
