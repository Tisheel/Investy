import { createContext, useContext, useEffect, useState } from 'react';
import { getProducts } from '../api';
import { ASSET_COLOR, ASSET_LABEL, inr, months, pct } from '../format';

/* Specific products (funds, banks, bonds) for each recommended instrument,
   the ranked "see all" list, and a side-by-side comparison of up to 4 products. */

export const MAX_COMPARE = 4;
const RISK_WORDS = { 1: 'Very safe', 2: 'Low risk', 3: 'Moderate risk', 4: 'Higher risk', 5: 'High risk' };
const LIQUIDITY_WORDS = { HIGH: 'Anytime', MEDIUM: 'Yes, with limits or a penalty', LOW: 'Hard before maturity' };

/** Format a product's headline figure by what it measures. */
export function metric(h) {
  if (!h || h.value === null || h.value === undefined) return '-';
  if (h.key === 'price') return inr(h.value);
  if (h.key === 'tradedValueLakhs') return `₹${Math.round(h.value).toLocaleString('en-IN')} lakh`;
  return pct(h.value, 2);
}

/* ---------- Compare state (shared by every card, the list and the tray) ---------- */

const CompareContext = createContext(null);

export function CompareProvider({ children }) {
  const [selected, setSelected] = useState([]);
  const [open, setOpen] = useState(false);
  const value = {
    selected,
    isSelected: (id) => selected.some((p) => p.id === id),
    full: selected.length >= MAX_COMPARE,
    toggle: (product) =>
      setSelected((s) => (s.some((p) => p.id === product.id) ? s.filter((p) => p.id !== product.id) : s.length >= MAX_COMPARE ? s : [...s, product])),
    remove: (id) => setSelected((s) => s.filter((p) => p.id !== id)),
    clear: () => (setSelected([]), setOpen(false)),
    open,
    setOpen,
  };
  return (
    <CompareContext.Provider value={value}>
      {children}
      <CompareTray />
      {open && selected.length > 0 && <CompareModal onClose={() => setOpen(false)} />}
    </CompareContext.Provider>
  );
}

export const useCompare = () => useContext(CompareContext);

/** What the comparison needs from the instrument a product belongs to. */
export function instrumentInfo(a) {
  return {
    id: a.instrumentId,
    name: a.name,
    assetClass: a.assetClass,
    riskLevel: a.riskLevel,
    lockInMonths: a.lockInMonths,
    liquidity: a.liquidity,
    governmentBacked: a.governmentBacked,
  };
}

function CompareBox({ product, inst, total }) {
  const c = useCompare();
  const checked = c.isSelected(product.id);
  const disabled = !checked && c.full;
  return (
    <label className={`compare-box small${disabled ? ' disabled' : ''}`} title={disabled ? `You can compare up to ${MAX_COMPARE} at a time` : 'Add to comparison'}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={() => c.toggle({ ...product, inst, total })} />
      Compare
    </label>
  );
}

function ExternalLink({ link, children }) {
  return (
    <a className="ext" href={link.url} target="_blank" rel="noopener noreferrer" title={link.url}>
      {children || link.label} <span aria-hidden>↗</span>
    </a>
  );
}

/* ---------- On each instrument card ---------- */

export function ProductPicks({ a }) {
  const p = a.products;
  const [showAll, setShowAll] = useState(false);
  if (!p || p.items.length === 0) return null;
  const inst = instrumentInfo(a);
  const [top, ...rest] = p.items;
  const single = p.selection === 'OFFICIAL_SCHEME';

  return (
    <div className="picks">
      <div className="small picks-title">{single ? 'Where to invest' : top.best ? 'Our pick' : 'Options'}</div>
      <ProductRow product={top} inst={inst} total={p.total} primary aiChoice={p.aiChoiceId === top.id} />
      {rest.length > 0 && (
        <>
          <div className="small muted" style={{ marginTop: 8 }}>Next best</div>
          {rest.map((x) => <ProductRow key={x.id} product={x} inst={inst} total={p.total} aiChoice={p.aiChoiceId === x.id} />)}
        </>
      )}
      {p.method && <p className="small muted" style={{ marginTop: 8 }}><strong>How we picked:</strong> {p.method}</p>}
      {p.total > p.items.length && (
        <button className="btn link small" style={{ marginTop: 6 }} onClick={() => setShowAll(true)}>
          See all {p.total} and compare →
        </button>
      )}
      {showAll && <AllProductsModal instrumentId={a.instrumentId} name={a.name} query={p.query} onClose={() => setShowAll(false)} />}
    </div>
  );
}

