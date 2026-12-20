import { inr, pct } from '../format';

export function Exclusions({ exclusions }) {
  if (!exclusions?.length) return null;
  return (
    <details className="card">
      <summary>Not suitable for this user ({exclusions.length})</summary>
      <table>
        <thead><tr><th>Instrument</th><th>Why not</th></tr></thead>
        <tbody>
          {exclusions.map((e) => (
            <tr key={e.instrumentId}>
              <td><strong>{e.name}</strong></td>
              <td className="small"><ul style={{ margin: 0, paddingLeft: 18 }}>{e.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function AssumptionsAndSources({ plan }) {
  const a = plan.assumptions;
  return (
    <details className="card">
      <summary>Assumptions and data sources</summary>
      <div className="stack">
        {a && (
          <div className="stack-sm">
            <p className="small"><strong>{a.label}</strong> (v{a.version})</p>
            <p className="small">Inflation {pct(a.inflation)} · cash cushion {pct(a.cashBufferShare, 0)} of surplus · {a.compounding}</p>
            <table>
              <thead><tr><th>Return scenario</th><th className="r">Low</th><th className="r">Base</th><th className="r">High</th></tr></thead>
              <tbody>
                {Object.entries(a.returns).map(([k, v]) => (
                  <tr key={k}><td className="small"><code>{k}</code></td><td className="r num">{pct(v.low)}</td><td className="r num">{pct(v.base)}</td><td className="r num">{pct(v.high)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {plan.dataSources && (
          <table>
            <thead><tr><th>Dataset</th><th>As of</th><th>Source</th></tr></thead>
            <tbody>
              {plan.dataSources.map((d) => (
                <tr key={d.dataset}>
                  <td className="small">{d.dataset}</td>
                  <td className="small num">{d.asOf}</td>
                  <td className="small muted" style={{ wordBreak: 'break-all' }}>{d.sources.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {plan.dataWarnings?.length > 0 && <ul className="small">{plan.dataWarnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      </div>
    </details>
  );
}

export function EmergencyReasons({ summary }) {
  return (
    <p className="muted small">
      Emergency target {inr(summary.emergencyFund.target)}: {summary.emergencyFund.reasons.join(' ')}
    </p>
  );
}

export function RawJson({ plan }) {
  return (
    <details className="card">
      <summary>Raw response JSON</summary>
      <pre className="small" style={{ overflow: 'auto', maxHeight: 400, margin: 0 }}>{JSON.stringify(plan, null, 2)}</pre>
    </details>
  );
}
