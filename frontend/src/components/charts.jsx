import { useState } from 'react';

/** Hover tooltip that follows the pointer. */
export function useTooltip() {
  const [tip, setTip] = useState(null);
  const bind = (content) => ({
    onMouseMove: (e) => setTip({ x: e.clientX, y: e.clientY, content }),
    onMouseLeave: () => setTip(null),
  });
  const node = tip ? (
    <div className="tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: tip.y + 14 }}>
      {tip.content}
    </div>
  ) : null;
  return { bind, node };
}

/**
 * 100% stacked horizontal bar with legend, direct labels for segments wide enough
 * to hold them, and a per-segment tooltip. 2px surface gap between segments.
 * segments: [{ key, label, value, color, hatch?, tooltip }]
 */
export function StackedBar({ segments, format = (v) => v, legend = true }) {
  const { bind, node } = useTooltip();
  const shown = segments.filter((s) => s.value > 0);
  const total = shown.reduce((a, s) => a + s.value, 0);
  if (total === 0) return <p className="muted small">Nothing allocated.</p>;
  return (
    <div>
      <div className="stackbar" role="img" aria-label={shown.map((s) => `${s.label} ${format(s.value)}`).join(', ')}>
        {shown.map((s) => (
          <div
            key={s.key}
            className={`seg${s.hatch ? ' hatch' : ''}`}
            style={{ flex: s.value, backgroundColor: s.color }}
            {...bind(s.tooltip || <><strong>{s.label}</strong><br />{format(s.value)} ({((s.value / total) * 100).toFixed(1)}%)</>)}
          />
        ))}
      </div>
      <div className="seg-labels">
        {shown.map((s) => (
          <span key={s.key} style={{ flex: s.value }} className="num">
            {s.value / total >= 0.12 ? `${s.label} ${((s.value / total) * 100).toFixed(0)}%` : ''}
          </span>
        ))}
      </div>
      {legend && shown.length >= 2 && (
        <div className="legend" style={{ marginTop: 6 }}>
          {shown.map((s) => (
            <span key={s.key}>
              <i className={s.hatch ? 'hatch' : ''} style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      {node}
    </div>
  );
}

/**
 * Horizontal bar list on a shared zero baseline. Values are direct-labelled.
 * rows: [{ key, label, value, color?, sublabel?, tooltip? }]
 */
export function BarList({ rows, format = (v) => v, color = 'var(--neutral-mark)' }) {
  const { bind, node } = useTooltip();
  const max = Math.max(...rows.map((r) => Math.max(0, r.value)), 1);
  return (
    <div className="barlist">
      {rows.map((r) => (
        <div key={r.key} style={{ display: 'contents' }} {...bind(r.tooltip || <><strong>{r.label}</strong><br />{format(r.value)}</>)}>
          <div className="small">
            {r.label}
            {r.sublabel && <div className="muted small">{r.sublabel}</div>}
          </div>
          <div className="hit">
            <div className="track">
              <div className="bar" style={{ width: `${(Math.max(0, r.value) / max) * 100}%`, background: r.color || color }} />
            </div>
          </div>
          <div className="small num" style={{ textAlign: 'right' }}>{format(r.value)}</div>
        </div>
      ))}
      {node}
    </div>
  );
}
