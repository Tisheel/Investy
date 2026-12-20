'use strict';

const request = require('supertest');
const sdk = require('@anthropic-ai/sdk');
const { recommend } = require('../../src/services/recommendation/engine');
const { recommendWithAI, createDecisionCache } = require('../../src/services/ai/advisor');
const { validateDecision, rupeesIn } = require('../../src/services/ai/validate');
const { buildBrief } = require('../../src/services/ai/brief');
const { createClaudeCaller } = require('../../src/services/ai/claude');
const { DECISION_SCHEMA } = require('../../src/services/ai/schema');
const { createApp } = require('../../src/app');
const { validateInputs } = require('../../src/validators/profileSchema');
const { fixtureMarketData } = require('../fixtures/marketData');
const { makeProfile } = require('../fixtures/profiles');

const NOW = new Date('2026-12-20T00:00:00Z');
const md = fixtureMarketData();
const REQ = { horizonYears: 15 };

function spaceFor(profile, req = REQ) {
  const v = validateInputs(profile, req);
  const full = recommend(v.profile, v.request, { marketData: md, now: NOW, collectDecisionSpace: true });
  return { full, space: full.decisionSpace, v };
}

/** A valid decision built from the engine's baseline, optionally with the growth mix shifted. */
function decisionFrom(space, { equityShift = 0 } = {}) {
  return {
    strategy: 'BALANCED_GROWTH',
    strategySummary: 'A steady mix that keeps your safety money safe and grows the rest over fifteen years.',
    keyFactors: [
      { factor: 'Fifteen-year horizon', effect: 'Leaves room for equity in the growth bucket.' },
      { factor: 'Stable salary', effect: 'Monthly investing is realistic.' },
    ],
    buckets: space.map((b) => {
      const mix = { equity: b.baselineMix.EQUITY, debt: b.baselineMix.DEBT, gold: b.baselineMix.GOLD };
      if (equityShift && b.mixBounds.EQUITY.max > 0) {
        const eq = Math.max(b.mixBounds.EQUITY.min, Math.min(b.mixBounds.EQUITY.max, mix.equity + equityShift));
        mix.debt += mix.equity - eq;
        mix.equity = eq;
      }
      const picks = [];
      const perClass = {};
      for (const p of b.baselinePicks) {
        const cls = p.assetClass;
        const share = { EQUITY: mix.equity, DEBT: mix.debt, GOLD: mix.gold }[cls];
        if (!share || (perClass[cls] || 0) >= 2) continue;
        const e = b.eligible.find((x) => x.instrumentId === p.instrumentId);
        picks.push({ instrumentId: p.instrumentId, role: perClass[cls] ? 'SECONDARY' : 'PRIMARY', preferredProductId: e.products[0]?.id ?? null, reason: `Fits your plan for ${b.label.toLowerCase()}.` });
        perClass[cls] = (perClass[cls] || 0) + 1;
      }
      return { bucketId: b.bucketId, mix, picks, reasoning: 'Chosen to match how soon you need this money.' };
    }),
    deviationsFromBaseline: equityShift ? ['Less equity than the rules suggested, because you would rather sleep well.'] : [],
    caveats: ['Past fund returns do not predict future returns.'],
  };
}

function fakeAI(responses) {
  const calls = [];
  const call = jest.fn(async (messages) => {
    calls.push(JSON.parse(JSON.stringify(messages)));
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (r instanceof Error) throw r;
    if (r && r.stopReason) return { content: [], model: 'fake-model', usage: null, decision: null, ...r };
    return { content: [{ type: 'text', text: JSON.stringify(r) }], stopReason: 'end_turn', model: 'fake-model', usage: { input_tokens: 10, output_tokens: 5 }, decision: r };
  });
  return { enabled: true, model: 'fake-model', call, calls };
}

const run = (profile, ai, req = REQ) => recommendWithAI(profile, req, { marketData: md, now: NOW, ai });

