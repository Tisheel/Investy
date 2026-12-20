'use strict';

const request = require('supertest');
const { createApp } = require('../../src/app');
const { fixtureMarketData } = require('../fixtures/marketData');
const { makeProfile } = require('../fixtures/profiles');

const NOW = new Date('2026-12-20T00:00:00Z');
const app = createApp({ marketData: fixtureMarketData(), now: () => NOW, ai: null });

describe('API', () => {
  test('GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.dataSources).toHaveLength(7);
  });

  test('GET /api/instruments returns the catalogue without functions', async () => {
    const res = await request(app).get('/api/instruments');
    expect(res.status).toBe(200);
    expect(res.body.data.find((i) => i.id === 'ppf')).toEqual(expect.objectContaining({ assetClass: 'DEBT', returnBasis: 'SMALL_SAVINGS' }));
    expect(res.body.data.find((i) => i.id === 'scss').hasExtraEligibilityRule).toBe(true);
  });

  test('GET /api/instruments/:id/products returns the full ranked list', async () => {
    const res = await request(app).get('/api/instruments/nifty50_index_fund/products');
    expect(res.status).toBe(200);
    expect(res.body.data.items.map((i) => i.rank)).toEqual([1, 2]);
    expect(res.body.data.instrument).toEqual(expect.objectContaining({ assetClass: 'EQUITY', riskLevel: expect.any(Number), liquidity: expect.any(String) }));
    const fd = await request(app).get('/api/instruments/bank_fd/products?horizonMonths=12&senior=true');
    expect(fd.body.data.items[0].figures.rate).toBeCloseTo(0.074, 10);
  });

  test('products endpoint validates input', async () => {
    expect((await request(app).get('/api/instruments/nope/products')).status).toBe(404);
    expect((await request(app).get('/api/instruments/bank_fd/products?horizonMonths=abc')).status).toBe(400);
    expect((await request(app).get('/api/instruments/bank_fd/products?senior=yes')).status).toBe(400);
  });

  test('GET /api/samples', async () => {
    const res = await request(app).get('/api/samples');
    expect(Object.keys(res.body.data)).toEqual(['userA', 'userB', 'retiree']);
  });

  test('POST /api/recommendations returns a plan', async () => {
    const res = await request(app).post('/api/recommendations').send({ profile: makeProfile(), request: { horizonYears: 15 } });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('READY');
    expect(res.body.data.generatedAt).toBe(NOW.toISOString());
  });

  test('missing fields → 400 with field details', async () => {
    const res = await request(app).post('/api/recommendations').send({ profile: { age: 30 }, request: {} });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['profile.residency', 'request.horizonYears']));
  });

  test('missing body → 400', async () => {
    const res = await request(app).post('/api/recommendations');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('wrong types → 400', async () => {
    const res = await request(app).post('/api/recommendations').send({ profile: makeProfile({ age: 'thirty' }), request: { horizonYears: 10 } });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('profile.age');
  });

  test('malformed JSON → 400 INVALID_JSON', async () => {
    const res = await request(app).post('/api/recommendations').set('Content-Type', 'application/json').send('{"profile": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  test('unknown route → 404', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  test('unexpected error → 500 without leaking details', async () => {
    const broken = createApp({ ai: null, marketData: { ...fixtureMarketData(), sources: () => [], smallSavings: () => { throw new Error('disk on fire'); } } });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(broken).post('/api/recommendations').send({ profile: makeProfile({ preferences: { lockInTolerance: 'UP_TO_15Y' } }), request: { horizonYears: 15 } });
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/disk on fire/);
  });
});
