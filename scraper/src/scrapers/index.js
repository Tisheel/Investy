import etfs from './etfs.js';
import { governmentSecurities, invits, reits, sovereignGoldBonds } from './exchangeSeries.js';
import fixedDeposits from './fixedDeposits.js';
import mutualFunds from './mutualFunds.js';
import mutualFundReturns from './mutualFundReturns.js';
import smallSavings from './smallSavings.js';

/**
 * Every scraper exports { id, description, run() }.
 * run() resolves to { records, asOf, sources, warnings? } and throws on total failure.
 * Each scraper's output is written to data/<id>.json.
 */
export const SCRAPERS = [
  mutualFunds,
  mutualFundReturns,
  fixedDeposits,
  smallSavings,
  etfs,
  reits,
  invits,
  governmentSecurities,
  sovereignGoldBonds,
];
