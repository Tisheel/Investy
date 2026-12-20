import { useState } from 'react';
import { getRecommendation } from '../api';
import { StackedBar } from '../components/charts';
import { CompareProvider } from '../components/Products';
import SimplePlan from '../components/SimplePlan';
import { Brand, SiteFooter } from '../components/SiteChrome';
import { ASSET_CLASSES, ASSET_COLOR, ASSET_LABEL, inr, inrShort } from '../format';
import { go } from '../router';
import { clearAll, loadPlan, savePlan } from '../survey/storage';

const BLOCKED = {
  DEBT_FIRST: { title: 'First, clear your credit card.', em: 'Then we invest.' },
  NO_CAPACITY: { title: 'There is nothing to invest yet.', em: "Here's why." },
  UNSUPPORTED_RESIDENCY: { title: "We can't plan for you yet.", em: 'But we will.' },
};

/** The AI advisor's strategy, or why the rules engine chose instead. */
function AiStrategy({ ai }) {
  if (!ai) return null;
  if (!ai.used) {
    if (ai.code === 'PLAN_ON_HOLD') return null;
    return (
      <div className="ai-fallback" role="status">
        <span className="ai-fallback-icon" aria-hidden>i</span>
        <p><strong>Rule-based plan.</strong> {ai.reason} The numbers and safety checks are the same either way.</p>
      </div>
    );
  }
  return (
    <section className="ai-panel" aria-labelledby="ai-strategy-title">
      <div className="ai-panel-head">
        <span className="eyebrow"><span className="dot" /> Chosen by the AI advisor</span>
        <h2 id="ai-strategy-title">{ai.strategyLabel}</h2>
        <p className="ai-summary">{ai.summary}</p>
      </div>
      <div className="ai-grid">
        <div>
          <div className="ai-label">What shaped it</div>
          <ul className="ai-factors">
            {ai.keyFactors.map((f, i) => <li key={i}><strong>{f.factor}</strong> <span>{f.effect}</span></li>)}
          </ul>
        </div>
        <div>
          {ai.deviationsFromBaseline?.length > 0 && (
            <>
              <div className="ai-label">Where it differs from the rule-based plan</div>
              <ul>{ai.deviationsFromBaseline.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </>
          )}
          {ai.caveats?.length > 0 && (
            <>
              <div className="ai-label">Worth checking</div>
              <ul>{ai.caveats.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </>
          )}
        </div>
      </div>
      <p className="ai-how">
        How this works: an AI model{ai.provider ? ` (${ai.provider})` : ''} chose the strategy, the mix and the funds within safety limits set by INVESTY's planning engine. The engine checked every choice and worked out every rupee amount and projection. Educational planning, not SEBI-registered advice.
      </p>
    </section>
  );
}

/** Where the money goes, by asset class: one 100% bar per kind of money (monthly, one-time). */
function MoneySplit({ totals }) {
  const rows = [
    ['monthly', 'Every month', totals.monthly, totals.unallocatedMonthly],
    ['lumpSum', 'One-time', totals.lumpSum, totals.unallocatedLumpSum],
  ].filter(([, , amt, un]) => amt + un > 0);
  return (
    <div className="split-card">
      <div className="chart-head">WHERE YOUR MONEY GOES</div>
      {rows.map(([key, title, amt, un]) => {
        const segs = ASSET_CLASSES.map((c) => ({
          key: c,
          label: ASSET_LABEL[c],
          value: totals.byAssetClass[c]?.[key] || 0,
          color: ASSET_COLOR[c],
        }));
        if (un > 0) segs.push({ key: 'un', label: 'Not invested', value: un, color: 'var(--unallocated)', hatch: true });
        const total = amt + un;
        return (
          <div className="split-row" key={key}>
            <div className="split-title"><span>{title}</span><strong className="num">{inr(amt)}</strong></div>
            <StackedBar segments={segs} format={inr} legend={false} />
            <table className="split-table">
              <caption className="sr-only">{title}: amount by asset class</caption>
              <tbody>
                {segs.filter((s) => s.value > 0).map((s) => (
                  <tr key={s.key}>
                    <th scope="row"><span className={`swatch${s.hatch ? ' hatch' : ''}`} style={{ background: s.hatch ? undefined : s.color }} />{s.label}</th>
                    <td className="num">{inr(s.value)}</td>
                    <td className="num muted">{((s.value / total) * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      <p className="split-note">Equity grows most over time but swings in value. Debt is steadier. Gold balances both.</p>
    </div>
  );
}

export default function Roadmap() {
  const [saved, setSaved] = useState(() => loadPlan());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  if (!saved) {
    return (
      <div className="site roadmap-page">
        <div className="shell">
          <header className="nav"><Brand /><div className="actions"><a className="btn dark" href="#/survey">Start the survey ↗</a></div></header>
          <section className="empty-hero">
            <span className="eyebrow"><span className="dot" /> No roadmap yet</span>
            <h1>Answer a few questions. <em>Get your roadmap.</em></h1>
            <p>It takes about 5 minutes. Your answers stay in this browser tab.</p>
            <a className="btn mint" href="#/survey">Build my investment roadmap →</a>
          </section>
          <SiteFooter />
        </div>
      </div>
    );
  }

  const { plan, payload, createdAt } = saved;
  const ready = plan.status === 'READY';
  const s = plan.summary;
  const blocked = BLOCKED[plan.status];
  const blockers = plan.flags.filter((f) => f.severity !== 'INFO');
  const asOf = [...new Set((plan.dataSources || []).map((d) => d.asOf).filter(Boolean))].sort().pop();

  async function refresh() {
    setRefreshing(true);
    setError(null);
    try {
      const fresh = await getRecommendation(payload.profile, payload.request);
      const next = { plan: fresh, payload, createdAt: new Date().toISOString() };
      savePlan(next);
      setSaved(next);
    } catch (e) {
      setError(e);
    } finally {
      setRefreshing(false);
    }
  }

  function startOver() {
    clearAll();
    go('/survey');
  }

  return (
    <CompareProvider>
      <div className="site roadmap-page">
        <div className="shell">
          <header className="nav">
            <Brand />
            <div className="actions">
              <a className="login" href="#/survey">Edit answers</a>
              <button className="login" onClick={startOver}>Start over</button>
              <button className="btn dark" onClick={() => window.print()}>Save as PDF</button>
            </div>
          </header>

          <section className={`hero plan-hero${ready ? '' : ' blocked'}`}>
            <div className="hero-copy">
              <span className="eyebrow"><span className="dot" /> Your investment roadmap</span>
              {ready ? (
                <>
                  <h1>
                    Invest {inr(plan.totals.monthly)} <em>every month{plan.totals.lumpSum > 0 ? `, and put ${inrShort(plan.totals.lumpSum)} of savings to work` : ''}.</em>
                  </h1>
                  <p>
                    You take home {inr(s.monthlyIncome)}. After {inr(s.essentialOutflow)} for expenses, EMIs and commitments, and {inr(s.cashBuffer)} kept aside as a cushion,{' '}
                    <strong>{inr(s.monthlyCapacity)}</strong> is free to invest each month.
                  </p>
                </>
              ) : (
                <>
                  <h1>{blocked?.title} <em>{blocked?.em}</em></h1>
                  {plan.nextStep && <p>{plan.nextStep}</p>}
                  <ul className="hero-list">{blockers.map((f) => <li key={f.code}>{f.message}</li>)}</ul>
                  <div className="hero-buttons"><a className="btn mint" href="#/survey">Update my answers →</a></div>
                </>
              )}
              <p className="hero-meta">
                Made {new Date(createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                {asOf ? ` · rates and prices as of ${asOf}` : ''} ·{' '}
                <button className="link-light" onClick={refresh} disabled={refreshing}>{refreshing ? 'The AI advisor is rethinking your plan… (can take a minute)' : 'Recalculate'}</button>
              </p>
            </div>
            {ready && (
              <div className="art plan-art">
                <MoneySplit totals={plan.totals} />
              </div>
            )}
          </section>

          {error && <div className="alert critical" role="alert"><strong>Could not recalculate.</strong> {error.message}</div>}

          {ready && <AiStrategy ai={plan.ai} />}

          {ready && (
            <section className="section">
              <div className="section-head">
                <div>
                  <span className="eyebrow">Your plan, step by step</span>
                  <h2>What to invest in, and why.</h2>
                </div>
                <p>Each card says how much to put in, which specific fund, bank or bond we would pick, and what to keep in mind. Tick “Compare” on any two or more to see them side by side.</p>
              </div>
              <SimplePlan plan={plan} hideHero />
            </section>
          )}

          <section className="info next">
            <h2>Make it sharper</h2>
            <p>Your roadmap is only as good as your answers. Adding your loan details, existing investments and upcoming expenses gives a more precise plan.</p>
            <div className="tags">
              <a className="tag" href="#/survey">Edit my answers</a>
              <a className="tag" href="#/">How INVESTY works</a>
            </div>
          </section>

          <div className="disclaimers">
            {plan.disclaimers.map((d) => <p key={d}>{d}</p>)}
          </div>
          <SiteFooter />
        </div>
      </div>
    </CompareProvider>
  );
}
