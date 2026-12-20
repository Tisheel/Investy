# INVESTY: User Survey Requirements

**Status:** Agreed for the prototype (decisions in §6)
**Last updated:** 2026-12-20

## 1. Purpose

The user survey collects the information INVESTY's recommendation agent needs to suggest suitable investment instruments to a user.

**Design rule:** every question must do at least one of these:

- Decide whether an instrument is available or suitable for the user (eligibility).
- Change how much of their money should go into it (allocation).

If a question does neither, we don't ask it.

### Why this matters with our instrument data

The scraper datasets (`scraper/data/`) contain real instruments with real eligibility rules. Some answers directly include or exclude instruments:

| User answer | Effect on recommendations |
|---|---|
| Age 60 or older | SCSS becomes available; senior-citizen FD rates apply |
| Has a daughter under 10 | Sukanya Samriddhi Yojana (SSY) becomes available |
| NRI | Cannot open new PPF, NSC or SCSS accounts |
| Old vs new tax regime | Decides whether tax benefits of PPF, ELSS and NSC count at all |
| Big expense within 2 years | Money set aside for it goes only to liquid, low-risk instruments; no lock-in products and no equity |

## 2. Survey fields

**Legend:**

- **R**: required. Needed to generate a first roadmap.
- **O**: optional. Asked later to improve the roadmap.

### 2.1 About you

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Age | Integer | R | Investment horizon, risk capacity, SCSS and senior FD rates |
| Residency | Resident / NRI | R | PPF, NSC and SCSS eligibility |
| Employment type | Government salaried / Private salaried / Self-employed / Business owner / Freelance / Retired / Homemaker / Student | R | Income stability; whether they likely have EPF |
| Income stability | Fixed / Mostly stable / Variable | R | Emergency fund size, risk capacity |
| Tax regime | Old / New / Don't know | R | Value of tax-saving instruments |
| Tax slab (approx.) | Slab ranges | R | After-tax returns on FD interest and debt funds |

### 2.2 Family

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Marital status | Single / Married / Other | R | Household context |
| Spouse earning | Yes / No / N/A | R | Household income safety net |
| Number of dependents | Integer | R | Risk capacity, emergency fund size |
| Children | List of {age, gender} | O | SSY eligibility; future liquidity needs |
| Dependent parents | Yes / No | O | Possible medical liquidity needs |

### 2.3 Monthly cash flow

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Monthly take-home income | ₹ amount | R | Surplus calculation |
| Other monthly income (rent, freelance, etc.) | ₹ amount | O | Surplus calculation |
| Monthly expenses | ₹ amount | R | Surplus; emergency fund target |
| Total monthly EMIs | ₹ amount | R | Surplus; debt load |
| Other fixed commitments (rent, school fees, family support) | ₹ amount | R | Surplus calculation |

### 2.4 Current savings and investments

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Bank savings | ₹ amount | R | Readiness to invest |
| Of which emergency fund | ₹ amount | R | Emergency fund adequacy |
| Existing investments by category | List of {category, amount}: FD, Mutual funds, PPF, EPF, NPS, Gold, Stocks, Other. A rough total is acceptable. | R | Current allocation; avoids recommending more of what they already hold; retirement head start |
| EPF / NPS balance | ₹ amount | O | Retirement corpus already built |

### 2.5 Loans

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Loans | List of {type, outstanding, EMI, interest rate, months remaining} | O (total EMI is required in §2.3) | Paying off a high-interest loan may beat investing |
| Credit card balance carried over month to month | Yes / No | R | If yes, clearing it comes first: at ~36–42% interest, it beats any investment |

### 2.6 Protection

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Health insurance | Yes / No, cover amount | R | One hospital bill can wipe out the investments |
| Term life insurance | Yes / No (asked if they have dependents) | R | Protects dependents |

INVESTY flags protection gaps. It does not sell or recommend specific insurance products.

### 2.7 Upcoming needs

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Big expense in the next 3 years | Yes / No; if yes, list of {purpose, amount, when} | R | Money for these goes only to liquid, low-risk instruments |

### 2.8 Risk profile

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Self-rated risk preference | Low / Moderate / High | R | Stated risk preference |
| Scenario questions (2–3) | Multiple choice, e.g. "Your ₹1,00,000 fell to ₹80,000 in a month. You would: sell / wait / invest more" | R | People's self-ratings are often off; these check them |
| Instruments used before | Multi-select | R | Investment experience |

### 2.9 Preferences

| Field | Type / options | R/O | Why we need it |
|---|---|---|---|
| Lock-in tolerance | None / Up to 3 yrs / Up to 5 yrs / Up to 15 yrs (`NONE`, `UP_TO_3Y`, `UP_TO_5Y`, `UP_TO_15Y`) | R | PPF (15 yr), NSC and tax-saver FDs (5 yr), ELSS (3 yr) |
| Government-backed only | Yes / No | O | Narrows choices to PPF, NSC, SCSS, G-Secs and SGBs |
| Avoid interest-based products (e.g. Shariah-compliant) | Yes / No | O | Excludes FDs and bonds; keeps gold and equity |
| Involvement level | Hands-on / Hands-off | O | Index funds vs actively managed funds; number of products |

### 2.10 Goals

Asked after the profile. Goal-specific questions follow the main spec (Early Retirement, Grow My Money). The goal list may expand: see §6, decision 4.

## 3. Calculated values (never asked)

The financial engine calculates these from the answers. The user never enters them:

- Monthly surplus
- Savings rate
- EMI-to-income ratio
- Emergency fund coverage (months of expenses)
- Risk capacity score, kept separate from stated risk preference
- Realistic monthly investment capacity
- Red flags, e.g. no health cover, revolving credit card debt, no emergency fund

## 4. Survey flow

1. **Short survey (~15 questions, ~4 minutes):** R fields only. Enough to generate a first roadmap.
2. **Roadmap shown.**
3. **Detailed survey:** O fields, prompted afterwards, e.g. "Add your loan details for a sharper plan."

Long financial forms lose people. Showing a roadmap first gives them a reason to come back and fill in the rest.

## 5. How the agent uses the survey

1. **Hard eligibility filters:** age, residency, lock-in tolerance vs investment horizon, liquidity needs, interest-free preference, credit card debt.
2. **Ranking of eligible instruments** using our instrument datasets, risk capacity, goal horizon and preferences.
3. **Allocation** within the user's realistic monthly investment capacity (financial engine, deterministic).
4. **AI explanation:** why each instrument was included or excluded, in plain language.

The AI never invents user data, returns or instruments, and never overrides the hard eligibility filters.

## 6. Decisions

Decided 2026-12-20 for the prototype; can be revisited.

| # | Decision | Outcome |
|---|---|---|
| 1 | Take-home or gross income? | Take-home; tax regime asked separately |
| 2 | Support NRIs? | Resident-only; NRIs get a clear "not supported yet" result |
| 3 | Keep the insurance questions? | Yes; gaps are flagged, no products sold |
| 4 | Stay with two goals or add more? | Goals come later as new bucket types; the engine is built so they plug in (see `backend/README.md`) |
| 5 | Form or chat-style survey? | Structured form for R fields; AI for follow-up and clarification |

The engine's exact input schema is in `backend/src/validators/profileSchema.js`.
