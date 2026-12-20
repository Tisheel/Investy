import { useEffect, useRef, useState } from 'react';
import { getRecommendation, getSamples } from '../api';
import { go } from '../router';
import { Brand } from '../components/SiteChrome';
import { inr } from '../format';
import { Choice, Chips, Field, Money, NumberInput, Toggle, YesNo } from '../survey/fields';
import {
  EXPERIENCE_OPTIONS,
  INVESTMENT_CATEGORIES,
  SCENARIOS,
  emptyAnswers,
  fromPayload,
  needsTermQuestion,
  stepForField,
  toNum,
  toPayload,
  validateStep,
} from '../survey/model';
import { clearAll, loadAnswers, loadPlan, saveAnswers, savePlan } from '../survey/storage';

const STEPS = [
  { title: 'About you', heading: "Let's start with you", why: 'Your age, work and tax rate decide which schemes you can use (SCSS is for 60+), how steady your income is, and what you really keep after tax.' },
  { title: 'Family', heading: 'Who depends on you', why: 'People who rely on you mean a bigger safety net. A daughter under 10 makes Sukanya Samriddhi Yojana available.' },
  { title: 'Monthly money', heading: 'Your monthly money', why: 'What comes in minus what must go out is what you can invest. We keep a cushion aside so you are never stretched.' },
  { title: 'Savings', heading: 'What you have saved', why: 'We check your emergency fund first. Savings beyond it can be invested as a one-time amount.' },
  { title: 'Loans & insurance', heading: 'Loans and insurance', why: 'Expensive debt beats any investment, so we tell you to clear it first. One hospital bill without health cover can undo years of investing.' },
  { title: 'Coming up', heading: 'Big expenses coming up', why: 'Money you need within 3 years is kept safe and easy to withdraw: no stock market and no lock-ins.' },
  { title: 'Risk', heading: 'How you feel about risk', why: 'People often rate themselves differently from how they act when markets fall, so we ask both. Your plan uses the more careful answer.' },
  { title: 'Your plan', heading: 'How you would like to invest', why: 'Lock-in and preferences rule some options out. The number of years decides how much growth investing makes sense.' },
  { title: 'Review', heading: 'Check your answers', why: null },
];

const EMPLOYMENT = [
  ['PRIVATE_SALARIED', 'Salaried (private)'],
  ['GOVT_SALARIED', 'Salaried (government)'],
  ['SELF_EMPLOYED', 'Self-employed'],
  ['BUSINESS', 'Business owner'],
  ['FREELANCE', 'Freelancer'],
  ['RETIRED', 'Retired'],
  ['HOMEMAKER', 'Homemaker'],
  ['STUDENT', 'Student'],
];
const STABILITY = [
  ['FIXED', 'Fixed', 'Same amount every month'],
  ['MOSTLY_STABLE', 'Mostly stable', 'Small ups and downs'],
  ['VARIABLE', 'Variable', 'Changes a lot month to month'],
];
const LOCK_IN = [
  ['NONE', 'Not at all', 'I may need it anytime'],
  ['UP_TO_3Y', 'Up to 3 years', ''],
  ['UP_TO_5Y', 'Up to 5 years', ''],
  ['UP_TO_15Y', 'Up to 15 years', 'Opens up PPF'],
];
const label = (list, v) => list.find(([k]) => k === v)?.[1] ?? '-';

