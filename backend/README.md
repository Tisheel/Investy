# INVESTY backend: recommendation engine

Deterministic core that turns a user's survey answers into a suggested set of investment instruments and a rupee allocation. No database, API or AI yet: those layers sit on top of `recommend()`.

## Run

Requires Node.js 22+.

```bash
cd backend
npm install
npm test                       # 93 unit + integration tests
npm run demo                   # plans for the sample profiles, using scraper/data
npm run demo -- userB --json   # full JSON plan for one sample
```

`INSTRUMENT_DATA_DIR` overrides where scraped data is read from (default `../scraper/data`).

## API

```bash
npm start        # http://localhost:4000 (PORT overrides)
```

No database or login yet. Every response is `{ success: true, data }` or `{ success: false, error: { code, message, details? } }`.

| Method | Path | What it does |
|---|---|---|
| GET | `/api/health` | Server status and which datasets are loaded (with their `asOf` dates) |
| GET | `/api/instruments` | The instrument catalogue (risk level, liquidity, lock-in, tax, limits) |
| GET | `/api/instruments/:id/products` | Every specific product for one instrument type, ranked, with links. Query: `horizonMonths` (FD tenure, G-Sec maturity; default 60), `senior=true` for senior-citizen FD rates |
| GET | `/api/samples` | Ready-made request bodies (`userA`, `userB`, `retiree`) to copy and edit |
| POST | `/api/recommendations` | Body `{ profile, request }` → plan |

Errors: `400 VALIDATION_ERROR` (with one `details` entry per bad field), `400 INVALID_JSON`, `413 PAYLOAD_TOO_LARGE`, `404 NOT_FOUND`, `500 INTERNAL_ERROR` (no internal details leaked).

Scraped data is loaded once at start-up. Restart the server after re-running the scraper.

## Use as a library

```js
const { recommend } = require('./src/services/recommendation/engine');
const { loadMarketData } = require('./src/services/catalogue/marketData');

const plan = recommend(profile, { horizonYears: 15, monthlyAmount: null, lumpSumAmount: 0 }, { marketData: loadMarketData() });
```

`profile` follows [docs/user-survey-requirements.md](../docs/user-survey-requirements.md); the exact schema is in `src/validators/profileSchema.js`. Invalid input throws `ValidationError` with a `details` list of `{ field, message }`.

## How a plan is built

```
survey answers
  → cash flow: surplus, 10% cash buffer, realistic monthly capacity
  → emergency target: 6 months of essential outflow (9 variable income, 12 retired, +2 with dependents, max 12)
  → risk: tolerance (stated preference, checked by scenario answers and experience)
          vs capacity (income stability, EMI load, dependents, emergency cover, age, surplus)
          effective = the lower of the two
  → profile flags (credit card debt, insurance gaps, high-interest loans, ...)
  → buckets: EMERGENCY → NEAR_TERM (each expense ≤ 36 months) → [future GOAL buckets] → LONG_TERM_GROWTH
  → per bucket: asset mix (horizon × effective risk)
              → hard eligibility filters per instrument
              → rank eligible instruments (post-tax return + documented adjustments)
              → allocate (top 2 per asset class, 60/40, contribution limits enforced)
  → projections (low / base / high, also in today's rupees)
```

### Statuses

| Status | Meaning |
|---|---|
| `READY` | Plan generated |
| `DEBT_FIRST` | Revolving credit card debt: clear it before investing; no allocations |
| `NO_CAPACITY` | No monthly capacity and no free savings |
| `UNSUPPORTED_RESIDENCY` | NRI: not supported in the prototype |

### Hard eligibility rules (`src/services/suitability/eligibility.js`)

An instrument is excluded from a bucket, with a stated reason, when any of these hold:
- instrument-specific rule fails (SCSS: age 60+ or retired 55+; ELSS: old tax regime only; SSY: daughter under 10)
- reserved for a goal type that does not exist yet (SSY)
- user wants government-backed only / interest-free only, and the instrument isn't
- instrument risk level is above the cap for the effective risk (LOW ≤ 3, MODERATE ≤ 4, HIGH ≤ 5)
- lock-in is longer than the user's tolerance, or longer than the bucket's horizon
- horizon is shorter than the instrument's minimum (e.g. equity needs 5 years, small cap 10)
- emergency money in an illiquid instrument
- instrument doesn't accept the bucket's kind of money (monthly vs lump sum)
- current rate data is missing

Ranking and the AI layer never override these.

### Allocation guarantees

