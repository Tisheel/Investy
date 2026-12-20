import { getLatestBhavcopy, toPrice } from './nse.js';

/**
 * Instruments that NSE lists under a dedicated bhavcopy series, so one generic
 * scraper covers them: REITs (RR), InvITs (IV), G-Secs (GS), SGBs (GB).
 * Only securities that traded on the bhavcopy date appear.
 */
function seriesScraper({ id, description, series, enrich = () => ({}) }) {
  return {
    id,
    description,
    async run() {
      const bhav = await getLatestBhavcopy();
      const records = bhav.rows
        .filter((r) => series.includes(r.SERIES))
        .map((r) => ({ symbol: r.SYMBOL, ...enrich(r.SYMBOL), price: toPrice(r) }));
      return {
        records,
        asOf: bhav.date,
        sources: [bhav.url],
        warnings: ['Only securities that traded on the bhavcopy date are included'],
      };
    },
  };
}

/** "718GS2033" -> 7.18% G-Sec maturing 2033 */
export function decodeGsec(symbol) {
  const m = /^(\d{3,4})GS(\d{4})/.exec(symbol);
  return m ? { couponRate: Number(m[1]) / 100, maturityYear: Number(m[2]) } : { couponRate: null, maturityYear: null };
}

export const reits = seriesScraper({
  id: 'reits',
  description: 'Real Estate Investment Trusts listed on NSE',
  series: ['RR'],
});

export const invits = seriesScraper({
  id: 'invits',
  description: 'Infrastructure Investment Trusts listed on NSE',
  series: ['IV'],
});

export const governmentSecurities = seriesScraper({
  id: 'government-securities',
  description: 'Central government bonds (G-Secs) traded on NSE',
  series: ['GS'],
  enrich: decodeGsec,
});

export const sovereignGoldBonds = seriesScraper({
  id: 'sovereign-gold-bonds',
  description: 'Sovereign Gold Bonds traded on NSE (secondary market; new issues are paused)',
  series: ['GB'],
});
