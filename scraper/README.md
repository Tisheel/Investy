# investy-scraper

Collects data on Indian investment instruments and writes one JSON file per instrument to `data/`. Direct stocks and derivatives are deliberately out of scope.

## Setup

Requires **Node.js 22.15 or later** (for `--use-system-ca`, see below).

```bash
cd scraper
npm install
npm run scrape                              # all datasets
npm run scrape -- mutual-funds etfs         # only some
npm start                                   # run now, then every 24 h (SCRAPE_INTERVAL_HOURS)
npm test                                    # parser unit tests
```

`OUTPUT_DIR` overrides the output folder.

## Datasets

| File | Contents | Source | Refresh |
|---|---|---|---|
| `mutual-funds.json` | All ~14.5k schemes: AMC, SEBI category, plan, option, ISINs, latest NAV | AMFI `NAVAll.txt` | Daily |
| `fixed-deposits.json` | Retail FD rates (< ₹3 cr) by tenure, general and senior citizen, with tenure as a day range | Bank websites (`src/config/banks.js`) | When banks revise |
| `small-savings.json` | PPF, SSY, SCSS, NSC, KVP, MIS, post office TD/RD/savings | **Hand-maintained** `src/config/small-savings.json` | Quarterly |
| `etfs.json` | NSE ETFs with underlying and asset class, plus end-of-day price | NSE ETF list + bhavcopy | Trading days |
| `reits.json`, `invits.json` | Listed REITs / InvITs | NSE bhavcopy (series RR / IV) | Trading days |
| `government-securities.json` | G-Secs with coupon and maturity year decoded from the symbol | NSE bhavcopy (series GS) | Trading days |
| `sovereign-gold-bonds.json` | SGBs on the secondary market | NSE bhavcopy (series GB) | Trading days |

Every file has the same envelope:

```json
{ "dataset": "etfs", "fetchedAt": "...", "asOf": "2026-12-18", "sources": [...], "warnings": [...], "count": 369, "records": [...] }
```

`data/_manifest.json` records the status of each dataset (`ok`, `ok_with_warnings`, `failed`), its last success time and any error. If a scraper fails, its previous JSON file is left in place.

## Notes

- **`--use-system-ca`**: some government sites (e.g. nsiindia.gov.in) serve an incomplete TLS certificate chain that Node's bundled CA list rejects. The flag makes Node use the OS trust store, as browsers do. It doesn't disable verification.
- **Mutual funds**: AMFI keeps matured and merged schemes in the file with their last NAV. `isActive` is `false` when a scheme has no NAV within 30 days of the latest date; filter on it.
- **Exchange-series datasets** (REITs, InvITs, G-Secs, SGBs) only include securities that traded on the bhavcopy date.
- **Small savings rates** have no machine-readable official source, so they're kept by hand. The scraper warns once the configured quarter has ended. Update the file when the Finance Ministry announces each quarter's rates (around the last day of the quarter).
- **Adding a bank**: add an entry to `src/config/banks.js` and run `npm run scrape -- fixed-deposits`. The generic table parser handles pages whose retail-rate table is plain HTML. Pages that build tables with JavaScript need a headless browser.

## Not yet covered

NPS fund NAVs, corporate bonds and NCDs, T-Bills and SDLs (when listed they appear in other NSE files), PMS/AIF data (no free source), and mutual fund metadata like expense ratio, AUM and returns (in AMC factsheets or paid APIs).

## Layout

```
src/
  index.js            CLI entry (one-off run)
  service.js          interval scheduler
  runner.js           runs scrapers, writes files and manifest
  scrapers/           one module per source: { id, description, run() }
  config/             bank list, small savings rates
  lib/                http (retry/backoff), csv, html tables, tenure parsing, output
test/                 parser unit tests
```

Before going live, check each site's terms of use and keep request rates low. AMFI and NSE publish these files for public download, but bank pages are covered by their own terms.
