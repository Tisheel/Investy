import { useId } from 'react';
import { inrShort } from '../format';
import { toNum } from './model';

/** Label + hint + error wrapper. `as="fieldset"` for groups of choices. */
export function Field({ label, hint, error, children, as = 'div', optional, id }) {
  const Tag = as;
  const LabelTag = as === 'fieldset' ? 'legend' : 'label';
  return (
    <Tag className={`q${error ? ' has-error' : ''}`} id={id}>
      <LabelTag className="q-label" {...(as !== 'fieldset' && id ? { htmlFor: `${id}-input` } : {})}>
        {label}
        {optional && <span className="q-optional">Optional</span>}
      </LabelTag>
      {hint && <p className="q-hint">{hint}</p>}
      {children}
      {error && <p className="q-error" role="alert"><span aria-hidden>!</span> {error}</p>}
    </Tag>
  );
}

/** Single choice shown as cards (radio group). options: [[value, label, description?]] */
export function Choice({ name, value, onChange, options, columns = 3, compact }) {
  return (
    <div className={`choices cols-${columns}${compact ? ' compact' : ''}`} role="radiogroup">
      {options.map(([v, label, desc]) => {
        const checked = value === v;
        return (
          <label key={String(v)} className={`choice${checked ? ' checked' : ''}`}>
            <input type="radio" name={name} checked={checked} onChange={() => onChange(v)} />
            <span className="choice-radio" aria-hidden />
            <span className="choice-text">
              <span className="choice-label">{label}</span>
              {desc && <span className="choice-desc">{desc}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function YesNo({ name, value, onChange, yes = 'Yes', no = 'No' }) {
  return <Choice name={name} value={value} onChange={onChange} options={[[true, yes], [false, no]]} columns={2} compact />;
}

/** Multi-select chips. `none` adds an exclusive "none" chip that clears the rest. */
export function Chips({ value, onChange, options, none }) {
  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="chips-row" role="group">
      {none && (
        <button type="button" className={`chip-btn${value.length === 0 ? ' on' : ''}`} aria-pressed={value.length === 0} onClick={() => onChange([])}>
          {none}
        </button>
      )}
      {options.map(([v, label]) => (
        <button type="button" key={v} className={`chip-btn${value.includes(v) ? ' on' : ''}`} aria-pressed={value.includes(v)} onClick={() => toggle(v)}>
          {value.includes(v) && <span aria-hidden>✓ </span>}
          {label}
        </button>
      ))}
    </div>
  );
}

/** Rupee input. Shows the amount in words-ish (₹1.2 L) as the user types. */
export function Money({ id, value, onChange, placeholder = '0', suffix, invalid }) {
  const n = toNum(value);
  const show = Number.isFinite(n) && n >= 1000;
  return (
    <div className="money-wrap">
      <div className={`input-wrap${invalid ? ' invalid' : ''}`}>
        <span className="prefix">₹</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^\d,.\s]/g, ''))}
        />
        {suffix && <span className="suffix">{suffix}</span>}
      </div>
      {show && <span className="money-words">{inrShort(n)}{suffix ? ` ${suffix}` : ''}</span>}
    </div>
  );
}

export function NumberInput({ id, value, onChange, suffix, placeholder, invalid, width = 140, decimals }) {
  return (
    <div className={`input-wrap${invalid ? ' invalid' : ''}`} style={{ maxWidth: width }}>
      <input
        id={id}
        inputMode={decimals ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value.replace(decimals ? /[^\d.]/g : /[^\d]/g, ''))}
      />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, desc }) {
  const id = useId();
  return (
    <label className={`toggle${checked ? ' on' : ''}`} htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden><span className="toggle-thumb" /></span>
      <span>
        <span className="choice-label">{label}</span>
        {desc && <span className="choice-desc">{desc}</span>}
      </span>
    </label>
  );
}
