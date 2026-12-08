import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRENCIES, CURRENCY_SELECT_OPTIONS, convertFromKzt, formatMoney, getCurrencyMeta } from './currency.js';

test('supported currencies cover KZT and world currencies', () => {
  const codes = CURRENCIES.map((c) => c.code);
  for (const expected of ['KZT', 'USD', 'EUR', 'RUB', 'CNY', 'TRY', 'UZS']) {
    assert.ok(codes.includes(expected), `missing ${expected}`);
  }
  assert.equal(CURRENCY_SELECT_OPTIONS.length, CURRENCIES.length);
  assert.equal(getCurrencyMeta('unknown').code, 'KZT');
});

test('convertFromKzt and formatMoney convert accurately', () => {
  assert.equal(convertFromKzt(1000, 'KZT'), 1000);
  assert.ok(Math.abs(convertFromKzt(5150, 'USD') - 10) < 0.01);
  assert.match(formatMoney(2450, 'KZT'), /2\s?450\s?₸/);
  assert.match(formatMoney(5150, 'USD'), /^\$10[,.]00$/);
  assert.match(formatMoney(5200, 'RUB'), /1\s?000\s?₽/);
});