function ProductRow({ product, inst, total, primary, aiChoice = false }) {
  return (
    <div className={`product-row${primary ? ' primary' : ''}`}>
      <div className="product-main">
        <div className="product-name">
          {product.best && <span className="best-tag" title="Ranked first by the method below">★ Best</span>}
          {aiChoice && <span className="ai-tag" title="The AI advisor would favour this one for you">✦ AI's choice</span>}
          <strong>{product.name}</strong>
        </div>
        <div className="small muted">
          {product.headline.label}: <strong className="num product-metric">{metric(product.headline)}</strong>
          {product.figures.tenure && product.kind === 'BANK_FD' ? ` · ${product.figures.tenure}` : ''}
        </div>
        {product.note && <div className="small muted">{product.note}</div>}
      </div>
      <div className="product-actions">
        <ExternalLink link={product.link}>Details</ExternalLink>
        <CompareBox product={product} inst={inst} total={total} />
      </div>
    </div>
  );
}

/* ---------- Modal shell ---------- */

function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="spread modal-head">
          <h2>{title}</h2>
          <button className="btn" onClick={onClose} aria-label="Close">Close</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Full ranked list ---------- */

/** Every ranked product of one instrument type. query: { horizonMonths, senior }. Exported for "Why not other options?". */
export function AllProductsModal({ instrumentId, name, query: apiQuery, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const c = useCompare();

  useEffect(() => {
    getProducts(instrumentId, apiQuery).then(setData).catch(setError);
  }, [instrumentId]);

  const inst = data?.instrument;
  const isFund = data?.selection === 'BY_PAST_RETURNS';
  const items = (data?.items || []).filter((x) => !query || `${x.name} ${x.provider}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <Modal title={`All ${name} options`} onClose={onClose} wide>
      {error && <div className="error-box small">{error.message}</div>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && data.items.length === 0 && <p className="muted">No specific products in our data for this one yet.</p>}
      {data && data.items.length > 0 && (
        <>
          <p className="small"><strong>How they are ranked:</strong> {data.method}</p>
          {data.caveat && <p className="small muted" style={{ marginTop: 4 }}>{data.caveat}</p>}
          <div className="spread" style={{ margin: '12px 0 8px' }}>
            <input className="search" placeholder={isFund ? "Search by fund or fund house" : "Search by name"} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search products" />
            <span className="small muted">Tick up to {MAX_COMPARE} to compare · {c.selected.length} selected</span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th className="r">#</th>
                  <th>Name</th>
                  {isFund ? (
                    <>
                      <th className="r">1 yr</th>
                      <th className="r">3 yrs (per yr)</th>
                      <th className="r">5 yrs (per yr)</th>
                    </>
                  ) : (
                    <th className="r">{data.items[0]?.headline.label}</th>
                  )}
                  <th>More details</th>
                  <th>Compare</th>
                </tr>
              </thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x.id}>
                    <td className="r num muted">{x.rank}</td>
                    <td>
                      {x.best && <span className="best-tag">★ Best</span>}
                      {x.name}
                      <div className="small muted">{x.provider}{x.kind === 'BANK_FD' && x.figures.tenure ? ` · ${x.figures.tenure}` : ''}{x.note ? ` · ${x.note}` : ''}</div>
                    </td>
                    {isFund ? (
                      <>
                        <td className="r num">{pct(x.figures.return1y, 2)}</td>
                        <td className="r num">{pct(x.figures.return3y, 2)}</td>
                        <td className="r num">{pct(x.figures.return5y, 2)}</td>
                      </>
                    ) : (
                      <td className="r num">{metric(x.headline)}</td>
                    )}
                    <td className="small"><ExternalLink link={x.link} /></td>
                    <td><CompareBox product={x} inst={inst} total={data.total} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total > data.items.length && (
            <p className="small muted" style={{ marginTop: 8 }}>{data.total - data.items.length} more have no return history yet, so they are not ranked.</p>
          )}
        </>
      )}
    </Modal>
  );
}

/* ---------- Tray + comparison table ---------- */

function CompareTray() {
  const c = useCompare();
  if (c.selected.length === 0) return null;
  return (
    <div className="compare-tray" role="region" aria-label="Comparison">
      <strong className="small">Compare ({c.selected.length}/{MAX_COMPARE})</strong>
      <div className="tray-chips">
        {c.selected.map((p) => (
          <span key={p.id} className="chip small">
            {p.name}
            <button onClick={() => c.remove(p.id)} aria-label={`Remove ${p.name}`}>×</button>
          </span>
        ))}
      </div>
      <button className="btn primary" disabled={c.selected.length < 2} onClick={() => c.setOpen(true)} title={c.selected.length < 2 ? 'Pick at least 2' : ''}>
        Compare side by side
      </button>
      <button className="btn link small" onClick={c.clear}>Clear</button>
    </div>
  );
}

/** Rows of the comparison table. `best`: which value wins ('max' | 'min'), highlighted only when 2+ products have it. */
const ROWS = [
  { label: 'Type', get: (p) => <><span className="swatch" style={{ background: ASSET_COLOR[p.inst.assetClass] }} />{p.inst.name} <span className="muted">({ASSET_LABEL[p.inst.assetClass]})</span></> },
  { label: 'Provider', get: (p) => p.provider },
  { label: 'Our ranking', get: (p) => (p.total > 1 ? `#${p.rank} of ${p.total}${p.best ? ' · ★ Best' : ''}` : 'Only option') },
  { label: 'Return, last 1 year', value: (p) => p.figures.return1y, fmt: (v) => pct(v, 2), best: 'max' },
  { label: 'Return, last 3 years (per year)', value: (p) => p.figures.return3y, fmt: (v) => pct(v, 2), best: 'max' },
  { label: 'Return, last 5 years (per year)', value: (p) => p.figures.return5y, fmt: (v) => pct(v, 2), best: 'max' },
  { label: 'Interest rate', value: (p) => (p.kind === 'GSEC' ? null : p.figures.rate ?? null), fmt: (v) => pct(v, 2), best: 'max' },
  { label: 'Current yield', value: (p) => p.figures.currentYield ?? null, fmt: (v) => pct(v, 2), best: 'max' },
  { label: 'Price', value: (p) => (p.kind === 'MUTUAL_FUND' ? null : p.figures.price ?? null), fmt: (v) => inr(v) },
  { label: 'Risk', get: (p) => RISK_WORDS[p.inst.riskLevel] },
  { label: 'Locked in for', get: (p) => (p.inst.lockInMonths ? months(p.inst.lockInMonths) : 'No lock-in') },
  { label: 'Withdraw early?', get: (p) => LIQUIDITY_WORDS[p.inst.liquidity] },
  { label: 'Government-backed', get: (p) => (p.inst.governmentBacked ? 'Yes' : 'No') },
  { label: 'More details', get: (p) => <ExternalLink link={p.link} /> },
];

function CompareModal({ onClose }) {
  const c = useCompare();
  const ps = c.selected;
  return (
    <Modal title="Compare side by side" onClose={onClose} wide>
      <div className="table-scroll">
        <table className="compare-table">
          <thead>
            <tr>
              <th />
              {ps.map((p) => (
                <th key={p.id}>
                  <div className="compare-name">{p.name}</div>
                  <button className="btn link small" onClick={() => c.remove(p.id)}>Remove</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => {
              if (row.value) {
                const vals = ps.map(row.value);
                const present = vals.filter((v) => v !== null && v !== undefined);
                if (present.length === 0) return null;
                const win = row.best && present.length >= 2 ? (row.best === 'max' ? Math.max(...present) : Math.min(...present)) : null;
                return (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    {vals.map((v, i) => (
                      <td key={ps[i].id} className="num">
                        {v === null || v === undefined ? <span className="muted">-</span> : v === win ? <strong>{row.fmt(v)} <span className="win">▲ highest</span></strong> : row.fmt(v)}
                      </td>
                    ))}
                  </tr>
                );
              }
              return (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {ps.map((p) => <td key={p.id}>{row.get(p)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        Past returns are not a guarantee of future returns. Fund expense ratios are not in our data yet: check them on the fund house website before investing.
        Returns of different types (for example a fund vs a fixed deposit) carry different risks, so compare them with the Risk row in mind.
      </p>
    </Modal>
  );
}
