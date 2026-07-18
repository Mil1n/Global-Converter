import { readJson, writeJson, STORAGE_KEYS } from "./storage.js";

export const DEMO_RATES = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.78,
  JPY: 155,
  CNY: 7.25,
  RUB: 89,
  KZT: 475,
  TRY: 33,
  CAD: 1.36,
  AUD: 1.5
};

export const CURRENCY_APIS = [
  {
    name: "open.er-api.com",
    url: "https://open.er-api.com/v6/latest/USD",
    normalize: (data) => {
      if (!data.rates || data.result !== "success") throw new Error("Некорректный формат данных");
      return { rates: data.rates, time_last_update_unix: data.time_last_update_unix };
    }
  },
  {
    name: "Frankfurter API",
    url: "https://api.frankfurter.app/latest?from=USD",
    normalize: (data) => {
      if (!data.rates || !data.date) throw new Error("Некорректный формат данных");
      return {
        rates: { USD: 1, ...data.rates },
        time_last_update_unix: Math.floor(new Date(`${data.date}T00:00:00Z`).getTime() / 1000)
      };
    }
  }
];

let currencyNames = new Intl.DisplayNames(["ru"], { type: "currency" });

export function setCurrencyLocale(locale) {
  currencyNames = new Intl.DisplayNames([locale], { type: "currency" });
}

function capitalizeFirst(text) {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function currencyDisplay(code) {
  try {
    const display = currencyNames.of(code);
    const normalized = display ? capitalizeFirst(display) : code;
    return `${code} — ${normalized}`;
  } catch {
    return code;
  }
}

export function resolveCurrencyFromInput(value, rates, { strict = false } = {}) {
  if (!rates) return null;
  const raw = value.trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const codes = Object.keys(rates);
  const directCode = raw.match(/^[A-Za-z]{3}$/) ? upper : null;
  if (directCode && codes.includes(directCode)) return directCode;
  const byPrefix = raw.split("—")[0]?.trim().toUpperCase();
  if (byPrefix && codes.includes(byPrefix)) return byPrefix;
  const exactDisplay = codes.find((code) => currencyDisplay(code).toUpperCase() === upper);
  if (exactDisplay) return exactDisplay;
  if (strict) return null;
  return codes.find((code) => currencyDisplay(code).toUpperCase().includes(upper)) || null;
}

export function suggestCurrencies(value, rates, limit = 5) {
  if (!rates || !value.trim()) return [];
  const upper = value.trim().toUpperCase();
  return Object.keys(rates)
    .filter((code) => code.includes(upper) || currencyDisplay(code).toUpperCase().includes(upper))
    .slice(0, limit);
}

export function convertCurrencyAmount(amount, from, to, rates) {
  if (!Number.isFinite(amount)) throw new Error("Введите корректное число");
  if (amount < 0) throw new Error("Сумма не может быть отрицательной");
  const fromRate = rates[from];
  const toRate = rates[to];
  if (!fromRate || !toRate) throw new Error("Нет данных для выбранной валюты");
  return (amount / fromRate) * toRate;
}

async function fetchWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function loadCurrencyRates() {
  const errors = [];
  for (const source of CURRENCY_APIS) {
    try {
      const response = await fetchWithTimeout(source.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      const normalized = source.normalize(data);
      const ratesData = { ...normalized, provider: `${source.name} (online)`, cached_at: Date.now(), mode: "online" };
      writeJson(STORAGE_KEYS.rates, ratesData);
      return { ratesData, usedCache: false, usedDemo: false, sourceName: source.name, errors };
    } catch (error) {
      errors.push(`${source.name}: ${error.message}`);
    }
  }

  const cached = readJson(STORAGE_KEYS.rates, null);
  if (cached?.rates) {
    return { ratesData: { ...cached, provider: cached.provider || "кэш", mode: "cache" }, usedCache: true, usedDemo: false, sourceName: "кэш", errors };
  }

  return {
    ratesData: {
      rates: DEMO_RATES,
      time_last_update_unix: Math.floor(Date.now() / 1000),
      provider: "demo rates",
      cached_at: Date.now(),
      mode: "demo"
    },
    usedCache: false,
    usedDemo: true,
    sourceName: "demo",
    errors
  };
}

export function describeCacheAge(ratesData) {
  const savedAt = ratesData.cached_at || ratesData.time_last_update_unix * 1000;
  const diffMs = Date.now() - savedAt;
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return "кэш обновлён только что";
  if (minutes < 60) return `кэш сохранён ${minutes} мин. назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `кэш сохранён ${hours} ч. назад`;
  return `кэш сохранён ${Math.floor(hours / 24)} дн. назад`;
}
