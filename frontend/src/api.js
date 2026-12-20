/** Thin client for the INVESTY backend. All calls go through the Vite /api proxy. */

async function call(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw { code: 'BACKEND_UNREACHABLE', message: 'Cannot reach the backend. Is it running? (cd backend && npm start)' };
  }
  let body;
  try {
    body = await res.json();
  } catch {
    throw { code: 'BAD_RESPONSE', message: `Backend returned HTTP ${res.status} without JSON. Is it running on port 4000?` };
  }
  if (!body.success) throw body.error || { code: 'UNKNOWN', message: `HTTP ${res.status}` };
  return body.data;
}

export const getHealth = () => call('/api/health');
export const getSamples = () => call('/api/samples');
export const getRecommendation = (profile, request) =>
  call('/api/recommendations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile, request }) });

/** Full ranked product list for one instrument. query: { horizonMonths, senior } from allocation.products.query. */
export const getProducts = (instrumentId, query = {}) => {
  const qs = new URLSearchParams();
  if (query.horizonMonths) qs.set('horizonMonths', String(query.horizonMonths));
  if (query.senior !== undefined) qs.set('senior', String(query.senior));
  return call(`/api/instruments/${encodeURIComponent(instrumentId)}/products?${qs}`);
};
