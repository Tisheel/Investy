/**
 * Banks whose FD rate pages are scraped. Each page must contain an HTML <table>
 * of retail (< ₹3 crore) rates with a tenure column and general / senior-citizen
 * rate columns, in that relative order.
 *
 * To add a bank: add an entry, run `npm run scrape fixed-deposits`, and check the
 * output. If the retail table isn't the first one on the page, set `tableIndex`.
 * Pages that build their rate tables with JavaScript won't work with this
 * scraper; they need a headless browser (e.g. Playwright).
 */
export const BANKS = [
  {
    id: 'sbi',
    name: 'State Bank of India',
    type: 'public',
    url: 'https://sbi.co.in/web/interest-rates/deposit-rates/retail-domestic-term-deposits',
    tableIndex: 0,
  },
  {
    id: 'hdfc',
    name: 'HDFC Bank',
    type: 'private',
    url: 'https://www.hdfcbank.com/personal/save/deposits/fixed-deposit-interest-rate',
    tableIndex: 0,
  },
  {
    id: 'icici',
    name: 'ICICI Bank',
    type: 'private',
    url: 'https://www.icicibank.com/personal-banking/deposits/fixed-deposit/fd-interest-rates',
    tableIndex: 0,
  },
];
