import { test } from "node:test";
import assert from "node:assert/strict";
import { convertUnitValue as convert, unitDefinitions } from "../src/units.js";
import { convertCurrencyAmount, DEMO_RATES } from "../src/currency.js";
import { evaluate, parseQuery } from "../src/query.js";
import { messages } from "../src/i18n.js";

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < Math.max(1, Math.abs(expected)) * 1e-10, `${actual} ≠ ${expected}`);
}

const conversions = [
  ["length", 1, "mile", "meter", 1609.344],
  ["weight", 1, "pound", "gram", 453.59237],
  ["temperature", -40, "celsius", "fahrenheit", -40],
  ["temperature", -459.67, "fahrenheit", "kelvin", 0],
  ["area", 1, "hectare", "square_meter", 10000],
  ["volume", 2, "gallon_us", "liter", 7.570823568],
  ["speed", 36, "kilometer_per_hour", "meter_per_second", 10],
  ["pressure", 1, "atmosphere", "pascal", 101325],
  ["energy", 1, "kilowatt_hour", "joule", 3600000],
  ["data", 1, "gibibyte", "megabyte", 1073.741824],
  ["data", 1, "byte", "bit", 8],
  ["bandwidth", 100, "mbps", "megabytes", 12.5],
  ["fuel", 8, "l100", "mpg", 29.401822916666667],
  ["fuel", 20, "kml", "l100", 5],
  ["cooking", 1, "tablespoon", "teaspoon", 3],
  ["clothing", 38, "eu", "us", 6],
  ["shoes", 25, "cm", "eu", 39],
  ["duration", 2, "day", "hour", 48],
  ["power", 2, "kilowatt", "watt", 2000],
  ["power", 1, "metric_hp", "watt", 735.49875],
  ["frequency", 120, "rpm", "hertz", 2],
  ["angle", -180, "degree", "radian", -Math.PI],
  ["typography", 1, "rem", "pt", 12],
  ["radix", "-FF", "hex", "dec", "-255"],
  ["radix", "9007199254740993", "dec", "hex", "20000000000001"],
  ["color", "#FF5733", "hex", "rgb", "rgb(255, 87, 51)"],
  ["color", "#FF5733", "hex", "hsl", "hsl(10.6, 100%, 60%)"],
  ["color", "hsl(120, 100%, 50%)", "hsl", "hex", "#00FF00"],
  ["color", "rgb(128, 128, 128)", "rgb", "hsl", "hsl(0, 0%, 50.2%)"],
  ["timezone", "2026-07-01T22:30", "Europe/London", "Asia/Tokyo", "2026-07-02T06:30"],
  ["timezone", "2026-01-01T22:30", "Europe/London", "Asia/Tokyo", "2026-01-02T07:30"],
];
for (const [key, value, from, to, expected] of conversions) {
  test(`${key}: ${value} ${from} → ${to}`, () => {
    const result = convert(key, value, from, to);
    if (typeof expected === "number") {
      near(result, expected);
      near(convert(key, result, to, from), value);
    } else assert.equal(result, expected);
  });
}

test("all categories have coverage and localized names", () => {
  assert.deepEqual(new Set(Object.keys(unitDefinitions)), new Set(conversions.map((c) => c[0])));
  for (const [lang, strings] of Object.entries(messages)) {
    assert.ok(Object.values(strings).every(Boolean));
    for (const def of Object.values(unitDefinitions)) assert.ok(def.names[lang]);
  }
});

