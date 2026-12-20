import { useEffect, useState } from 'react';
import { getHealth, getRecommendation, getSamples } from '../api';
import { CompareProvider } from '../components/Products';
import InputPanel from '../components/InputPanel';
import SimplePlan from '../components/SimplePlan';
import BucketCard from '../components/BucketCard';
import { CashflowCard, Flags, RiskCard, StatusHeader, SummaryTiles, TotalsCard } from '../components/Overview';
import { AssumptionsAndSources, EmergencyReasons, Exclusions, RawJson } from '../components/Details';

export default function Lab() {
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initialDoc, setInitialDoc] = useState(null);
  const [view, setView] = useState(new URLSearchParams(window.location.search).get('view') === 'detailed' ? 'detailed' : 'simple');

  useEffect(() => {
    getHealth().then(setHealth).catch((e) => setHealthError(e.message));
    // Demo link: ?sample=userB loads that sample and generates the plan straight away.
    const name = new URLSearchParams(window.location.search).get('sample');
    if (name) {
      getSamples()
        .then((s) => (s[name] ? (setInitialDoc(s[name]), generate(s[name].profile, s[name].request)) : setError({ code: 'UNKNOWN_SAMPLE', message: `No sample called "${name}". Try ${Object.keys(s).join(', ')}.` })))
        .catch(setError);
    }
  }, []);

  async function generate(profile, request) {
    setLoading(true);
    setError(null);
    try {
      setPlan(await getRecommendation(profile, request));
    } catch (e) {
      setError(e);
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <CompareProvider>
      <header className="app-header">
        <h1>INVESTY</h1>
        <span className="muted">Engine lab (developer view)</span> <a className="small" href="#/" style={{ color: 'var(--accent)' }}>← Back to site</a>
        <span style={{ marginLeft: 'auto' }} className="small">
          {health && <span className="badge"><span className="dot" style={{ background: 'var(--good)' }} />Backend connected</span>}
          {healthError && <span className="badge"><span className="dot" style={{ background: 'var(--critical)' }} />Backend offline</span>}
        </span>
      </header>

      <div className="layout">
        <div className="sticky stack">
          <InputPanel onSubmit={generate} loading={loading} initialDoc={initialDoc} />
          {health && (
            <p className="muted small">
              Data loaded: {health.dataSources.map((d) => `${d.dataset} (${d.asOf})`).join(', ')}
            </p>
          )}
          {healthError && <div className="error-box small">{healthError}</div>}
        </div>

        <main className="stack">
          {error && (
            <div className="error-box">
              <strong>{error.code === 'VALIDATION_ERROR' ? 'The profile has problems' : 'Request failed'}</strong>
              <p className="small">{error.message}</p>
              {error.details && (
                <ul className="small">
                  {error.details.map((d, i) => <li key={i}><code>{d.field}</code>: {d.message}</li>)}
                </ul>
              )}
            </div>
          )}

          {!plan && !error && (
            <div className="card empty">
              <h2>No plan yet</h2>
              <p>Upload or paste a profile on the left (or pick a sample), then press <strong>Generate plan</strong>.</p>
            </div>
          )}

          {plan && (
            <div className="tabs view-toggle" role="tablist">
              {[['simple', 'Simple view'], ['detailed', 'Detailed view']].map(([k, l]) => (
                <button key={k} className={view === k ? 'active' : ''} onClick={() => setView(k)} role="tab" aria-selected={view === k}>{l}</button>
              ))}
            </div>
          )}

          {plan && view === 'simple' && <SimplePlan plan={plan} />}

          {plan && view === 'detailed' && (
            <>
              <StatusHeader plan={plan} />
              <Flags flags={plan.flags} />
              {plan.summary && (
                <>
                  <SummaryTiles summary={plan.summary} />
                  <EmergencyReasons summary={plan.summary} />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
                    <CashflowCard summary={plan.summary} totals={plan.totals} />
                    {plan.riskProfile && <RiskCard risk={plan.riskProfile} />}
                  </div>
                </>
              )}
              {plan.totals && plan.buckets.length > 0 && <TotalsCard totals={plan.totals} />}
              {plan.buckets.map((b) => <BucketCard key={b.id} bucket={b} />)}
              <Exclusions exclusions={plan.exclusions} />
              <AssumptionsAndSources plan={plan} />
              <RawJson plan={plan} />
              <div className="muted small">
                {plan.disclaimers.map((d, i) => <p key={i}>{d}</p>)}
              </div>
            </>
          )}
        </main>
      </div>
    </CompareProvider>
  );
}
