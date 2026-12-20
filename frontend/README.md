# INVESTY frontend

React + Vite. The user-facing site, plus a developer lab for the recommendation engine.

| Route | Page | Files |
|---|---|---|
| `#/` | Landing page (from the design preview) | `src/pages/Landing.jsx` |
| `#/survey` | 8-step survey + review; posts to `/api/recommendations` | `src/pages/Survey.jsx`, `src/survey/` |
| `#/plan` | The roadmap: headline, where the money goes, step-by-step instruments with specific products, compare | `src/pages/Roadmap.jsx` |
| `#/lab` | Developer view: upload or edit profile JSON, Simple and Detailed plan views | `src/pages/Lab.jsx` |

**Theme.** `src/site.css`, scoped under `.site` so the lab keeps its own styles. Data colours stay on the validated palette (Equity blue, Debt orange, Gold aqua); the greens are for the brand only.

**Survey.** Questions follow `docs/user-survey-requirements.md`. `src/survey/model.js` holds the defaults, per-step checks, the conversion to the engine's `{ profile, request }`, and the mapping of server validation errors back to the right step. The engine re-validates everything and does every calculation; the survey does no maths. Answers and the last plan are kept in `sessionStorage`: they survive a refresh and are gone when the tab closes. "Try an example" on step 1 fills in a sample profile.

## Lab (#/lab)

The original plan viewer, kept for development.

## Run

The backend must be running first (`cd backend && npm start`, port 4000).

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173
```

`/api` calls are proxied to `http://localhost:4000` (override with `BACKEND_URL`).

### Use

1. **Load a profile**: drop a `.json` file, paste or edit JSON, or pick a sample. "Download a template file" gives you a filled-in example to edit. Accepts `{ profile, request }` or a bare profile.
2. **Set the request**: horizon in years, an optional monthly amount (blank means full capacity), an optional lump sum.
3. **Generate plan**. Validation errors list every bad field.

Shortcut links (open the lab): `http://localhost:5173/?sample=userA` (also `userB`, `retiree`) load a sample and generate straight away.

## What's on screen

**Simple view (default)** answers three questions in plain language:
1. **How much to invest**: one headline number and a sentence explaining where it comes from.
2. **Where it goes**: numbered steps (safety net → near-term savings → long-term growth). Each instrument card has the amount, what the instrument is in one sentence, why it was chosen, and what to keep in mind (lock-in and main risks).
3. **Why not others**: one reason for each option that was left out, collapsed by default.

Only warnings that need action are shown up front; informational notes are collapsed. Add `&view=detailed` to a link to open the Detailed view.

**Detailed view** shows everything the engine returns, for checking and debugging:

| Section | Shows |
|---|---|
| Status + things to know | Plan status and every flag, as icon + label + colour |
| Summary tiles | Income, surplus, capacity, emergency fund, EMI load |
| Monthly cash flow | Where income goes, on one baseline |
| Risk profile | Stated → tolerance → capacity → the level used, with reasons |
| Whole plan by asset class | Monthly and lump sum split across equity / debt / gold / unallocated |
| One card per bucket | Target mix, allocation table (click a row for reasons, risks, return basis, specific products), money moved between asset classes, unallocated money, projection |
| Collapsible sections | Excluded instruments with reasons, assumptions and data sources, raw JSON |

Colours: equity, debt and gold use the first three validated default categorical slots (blue, orange, aqua). Status colours are reserved and always paired with an icon and label. Light and dark mode follow the OS setting.

Nothing is calculated in the browser: every number comes from the backend.

## Specific products and comparison

- Every instrument card shows **Our pick** (marked ★ Best) and the next two, with the figure each was ranked by, a **Details ↗** link (fund house, bank, NSE or official scheme page) and how they were picked.
- **See all N and compare** opens the full ranked list (searchable). Under "Why not other options?", **See options** does the same for instruments the plan did not choose, such as bank FDs and Sovereign Gold Bonds.
- Tick **Compare** on up to 4 products from any card or list. A tray appears at the bottom; **Compare side by side** shows type, provider, ranking, past returns (1/3/5 years), interest rate or yield, price, risk, lock-in, early withdrawal, government backing and links, with the best value in each row marked.
