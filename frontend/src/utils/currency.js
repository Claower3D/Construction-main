import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'qazgost_marketplace_currency';
const EVENT_NAME = 'qazgost_currency_change';

// Базовая валюта платформы — KZT. Курсы указаны в KZT за 1 единицу валюты.
export const CURRENCIES = [
  { code: 'KZT', symbol: '₸', name: 'Казахстанский тенге', flag: '🇰🇿', kztPerUnit: 1, decimals: 0 },
  { code: 'USD', symbol: '$', name: 'Доллар США', flag: '🇺🇸', kztPerUnit: 515, decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Евро', flag: '🇪🇺', kztPerUnit: 550, decimals: 2 },
  { code: 'RUB', symbol: '₽', name: 'Российский рубль', flag: '🇷🇺', kztPerUnit: 5.2, decimals: 0 },
  { code: 'CNY', symbol: '¥', name: 'Китайский юань', flag: '🇨🇳', kztPerUnit: 71, decimals: 1 },
  { code: 'TRY', symbol: '₺', name: 'Турецкая лира', flag: '🇹🇷', kztPerUnit: 14.8, decimals: 1 },
  { code: 'UZS', symbol: 'сум', name: 'Узбекский сум', flag: '🇺🇿', kztPerUnit: 0.0405, decimals: 0 },
];

const BY_CODE = Object.fromEntries(CURRENCIES.map((c) => [c.code, c]));

export function getCurrencyMeta(code) {
  return BY_CODE[String(code || 'KZT').toUpperCase()] || BY_CODE.KZT;
}

export function getStoredCurrency() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return BY_CODE[raw] ? raw : 'KZT';
  } catch {
    return 'KZT';
  }
}

export function setStoredCurrency(code) {
  const meta = getCurrencyMeta(code);
  try {
    localStorage.setItem(STORAGE_KEY, meta.code);
  } catch { /* ignore */ }
  try {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: meta.code }));
  } catch { /* ignore */ }
  return meta.code;
}

export function convertFromKzt(amountKzt, code = 'KZT') {
  const n = Number(amountKzt) || 0;
  const meta = getCurrencyMeta(code);
  if (meta.code === 'KZT') return n;
  return n / meta.kztPerUnit;
}

export function formatMoney(amountKzt, code = 'KZT') {
  const meta = getCurrencyMeta(code);
  const val = convertFromKzt(amountKzt, meta.code);
  if (meta.decimals === 0 || Math.abs(val) >= 1000) {
    const rounded = Math.round(val).toLocaleString('ru-RU');
    return meta.code === 'USD' || meta.code === 'EUR'
      ? `${meta.symbol}${rounded}`
      : `${rounded} ${meta.symbol}`;
  }
  const fixed = val.toLocaleString('ru-RU', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  });
  return meta.code === 'USD' || meta.code === 'EUR'
    ? `${meta.symbol}${fixed}`
    : `${fixed} ${meta.symbol}`;
}

export const CURRENCY_SELECT_OPTIONS = CURRENCIES.map((c) => ({
  value: c.code,
  label: `${c.code} (${c.symbol})`,
  icon: c.flag,
  meta: c.code === 'KZT' ? 'Базовая' : `1 ${c.symbol} ≈ ${c.kztPerUnit} ₸`,
}));

export function useMarketplaceCurrency() {
  const [currency, setCurrencyState] = useState(() => getStoredCurrency());

  useEffect(() => {
    const onCustom = (e) => {
      const next = getCurrencyMeta(e?.detail).code;
      setCurrencyState(next);
    };
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY) {
        setCurrencyState(getCurrencyMeta(e.newValue).code);
      }
    };
    window.addEventListener(EVENT_NAME, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT_NAME, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setCurrency = useCallback((nextCode) => {
    const applied = setStoredCurrency(nextCode);
    setCurrencyState(applied);
  }, []);

  const fmt = useCallback((amountKzt) => formatMoney(amountKzt, currency), [currency]);

  return { currency, setCurrency, fmt, meta: getCurrencyMeta(currency) };
}
