import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { alertReached, DAY, DEMO_RATES, loadCurrencyRates, savedRates, stale } from "../src/currency.js";
import { changePercent, getSeries, selectPeriod } from "../src/market.js";
import { STORAGE_KEYS } from "../src/storage.js";
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const primary = {
  result: "success",
  base_code: "USD",
  rates: { USD: 1, EUR: 0.91 },
  time_last_update_unix: Math.floor(now / 1000),
};
const backup = { base: "USD", rates: { EUR: 0.92 }, date: iso(now) };
const originalFetch = globalThis.fetch;
const offline = async () => {
  throw new TypeError("disconnected");
};
beforeEach(() => {
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  };
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.localStorage;
});

test("a verified snapshot survives a network outage and a bad cache falls back to demo", async () => {
  globalThis.fetch = async () => Response.json(primary);
  const online = await loadCurrencyRates();
  assert.equal(online.mode, "online");
  assert.deepEqual(online.rates, primary.rates);
  globalThis.fetch = offline;
  assert.equal((await loadCurrencyRates()).mode, "cache");
  localStorage.setItem(STORAGE_KEYS.rates, "{");
  assert.equal((await loadCurrencyRates()).mode, "demo");
  localStorage.setItem(STORAGE_KEYS.rates, JSON.stringify({ ...primary, rates: { USD: 1, EUR: -1 } }));
  assert.deepEqual(savedRates().rates, DEMO_RATES);
  assert.equal(await loadCurrencyRates(true), null);
});
test("fallback provider is used for malformed rates and incorrect base currency", async () => {
  for (const invalid of [
    { ...primary, base_code: "JPY" },
    { ...primary, rates: { USD: 1, EUR: 0 } },
    { ...primary, result: "error" },
  ]) {
    globalThis.fetch = async (url) => Response.json(url.includes("frankfurter") ? backup : invalid);
    const result = await loadCurrencyRates();
    assert.equal(result.provider, "Frankfurter");
    assert.equal(result.rates.USD, 1);
  }
});
test("blocked storage does not hide live data", async () => {
  globalThis.localStorage = {
    getItem() {
      throw Error();
    },
    setItem() {
      throw Error();
    },
  };
  globalThis.fetch = async () => Response.json(primary);
  assert.equal((await loadCurrencyRates()).mode, "online");
});
test("alerts require fresh online data from every relevant provider", () => {
  const online = { ...primary, mode: "online" };
  const rates = { ...primary.rates, BTC: 0.00002 };
  const item = { from: "USD", to: "EUR", target: 0.91, direction: "above" };
  assert.ok(alertReached(item, rates, online));
  assert.ok(alertReached({ ...item, direction: "below" }, rates, online));
  assert.equal(alertReached({ ...item, target: 0.95 }, rates, online), false);
  assert.equal(alertReached(item, rates, { ...online, mode: "demo" }), false);
  assert.equal(alertReached(item, rates, { ...online, mode: "cache" }), false);
  assert.equal(alertReached({ ...item, to: "BTC", target: 0.00001 }, rates, online, null), false);
  assert.ok(stale(online, now + 3 * DAY));
  assert.equal(alertReached(item, rates, { ...online, time_last_update_unix: 1 }), false);
});
test("chart ranges use last publication dates and percentage change", () => {
  const points = Array.from({ length: 366 }, (_, i) => ({ date: iso(now - (365 - i) * DAY), value: i + 1 }));
  for (const days of [1, 7, 30, 365]) assert.equal(selectPeriod(points, days).length, days + 1);
  assert.equal(changePercent([{ value: 100 }, { value: 75 }]), -25);
});
test("Frankfurter response is filtered, sorted and cached by pair", async () => {
  const row = { base: "USD", quote: "EUR", date: iso(now), rate: 0.92 };
  globalThis.fetch = async () =>
    Response.json([row, { ...row, quote: "JPY" }, { ...row, date: iso(now - DAY), rate: 0.91 }]);
  const request = (days) => getSeries("USD", "EUR", days, null, new AbortController().signal);
  const { points } = await request(30);
  assert.deepEqual(
    points.map((p) => p.value),
    [0.91, 0.92],
  );
  globalThis.fetch = offline;
  assert.deepEqual((await request(1)).points, points);
});
test("crypto samples are dated, cross converted and bounded", async () => {
  let count = 0;
  globalThis.fetch = async (url) => {
    count++;
    return Response.json({ date: url.match(/\d{4}-\d\d-\d\d/)[0], usd: { btc: 0.00002, eur: 0.9 } });
  };
  const series = await getSeries("BTC", "EUR", 365, now, new AbortController().signal);
  assert.equal(count, 13);
  assert.equal(series.points.length, 13);
  assert.equal(series.points[0].value, 45000);
});

test("chart falls back to the ECB series when the main request fails", async () => {
  globalThis.fetch = async (url) => {
    if (url.includes("/v2/")) return new Response(null, { status: 503 });
    return Response.json({
      base: "USD",
      rates: { [iso(now)]: { EUR: 0.91 }, [iso(now - DAY)]: { EUR: 0.92 }, [iso(now - 2 * DAY)]: { JPY: 154 } },
    });
  };
  const { points } = await getSeries("USD", "EUR", 7, null, new AbortController().signal);
  assert.deepEqual(
    points.map((p) => p.value),
    [0.92, 0.91],
  );
});
