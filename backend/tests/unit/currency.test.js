import { describe, expect, it } from 'vitest';
import {
  CURRENCY_DECIMALS,
  DEFAULT_USD_REFERENCE_RATES,
  SUPPORTED_CURRENCIES,
  getCurrencyDecimals,
  normalizeCurrencyAmount,
} from '../../src/utils/currency.js';
import { SUPPORTED_CURRENCIES as TRIP_SUPPORTED_CURRENCIES } from '../../src/modules/trips/trip.model.js';
import {
  CURRENCY_DECIMALS as EXPENSE_CURRENCY_DECIMALS,
  getCurrencyDecimals as getExpenseCurrencyDecimals,
  fromMinorUnits,
  toMinorUnits,
} from '../../src/modules/expenses/expense.math.js';

describe('Shared Currency Configuration & Compatibility', () => {
  it('exposes canonical SUPPORTED_CURRENCIES and CURRENCY_DECIMALS from utils/currency.js', () => {
    expect(SUPPORTED_CURRENCIES).toEqual([
      'USD',
      'EUR',
      'GBP',
      'JPY',
      'INR',
      'AUD',
      'CAD',
      'CHF',
      'SGD',
      'THB',
    ]);
    expect(CURRENCY_DECIMALS.JPY).toBe(0);
    expect(CURRENCY_DECIMALS.INR).toBe(2);
    expect(CURRENCY_DECIMALS.USD).toBe(2);
    expect(getCurrencyDecimals('jpy')).toBe(0);
    expect(getCurrencyDecimals('inr')).toBe(2);
    expect(getCurrencyDecimals('XYZ')).toBe(2);
  });

  it('preserves compatibility re-exports across trip.model.js and expense.math.js', () => {
    expect(TRIP_SUPPORTED_CURRENCIES).toBe(SUPPORTED_CURRENCIES);
    expect(EXPENSE_CURRENCY_DECIMALS).toBe(CURRENCY_DECIMALS);
    expect(getExpenseCurrencyDecimals('JPY')).toBe(0);
    expect(toMinorUnits(1500, 'JPY')).toBe(1500);
    expect(fromMinorUnits(1500, 'JPY')).toBe(1500);
    expect(toMinorUnits(2499.5, 'INR')).toBe(249950);
    expect(fromMinorUnits(249950, 'INR')).toBe(2499.5);
  });

  it('normalizes amounts between supported currencies cleanly', () => {
    const converted = normalizeCurrencyAmount({
      amount: 8500,
      fromCurrency: 'INR',
      toCurrency: 'USD',
      rates: DEFAULT_USD_REFERENCE_RATES,
    });
    expect(converted.available).toBe(true);
    expect(converted.convertedAmount).toBe(100);
    expect(converted.isApproximateReferenceRate).toBe(true);
  });
});