- Monthly and lump-sum amounts in every bucket add up exactly to the bucket's money. Anything that couldn't be placed is listed under `unallocated` with a reason; it is never hidden.
- Percentages are given to one decimal place and add up to exactly 100.
- Total monthly allocation never exceeds realistic capacity, even with several buckets.
- An asset class with no eligible instrument passes its share to debt (`redistributions`), or reports it as unallocated.
- PPF and SSY annual limits and the SCSS lifetime limit are enforced, including across buckets.
- Same inputs, same data, same `now`: same plan.

## AI advisor (AI-first roadmap)

`POST /api/recommendations` is AI-first. The AI chooses the roadmap, and the deterministic engine sets the limits and computes every number.

1. **The engine analyses** cash flow, the emergency fund, risk (tolerance vs. capacity) and buckets. It works out the **decision space** for each bucket:
   - the eligible instruments, with real rates, returns, limits and top products;
   - the allowed asset-mix range: safety buckets are 100% debt; growth buckets allow equity from baseline −20 to +10 (max 80) and gold 0–15 (see `aiGuardrails` in `config/assumptions.js`);
   - a rule-based baseline.
2. **The AI decides** (`services/ai/`; Gemini by default, or Claude), through structured JSON output:
   - the strategy;
   - the mix per bucket;
   - up to 2 instruments per asset class (PRIMARY 60% / SECONDARY 40%);
   - a preferred product per pick;
   - plain-language reasons, key factors, how it differs from the baseline, and caveats.
3. **The engine validates** the decision (`validate.js`). It checks bucket ids, mix bounds, eligible ids only, contribution-type coverage, substitute groups and product ids. It also rejects rupee figures that are not in the brief and promised returns. On failure the AI gets the errors back for one repair attempt.
4. **The engine applies** the accepted decision and computes all amounts, caps and projections.

The plan carries `ai`:
- `{ used: true, strategy, strategyLabel, summary, keyFactors, deviationsFromBaseline, caveats, baseline, model, attempts }`, or
- `{ used: false, code, reason }` when it fell back to the rules plan (`AI_NOT_CONFIGURED`, `AI_BUSY`, `AI_TIMEOUT`, `AI_DECLINED`, `AI_INVALID`, `PLAN_ON_HOLD`, …).

Buckets get `baselineAssetMix` and `aiReasoning`. Allocations get `ai.{picked, role, reason}` and `products.aiChoiceId`.

Plans on hold (`DEBT_FIRST`, `NO_CAPACITY`, NRI) never call the AI. `?mode=rules` returns the rules-only plan.

**Providers.** Gemini is the default; Claude is also supported. Both go through the same brief, checks, repair retry and fallback.

**Setup (Gemini):** create a key at https://aistudio.google.com/apikey. Copy `.env.example` to `backend/.env`, put the key in `GEMINI_API_KEY=`, then restart the backend. `server.js` loads `backend/.env`; variables set in the shell win. `.env` is git-ignored. Without a key, everything works on the rules plan.

> **Free tier privacy:** Google's pricing page says free-tier content is used to improve its products, and paid-tier content is not. The brief sent to Gemini contains the person's financial answers (no names or contact details). For real users, use a paid (billing-enabled) key.

**Setup (Claude):** set `INVESTY_AI_PROVIDER=claude`, then run `ant auth login` (or set `ANTHROPIC_API_KEY`).

| Env var | Default | |
|---|---|---|
| `INVESTY_AI` | on | `off` disables the AI |
| `INVESTY_AI_PROVIDER` | `gemini` | or `claude` |
| `GEMINI_API_KEY` | (none) | or `GOOGLE_API_KEY` |
| `INVESTY_GEMINI_MODEL` | `gemini-3.8-flash` | stable, has a free tier |
| `INVESTY_GEMINI_THINKING` | `HIGH` | `LOW`/`MEDIUM` are faster |
| `INVESTY_GEMINI_MAX_TOKENS` | 32768 | includes thinking tokens |
| `INVESTY_AI_MODEL` | `claude-opus-5-5` | Claude only |
| `INVESTY_AI_EFFORT` | `high` | Claude only |
| `INVESTY_AI_MAX_TOKENS` | 16000 | Claude only |
| `INVESTY_AI_FALLBACKS` | on | Claude server-side refusal fallback (beta); `off` if rejected |
| `INVESTY_AI_TIMEOUT_MS` | 180000 | both |

Identical answers within an hour reuse the cached decision (in memory). The system prompt is prompt-cached. Expect roughly 30–90 s per new plan.

## Data: what's real and what's illustrative

