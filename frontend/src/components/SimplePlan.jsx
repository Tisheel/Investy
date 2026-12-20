import { useState } from 'react';
import { AllProductsModal, ProductPicks } from './Products';
import { ASSET_COLOR, ASSET_LABEL, SEVERITY, inr, inrShort, months } from '../format';

const RISK_WORDS = { 1: 'Very safe', 2: 'Low risk', 3: 'Moderate risk', 4: 'Higher risk', 5: 'High risk' };
const RISK_LEVEL_TEXT = {
  LOW: 'We kept this plan cautious',
  MODERATE: 'We took a balanced approach',
  HIGH: 'We leaned towards growth',
};

function lockInText(m) {
  if (!m) return 'You can take your money out anytime.';
  return `Your money is locked for ${months(m).replace('yrs', 'years').replace('yr', 'year')}.`;
}

function stepTitle(b, horizon) {
  if (b.type === 'EMERGENCY') return 'Build your safety net';
  if (b.type === 'NEAR_TERM') return `Save for ${b.label.replace(/^Upcoming:\s*/, '')}`;
  if (b.type === 'LONG_TERM_GROWTH') return `Grow your wealth for ${horizon} years`;
  return b.label;
}

/** Plain-language reasons first; the return figure (a "… a year …" line) last. */
function reasonsFirst(reasons) {
  const isReturn = (r) => /a year/.test(r);
  return [...reasons.filter((r) => !isReturn(r)), ...reasons.filter(isReturn)];
}

function money(a) {
  const parts = [];
  if (a.monthly) parts.push(<span key="m"><strong className="num">{inr(a.monthly)}</strong> <span className="muted">/ month</span></span>);
  if (a.lumpSum) parts.push(<span key="l"><strong className="num">{inr(a.lumpSum)}</strong> <span className="muted">one-time</span></span>);
  return parts.reduce((acc, p, i) => (i ? [...acc, <span key={`s${i}`} className="muted"> + </span>, p] : [p]), []);
}

