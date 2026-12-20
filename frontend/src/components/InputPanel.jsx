import { useEffect, useRef, useState } from 'react';
import { getSamples } from '../api';

/**
 * Where the profile comes from: upload a JSON file, paste JSON, or load a sample.
 * Accepts either { profile, request } or a bare profile object.
 * The request fields (horizon, monthly amount, lump sum) are editable here.
 */
export default function InputPanel({ onSubmit, loading, initialDoc }) {
  const [tab, setTab] = useState('upload');
  const [text, setText] = useState('');
  const [parseError, setParseError] = useState(null);
  const [samples, setSamples] = useState(null);
  const [samplesError, setSamplesError] = useState(null);
  const [fileName, setFileName] = useState(null);
  const [over, setOver] = useState(false);
  const [req, setReq] = useState({ horizonYears: 15, monthlyAmount: '', lumpSumAmount: '' });
  const fileRef = useRef();

  useEffect(() => {
    getSamples().then(setSamples).catch((e) => setSamplesError(e.message));
  }, []);

  // A document handed in from outside (e.g. the ?sample= link) shows up in the editor.
  useEffect(() => {
    if (initialDoc) {
      loadDoc(initialDoc);
      setTab('paste');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDoc]);

  /** Put a parsed document into the editor and lift request fields into the form. */
  function loadDoc(doc) {
    const isWrapped = doc && typeof doc === 'object' && 'profile' in doc;
    const profile = isWrapped ? doc.profile : doc;
    const r = (isWrapped && doc.request) || {};
    setReq({
      horizonYears: r.horizonYears ?? req.horizonYears,
      monthlyAmount: r.monthlyAmount ?? '',
      lumpSumAmount: r.lumpSumAmount ?? '',
    });
    setText(JSON.stringify(profile, null, 2));
    setParseError(null);
  }

  function readFile(file) {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        loadDoc(JSON.parse(reader.result));
        setTab('paste');
      } catch (e) {
        setParseError(`${file.name} is not valid JSON: ${e.message}`);
      }
    };
    reader.readAsText(file);
  }

  function downloadTemplate() {
    if (!samples) return;
    const blob = new Blob([JSON.stringify(samples.userA, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'investy-profile-template.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function submit() {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setParseError(`Profile is not valid JSON: ${e.message}`);
      return;
    }
    const profile = parsed && typeof parsed === 'object' && 'profile' in parsed ? parsed.profile : parsed;
    const num = (v) => (v === '' || v === null ? undefined : Number(v));
    const request = { horizonYears: num(req.horizonYears) };
    if (num(req.monthlyAmount) !== undefined) request.monthlyAmount = num(req.monthlyAmount);
    if (num(req.lumpSumAmount) !== undefined) request.lumpSumAmount = num(req.lumpSumAmount);
    setParseError(null);
    onSubmit(profile, request);
  }

  return (
    <div className="card stack">
      <div>
        <h2>1. User profile</h2>
        <p className="muted small">Survey answers as JSON. Upload a file, paste it, or start from a sample.</p>
      </div>

      <div className="tabs" role="tablist">
        {[['upload', 'Upload'], ['paste', 'Edit JSON'], ['sample', 'Samples']].map(([k, l]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)} role="tab" aria-selected={tab === k}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'upload' && (
        <div className="stack-sm">
          <div
            className={`dropzone${over ? ' over' : ''}`}
            onClick={() => fileRef.current.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); readFile(e.dataTransfer.files[0]); }}
          >
            <strong>Drop a .json file here</strong>
            <div className="muted small">or click to choose one</div>
            {fileName && <div className="small" style={{ marginTop: 8 }}>Loaded: {fileName}</div>}
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => readFile(e.target.files[0])} />
          <button className="btn link small" onClick={downloadTemplate} disabled={!samples}>
            Download a template file
          </button>
        </div>
      )}

      {tab === 'sample' && (
        <div className="stack-sm">
          {samplesError && <p className="small" style={{ color: 'var(--critical-text)' }}>{samplesError}</p>}
          {!samples && !samplesError && <p className="muted small">Loading samples…</p>}
          {samples &&
            Object.entries(samples).map(([name, s]) => (
              <button key={name} className="btn" style={{ textAlign: 'left' }} onClick={() => { loadDoc(s); setTab('paste'); }}>
                <strong>{name}</strong>
                <div className="muted small">
                  Age {s.profile.age}, {s.profile.employmentType.replace('_', ' ').toLowerCase()}, income ₹{s.profile.cashflow.monthlyIncome.toLocaleString('en-IN')}/mo, {s.profile.risk.preference.toLowerCase()} risk preference
                </div>
              </button>
            ))}
        </div>
      )}

      {tab === 'paste' && (
        <textarea className="json" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder='{ "age": 30, "residency": "RESIDENT", ... }' />
      )}

      <div className="stack-sm">
        <h3>2. What the plan should do</h3>
        <div className="fields">
          <label className="field small">
            Horizon (years)
            <input type="number" min="1" max="50" value={req.horizonYears} onChange={(e) => setReq({ ...req, horizonYears: e.target.value })} />
          </label>
          <label className="field small">
            Monthly ₹ (optional)
            <input type="number" min="0" placeholder="capacity" value={req.monthlyAmount} onChange={(e) => setReq({ ...req, monthlyAmount: e.target.value })} />
          </label>
          <label className="field small">
            Lump sum ₹
            <input type="number" min="0" placeholder="0" value={req.lumpSumAmount} onChange={(e) => setReq({ ...req, lumpSumAmount: e.target.value })} />
          </label>
        </div>
      </div>

      {parseError && <div className="error-box small">{parseError}</div>}

      <button className="btn primary" onClick={submit} disabled={loading || !text.trim()}>
        {loading ? 'Generating…' : 'Generate plan'}
      </button>
      {!text.trim() && <p className="muted small" style={{ marginTop: -8 }}>Load a profile first.</p>}
    </div>
  );
}
