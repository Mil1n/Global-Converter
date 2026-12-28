import test from "node:test";
import assert from "node:assert/strict";
import { parseFinanceNumber, calculateQuote, calculateBudget } from "../src/studio-finance.js";

test("source fees deducted before conversion", () => {
  assert.deepEqual(calculateQuote({ amount: 100, rate: 2, percent: 5, fixed: 10 }),
    { gross: 100, fee: 15, net: 85, target: 170 });
});
test("reverse calculation and source mode agree", () => {
  const reverse = calculateQuote({ mode: "target", amount: 170, rate: 2, percent: 5, fixed: 10 });
  assert.equal(reverse.gross, 100);
  assert.equal(reverse.fee, 15);
  assert.equal(calculateQuote({ amount: reverse.gross, rate: 2, percent: 5, fixed: 10 }).target, 170);
});
test("decimal comma and correct zero fee", () => {
  assert.equal(parseFinanceNumber("1,25"), 1.25);
  assert.equal(calculateQuote({ amount: "20,5", rate: "0,5" }).target, 10.25);
});
test("invalid inputs rejected, including zero and 100 percent", () => {
  for (const values of [{ amount: "" }, { amount: 0 }, { rate: 0 }, { percent: 100 }, { percent: -1 }, { fixed: -1 }, { rate: Infinity }, { amount: "7e5" }, { amount: true }]) {
    assert.throws(() => calculateQuote({ amount: 100, rate: 2, ...values }), RangeError);
  }
});
test("fees exceeding gross rejected and huge result rejected", () => {
  assert.throws(() => calculateQuote({ amount: 5, rate: 2, fixed: 5 }), /insufficient/);
  assert.throws(() => calculateQuote({ amount: 1e12, rate: 1e12 }), /result/);
});
test("travel budget manually converts rows and respects same-currency flag", () => {
  assert.deepEqual(calculateBudget([{ amount: "50", sameCurrency: true }, { amount: "25,5", rate: "2" }, { amount: 0, rate: 5 }]), { converted: [50, 51, 0], total: 101 });
});
test("budget rejects missing or excess rows and invalid amounts/rates", () => {
  assert.throws(() => calculateBudget([]), /items/);
  assert.throws(() => calculateBudget(Array.from({ length: 13 }, () => ({ amount: 1, sameCurrency: true }))), /items/);
  for (const row of [{ amount: "" }, { amount: -1, rate: 2 }, { amount: 1, rate: 0 }, { amount: 1e12, rate: 1e12 }]) {
    assert.throws(() => calculateBudget([row]), RangeError);
  }
});