describe('AI advisor: decision applied by the engine', () => {
  const profile = makeProfile();
  const { space, full } = spaceFor(profile);
  const growth = space.find((b) => b.type === 'LONG_TERM_GROWTH');

  test('the fixture has a growth bucket with a real equity choice', () => {
    expect(growth).toBeDefined();
    expect(growth.mixBounds.EQUITY.max).toBeGreaterThan(growth.mixBounds.EQUITY.min);
  });

  test('a valid decision is used: mix, picks, reasons and product choice reach the plan', async () => {
    const decision = decisionFrom(space, { equityShift: -10 });
    const ai = fakeAI([decision]);
    const plan = await run(profile, ai);

    expect(ai.call).toHaveBeenCalledTimes(1);
    expect(plan.ai).toMatchObject({ used: true, mode: 'ai', strategy: 'BALANCED_GROWTH', strategyLabel: 'Balanced growth', attempts: 1, model: 'fake-model' });
    expect(plan.decisionSpace).toBeUndefined();

    const b = plan.buckets.find((x) => x.id === growth.bucketId);
    const wanted = decision.buckets.find((x) => x.bucketId === growth.bucketId).mix;
    expect(b.assetMix).toEqual({ EQUITY: wanted.equity, DEBT: wanted.debt, GOLD: wanted.gold });
    expect(b.baselineAssetMix).toEqual(growth.baselineMix);
    expect(b.aiReasoning).toMatch(/how soon/);

    const picked = b.allocations.filter((a) => a.ai.picked);
    expect(picked.length).toBeGreaterThan(0);
    for (const a of picked) {
      expect(a.ai.reason).toMatch(/Fits your plan/);
      if (a.products.items.length) expect(a.products.aiChoiceId).toBe(a.products.items[0].id);
    }
    // The engine still owns the money: totals are unchanged by the AI's choices.
    expect(plan.totals.monthly + plan.totals.unallocatedMonthly).toBe(full.totals.monthly + full.totals.unallocatedMonthly);
    expect(plan.totals.lumpSum + plan.totals.unallocatedLumpSum).toBe(full.totals.lumpSum + full.totals.unallocatedLumpSum);
    // Less equity than the rules chose
    expect(plan.totals.byAssetClass.EQUITY.monthly).toBeLessThan(full.totals.byAssetClass.EQUITY.monthly);
    expect(plan.ai.baseline.byAssetClass).toEqual(full.totals.byAssetClass);
  });

  test('an invalid decision is sent back with the errors and the repaired one is used', async () => {
    const bad = decisionFrom(space);
    bad.buckets[0].mix.debt -= 10; // adds up to 90
    const ai = fakeAI([bad, decisionFrom(space)]);
    const plan = await run(profile, ai);

    expect(ai.call).toHaveBeenCalledTimes(2);
    expect(plan.ai).toMatchObject({ used: true, attempts: 2 });
    const second = ai.calls[1];
    expect(second).toHaveLength(3);
    expect(second[1].role).toBe('assistant');
    expect(second[2].content).toMatch(/must add up to 100/);
  });

  test('invalid twice: the rules plan is returned with the reason', async () => {
    const bad = decisionFrom(space);
    bad.buckets[0].picks.push({ instrumentId: 'CRYPTO_COIN', role: 'SECONDARY', preferredProductId: null, reason: 'x' });
    const ai = fakeAI([bad, bad]);
    const plan = await run(profile, ai);

    expect(ai.call).toHaveBeenCalledTimes(2);
    expect(plan.ai).toMatchObject({ used: false, mode: 'rules', code: 'AI_INVALID' });
    expect(plan.ai.rejectedFor.join(' ')).toMatch(/CRYPTO_COIN/);
    expect(plan.buckets.map((b) => b.assetMix)).toEqual(full.buckets.map((b) => b.assetMix));
  });

  test('no credentials: falls back to the rules plan with a plain explanation', async () => {
    const ai = fakeAI([new sdk.CredentialsError('no credentials')]);
    const plan = await run(profile, ai);
    expect(plan.status).toBe('READY');
    expect(plan.ai).toMatchObject({ used: false, code: 'AI_NOT_CONFIGURED' });
    expect(plan.ai.reason).toMatch(/rules engine chose/);
  });

  test('unexpected error, refusal and truncated output all fall back', async () => {
    expect((await run(profile, fakeAI([new Error('boom')]))).ai.code).toBe('AI_ERROR');
    expect((await run(profile, fakeAI([{ stopReason: 'refusal' }]))).ai.code).toBe('AI_DECLINED');
    expect((await run(profile, fakeAI([{ stopReason: 'max_tokens' }]))).ai.code).toBe('AI_NO_DECISION');
  });

  test('AI turned off: rules plan without calling anything', async () => {
    const ai = { ...fakeAI([decisionFrom(space)]), enabled: false };
    const plan = await run(profile, ai);
    expect(ai.call).not.toHaveBeenCalled();
    expect(plan.ai.code).toBe('AI_OFF');
  });

  test('identical answers reuse the cached decision', async () => {
    const ai = { ...fakeAI([decisionFrom(space, { equityShift: -5 })]), cache: createDecisionCache({ ttlMs: 60000, max: 10 }) };
    const first = await run(profile, ai);
    const second = await run(profile, ai);
    expect(ai.call).toHaveBeenCalledTimes(1);
    expect(second.ai).toMatchObject({ used: true, cached: true });
    expect(second.buckets.map((b) => b.assetMix)).toEqual(first.buckets.map((b) => b.assetMix));
  });
});

