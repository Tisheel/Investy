import { useEffect, useRef, useState } from 'react';
import { Brand, LogoMark, SiteFooter } from '../components/SiteChrome';
import { hasSavedPlan } from '../survey/storage';

const CONTOURS = Array.from({ length: 18 }, (_, i) => {
  const d = i * 12;
  return `M-70 ${420 + i * 16} Q${90 + d} ${360 + i * 16} ${135 + d} ${250 + d} T${310 + d} ${80 + i * 10} T650 ${-70 + i * 18}`;
});

function LoginDialog({ onClose }) {
  const closeRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') { e.preventDefault(); closeRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby="login-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog">
        <h2 id="login-title">Accounts are coming soon</h2>
        <p>You don't need an account to build a roadmap. Your answers stay in this browser tab and are sent only to the INVESTY planning engine to work out your plan.</p>
        <div className="row-gap">
          <a className="btn dark" href="#/survey" onClick={onClose}>Build my roadmap →</a>
          <button className="btn ghost-dark" ref={closeRef} onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [login, setLogin] = useState(false);
  const saved = hasSavedPlan();

  // In-page anchors (#how) after arriving from another route
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id && !id.startsWith('/')) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="site landing">
      <div className="shell">
        <header className="nav">
          <Brand />
          <nav className={`links${menuOpen ? ' show' : ''}`} aria-label="Main navigation" onClick={() => setMenuOpen(false)}>
            <a href="#how">How It Works</a>
            <a href="#why">Why INVESTY</a>
            <a href="#approach">Investment Approach</a>
          </nav>
          <div className="actions">
            {saved ? <a className="login" href="#/plan">My roadmap</a> : <button className="login" onClick={() => setLogin(true)}>Login</button>}
            <a className="btn dark" href="#/survey">Get Started ↗</a>
            <button className="menu" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>☰</button>
          </div>
        </header>

        <main id="top">
          <section className="hero">
            <div className="hero-copy">
              <span className="eyebrow"><span className="dot" /> Personal wealth planning</span>
              <h1>Your Money Has Goals. <em>Your Investments Should Too.</em></h1>
              <p>Understand your finances, discover suitable investment options and build a personalised roadmap towards the life you want.</p>
              <div className="hero-buttons">
                <a className="btn mint" href="#/survey">Build My Investment Roadmap →</a>
                <a className="btn ghost" href="#how">See How It Works</a>
              </div>
            </div>
            <div className="art">
              <svg className="contours" viewBox="0 0 600 540" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
                <g stroke="#9cbd85" strokeWidth="1">{CONTOURS.map((d) => <path key={d} d={d} />)}</g>
              </svg>
              <div className="roadmap-card" aria-label="Illustrative roadmap design">
                <div className="card-top">
                  <span className="mini-brand"><span className="mini-mark"><LogoMark size={17} /></span>INVESTY</span>
                  <span className="pill">Example view</span>
                </div>
                <h2>Investment roadmap</h2>
                <p className="sub">Your personalised planning overview</p>
                <div className="chart">
                  <div className="chart-head">ILLUSTRATIVE GROWTH</div>
                  <svg viewBox="0 0 320 135" preserveAspectRatio="none" aria-hidden="true">
                    <defs>
                      <linearGradient id="lp-fill" x1="0" x2="0" y1="0" y2="1">
                        <stop stopColor="#7da77a" stopOpacity=".6" />
                        <stop offset="1" stopColor="#7da77a" stopOpacity=".04" />
                      </linearGradient>
                    </defs>
                    <path d="M0 25H320M0 55H320M0 85H320M0 115H320" stroke="#c5d3ba" fill="none" />
                    <path d="M0 115 C26 115 32 108 51 104 S82 104 101 91 S129 88 151 75 S183 78 203 59 S235 53 253 37 S291 25 320 8 L320 130 L0 130Z" fill="url(#lp-fill)" />
                    <path d="M0 115 C26 115 32 108 51 104 S82 104 101 91 S129 88 151 75 S183 78 203 59 S235 53 253 37 S291 25 320 8" stroke="#285c3c" strokeWidth="3" fill="none" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="allocation">
                  <div className="donut" aria-hidden="true" />
                  <div className="alloc-text">Suggested allocation<small>Categories aligned to your goals</small></div>
                </div>
              </div>
              <div className="float">✓ &nbsp; Goal aligned</div>
            </div>
          </section>

          <section className="section" id="how">
            <div className="section-head">
              <div>
                <span className="eyebrow">The process</span>
                <h2>From clarity to a roadmap.</h2>
              </div>
              <p>A guided approach to understanding your finances and planning for what matters.</p>
            </div>
            <div className="steps">
              {[
                ['▤', 'Understand Your Finances', 'Share your income, expenses, savings and financial situation.'],
                ['◎', 'Define Your Goals', 'Tell us what is coming up, how long you can invest and how much risk you are comfortable with.'],
                ['↗', 'Get Your Roadmap', 'See which instruments fit you, how much to put in each, the specific funds, banks and bonds, and why.'],
              ].map(([icon, title, text], i) => (
                <article className="step" key={title}>
                  <div className="step-top"><span className="step-icon">{icon}</span><span className="step-count">0{i + 1} / 03</span></div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
            <div className="cta-row">
              <a className="btn dark" href="#/survey">Start the survey (about 5 minutes) →</a>
            </div>
          </section>

          <section className="info" id="why">
            <h2>Why INVESTY</h2>
            <p>Personalised, goal-based planning brings your financial goals together with risk-aware selection and clear explanations.</p>
            <div className="why-grid">
              <div>
                <h3>Numbers you can check</h3>
                <p>Every amount comes from a rule-based planning engine, not a guess. The same answers always give the same plan.</p>
              </div>
              <div>
                <h3>Real rates and products</h3>
                <p>Official small-savings rates, banks' published FD rates, AMFI fund data and exchange prices for gold bonds and G-Secs.</p>
              </div>
              <div>
                <h3>The why, and the why not</h3>
                <p>Each suggestion says why it fits you, what to keep in mind, and why other options were left out.</p>
              </div>
            </div>
          </section>

          <section className="info" id="approach">
            <h2>Investment approach</h2>
            <p>Safety first: an emergency fund before anything else, money for near-term needs kept safe, and only then long-term growth matched to your risk level. Explore the categories considered in the platform's planning approach.</p>
            <div className="tags">
              {['Mutual Funds', 'Fixed Deposits', 'Bonds', 'Government Savings Schemes', 'ETFs', 'Sovereign Gold Bonds'].map((t) => <span className="tag" key={t}>{t}</span>)}
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>
      {login && <LoginDialog onClose={() => setLogin(false)} />}
    </div>
  );
}
