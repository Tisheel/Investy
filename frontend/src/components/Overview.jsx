import { BarList, StackedBar } from './charts';
import { ASSET_CLASSES, ASSET_COLOR, ASSET_LABEL, SEVERITY, STATUS, inr, pct } from '../format';

export function StatusHeader({ plan }) {
  const s = STATUS[plan.status] || { label: plan.status, color: 'var(--neutral-mark)' };
  return (
    <div className="card spread">
      <div className="stack-sm">
        <div className="row">
          <span className="badge"><span className="dot" style={{ background: s.color }} />{s.label}</span>
          <code className="muted">{plan.status}</code>
        </div>
        {plan.nextStep && <p>{plan.nextStep}</p>}
      </div>
      <div className="muted small" style={{ textAlign: 'right' }}>
        Engine v{plan.engineVersion} · assumptions v{plan.assumptionsVersion}
        <br />
        {new Date(plan.generatedAt).toLocaleString('en-IN')}
      </div>
    </div>
  );
}

export function Flags({ flags }) {
  if (!flags?.length) return null;
  const order = { BLOCKER: 0, WARNING: 1, INFO: 2 };
  const sorted = [...flags].sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <div className="card stack-sm">
      <h2>Things to know</h2>
      {sorted.map((f, i) => {
        const sev = SEVERITY[f.severity];
        return (
          <div key={i} className="flag">
            <span className="icon" style={{ background: sev.color }} aria-hidden>{sev.icon}</span>
            <div>
              <span className="small" style={{ fontWeight: 600 }}>{sev.label}</span>{' '}
              <code className="muted">{f.code}</code>
              <p className="small">{f.message}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SummaryTiles({ summary }) {
  const ef = summary.emergencyFund;
  const tiles = [
    ['Monthly income', inr(summary.monthlyIncome), 'Take-home + other income'],
    ['Monthly surplus', inr(summary.monthlySurplus), `Savings rate ${pct(summary.savingsRate, 0)}`],
    ['Investment capacity', `${inr(summary.monthlyCapacity)}/mo`, `After a ${inr(summary.cashBuffer)} cash cushion`],
    ['Emergency fund', `${inr(ef.current)} / ${inr(ef.target)}`, ef.gap > 0 ? `Gap ${inr(ef.gap)} · target ${ef.months} months` : `Fully funded · ${ef.months} months`],
    ['EMI load', pct(summary.emiToIncome, 0), 'Share of income going to EMIs'],
  ];
  return (
    <div className="tiles">
      {tiles.map(([label, value, sub]) => (
        <div key={label} className="tile">
          <div className="muted small">{label}</div>
          <div className="value">{value}</div>
          <div className="muted small">{sub}</div>
        </div>
      ))}
    </div>
  );
}

/** Where monthly income goes: each outflow vs the investable amount, on one baseline. */
export function CashflowCard({ summary, totals }) {
  const invested = totals ? totals.monthly : 0;
  const rows = [
    { key: 'income', label: 'Income', value: summary.monthlyIncome },
    { key: 'outflow', label: 'Essential outflow', sublabel: 'Expenses + EMIs + commitments', value: summary.essentialOutflow },
    { key: 'buffer', label: 'Cash cushion', sublabel: 'Kept aside, never invested', value: summary.cashBuffer },
    { key: 'capacity', label: 'Investment capacity', value: summary.monthlyCapacity, color: 'var(--accent)' },
    ...(totals ? [{ key: 'planned', label: 'Allocated by plan', value: invested, color: 'var(--accent)' }] : []),
  ];
  return (
    <div className="card stack-sm">
      <h2>Monthly cash flow</h2>
      <BarList rows={rows} format={inr} />
    </div>
  );
}

export function RiskCard({ risk }) {
  const steps = [
    ['Stated', risk.statedPreference],
    ['Tolerance', risk.tolerance],
    ['Capacity', risk.capacity],
  ];
  return (
    <div className="card stack-sm">
      <h2>Risk profile</h2>
      <div className="pipeline">
        {steps.map(([l, v], i) => (
          <span key={l} className="row" style={{ gap: 6 }}>
            <span className="step">{l}<strong>{v}</strong></span>
            {i < steps.length - 1 && <span className="arrow">·</span>}
          </span>
        ))}
        <span className="arrow">→</span>
        <span className="step" style={{ outline: '2px solid var(--accent)' }}>Used in plan<strong>{risk.effective}</strong></span>
      </div>
      <p className="muted small">Tolerance is what you're willing to bear; capacity is what your finances can absorb. The plan uses the lower of the two.</p>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        {risk.reasons.map((r, i) => <li key={i}>{r}</li>)}
      </ul>
    </div>
  );
}

/** Overall split across all buckets by asset class, monthly and lump sum. */
export function TotalsCard({ totals }) {
  const seg = (kind) => [
    ...ASSET_CLASSES.map((c) => ({ key: c, label: ASSET_LABEL[c], value: totals.byAssetClass[c][kind], color: ASSET_COLOR[c] })),
    { key: 'un', label: 'Unallocated', value: kind === 'monthly' ? totals.unallocatedMonthly : totals.unallocatedLumpSum, color: 'var(--unallocated)', hatch: true },
  ];
  return (
    <div className="card stack">
      <div className="spread">
        <h2>Whole plan by asset class</h2>
        <span className="muted small">{inr(totals.monthly)}/mo · {inr(totals.lumpSum)} lump sum</span>
      </div>
      {totals.monthly + totals.unallocatedMonthly > 0 && (
        <div className="stack-sm"><span className="small">Monthly</span><StackedBar segments={seg('monthly')} format={inr} /></div>
      )}
      {totals.lumpSum + totals.unallocatedLumpSum > 0 && (
        <div className="stack-sm"><span className="small">Lump sum</span><StackedBar segments={seg('lumpSum')} format={inr} /></div>
      )}
    </div>
  );
}
