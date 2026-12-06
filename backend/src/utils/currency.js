import { getEnv } from '../config/env.js';

/**
 * Canonical currency definitions shared across Trips, Expenses, Recommendations,
 * Marketplace, and Hotel modules.
 */
export const CURRENCY_DECIMALS = Object.freeze({
  USD: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
  INR: 2,
  AUD: 2,
  CAD: 2,
  CHF: 2,
  SGD: 2,
  THB: 2,
});

export const SUPPORTED_CURRENCIES = Object.freeze(Object.keys(CURRENCY_DECIMALS));

export function getCurrencyDecimals(currency = 'USD') {
  const code = normalizeCurrencyCode(currency || 'USD');
  return CURRENCY_DECIMALS[code] ?? 2;
}

/**
 * Documented baseline reference exchange rates relative to 1 USD for planning budget
 * comparisons across currencies. Explicitly marked as approximate reference rates
 * (not live financial FX quotes) and configurable via CURRENCY_EXCHANGE_RATES_JSON.
 */
export const DEFAULT_USD_REFERENCE_RATES = Object.freeze({
  USD: 1,
  INR: 85,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 154,
  AUD: 1.54,
  CAD: 1.4,
  CHF: 0.88,
  SGD: 1.34,
  THB: 34.5,
});

export function getActiveExchangeRates(overrideRates = null) {
  if (overrideRates && typeof overrideRates === 'object') {
    return overrideRates;
  }

  const env = getEnv();
  const configured = env.currency?.exchangeRates;
  if (configured !== null && configured !== undefined) {
    return configured;
  }

  return DEFAULT_USD_REFERENCE_RATES;
}

export function normalizeCurrencyCode(code) {
  return String(code || '')
    .trim()
    .toUpperCase();
}

/**
 * Normalizes a monetary planning amount between currencies using documented,
 * configurable reference rates. Returns available=false when conversion rates
 * are unavailable rather than comparing mismatched currencies numerically.
 */
export function normalizeCurrencyAmount({
  amount,
  fromCurrency,
  toCurrency,
  rates = null,
}) {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) {
    return {
      available: false,
      convertedAmount: null,
      originalAmount: null,
      fromCurrency: normalizeCurrencyCode(fromCurrency),
      toCurrency: normalizeCurrencyCode(toCurrency),
      rate: null,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: 'INVALID_AMOUNT',
      note: 'Amount is missing or non-numeric.',
    };
  }

  const numericAmount = Number(amount);
  const from = normalizeCurrencyCode(fromCurrency);
  const to = normalizeCurrencyCode(toCurrency);

  if (!from || !to) {
    return {
      available: false,
      convertedAmount: null,
      originalAmount: numericAmount,
      fromCurrency: from,
      toCurrency: to,
      rate: null,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: 'CURRENCY_CODE_MISSING',
      note: 'Both source and target currency codes are required for comparison.',
    };
  }

  if (from === to) {
    return {
      available: true,
      convertedAmount: Number(numericAmount.toFixed(2)),
      originalAmount: numericAmount,
      fromCurrency: from,
      toCurrency: to,
      rate: 1,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: null,
      note: '',
    };
  }

  const rateTable = getActiveExchangeRates(rates);
  const fromRate = Number(rateTable?.[from]);
  const toRate = Number(rateTable?.[to]);

  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    return {
      available: false,
      convertedAmount: null,
      originalAmount: numericAmount,
      fromCurrency: from,
      toCurrency: to,
      rate: null,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: 'EXCHANGE_RATE_UNAVAILABLE',
      note: `Exchange rate unavailable to convert ${from} to ${to}; mismatched currencies were not compared numerically.`,
    };
  }

  const ratio = toRate / fromRate;
  const converted = Number((numericAmount * ratio).toFixed(2));

  return {
    available: true,
    convertedAmount: converted,
    originalAmount: numericAmount,
    fromCurrency: from,
    toCurrency: to,
    rate: Number(ratio.toFixed(6)),
    conversionApplied: true,
    isApproximateReferenceRate: true,
    reason: null,
    note: `Normalized from ${from} to ${to} using approximate configured reference rates (estimate only, not a live market rate).`,
  };
}

/**
 * Normalizes a min/max budget range to a target currency for fair comparison.
 */
export function normalizeBudgetRange({
  minAmount = null,
  maxAmount = null,
  fromCurrency,
  toCurrency,
  rates = null,
}) {
  const from = normalizeCurrencyCode(fromCurrency);
  const to = normalizeCurrencyCode(toCurrency);

  if (minAmount === null && maxAmount === null) {
    return {
      available: false,
      minAmount: null,
      maxAmount: null,
      fromCurrency: from,
      toCurrency: to,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: 'MISSING_BUDGET_RANGE',
      note: '',
    };
  }

  const sampleAmount = minAmount ?? maxAmount;
  const probe = normalizeCurrencyAmount({
    amount: sampleAmount,
    fromCurrency: from,
    toCurrency: to,
    rates,
  });

  if (!probe.available) {
    return {
      available: false,
      minAmount: null,
      maxAmount: null,
      fromCurrency: from,
      toCurrency: to,
      conversionApplied: false,
      isApproximateReferenceRate: false,
      reason: probe.reason,
      note: probe.note,
    };
  }

  const normalizedMin =
    minAmount !== null && minAmount !== undefined && Number.isFinite(Number(minAmount))
      ? normalizeCurrencyAmount({ amount: minAmount, fromCurrency: from, toCurrency: to, rates }).convertedAmount
      : null;

  const normalizedMax =
    maxAmount !== null && maxAmount !== undefined && Number.isFinite(Number(maxAmount))
      ? normalizeCurrencyAmount({ amount: maxAmount, fromCurrency: from, toCurrency: to, rates }).convertedAmount
      : null;

  return {
    available: true,
    minAmount: normalizedMin,
    maxAmount: normalizedMax,
    fromCurrency: from,
    toCurrency: to,
    rate: probe.rate,
    conversionApplied: probe.conversionApplied,
    isApproximateReferenceRate: probe.isApproximateReferenceRate,
    reason: null,
    note: probe.note,
  };
}
