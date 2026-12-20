import { Fragment, useState } from 'react';
import { BarList, StackedBar } from './charts';
import { ProductPicks } from './Products';
import { ASSET_CLASSES, ASSET_COLOR, ASSET_LABEL, BASIS_LABEL, inr, inrShort, months, pct } from '../format';

const TYPE_LABEL = { EMERGENCY: 'Emergency', NEAR_TERM: 'Near-term', LONG_TERM_GROWTH: 'Long-term' };

function AllocationTable({ allocations, showMonthly, showLump }) {
  const [open, setOpen] = useState(null);
  const cols = 3 + (showMonthly ? 1 : 0) + (showLump ? 1 : 0);
  return (
    <table>
      <thead>
        <tr>
          <th>Instrument</th>
          {showMonthly && <th className="r">Monthly</th>}
          {showLump && <th className="r">Lump sum</th>}
          <th className="r">Return (base)</th>
          <th>Liquidity · lock-in</th>
        </tr>
      </thead>
      <tbody>
        {allocations.map((a) => {
          const isOpen = open === a.instrumentId;
          return (
            <Fragment key={a.instrumentId}>
              <tr className="clickable" onClick={() => setOpen(isOpen ? null : a.instrumentId)} aria-expanded={isOpen}>
                <td>
                  <span className="swatch" style={{ background: ASSET_COLOR[a.assetClass] }} />
                  <strong>{a.name}</strong> <span className="muted small">{isOpen ? '▾' : '▸'}</span>
                  <div className="muted small">{ASSET_LABEL[a.assetClass]} · risk {a.riskLevel}/5{a.governmentBacked ? ' · govt-backed' : ''}</div>
                </td>
                {showMonthly && (
                  <td className="r num">
                    {a.monthly ? inr(a.monthly) : '-'}
                    {a.monthly > 0 && <div className="muted small">{a.monthlyPercent}%</div>}
                    {a.monthly > 0 && <div className="mini-track"><div className="mini-bar" style={{ width: `${a.monthlyPercent}%`, background: ASSET_COLOR[a.assetClass] }} /></div>}
                  </td>
                )}
                {showLump && (
                  <td className="r num">
                    {a.lumpSum ? inr(a.lumpSum) : '-'}
                    {a.lumpSum > 0 && <div className="muted small">{a.lumpSumPercent}%</div>}
                    {a.lumpSum > 0 && <div className="mini-track"><div className="mini-bar" style={{ width: `${a.lumpSumPercent}%`, background: ASSET_COLOR[a.assetClass] }} /></div>}
                  </td>
                )}
                <td className="r num">
                  {pct(a.expectedReturn.base, 2)}
                  <div className="muted small">{a.expectedReturn.basis === 'ILLUSTRATIVE_ASSUMPTION' ? 'illustrative' : 'real rate'}</div>
                </td>
                <td className="small">
                  {a.liquidity.toLowerCase()} · {a.lockInMonths ? months(a.lockInMonths) : 'none'}
                </td>
              </tr>
              {isOpen && (
                <tr className="detail">
                  <td colSpan={cols}>
                    <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                      <div>
                        <strong className="small">Why it fits</strong>
                        <ul className="small">{a.whySuitable.map((w, i) => <li key={i}>{w}</li>)}</ul>
                        <div className="muted small" style={{ marginTop: 6 }}>Ranking score {a.score}</div>
                      </div>
                      <div>
                        <strong className="small">Risks</strong>
                        <ul className="small">{a.risks.map((w, i) => <li key={i}>{w}</li>)}</ul>
                      </div>
                      <div>
                        <strong className="small">Return basis</strong>
                        <p className="small">{BASIS_LABEL[a.expectedReturn.basis] || a.expectedReturn.basis}</p>
                        <p className="muted small">{a.expectedReturn.note}</p>
                        <p className="small num">Low {pct(a.expectedReturn.low)} · base {pct(a.expectedReturn.base)} · high {pct(a.expectedReturn.high)} · after tax ≈ {pct(a.postTaxBaseReturn)}</p>
                      </div>
                    </div>
                    <div style={{ marginTop: 10, maxWidth: 640 }}><ProductPicks a={a} /></div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function Projection({ p }) {
  const rows = [
    { key: 'inv', label: 'Total invested', value: p.totalInvested },
    { key: 'low', label: 'Low scenario', value: p.scenarios.low.projectedValue, sublabel: `${inrShort(p.scenarios.low.inTodaysRupees)} in today's ₹` },
    { key: 'base', label: 'Base scenario', value: p.scenarios.base.projectedValue, sublabel: `${inrShort(p.scenarios.base.inTodaysRupees)} in today's ₹`, color: 'var(--accent)' },
    { key: 'high', label: 'High scenario', value: p.scenarios.high.projectedValue, sublabel: `${inrShort(p.scenarios.high.inTodaysRupees)} in today's ₹` },
  ];
  return (
    <div className="stack-sm">
      <div className="spread">
        <h3>Projection after {months(p.months)}</h3>
        <span className="muted small">Not guaranteed</span>
      </div>
      <BarList rows={rows} format={inrShort} />
      <p className="muted small">{p.note}</p>
    </div>
  );
}

export default function BucketCard({ bucket }) {
  const b = bucket;
  const showMonthly = b.monthly > 0;
  const showLump = b.lumpSum > 0;
  const mixSegments = ASSET_CLASSES.map((c) => ({ key: c, label: ASSET_LABEL[c], value: b.assetMix[c], color: ASSET_COLOR[c] }));

  return (
    <div className="card stack">
      <div className="spread">
        <div>
          <div className="row">
            <h2>{b.label}</h2>
            <span className="badge">{TYPE_LABEL[b.type] || b.type}</span>
          </div>
          <p className="muted small">
            {b.type === 'EMERGENCY' ? 'Available anytime' : `Needed in ${months(b.horizonMonths)}`} · liquidity need {b.liquidityNeed.toLowerCase()}
            {b.durationMonths ? ` · about ${b.durationMonths} months to fill` : ''}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          {showMonthly && <div className="num" style={{ fontSize: 18, fontWeight: 650 }}>{inr(b.monthly)}/mo</div>}
          {showLump && <div className="num muted">{inr(b.lumpSum)} lump sum</div>}
        </div>
      </div>

      {b.notes?.length > 0 && <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>{b.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}

      <div className="stack-sm">
        <h3>Target asset mix</h3>
        <StackedBar segments={mixSegments} format={(v) => `${v}%`} />
      </div>

      {b.allocations.length > 0 ? (
        <div className="stack-sm">
          <h3>Allocation <span className="muted small">(click a row for reasons, risks and specific products)</span></h3>
          <AllocationTable allocations={b.allocations} showMonthly={showMonthly} showLump={showLump} />
        </div>
      ) : (
        <p className="muted small">No instruments allocated in this bucket.</p>
      )}

      {b.redistributions?.length > 0 && (
        <div className="small">
          <strong>Moved between asset classes</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {b.redistributions.map((r, i) => <li key={i}>{inr(r.amount)} {r.fundingType === 'monthly' ? '/mo' : 'lump sum'}: {r.reason}</li>)}
          </ul>
        </div>
      )}
      {b.unallocated?.length > 0 && (
        <div className="error-box small">
          <strong>Unallocated</strong>
          <ul>{b.unallocated.map((u, i) => <li key={i}>{inr(u.amount)} {u.fundingType === 'monthly' ? '/mo' : 'lump sum'} ({ASSET_LABEL[u.assetClass]}): {u.reason}</li>)}</ul>
        </div>
      )}
      {b.alternativesConsidered?.length > 0 && (
        <p className="muted small">
          Also eligible, ranked lower: {b.alternativesConsidered.map((a) => `${a.name} (${a.score})`).join(', ')}
        </p>
      )}
      {b.shortfall > 0 && <p className="small" style={{ color: 'var(--critical-text)' }}>Shortfall at the current capacity: about {inr(b.shortfall)}.</p>}

      {b.projection && <Projection p={b.projection} />}
    </div>
  );
}