| Source | Used for | Basis label in output |
|---|---|---|
| `scraper/data/small-savings.json` | PPF, NSC, SCSS, PO TD/RD rates | `OFFICIAL_RATE` |
| `scraper/data/fixed-deposits.json` | Best FD rate for the tenure (senior rates at 60+) | `BANK_PUBLISHED_RATE` |
| `scraper/data/government-securities.json` | G-Sec current yield near the horizon's end | `EXCHANGE_PRICE` |
| `scraper/data/mutual-funds.json` + `mutual-fund-returns.json` | Specific funds per type, ranked by past returns (see below) | `products.selection: BY_PAST_RETURNS` |
| `scraper/data/etfs.json` | ETFs ranked by traded value | `BY_TRADING_VOLUME` |
| `scraper/data/sovereign-gold-bonds.json` | SGB series ranked by price per gram | `BY_PRICE` |
| `src/config/assumptions.js` | Equity, debt-fund and gold return scenarios; inflation; all thresholds | `ILLUSTRATIVE_ASSUMPTION` |

## Specific products ("Our pick")

Each allocation carries `products`: `{ selection, method, caveat, total, items[], query }`. Every item has the same shape (`id, kind, name, provider, rank, best, headline, figures, link, note`), so any two can be compared. The engine still decides how much goes into which instrument type; products only answer "which one of this type" and never change the amounts. Ranking lives in `src/services/catalogue/products.js`:

| Type | Ranked by | Link |
|---|---|---|
| Nifty 50 index funds, gold funds | 3-year return (same index, so this mostly reflects cost and tracking) | Fund house site |
| Flexi, mid, small cap, ELSS | Average of 3- and 5-year yearly returns; funds without both are listed after | Fund house site |
| Liquid funds | 1-year return | Fund house site |
| Short duration, corporate bond funds | Average of 1- and 3-year returns | Fund house site |
| Bank FD | Highest rate for the tenure (senior rate at 60+) | The bank's own rate page |
| Sovereign Gold Bonds | Cheapest per gram among series with at least 10 trades on the data date | NSE quote |
| ETFs | Traded value on the data date | NSE quote |
| G-Secs | Maturity closest to the horizon | RBI Retail Direct |
| Small savings (PPF, NSC, SCSS, PO) | Single official scheme, not ranked (`best: false`) | India Post / NSI |

Returns come from AMFI NAV history (scraper dataset `mutual-fund-returns`; annualised, direct-growth plans). Closed-ended schemes and overseas fund-of-funds are excluded. Fund house URLs are in `src/config/links.js` (checked 2026-12-20); unknown fund houses fall back to AMFI. **Past returns are not a forecast**: projections still use the illustrative assumptions, not these returns.

## Adding a goal type later

Goals plug in as a new bucket builder in `src/services/allocation/buckets.js`, between near-term expenses and long-term growth. A goal bucket has the same shape (`monthly`, `lumpSum`, `horizonMonths`, `liquidityNeed`, plus `goalType`), so eligibility, ranking and allocation work unchanged. Instruments reserved for a goal (`goalOnly`, e.g. SSY for `CHILD_FUTURE`) become available automatically in buckets with that `goalType`.

## Layout

```
src/
  config/assumptions.js            every non-data number, versioned
  config/links.js                  fund house and official websites
  validators/profileSchema.js      survey + request schemas (Joi)
  utils/money.js                   exact rupee splitting, percentages
  services/
    financial/cashflow.js          surplus, capacity, emergency target
    financial/projections.js       FV formulas, scenarios, inflation
    suitability/riskProfile.js     tolerance vs capacity
    suitability/eligibility.js     hard rules
    suitability/scoring.js         ranking within an asset class
    catalogue/instruments.js       instrument catalogue
    catalogue/marketData.js        reads scraper JSON
    catalogue/resolve.js           expected returns from market data
    catalogue/products.js          specific products, ranked, with links
    allocation/buckets.js          funding order, asset mix
    allocation/allocator.js        rupee allocation, limits, fallbacks
    recommendation/flags.js        profile-level warnings
    recommendation/engine.js       recommend()
scripts/demo.js, scripts/samples/  sample profiles
tests/unit/                        Jest tests (fixtures in tests/fixtures)
```

## Known limitations

- Product ranking uses past returns only. Expense ratio, fund size, manager tenure and tracking error are not in the data yet. FD rates cover only the banks the scraper tracks (SBI, HDFC, ICICI).
- Tax treatment is simplified and used only for ranking (slab rate on interest, 12.5% on equity and gold gains). Not tax advice.
- Projections assume today's fixed rates hold, interest payouts are reinvested, and contributions stay level (they don't step up when the emergency fund is complete).
- Near-term buckets ignore returns when computing the monthly amount needed (deliberately conservative).
- Expenses more than 3 years away are flagged but not planned until goal support exists.
- Existing investments are collected but not yet used to rebalance the overall portfolio.
- Interest-free (e.g. Shariah) preference only excludes products; the catalogue has no Shariah-compliant debt alternative, so that share is left unallocated.
