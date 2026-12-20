'use strict';

/**
 * The roadmap decision Claude returns (structured output, JSON Schema).
 * Ranges (mix within bounds, pick rules, text limits) are checked in validate.js,
 * because the engine, not the schema, owns those rules.
 */

const STRATEGIES = ['CAPITAL_PROTECTION', 'STEADY_INCOME', 'BALANCED_GROWTH', 'LONG_TERM_GROWTH', 'TAX_EFFICIENT_GROWTH'];

const STRATEGY_LABEL = {
  CAPITAL_PROTECTION: 'Capital protection',
  STEADY_INCOME: 'Steady income',
  BALANCED_GROWTH: 'Balanced growth',
  LONG_TERM_GROWTH: 'Long-term growth',
  TAX_EFFICIENT_GROWTH: 'Tax-efficient growth',
};

const str = { type: 'string' };

const DECISION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['strategy', 'strategySummary', 'keyFactors', 'buckets', 'deviationsFromBaseline', 'caveats'],
  properties: {
    strategy: { type: 'string', enum: STRATEGIES },
    strategySummary: str,
    keyFactors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['factor', 'effect'],
        properties: { factor: str, effect: str },
      },
    },
    buckets: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['bucketId', 'mix', 'picks', 'reasoning'],
        properties: {
          bucketId: str,
          mix: {
            type: 'object',
            additionalProperties: false,
            required: ['equity', 'debt', 'gold'],
            properties: { equity: { type: 'integer' }, debt: { type: 'integer' }, gold: { type: 'integer' } },
          },
          picks: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['instrumentId', 'role', 'preferredProductId', 'reason'],
              properties: {
                instrumentId: str,
                role: { type: 'string', enum: ['PRIMARY', 'SECONDARY'] },
                preferredProductId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
                reason: str,
              },
            },
          },
          reasoning: str,
        },
      },
    },
    deviationsFromBaseline: { type: 'array', items: str },
    caveats: { type: 'array', items: str },
  },
};

module.exports = { DECISION_SCHEMA, STRATEGIES, STRATEGY_LABEL };