describe('AI advisor: plans on hold never reach the AI', () => {
  test('credit card debt (DEBT_FIRST)', async () => {
    const ai = fakeAI([{}]);
    const plan = await run(makeProfile({ creditCardRevolving: true }), ai);
    expect(plan.status).toBe('DEBT_FIRST');
    expect(ai.call).not.toHaveBeenCalled();
    expect(plan.ai).toMatchObject({ used: false, code: 'PLAN_ON_HOLD' });
  });

  test('invalid input still throws a ValidationError', async () => {
    await expect(run({ age: 5 }, fakeAI([{}]))).rejects.toThrow();
  });
});

describe('validateDecision', () => {
  const profile = makeProfile();
  const { space, full, v } = spaceFor(profile);
  const growth = space.find((b) => b.type === 'LONG_TERM_GROWTH');
  const gi = space.indexOf(growth);
  const allowed = rupeesIn(buildBrief(v.profile, v.request, full, space));

  test('the baseline-shaped decision passes and normalises to engine keys', () => {
    const r = validateDecision(decisionFrom(space), space, { allowedRupees: allowed });
    expect(r.errors).toEqual([]);
    expect(r.normalized.buckets[growth.bucketId].mix).toEqual(growth.baselineMix);
  });

  test('mix outside the allowed range is rejected', () => {
    const d = decisionFrom(space);
    d.buckets[gi].mix = { equity: growth.mixBounds.EQUITY.max + 5, debt: 100 - growth.mixBounds.EQUITY.max - 5, gold: 0 };
    expect(validateDecision(d, space).errors.join(' ')).toMatch(/allowed/);
  });

  test('safety buckets must stay 100% debt', () => {
    const s2 = spaceFor(makeProfile({ assets: { bankSavings: 50000, emergencyFund: 0 } })).space;
    const emergencyIdx = s2.findIndex((b) => b.type === 'EMERGENCY');
    expect(emergencyIdx).toBeGreaterThanOrEqual(0);
    expect(s2[emergencyIdx].mixBounds.DEBT).toEqual({ min: 100, max: 100 });
    expect(validateDecision(decisionFrom(s2), s2).errors).toEqual([]);
    const d = decisionFrom(s2);
    d.buckets[emergencyIdx].mix = { equity: 10, debt: 90, gold: 0 };
    expect(validateDecision(d, s2).errors.join(' ')).toMatch(/equity is 10%, allowed 0% to 0%/);
  });

  test('missing bucket, unknown product and a class with share but no pick are rejected', () => {
    const d = decisionFrom(space);
    d.buckets[gi].picks[0].preferredProductId = 'made-up-fund';
    const missing = { ...d, buckets: d.buckets.filter((_, i) => i !== gi) };
    expect(validateDecision(missing, space).errors.join(' ')).toMatch(/missing/);
    expect(validateDecision(d, space).errors.join(' ')).toMatch(/made-up-fund/);
    const noPick = decisionFrom(space);
    noPick.buckets[gi].picks = [];
    expect(validateDecision(noPick, space).errors.join(' ')).toMatch(/has no pick/);
  });

  test('two PRIMARY picks in one class are rejected', () => {
    const d = decisionFrom(space);
    const picks = d.buckets[gi].picks;
    const sec = picks.find((p) => p.role === 'SECONDARY');
    expect(sec).toBeDefined();
    sec.role = 'PRIMARY';
    expect(validateDecision(d, space).errors.join(' ')).toMatch(/exactly one PRIMARY/);
  });

  test('invented rupee figures and promised returns are rejected; brief figures are allowed', () => {
    const d = decisionFrom(space);
    d.strategySummary = 'You will have ₹9,99,99,999 and guaranteed returns.';
    const errs = validateDecision(d, space, { allowedRupees: allowed }).errors.join(' ');
    expect(errs).toMatch(/does not appear in the brief/);
    expect(errs).toMatch(/guarantee/);

    const ok = decisionFrom(space);
    const real = [...allowed][0];
    ok.strategySummary = `You keep ${real} aside first.`;
    expect(validateDecision(ok, space, { allowedRupees: allowed }).errors).toEqual([]);
  });
});

