'use strict';

const Joi = require('joi');

/**
 * Shape of the survey answers the engine consumes.
 * Mirrors docs/user-survey-requirements.md (R fields required, O fields optional).
 */
const money = Joi.number().min(0).max(1e10);

const profileSchema = Joi.object({
  age: Joi.number().integer().min(18).max(100).required(),
  residency: Joi.string().valid('RESIDENT', 'NRI').required(),
  employmentType: Joi.string()
    .valid('GOVT_SALARIED', 'PRIVATE_SALARIED', 'SELF_EMPLOYED', 'BUSINESS', 'FREELANCE', 'RETIRED', 'HOMEMAKER', 'STUDENT')
    .required(),
  incomeStability: Joi.string().valid('FIXED', 'MOSTLY_STABLE', 'VARIABLE').required(),
  taxRegime: Joi.string().valid('OLD', 'NEW', 'UNKNOWN').required(),
  taxSlabPercent: Joi.number().valid(0, 5, 10, 15, 20, 25, 30).required(),

  family: Joi.object({
    maritalStatus: Joi.string().valid('SINGLE', 'MARRIED', 'OTHER').required(),
    spouseEarning: Joi.boolean().allow(null).default(null),
    dependents: Joi.number().integer().min(0).max(20).required(),
    children: Joi.array()
      .items(Joi.object({ age: Joi.number().integer().min(0).max(40).required(), gender: Joi.string().valid('F', 'M', 'OTHER').required() }))
      .default([]),
    dependentParents: Joi.boolean().default(false),
  }).required(),

  cashflow: Joi.object({
    monthlyIncome: money.required(),
    otherIncome: money.default(0),
    monthlyExpenses: money.required(),
    monthlyEmis: money.required(),
    otherCommitments: money.required(),
  }).required(),

  assets: Joi.object({
    bankSavings: money.required(),
    emergencyFund: money.required(),
    investments: Joi.array()
      .items(
        Joi.object({
          category: Joi.string().valid('FD', 'MUTUAL_FUND', 'PPF', 'EPF', 'NPS', 'GOLD', 'STOCKS', 'OTHER').required(),
          amount: money.required(),
        })
      )
      .default([]),
    epfNpsBalance: money.default(0),
  }).required(),

  loans: Joi.array()
    .items(
      Joi.object({
        type: Joi.string().required(),
        outstanding: money.required(),
        emi: money.required(),
        interestRate: Joi.number().min(0).max(100).allow(null).default(null),
        monthsRemaining: Joi.number().integer().min(0).allow(null).default(null),
      })
    )
    .default([]),
  creditCardRevolving: Joi.boolean().required(),

  protection: Joi.object({
    healthInsurance: Joi.boolean().required(),
    healthCover: money.allow(null).default(null),
    termInsurance: Joi.boolean().required(),
  }).required(),

  upcomingExpenses: Joi.array()
    .items(
      Joi.object({
        purpose: Joi.string().max(200).required(),
        amount: money.greater(0).required(),
        monthsFromNow: Joi.number().integer().min(1).max(600).required(),
      })
    )
    .default([]),

  risk: Joi.object({
    preference: Joi.string().valid('LOW', 'MODERATE', 'HIGH').required(),
    scenarioAnswers: Joi.array().items(Joi.string().valid('SELL', 'HOLD', 'BUY_MORE')).min(1).max(5).required(),
    experience: Joi.array()
      .items(Joi.string().valid('FD', 'MUTUAL_FUND', 'PPF', 'EPF', 'NPS', 'GOLD', 'STOCKS', 'BONDS', 'OTHER'))
      .default([]),
  }).required(),

  preferences: Joi.object({
    lockInTolerance: Joi.string().valid('NONE', 'UP_TO_3Y', 'UP_TO_5Y', 'UP_TO_15Y').required(),
    governmentBackedOnly: Joi.boolean().default(false),
    avoidInterest: Joi.boolean().default(false),
    involvement: Joi.string().valid('HANDS_ON', 'HANDS_OFF').allow(null).default(null),
  }).required(),
});

/**
 * What the user wants the plan to do, as opposed to who they are.
 * Future goal types will be added to `goals`.
 */
const requestSchema = Joi.object({
  /** Horizon for the long-term growth bucket. */
  horizonYears: Joi.number().integer().min(1).max(50).required(),
  /** Monthly amount the user wants to invest; capped at capacity (with a warning). Defaults to full capacity. */
  monthlyAmount: money.allow(null).default(null),
  /** Lump sum the user wants to invest from idle savings. */
  lumpSumAmount: money.default(0),
});

class ValidationError extends Error {
  constructor(details) {
    super('Invalid input');
    this.name = 'ValidationError';
    this.details = details;
  }
}

function check(schema, input, label) {
  const { value, error } = schema.required().validate(input, { abortEarly: false, stripUnknown: true, convert: false });
  const details = error ? error.details.map((d) => ({ field: d.path.length ? `${label}.${d.path.join('.')}` : label, message: d.message })) : [];
  return { value, details };
}

/** Validate profile and request together so every problem is reported at once. */
function validateInputs(profile, request) {
  const p = check(profileSchema, profile, 'profile');
  const r = check(requestSchema, request, 'request');
  const details = [...p.details, ...r.details];
  if (details.length) throw new ValidationError(details);
  return { profile: p.value, request: r.value };
}

module.exports = { profileSchema, requestSchema, ValidationError, validateInputs };
