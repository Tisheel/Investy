'use strict';

const { STRATEGIES } = require('./schema');

/**
 * The engine's veto over an AI decision. Returns { ok, errors, normalized }.
 * `errors` are written so they can be sent back to the model for one repair attempt.
 * `normalized` is the shape engine.recommend() accepts as deps.strategy.
 *
 * allowedRupees: Set of rupee strings (e.g. "₹12,000") that appear in the brief; any other
 * rupee figure in the AI's text is treated as invented.
 */
const MAX = { reason: 400, reasoning: 700, summary: 700, factor: 300, caveat: 300 };
const RUPEE = /₹\s?[\d,]+(?:\.\d+)?(?:\s?(?:lakh|L|crore|Cr))?/g;
const PROMISE = /\bguarantee(?:d|s)?\s+(?:returns?|profits?|gains?|growth)\b|\brisk[- ]free\s+returns?\b|\bcan(?:not|'t)\s+lose\b/i;

function validateDecision(decision, decisionSpace, { allowedRupees = new Set() } = {}) {
  const errors = [];
  const err = (m) => errors.push(m);

  if (!decision || typeof decision !== 'object') return { ok: false, errors: ['The response was not a JSON object.'], normalized: null };
  if (!STRATEGIES.includes(decision.strategy)) err(`strategy must be one of ${STRATEGIES.join(', ')}.`);

  const texts = []; // [label, text, max]
  texts.push(['strategySummary', decision.strategySummary, MAX.summary]);
  const factors = Array.isArray(decision.keyFactors) ? decision.keyFactors : [];
  if (factors.length < 2 || factors.length > 8) err('keyFactors must list 2 to 8 factors.');
  factors.forEach((f, i) => {
    texts.push([`keyFactors[${i}].factor`, f?.factor, MAX.factor]);
    texts.push([`keyFactors[${i}].effect`, f?.effect, MAX.factor]);
  });
  (decision.caveats || []).forEach((c, i) => texts.push([`caveats[${i}]`, c, MAX.caveat]));
  (decision.deviationsFromBaseline || []).forEach((c, i) => texts.push([`deviationsFromBaseline[${i}]`, c, MAX.caveat]));
  if ((decision.caveats || []).length > 5) err('caveats: at most 5.');

  const byId = new Map(decisionSpace.map((b) => [b.bucketId, b]));
  const seen = new Set();
  const normalized = { strategy: decision.strategy, buckets: {} };

  for (const [bi, b] of (Array.isArray(decision.buckets) ? decision.buckets : []).entries()) {
    const where = `buckets[${bi}] (${b?.bucketId})`;
    const space = byId.get(b?.bucketId);
    if (!space) { err(`${where}: unknown bucketId. Use only: ${[...byId.keys()].join(', ')}.`); continue; }
    if (seen.has(b.bucketId)) { err(`${where}: bucket listed twice.`); continue; }
    seen.add(b.bucketId);
    texts.push([`${where}.reasoning`, b.reasoning, MAX.reasoning]);

    // Mix
    const mix = { EQUITY: b.mix?.equity, DEBT: b.mix?.debt, GOLD: b.mix?.gold };
    const ints = Object.values(mix).every((v) => Number.isInteger(v) && v >= 0 && v <= 100);
    if (!ints) err(`${where}: mix values must be whole numbers from 0 to 100.`);
    else {
      if (mix.EQUITY + mix.DEBT + mix.GOLD !== 100) err(`${where}: mix must add up to 100 (it adds up to ${mix.EQUITY + mix.DEBT + mix.GOLD}).`);
      for (const cls of ['EQUITY', 'DEBT', 'GOLD']) {
        const { min, max } = space.mixBounds[cls];
        if (mix[cls] < min || mix[cls] > max) err(`${where}: ${cls.toLowerCase()} is ${mix[cls]}%, allowed ${min}% to ${max}%.`);
      }
    }

    // Picks
    const eligible = new Map(space.eligible.map((e) => [e.instrumentId, e]));
    const picks = Array.isArray(b.picks) ? b.picks : [];
    const pickIds = new Set();
    const perClass = { EQUITY: [], DEBT: [], GOLD: [] };
    for (const p of picks) {
      const e = eligible.get(p?.instrumentId);
      if (!e) { err(`${where}: "${p?.instrumentId}" is not an eligible instrument for this bucket.`); continue; }
      if (pickIds.has(e.instrumentId)) { err(`${where}: "${e.instrumentId}" picked twice.`); continue; }
      pickIds.add(e.instrumentId);
      perClass[e.assetClass].push({ p, e });
      texts.push([`${where} pick ${e.instrumentId} reason`, p.reason, MAX.reason]);
      if (p.preferredProductId !== null && p.preferredProductId !== undefined && !e.products.some((x) => x.id === p.preferredProductId)) {
        err(`${where}: product "${p.preferredProductId}" is not listed for ${e.instrumentId}. Use one of its listed product ids or null.`);
      }
    }
    const types = ['monthly', 'lumpSum'].filter((t) => space[t] > 0);
    for (const cls of ['EQUITY', 'DEBT', 'GOLD']) {
      const list = perClass[cls];
      const share = ints ? mix[cls] : 0;
      if (share === 0 && list.length) err(`${where}: ${cls.toLowerCase()} is 0%, so remove its picks (${list.map((x) => x.e.instrumentId).join(', ')}).`);
      if (share > 0) {
        if (list.length === 0) err(`${where}: ${cls.toLowerCase()} is ${share}% but has no pick.`);
        if (list.length > 2) err(`${where}: at most 2 ${cls.toLowerCase()} picks.`);
        const primaries = list.filter((x) => x.p.role === 'PRIMARY').length;
        if (list.length && primaries !== 1) err(`${where}: ${cls.toLowerCase()} needs exactly one PRIMARY pick.`);
        const groups = list.map((x) => x.e.group).filter(Boolean);
        if (new Set(groups).size !== groups.length) err(`${where}: two ${cls.toLowerCase()} picks are substitutes (same group); keep one.`);
        for (const t of types) {
          if (list.length && !list.some((x) => x.e.contributions[t])) err(`${where}: no ${cls.toLowerCase()} pick accepts ${t === 'monthly' ? 'monthly' : 'one-time (lumpSum)'} money, which this bucket uses.`);
        }
      }
    }

    normalized.buckets[b.bucketId] = {
      mix,
      picks: picks.filter((p) => eligible.has(p?.instrumentId)).map((p) => ({ instrumentId: p.instrumentId, role: p.role, preferredProductId: p.preferredProductId ?? null, reason: String(p.reason || '').trim() })),
      reasoning: String(b.reasoning || '').trim(),
    };
  }
  for (const id of byId.keys()) if (!seen.has(id)) err(`Bucket "${id}" is missing; include every bucket.`);

  // Text: present, not too long, no invented rupee figures, no promised returns.
  for (const [label, text, max] of texts) {
    if (typeof text !== 'string' || !text.trim()) { err(`${label}: write a short explanation.`); continue; }
    if (text.length > max) err(`${label}: keep it under ${max} characters.`);
    for (const m of text.match(RUPEE) || []) {
      if (!allowedRupees.has(m.replace(/\s/g, ''))) err(`${label}: "${m}" does not appear in the brief. Don't calculate or invent rupee amounts.`);
    }
    if (PROMISE.test(text)) err(`${label}: don't promise or guarantee returns.`);
  }

  return { ok: errors.length === 0, errors, normalized: errors.length === 0 ? normalized : null };
}

/** Every rupee string in the brief, in the compact form the validator compares. */
function rupeesIn(brief) {
  const set = new Set();
  const json = JSON.stringify(brief);
  for (const m of json.match(RUPEE) || []) set.add(m.replace(/\s/g, ''));
  return set;
}

module.exports = { validateDecision, rupeesIn };