describe('Claude caller', () => {
  test('sends structured-output, adaptive-thinking, cached-system request and parses the JSON', async () => {
    let params;
    const fakeClient = {
      beta: {
        messages: {
          stream: (p) => {
            params = p;
            return { finalMessage: async () => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: {}, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"strategy":"BALANCED_GROWTH"}' }] }) };
          },
        },
      },
    };
    const call = createClaudeCaller({ model: 'claude-opus-5-5', effort: 'high', maxTokens: 16000, refusalFallbacks: true }, fakeClient);
    const res = await call([{ role: 'user', content: 'hi' }]);

    expect(res.decision).toEqual({ strategy: 'BALANCED_GROWTH' });
    expect(params.model).toBe('claude-opus-5-5');
    expect(params.thinking).toEqual({ type: 'adaptive' });
    expect(params.output_config).toEqual({ effort: 'high', format: { type: 'json_schema', schema: DECISION_SCHEMA } });
    expect(params.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(params.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(params.fallbacks).toBe('default');
  });

  test('refusal returns no decision; fallbacks can be switched off', async () => {
    let params;
    const fakeClient = { beta: { messages: { stream: (p) => { params = p; return { finalMessage: async () => ({ model: 'm', stop_reason: 'refusal', content: [] }) }; } } } };
    const call = createClaudeCaller({ model: 'm', effort: 'high', maxTokens: 100, refusalFallbacks: false }, fakeClient);
    const res = await call([]);
    expect(res.stopReason).toBe('refusal');
    expect(res.decision).toBeNull();
    expect(params.betas).toBeUndefined();
  });
});

describe('API with the AI advisor', () => {
  const profile = makeProfile();
  const { space } = spaceFor(profile);

  test('POST /api/recommendations is AI-first; ?mode=rules skips the AI; health reports AI status', async () => {
    const ai = fakeAI([decisionFrom(space, { equityShift: -10 })]);
    const app = createApp({ marketData: md, now: () => NOW, ai });

    const res = await request(app).post('/api/recommendations').send({ profile, request: REQ });
    expect(res.status).toBe(200);
    expect(res.body.data.ai).toMatchObject({ used: true, strategy: 'BALANCED_GROWTH' });
    expect(res.body.data.decisionSpace).toBeUndefined();

    const rules = await request(app).post('/api/recommendations?mode=rules').send({ profile, request: REQ });
    expect(rules.body.data.ai).toMatchObject({ used: false, code: 'RULES_REQUESTED' });
    expect(ai.call).toHaveBeenCalledTimes(1);

    const health = await request(app).get('/api/health');
    expect(health.body.data.ai).toEqual({ enabled: true, provider: null, model: 'fake-model' });
  });

  test('bad input is still a 400 on the AI path', async () => {
    const app = createApp({ marketData: md, now: () => NOW, ai: fakeAI([{}]) });
    const res = await request(app).post('/api/recommendations').send({ profile: { age: 5 }, request: REQ });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
