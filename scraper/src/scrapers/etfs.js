import { csvToObjects } from '../lib/csv.js';
import { fetchText } from '../lib/http.js';
import { toIsoDate, toNumber } from '../lib/parse.js';
import { getLatestBhavcopy, indexBySymbol, NSE_ARCHIVE, toPrice } from './nse.js';

const LIST_URL = `${NSE_ARCHIVE}/content/equities/eq_etfseclist.csv`;

export default {
  id: 'etfs',
  description: 'NSE-listed ETFs (equity, gold, silver, debt, international) with latest price',
  async run() {
    const [listText, bhav] = await Promise.all([fetchText(LIST_URL), getLatestBhavcopy()]);
    const prices = indexBySymbol(bhav.rows);

    const records = csvToObjects(listText).map((r) => ({
      symbol: r.Symbol,
      name: r.SecurityName,
      underlying: r['Underlying Asset'] || null,
      underlyingIndex: r['Underlying Key'] || null,
      assetClass: r['ETF Underlying'] || null, // EQUITY, GOLD, SILVER, DEBT, ...
      isin: r.ISINNumber,
      listingDate: toIsoDate(r.DateofListing),
      faceValue: toNumber(r.FaceValue),
      marketLot: toNumber(r.MarketLot),
      price: toPrice(prices.get(r.Symbol)),
    }));

    const unpriced = records.filter((r) => !r.price).length;
    return {
      records,
      asOf: bhav.date,
      sources: [LIST_URL, bhav.url],
      warnings: unpriced ? [`${unpriced} ETFs did not trade on ${bhav.date} (price is null)`] : [],
    };
  },
};