test("reject non-existent and ambiguous wall times", () => {
  for (const time of ["2026-03-08T02:30", "2026-11-01T01:30"]) {
    assert.throws(() => convert("timezone", time, "America/New_York", "UTC"), /dstError/);
  }
  assert.throws(() => convert("timezone", "2026-02-29T01:30", "UTC", "Europe/London"), /timeHint/);
});
test("reject invalid units, forbidden ranges and malformed values", () => {
  for (const args of [
    ["fuel", 0, "l100", "mpg"],
    ["temperature", -274, "celsius", "kelvin"],
    ["length", -1, "mile", "foot"],
    ["radix", "102", "bin", "hex"],
    ["radix", "2e3", "dec", "bin"],
    ["length", 1, "__proto__", "meter"],
    ["shoes", 99, "eu", "us"],
    ["color", "rgb(1,-2,3)", "rgb", "hex"],
    ["color", "HSL(0, 200%, 3%)", "hsl", "rgb"],
  ])
    assert.throws(() => convert(...args), RangeError);
});
test("smart input handles exact examples, decimal comma and case", () => {
  for (const [input, expected] of [
    ["100 usd в rub", 8900],
    ["15 км в мили", 15000 / 1609.344],
    ["36,6 c в f", 97.88],
    ["2 гб в мб", 2000],
    ["(150 + 350) евро в доллары", 500 / 0.92],
    ["$20 → EUR", 18.4],
    ["15 km to miles", 15000 / 1609.344],
    ["2 h to min", 120],
    ["1.5 kW to W", 1500],
    ["120 rpm to Hz", 2],
    ["180 deg to rad", Math.PI],
    ["100 доларів у євро", 92],
    ["2 стакана в мл", 400],
    ["16px to rem", 1],
    ["36 km/h -> m/s", 10],
    ["100 Мбит/с в МБ/с", 12.5],
    ["38 shoes EU to US", 7.5],
  ])
    near(parseQuery(input, DEMO_RATES).result, expected);
  assert.equal(parseQuery("#FF5733 в rgb", DEMO_RATES).result, "rgb(255, 87, 51)");
  assert.equal(parseQuery("101 bin to dec", DEMO_RATES).result, "5");
  assert.equal(parseQuery("2026-01-01 10:00 Москва в Лондон", DEMO_RATES).result, "2026-01-01T07:00");
});
test("arithmetic has standard precedence and never executes source", () => {
  assert.equal(evaluate("-(2,5 + 2) × 4 + 8 ÷ 2"), -14);
  for (const text of ["(1+2", "3..14", "1/0", "1 2", "", "alert(1)", "1e5", "1".repeat(181)]) {
    assert.throws(() => evaluate(text));
  }
  for (const text of ["12 kg to km", "100 ZZZ to USD", "100 USD to", "-5 EUR to USD", "1+ km to mi"]) {
    assert.throws(() => parseQuery(text, DEMO_RATES));
  }
});
test("cross rates and percentage fee, including zero and invalid inputs", () => {
  near(convertCurrencyAmount(92, "EUR", "GBP", DEMO_RATES, 1.5), 76.83);
  assert.equal(convertCurrencyAmount(0, "USD", "JPY", DEMO_RATES), 0);
  assert.equal(convertCurrencyAmount(100, "USD", "JPY", DEMO_RATES, 100), 0);
  for (const fee of [-1, 101, Infinity, NaN])
    assert.throws(() => convertCurrencyAmount(1, "USD", "EUR", DEMO_RATES, fee));
  for (const rate of [0, -1, Infinity, NaN])
    assert.throws(() => convertCurrencyAmount(1, "USD", "EUR", { USD: 1, EUR: rate }));
});

test('smart conversion chains are bounded, retain one category and show final amount',()=>{
 const x=parseQuery('2 h → min → s', DEMO_RATES);
 assert.equal(x.chain.length,2);assert.equal(x.chain[0].result,120);assert.equal(x.result,7200);
 near(parseQuery('100 USD → EUR → GBP',DEMO_RATES).result,100*DEMO_RATES.GBP/DEMO_RATES.USD);
 assert.throws(()=>parseQuery('2 h → min → kg',DEMO_RATES));
 assert.throws(()=>parseQuery('1 h → min → h → min → h → min → h',DEMO_RATES));
});