export default function Survey() {
  const [a, setA] = useState(() => loadAnswers()?.answers || emptyAnswers());
  const [step, setStep] = useState(() => loadAnswers()?.step ?? 0);
  const [errors, setErrors] = useState({});
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const topRef = useRef(null);
  const visited = useRef(new Set([0]));

  useEffect(() => saveAnswers({ answers: a, step }), [a, step]);
  useEffect(() => {
    if (showErrors) setErrors(validateStep(step, a));
  }, [a, step, showErrors]);

  const set = (key) => (v) => setA((s) => ({ ...s, [key]: v }));
  const setIn = (key, i, field) => (v) => setA((s) => ({ ...s, [key]: s[key].map((x, j) => (j === i ? { ...x, [field]: v } : x)) }));
  const err = (k) => (showErrors ? errors[k] : undefined);

  function moveTo(n) {
    visited.current.add(n);
    setStep(n);
    setShowErrors(false);
    setErrors({});
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function next() {
    const e = validateStep(step, a);
    if (Object.keys(e).length) {
      setErrors(e);
      setShowErrors(true);
      setTimeout(() => document.querySelector('.q.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
      return;
    }
    moveTo(step + 1);
  }

  const incomplete = STEPS.slice(0, -1).map((_, i) => Object.keys(validateStep(i, a)).length > 0);

  async function submit() {
    const firstBad = incomplete.findIndex(Boolean);
    if (firstBad >= 0) {
      moveTo(firstBad);
      setTimeout(() => { setErrors(validateStep(firstBad, a)); setShowErrors(true); }, 0);
      return;
    }
    setSubmitting(true);
    setServerError(null);
    try {
      const payload = toPayload(a);
      const plan = await getRecommendation(payload.profile, payload.request);
      savePlan({ plan, payload, createdAt: new Date().toISOString() });
      go('/plan');
    } catch (e) {
      setServerError(e);
    } finally {
      setSubmitting(false);
    }
  }

  async function loadExample(name) {
    try {
      const samples = await getSamples();
      setA(fromPayload(samples[name]));
      visited.current = new Set(STEPS.map((_, i) => i));
      moveTo(STEPS.length - 1);
    } catch (e) {
      setServerError(e);
    }
  }

  function startOver() {
    clearAll();
    setA(emptyAnswers());
    visited.current = new Set([0]);
    moveTo(0);
  }

  const s = STEPS[step];
  const progress = Math.round((step / (STEPS.length - 1)) * 100);
  const hasPlan = !!loadPlan();

  return (
    <div className="site survey-page">
      <div className="shell">
        <header className="nav">
          <Brand />
          <div className="actions">
            {hasPlan && <a className="login" href="#/plan">My roadmap</a>}
            <a className="login" href="#/">Back to home</a>
          </div>
        </header>

        <div className="survey-layout" ref={topRef}>
          <aside className="survey-aside" aria-label="Survey progress">
            <span className="eyebrow"><span className="dot" /> Your roadmap</span>
            <h2>About 5 minutes, 8 short steps.</h2>
            <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Survey progress">
              <div className="progress-bar" style={{ width: `${progress}%` }} />
            </div>
            <ol className="step-list">
              {STEPS.map((x, i) => {
                const done = i < STEPS.length - 1 && !incomplete[i] && visited.current.has(i);
                const can = visited.current.has(i) || i < step;
                return (
                  <li key={x.title} className={`${i === step ? 'current' : ''}${done ? ' done' : ''}`}>
                    <button type="button" disabled={!can} onClick={() => moveTo(i)} aria-current={i === step ? 'step' : undefined}>
                      <span className="step-dot">{done && i !== step ? '✓' : i + 1}</span>
                      {x.title}
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="aside-note">Your answers stay in this browser tab and are only used to work out your plan. No account needed.</p>
          </aside>

          <section className="survey-card" aria-labelledby="step-heading">
            <div className="step-meta">
              <span className="step-count">{step < STEPS.length - 1 ? `Step ${step + 1} of ${STEPS.length - 1}` : "Final check"}</span>
              {step === 0 && (
                <span className="example-links">
                  In a hurry? Try an example:{' '}
                  <button type="button" onClick={() => loadExample('userA')}>young professional</button> ·{' '}
                  <button type="button" onClick={() => loadExample('userB')}>family with a home loan</button> ·{' '}
                  <button type="button" onClick={() => loadExample('retiree')}>retiree</button>
                </span>
              )}
            </div>
            <h1 id="step-heading">{s.heading}</h1>
            {s.why && <p className="why-ask"><strong>Why we ask:</strong> {s.why}</p>}

            <div className="questions">
              {step === 0 && (
                <>
                  <Field label="How old are you?" error={err('age')} id="f-age">
                    <NumberInput id="f-age-input" value={a.age} onChange={set('age')} suffix="years" placeholder="Age" invalid={!!err('age')} />
                  </Field>
                  <Field label="Where do you live?" as="fieldset">
                    <Choice name="residency" value={a.residency} onChange={set('residency')} columns={2} compact options={[['RESIDENT', 'In India (resident)'], ['NRI', 'Outside India (NRI)']]} />
                    {a.residency === 'NRI' && <p className="q-note">INVESTY plans for Indian residents only for now: PPF, NSC and SCSS have different rules for NRIs.</p>}
                  </Field>
                  <Field label="What do you do for a living?" as="fieldset" error={err('employmentType')} id="f-employmentType">
                    <Choice name="employment" value={a.employmentType} onChange={set('employmentType')} columns={4} compact options={EMPLOYMENT} />
                  </Field>
                  <Field label="How steady is your income?" as="fieldset" error={err('incomeStability')} id="f-incomeStability">
                    <Choice name="stability" value={a.incomeStability} onChange={set('incomeStability')} options={STABILITY} />
                  </Field>
                  <Field label="Which income tax regime do you use?" hint="Tax-saving schemes like PPF and ELSS only save tax in the old regime." as="fieldset" error={err('taxRegime')} id="f-taxRegime">
                    <Choice name="regime" value={a.taxRegime} onChange={set('taxRegime')} compact options={[['NEW', 'New regime'], ['OLD', 'Old regime'], ['UNKNOWN', 'Not sure']]} />
                  </Field>
                  <Field label="What is your highest income tax rate?" hint="Check your payslip or last tax return. Your best guess is fine." as="fieldset" error={err('taxSlabPercent')} id="f-taxSlabPercent">
                    <Choice name="slab" value={a.taxSlabPercent} onChange={set('taxSlabPercent')} columns={7} compact options={[[0, 'No tax'], [5, '5%'], [10, '10%'], [15, '15%'], [20, '20%'], [25, '25%'], [30, '30%']]} />
                  </Field>
                </>
              )}

              {step === 1 && (
                <>
                  <Field label="Are you married?" as="fieldset" error={err('maritalStatus')} id="f-maritalStatus">
                    <Choice name="marital" value={a.maritalStatus} onChange={set('maritalStatus')} compact options={[['SINGLE', 'Single'], ['MARRIED', 'Married'], ['OTHER', 'Other']]} />
                  </Field>
                  {a.maritalStatus === 'MARRIED' && (
                    <Field label="Does your spouse earn?" as="fieldset" error={err('spouseEarning')} id="f-spouseEarning">
                      <YesNo name="spouse" value={a.spouseEarning} onChange={set('spouseEarning')} />
                    </Field>
                  )}
                  <Field label="How many people depend on your income?" hint="Children, a non-earning spouse, parents you support." error={err('dependents')} id="f-dependents">
                    <NumberInput id="f-dependents-input" value={a.dependents} onChange={set('dependents')} suffix="people" invalid={!!err('dependents')} />
                  </Field>
                  <Field label="Children" optional hint="Ages help us spot schemes like Sukanya Samriddhi Yojana for daughters under 10.">
                    {a.children.map((c, i) => (
                      <div className="list-row" key={i}>
                        <div className="list-cell">
                          <span className="mini-label">Age</span>
                          <NumberInput value={c.age} onChange={setIn('children', i, 'age')} suffix="yrs" width={110} invalid={!!err(`children.${i}.age`)} />
                        </div>
                        <div className="list-cell grow">
                          <span className="mini-label">Gender</span>
                          <Choice name={`child-${i}`} value={c.gender} onChange={setIn('children', i, 'gender')} compact options={[['F', 'Girl'], ['M', 'Boy'], ['OTHER', 'Other']]} />
                        </div>
                        <button type="button" className="remove" onClick={() => set('children')(a.children.filter((_, j) => j !== i))} aria-label={`Remove child ${i + 1}`}>Remove</button>
                        {(err(`children.${i}.age`) || err(`children.${i}.gender`)) && <p className="q-error full">{err(`children.${i}.age`) || err(`children.${i}.gender`)}</p>}
                      </div>
                    ))}
                    <button type="button" className="add" onClick={() => set('children')([...a.children, { age: '', gender: '' }])}>+ Add a child</button>
                  </Field>
                  <Toggle checked={a.dependentParents} onChange={set('dependentParents')} label="I financially support my parents" desc="We'll keep more money easy to reach for medical needs." />
                </>
              )}

              {step === 2 && (
                <>
                  <Field label="Monthly take-home pay" hint="What reaches your bank account after tax and deductions." error={err('monthlyIncome')} id="f-monthlyIncome">
                    <Money id="f-monthlyIncome-input" value={a.monthlyIncome} onChange={set('monthlyIncome')} placeholder="80,000" suffix="/ month" invalid={!!err('monthlyIncome')} />
                  </Field>
                  <Field label="Other monthly income" optional hint="Rent received, side work, interest." error={err('otherIncome')} id="f-otherIncome">
                    <Money id="f-otherIncome-input" value={a.otherIncome} onChange={set('otherIncome')} suffix="/ month" invalid={!!err('otherIncome')} />
                  </Field>
                  <Field label="Monthly living expenses" hint="Groceries, bills, travel, eating out, shopping. Leave out EMIs and rent; they come next." error={err('monthlyExpenses')} id="f-monthlyExpenses">
                    <Money id="f-monthlyExpenses-input" value={a.monthlyExpenses} onChange={set('monthlyExpenses')} placeholder="30,000" suffix="/ month" invalid={!!err('monthlyExpenses')} />
                  </Field>
                  <Field label="Total loan EMIs" hint="Home, car, personal and education loans together. Leave empty if none." error={err('monthlyEmis')} id="f-monthlyEmis">
                    <Money id="f-monthlyEmis-input" value={a.monthlyEmis} onChange={set('monthlyEmis')} suffix="/ month" invalid={!!err('monthlyEmis')} />
                  </Field>
                  <Field label="Other fixed payments" hint="Rent, school fees, money you send to family, insurance premiums." error={err('otherCommitments')} id="f-otherCommitments">
                    <Money id="f-otherCommitments-input" value={a.otherCommitments} onChange={set('otherCommitments')} suffix="/ month" invalid={!!err('otherCommitments')} />
                  </Field>
                </>
              )}

              {step === 3 && (
                <>
                  <Field label="Money in your bank accounts" hint="Savings accounts and cash. Leave out FDs; they go below." error={err('bankSavings')} id="f-bankSavings">
                    <Money id="f-bankSavings-input" value={a.bankSavings} onChange={set('bankSavings')} placeholder="2,00,000" invalid={!!err('bankSavings')} />
                  </Field>
                  <Field label="How much of that is your emergency fund?" hint="Money you keep aside only for emergencies. Leave empty if you don't have one yet." error={err('emergencyFund')} id="f-emergencyFund">
                    <Money id="f-emergencyFund-input" value={a.emergencyFund} onChange={set('emergencyFund')} invalid={!!err('emergencyFund')} />
                  </Field>
                  <Field label="Investments you already have" optional hint="Rough current values are fine.">
                    <div className="grid-2">
                      {INVESTMENT_CATEGORIES.filter(([k]) => k !== 'EPF' && k !== 'NPS').map(([k, l]) => (
                        <div className="list-cell" key={k}>
                          <span className="mini-label">{l}</span>
                          <Money value={a.investments[k]} onChange={(v) => set('investments')({ ...a.investments, [k]: v })} invalid={!!err(`investments.${k}`)} />
                        </div>
                      ))}
                    </div>
                  </Field>
                  <Field label="EPF and NPS balance" optional hint="Your retirement savings so far." error={err('epfNpsBalance')} id="f-epfNpsBalance">
                    <Money id="f-epfNpsBalance-input" value={a.epfNpsBalance} onChange={set('epfNpsBalance')} invalid={!!err('epfNpsBalance')} />
                  </Field>
                </>
              )}

              {step === 4 && (
                <>
                  <Field label="Do you carry a credit card balance from month to month?" hint="Meaning you don't pay the full bill. Card interest is around 36–42% a year." as="fieldset" error={err('creditCardRevolving')} id="f-creditCardRevolving">
                    <YesNo name="cc" value={a.creditCardRevolving} onChange={set('creditCardRevolving')} yes="Yes, sometimes or often" no="No, I pay it in full" />
                  </Field>
                  <Field label="Do you have health insurance?" hint="From your employer or your own policy." as="fieldset" error={err('healthInsurance')} id="f-healthInsurance">
                    <YesNo name="health" value={a.healthInsurance} onChange={set('healthInsurance')} />
                  </Field>
                  {a.healthInsurance && (
                    <Field label="How much is the cover?" optional error={err('healthCover')} id="f-healthCover">
                      <Money id="f-healthCover-input" value={a.healthCover} onChange={set('healthCover')} placeholder="5,00,000" invalid={!!err('healthCover')} />
                    </Field>
                  )}
                  {needsTermQuestion(a) && (
                    <Field label="Do you have term life insurance?" hint="Pays your family if something happens to you." as="fieldset" error={err('termInsurance')} id="f-termInsurance">
                      <YesNo name="term" value={a.termInsurance} onChange={set('termInsurance')} />
                    </Field>
                  )}
                  <Field label="Your loans" optional hint="Interest rates help us tell you if paying a loan off early beats investing.">
                    {a.loans.map((l, i) => (
                      <div className="loan-row" key={i}>
                        <div className="list-cell"><span className="mini-label">Type</span><input className="text" value={l.type} placeholder="Home loan" onChange={(e) => setIn('loans', i, 'type')(e.target.value)} /></div>
                        <div className="list-cell"><span className="mini-label">Left to repay</span><Money value={l.outstanding} onChange={setIn('loans', i, 'outstanding')} invalid={!!err(`loans.${i}.outstanding`)} /></div>
                        <div className="list-cell"><span className="mini-label">EMI</span><Money value={l.emi} onChange={setIn('loans', i, 'emi')} invalid={!!err(`loans.${i}.emi`)} /></div>
                        <div className="list-cell"><span className="mini-label">Interest</span><NumberInput value={l.interestRate} onChange={setIn('loans', i, 'interestRate')} suffix="% / yr" decimals width={130} invalid={!!err(`loans.${i}.interestRate`)} /></div>
                        <div className="list-cell"><span className="mini-label">Months left</span><NumberInput value={l.monthsRemaining} onChange={setIn('loans', i, 'monthsRemaining')} width={110} invalid={!!err(`loans.${i}.monthsRemaining`)} /></div>
                        <button type="button" className="remove" onClick={() => set('loans')(a.loans.filter((_, j) => j !== i))} aria-label={`Remove loan ${i + 1}`}>Remove</button>
                        {['outstanding', 'emi', 'interestRate', 'monthsRemaining'].map((f) => err(`loans.${i}.${f}`)).filter(Boolean).slice(0, 1).map((m) => <p className="q-error full" key={m}>{m}</p>)}
                      </div>
                    ))}
                    <button type="button" className="add" onClick={() => set('loans')([...a.loans, { type: '', outstanding: '', emi: '', interestRate: '', monthsRemaining: '' }])}>+ Add a loan</button>
                  </Field>
                </>
              )}

              {step === 5 && (
                <>
                  <Field label="Do you have a big expense in the next 3 years?" hint="A wedding, a car, a down payment, fees, a planned trip." as="fieldset" error={err('hasUpcoming')} id="f-hasUpcoming">
                    <YesNo
                      name="upcoming"
                      value={a.hasUpcoming}
                      onChange={(v) => setA((x) => ({ ...x, hasUpcoming: v, upcomingExpenses: v && x.upcomingExpenses.length === 0 ? [{ purpose: '', amount: '', months: '' }] : x.upcomingExpenses }))}
                    />
                  </Field>
                  {a.hasUpcoming && (
                    <div className="q">
                      {a.upcomingExpenses.map((u, i) => (
                        <div className="loan-row" key={i}>
                          <div className="list-cell grow"><span className="mini-label">What for?</span><input className="text" value={u.purpose} maxLength={200} placeholder="Car" onChange={(e) => setIn('upcomingExpenses', i, 'purpose')(e.target.value)} aria-invalid={!!err(`upcoming.${i}.purpose`) || undefined} /></div>
                          <div className="list-cell"><span className="mini-label">Roughly how much</span><Money value={u.amount} onChange={setIn('upcomingExpenses', i, 'amount')} invalid={!!err(`upcoming.${i}.amount`)} /></div>
                          <div className="list-cell"><span className="mini-label">In how many months</span><NumberInput value={u.months} onChange={setIn('upcomingExpenses', i, 'months')} suffix="months" width={150} invalid={!!err(`upcoming.${i}.months`)} /></div>
                          <button type="button" className="remove" onClick={() => set('upcomingExpenses')(a.upcomingExpenses.filter((_, j) => j !== i))} aria-label={`Remove expense ${i + 1}`}>Remove</button>
                          {['purpose', 'amount', 'months'].map((f) => err(`upcoming.${i}.${f}`)).filter(Boolean).slice(0, 1).map((m) => <p className="q-error full" key={m}>{m}</p>)}
                        </div>
                      ))}
                      <button type="button" className="add" onClick={() => set('upcomingExpenses')([...a.upcomingExpenses, { purpose: '', amount: '', months: '' }])}>+ Add another</button>
                    </div>
                  )}
                </>
              )}

              {step === 6 && (
                <>
                  <Field label="How would you describe yourself as an investor?" as="fieldset" error={err('riskPreference')} id="f-riskPreference">
                    <Choice
                      name="risk"
                      value={a.riskPreference}
                      onChange={set('riskPreference')}
                      options={[
                        ['LOW', 'Careful', 'I want my money safe, even if it grows slowly'],
                        ['MODERATE', 'Balanced', 'Some ups and downs are fine for better growth'],
                        ['HIGH', 'Growth-focused', 'I accept big swings for the best long-term growth'],
                      ]}
                    />
                  </Field>
                  {SCENARIOS.map((sc) => (
                    <Field key={sc.key} label={sc.question} as="fieldset" error={err(sc.key)} id={`f-${sc.key}`}>
                      <Choice name={sc.key} value={a[sc.key]} onChange={set(sc.key)} options={sc.options} />
                    </Field>
                  ))}
                  <Field label="Which of these have you invested in before?" optional as="fieldset">
                    <Chips value={a.experience} onChange={set('experience')} options={EXPERIENCE_OPTIONS} none="None yet" />
                  </Field>
                </>
              )}

              {step === 7 && (
                <>
                  <Field label="How long could you leave money untouched?" hint="Some of the best government schemes lock your money in for years." as="fieldset" error={err('lockInTolerance')} id="f-lockInTolerance">
                    <Choice name="lockin" value={a.lockInTolerance} onChange={set('lockInTolerance')} columns={4} options={LOCK_IN} />
                  </Field>
                  <Field label="For how many years do you want to invest?" hint="Your long-term horizon. Longer usually means more room for growth." error={err('horizonYears')} id="f-horizonYears">
                    <div className="range-row">
                      <input type="range" min={1} max={40} value={Math.min(40, Math.max(1, toNum(a.horizonYears) || 1))} onChange={(e) => set('horizonYears')(e.target.value)} aria-label="Years to invest" />
                      <NumberInput id="f-horizonYears-input" value={a.horizonYears} onChange={set('horizonYears')} suffix="years" width={130} invalid={!!err('horizonYears')} />
                    </div>
                  </Field>
                  <div className="grid-2">
                    <Field label="Monthly amount you'd like to invest" optional hint="Leave empty and we'll suggest what you can afford." error={err('monthlyAmount')} id="f-monthlyAmount">
                      <Money id="f-monthlyAmount-input" value={a.monthlyAmount} onChange={set('monthlyAmount')} placeholder="Suggest for me" suffix="/ month" invalid={!!err('monthlyAmount')} />
                    </Field>
                    <Field label="One-time amount to invest now" optional hint="From savings beyond your emergency fund." error={err('lumpSumAmount')} id="f-lumpSumAmount">
                      <Money id="f-lumpSumAmount-input" value={a.lumpSumAmount} onChange={set('lumpSumAmount')} invalid={!!err('lumpSumAmount')} />
                    </Field>
                  </div>
                  <Field label="Preferences" optional as="fieldset">
                    <div className="stack-toggles">
                      <Toggle checked={a.governmentBackedOnly} onChange={set('governmentBackedOnly')} label="Government-backed options only" desc="PPF, NSC, Post Office schemes, G-Secs, gold bonds." />
                      <Toggle checked={a.avoidInterest} onChange={set('avoidInterest')} label="Avoid interest-based products" desc="For example, for Shariah-compliant investing. Rules out FDs and bonds." />
                    </div>
                  </Field>
                  <Field label="How involved do you want to be?" optional as="fieldset">
                    <Choice name="involvement" value={a.involvement} onChange={set('involvement')} columns={2} options={[['HANDS_OFF', 'Keep it simple', 'Set it up and check once in a while'], ['HANDS_ON', 'Hands-on', 'I like to track and adjust']]} />
                  </Field>
                </>
              )}

              {step === 8 && <Review a={a} incomplete={incomplete} onEdit={moveTo} serverError={serverError} />}
            </div>

            {showErrors && Object.keys(errors).length > 0 && (
              <p className="q-error summary" role="alert"><span aria-hidden>!</span> Please fix the {Object.keys(errors).length === 1 ? 'answer' : `${Object.keys(errors).length} answers`} marked above.</p>
            )}

            <div className="survey-nav">
              {step > 0 ? <button type="button" className="btn ghost-dark" onClick={() => moveTo(step - 1)}>← Back</button> : <button type="button" className="btn ghost-dark" onClick={startOver}>Clear answers</button>}
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn dark" onClick={next}>Continue →</button>
              ) : (
                <button type="button" className="btn mint big" onClick={submit} disabled={submitting} aria-busy={submitting}>
                  {submitting ? 'Our AI advisor is weighing your options…' : 'Build my roadmap →'}
                </button>
              )}
            </div>
            {submitting && <p className="submit-wait" role="status">The AI advisor is comparing the options you qualify for. This usually takes 30 to 90 seconds. Please keep this tab open.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

function Review({ a, incomplete, onEdit, serverError }) {
  const p = a; // shorthand
  const m = (v) => (v === '' || v === null || v === undefined ? '-' : inr(toNum(v)));
  const yn = (v) => (v === true ? 'Yes' : v === false ? 'No' : '-');
  const invested = INVESTMENT_CATEGORIES.filter(([k]) => toNum(p.investments[k]) > 0).map(([k, l]) => `${l} ${m(p.investments[k])}`);
  const groups = [
    ['About you', 0, [['Age', p.age ? `${p.age} years` : '-'], ['Lives', p.residency === 'NRI' ? 'Outside India' : 'In India'], ['Work', label(EMPLOYMENT, p.employmentType)], ['Income', label(STABILITY, p.incomeStability)], ['Tax', `${p.taxRegime === 'UNKNOWN' ? 'Regime not sure' : p.taxRegime ? `${p.taxRegime === 'OLD' ? 'Old' : 'New'} regime` : '-'}, ${p.taxSlabPercent ?? '-'}%`]]],
    ['Family', 1, [['Marital status', p.maritalStatus ? p.maritalStatus[0] + p.maritalStatus.slice(1).toLowerCase() : '-'], ['Dependents', p.dependents || '0'], ['Children', p.children.length ? p.children.map((c) => `${c.age} (${c.gender === 'F' ? 'girl' : c.gender === 'M' ? 'boy' : 'other'})`).join(', ') : 'None'], ['Supports parents', yn(p.dependentParents)]]],
    ['Monthly money', 2, [['Take-home', m(p.monthlyIncome)], ['Other income', m(p.otherIncome)], ['Expenses', m(p.monthlyExpenses)], ['EMIs', m(p.monthlyEmis)], ['Other fixed payments', m(p.otherCommitments)]]],
    ['Savings', 3, [['Bank savings', m(p.bankSavings)], ['Emergency fund', m(p.emergencyFund)], ['Investments', invested.length ? invested.join(', ') : 'None'], ['EPF / NPS', m(p.epfNpsBalance)]]],
    ['Loans & insurance', 4, [['Card balance carried', yn(p.creditCardRevolving)], ['Health insurance', p.healthInsurance ? `Yes${p.healthCover ? `, ${m(p.healthCover)}` : ''}` : yn(p.healthInsurance)], ...(needsTermQuestion(p) ? [['Term insurance', yn(p.termInsurance)]] : []), ['Loans', p.loans.length ? p.loans.map((l) => `${l.type || 'Loan'} (EMI ${m(l.emi)})`).join(', ') : 'None listed']]],
    ['Coming up', 5, [['Big expenses', p.hasUpcoming ? p.upcomingExpenses.map((u) => `${u.purpose || '?'}: ${m(u.amount)} in ${u.months || '?'} months`).join('; ') : yn(p.hasUpcoming)]]],
    ['Risk', 6, [['You said', { LOW: 'Careful', MODERATE: 'Balanced', HIGH: 'Growth-focused' }[p.riskPreference] || '-'], ['If it fell 20%', SCENARIOS[0].options.find(([k]) => k === p.scenario1)?.[1] || '-'], ['After a bad year', SCENARIOS[1].options.find(([k]) => k === p.scenario2)?.[1] || '-'], ['Experience', p.experience.length ? p.experience.map((x) => label(EXPERIENCE_OPTIONS, x)).join(', ') : 'None yet']]],
    ['Your plan', 7, [['Lock-in', label(LOCK_IN, p.lockInTolerance)], ['Years', p.horizonYears || '-'], ['Monthly amount', p.monthlyAmount ? m(p.monthlyAmount) : 'Suggest for me'], ['One-time', m(p.lumpSumAmount)], ['Preferences', [p.governmentBackedOnly && 'Government-backed only', p.avoidInterest && 'No interest-based products'].filter(Boolean).join(', ') || 'None']]],
  ];

  const details = serverError?.details || [];
  return (
    <div className="review">
      {serverError && (
        <div className="alert critical" role="alert">
          <strong>{serverError.code === 'VALIDATION_ERROR' ? 'Some answers need another look' : 'We could not build your plan'}</strong>
          <p>{serverError.code === 'VALIDATION_ERROR' ? 'The planning engine could not accept these answers:' : serverError.message}</p>
          {details.length > 0 && (
            <ul>
              {details.map((d) => (
                <li key={d.field}>
                  {d.message} <button type="button" className="text-btn" onClick={() => onEdit(stepForField(d.field))}>Fix in “{STEPS[stepForField(d.field)].title}”</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {groups.map(([title, idx, rows]) => (
        <div className={`review-group${incomplete[idx] ? ' incomplete' : ''}`} key={title}>
          <div className="review-head">
            <h3>{title}</h3>
            {incomplete[idx] && <span className="needs">Needs answers</span>}
            <button type="button" className="text-btn" onClick={() => onEdit(idx)}>Edit</button>
          </div>
          <dl>
            {rows.map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}