function InstrumentCard({ a }) {
  return (
    <div className="inst-card">
      <h3>{a.name}</h3>
      <div className="row small muted" style={{ marginTop: 2 }}>
        <span><span className="swatch" style={{ background: ASSET_COLOR[a.assetClass] }} />{ASSET_LABEL[a.assetClass]}</span>
        <span>·</span>
        <span>{RISK_WORDS[a.riskLevel]}</span>
        {a.governmentBacked && <><span>·</span><span>Government-backed</span></>}
      </div>
      <div style={{ fontSize: 18, marginTop: 8 }}>{money(a)}</div>

      <p className="small" style={{ marginTop: 8 }}>{a.description}</p>
      <ProductPicks a={a} />

      {a.ai?.picked && a.ai.reason && (
        <div className="why ai-why">
          <div className="small label-ai">✦ Why the AI advisor picked it{a.ai.role === 'PRIMARY' ? ' · main pick' : a.ai.role === 'SECONDARY' ? ' · second pick' : ''}</div>
          <p className="small">{a.ai.reason}</p>
        </div>
      )}
      {a.ai && !a.ai.picked && a.ai.note && <p className="small muted" style={{ marginTop: 10 }}>{a.ai.note}</p>}

      <div className="why">
        <div className="small label-good">{a.ai?.picked ? 'The facts behind it' : 'Why we chose it'}</div>
        <ul className="small">{reasonsFirst(a.whySuitable).slice(0, 3).map((w, i) => <li key={i}>{w}</li>)}</ul>
      </div>
      <div className="why">
        <div className="small label-warn">Keep in mind</div>
        <ul className="small">
          <li>{lockInText(a.lockInMonths)}</li>
          {a.risks.slice(0, 2).map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      </div>
    </div>
  );
}

const mixText = (m) => ['EQUITY', 'DEBT', 'GOLD'].filter((c) => m[c] > 0).map((c) => `${m[c]}% ${ASSET_LABEL[c].toLowerCase()}`).join(' · ');

/** The AI's asset mix for a step, and the rule-based one when they differ. */
function MixLine({ mix, baseline }) {
  const same = ['EQUITY', 'DEBT', 'GOLD'].every((c) => mix[c] === baseline[c]);
  return (
    <p className="small muted" style={{ marginTop: 4 }}>
      Mix: <strong>{mixText(mix)}</strong>
      {same ? ' (same as the rule-based plan)' : ` · the rule-based plan had ${mixText(baseline)}`}
    </p>
  );
}

function ProjectionLine({ p, horizon }) {
  const { low, base, high } = p.scenarios;
  const allFixed = low.projectedValue === high.projectedValue;
  return (
    <div className="card projection">
      <p>
        In {horizon} years this could grow to about <strong>{inrShort(base.projectedValue)}</strong>
        {!allFixed && <span className="muted"> (between {inrShort(low.projectedValue)} and {inrShort(high.projectedValue)})</span>}. You would have put in{' '}
        {inrShort(p.totalInvested)}.
      </p>
      <p className="small muted" style={{ marginTop: 4 }}>
        That's about {inrShort(base.inTodaysRupees)} in today's money.{' '}
        {allFixed
          ? "Based on today's fixed rates, which the government or banks can change for new deposits."
          : 'Not guaranteed: market-linked returns can be lower.'}
      </p>
    </div>
  );
}

/** hideHero: the page draws its own headline (the themed roadmap page does). */
export default function SimplePlan({ plan, hideHero = false }) {
  const [browse, setBrowse] = useState(null);
  const s = plan.summary;
  const horizon = plan.request?.horizonYears;

  // Non-ready plans: one clear message and nothing else.
  if (plan.status !== 'READY') {
    if (hideHero) return null;
    const blockers = plan.flags.filter((f) => f.severity !== 'INFO');
    return (
      <div className="card hero">
        <h1>{plan.status === 'DEBT_FIRST' ? 'Pay off your credit card first' : plan.status === 'NO_CAPACITY' ? 'There is nothing to invest yet' : 'We can\'t plan for you yet'}</h1>
        {plan.nextStep && <p style={{ marginTop: 8 }}>{plan.nextStep}</p>}
        <ul className="small" style={{ marginTop: 12 }}>{blockers.map((f, i) => <li key={i}>{f.message}</li>)}</ul>
      </div>
    );
  }

  const totalMonthly = plan.totals.monthly;
  const totalLump = plan.totals.lumpSum;
  const important = plan.flags.filter((f) => f.severity !== 'INFO');
  const notes = plan.flags.filter((f) => f.severity === 'INFO');
  const riskReasons = plan.riskProfile.reasons.filter((r) => !/matches your scenario|No major constraints/.test(r)).slice(0, 3);
  const notChosen = [
    ...plan.buckets.flatMap((b) => (b.alternativesConsidered || []).map((x) => ({ id: x.instrumentId, name: x.name, why: 'Suitable, but the options above fit you slightly better.' }))),
    ...plan.exclusions.map((e) => ({ id: e.instrumentId, name: e.name, why: e.reasons[0] })),
  ].filter((x, i, arr) => arr.findIndex((y) => y.id === x.id) === i);
  // Same horizon and senior flag the plan used, so FD tenures and G-Sec maturities match.
  const anyQuery = plan.buckets.flatMap((b) => b.allocations).find((a) => a.products?.query)?.products.query;
  const browseQuery = { horizonMonths: horizon * 12, senior: anyQuery?.senior ?? false };

  return (
    <div className="stack">
      {/* 1. The headline */}
      {!hideHero && <div className="card hero">
        <div className="muted small">Your plan</div>
        <h1 className="hero-number">
          Invest {inr(totalMonthly)} a month{totalLump > 0 ? ` and ${inr(totalLump)} once` : ''}
        </h1>
        <p style={{ marginTop: 8 }}>
          You take home {inr(s.monthlyIncome)}. After {inr(s.essentialOutflow)} for expenses, EMIs and commitments, and {inr(s.cashBuffer)} kept aside as a cushion,{' '}
          <strong>{inr(s.monthlyCapacity)}</strong> is free to invest each month.
        </p>
      </div>}

      {/* 2. Only what needs attention */}
      {important.length > 0 && (
        <div className="stack-sm">
          {important.map((f, i) => (
            <div key={i} className="flag">
              <span className="icon" style={{ background: SEVERITY[f.severity].color }} aria-hidden>{SEVERITY[f.severity].icon}</span>
              <p className="small"><strong>{SEVERITY[f.severity].label}:</strong> {f.message}</p>
            </div>
          ))}
        </div>
      )}

      {/* 3. Why the plan looks the way it does */}
      <div className="card">
        <h2>{RISK_LEVEL_TEXT[plan.riskProfile.effective]} ({plan.riskProfile.effective.toLowerCase()} risk)</h2>
        {riskReasons.length > 0 ? (
          <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{riskReasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        ) : (
          <p className="small muted" style={{ marginTop: 6 }}>Your answers and your finances both support this level.</p>
        )}
      </div>

      {/* 4. The steps and the instruments in each */}
      {plan.buckets.map((b, idx) => (
        <div key={b.id} className="stack-sm">
          <div className="step-head">
            <span className="step-num">{idx + 1}</span>
            <div>
              <h2>{stepTitle(b, horizon)}</h2>
              <p className="small muted">{b.notes.join(' ')}</p>
            </div>
          </div>
          {b.aiReasoning && (
            <div className="ai-step">
              <p className="small"><span className="label-ai">✦ AI advisor</span> {b.aiReasoning}</p>
              {b.baselineAssetMix && <MixLine mix={b.assetMix} baseline={b.baselineAssetMix} />}
            </div>
          )}
          <div className="inst-grid">
            {b.allocations.map((a) => <InstrumentCard key={a.instrumentId} a={a} />)}
          </div>
          {b.unallocated?.length > 0 && (
            <p className="small muted">{b.unallocated.map((u) => `${inr(u.amount)}${u.fundingType === 'monthly' ? '/month' : ''} not invested: ${u.reason}`).join(' ')}</p>
          )}
          {b.redistributions?.some((r) => r.from === 'EQUITY') && (
            <p className="small muted">None of the equity (stock market) options fit your choices, so that share goes into the safer options above instead.</p>
          )}
          {b.projection && <ProjectionLine p={b.projection} horizon={horizon} />}
        </div>
      ))}

      {/* 5. What was left out, and why */}
      {notChosen.length > 0 && (
        <details className="card">
          <summary>Why not other options? ({notChosen.length})</summary>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {notChosen.map((x) => (
              <li key={x.id} style={{ marginBottom: 4 }}>
                <strong>{x.name}:</strong> {x.why}{' '}
                <button className="btn link small" onClick={() => setBrowse(x)}>See options</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {browse && <AllProductsModal instrumentId={browse.id} name={browse.name} query={browseQuery} onClose={() => setBrowse(null)} />}

      {notes.length > 0 && (
        <details className="card">
          <summary>Other notes ({notes.length})</summary>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{notes.map((f, i) => <li key={i}>{f.message}</li>)}</ul>
        </details>
      )}

      {!hideHero && <p className="muted small">{plan.disclaimers[0]}</p>}
    </div>
  );
}
