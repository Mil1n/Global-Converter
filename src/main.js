import { convertCurrencyAmount, currencyDisplay, describeCacheAge, loadCurrencyRates, resolveCurrencyFromInput, setCurrencyLocale, suggestCurrencies } from "./currency.js";
import { t } from "./i18n.js";
import { readJson, readString, STORAGE_KEYS, writeJson, writeString } from "./storage.js";
import { convertUnitValue, unitDefinitions } from "./units.js";

const DEFAULT_SETTINGS = { defaultCurrency: "USD", historyLimit: 10, showQuickRates: true };

let ratesData = null;
let selectedFromCurrency = "USD";
let selectedToCurrency = "EUR";
let history = normalizeHistory(readJson(STORAGE_KEYS.history, []));
let favorites = readJson(STORAGE_KEYS.favorites, [{ from: "USD", to: "EUR" }, { from: "EUR", to: "USD" }]);
let precision = Number(readString(STORAGE_KEYS.precision, "4"));
let locale = readString(STORAGE_KEYS.language, "ru");
let settings = { ...DEFAULT_SETTINGS, ...readJson(STORAGE_KEYS.settings, {}) };
let compareCurrencies = readString(STORAGE_KEYS.compareCurrencies, "EUR,GBP,JPY,CNY");

const els = {
  liveClock: document.getElementById("liveClock"), dataStatus: document.getElementById("dataStatus"), amount: document.getElementById("amount"),
  fromCurrencySearch: document.getElementById("fromCurrencySearch"), toCurrencySearch: document.getElementById("toCurrencySearch"),
  fromCurrencyHint: document.getElementById("fromCurrencyHint"), toCurrencyHint: document.getElementById("toCurrencyHint"), currencyList: document.getElementById("currencyList"),
  swapBtn: document.getElementById("swapBtn"), favoriteBtn: document.getElementById("favoriteBtn"), resetBtn: document.getElementById("resetBtn"),
  copyCurrencyBtn: document.getElementById("copyCurrencyBtn"), refreshRatesBtn: document.getElementById("refreshRatesBtn"), themeToggle: document.getElementById("themeToggle"),
  precisionSelect: document.getElementById("precisionSelect"), currencyResult: document.getElementById("currencyResult"), ratesInfo: document.getElementById("ratesInfo"),
  errorHint: document.getElementById("errorHint"), favoritesList: document.getElementById("favoritesList"), quickRates: document.getElementById("quickRates"), quickRatesPanel: document.getElementById("quickRatesPanel"),
  compareCurrencies: document.getElementById("compareCurrencies"), compareTable: document.getElementById("compareTable"), unitCategoryCards: document.getElementById("unitCategoryCards"),
  unitCategory: document.getElementById("unitCategory"), unitAmount: document.getElementById("unitAmount"), fromUnit: document.getElementById("fromUnit"), toUnit: document.getElementById("toUnit"),
  copyUnitBtn: document.getElementById("copyUnitBtn"), unitResult: document.getElementById("unitResult"), historyList: document.getElementById("historyList"),
  exportHistoryBtn: document.getElementById("exportHistoryBtn"), clearHistoryBtn: document.getElementById("clearHistoryBtn"), languageSelect: document.getElementById("languageSelect"),
  defaultCurrencyInput: document.getElementById("defaultCurrencyInput"), historyLimitInput: document.getElementById("historyLimitInput"), showQuickRatesToggle: document.getElementById("showQuickRatesToggle"),
  clearAllDataBtn: document.getElementById("clearAllDataBtn")
};

function normalizeHistory(items) {
  return items.map((entry) => typeof entry.text === "string" ? { ...entry, type: entry.text.includes("=") ? "legacy" : "note", createdAt: new Date().toISOString() } : entry).filter(Boolean);
}

function saveSettings() { writeJson(STORAGE_KEYS.settings, settings); }
function updateClock() { els.liveClock.textContent = new Date().toLocaleString(locale === "en" ? "en-US" : "ru-RU", { dateStyle: "full", timeStyle: "medium" }); }
function formatNumber(value, maxDigits = precision) { return value.toLocaleString(locale === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: maxDigits }); }

function applyTranslations() {
  document.documentElement.lang = locale;
  setCurrencyLocale(locale);
  document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(locale, node.dataset.i18n); });
  setTheme(document.documentElement.dataset.theme || readString(STORAGE_KEYS.theme, "dark"));
  els.dataStatus.textContent = ratesData ? els.dataStatus.textContent : t(locale, "loadingRates");
  populateCurrencies(ratesData ? Object.keys(ratesData.rates) : []);
  renderFavorites(); renderHistory(); renderQuickRates(); renderCompareTable(); if (els.unitCategory.options.length) convertUnits(); convertCurrency();
}

function makeHistoryEntry(type, payload, text) { return { id: crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`, type, text, createdAt: new Date().toISOString(), ...payload }; }
function persistHistory(entry) { history = [entry, ...history].slice(0, settings.historyLimit); writeJson(STORAGE_KEYS.history, history); renderHistory(); }
function describeHistory(entry) { return entry.text || `${entry.amount} ${entry.from} = ${entry.result} ${entry.to}`; }

function renderHistory() {
  els.historyList.innerHTML = "";
  if (!history.length) { els.historyList.innerHTML = `<li class="muted">${t(locale, "noHistory")}</li>`; return; }
  history.forEach((entry) => {
    const li = document.createElement("li");
    const repeat = document.createElement("button");
    repeat.className = "link-button"; repeat.type = "button"; repeat.textContent = describeHistory(entry);
    repeat.addEventListener("click", () => restoreHistoryEntry(entry));
    const meta = document.createElement("span"); meta.className = "muted"; meta.textContent = ` · ${new Date(entry.createdAt).toLocaleString(locale === "en" ? "en-US" : "ru-RU")}`;
    li.append(repeat, meta); els.historyList.append(li);
  });
}

function restoreHistoryEntry(entry) {
  if (entry.type === "currency" && ratesData?.rates[entry.from] && ratesData?.rates[entry.to]) {
    els.amount.value = entry.amount; selectedFromCurrency = entry.from; selectedToCurrency = entry.to; syncCurrencyInputs(); convertCurrency();
  }
  if (entry.type === "unit" && unitDefinitions[entry.categoryKey]) {
    els.unitCategory.value = entry.categoryKey; populateUnitsForCategory(); els.unitAmount.value = entry.amount; els.fromUnit.value = entry.from; els.toUnit.value = entry.to; convertUnits();
  }
}

function renderFavorites() {
  els.favoritesList.innerHTML = "";
  if (!favorites.length) { els.favoritesList.innerHTML = `<span class="muted">${t(locale, "addFavoriteHint")}</span>`; return; }
  favorites.forEach(({ from, to }) => {
    const chip = document.createElement("span"); chip.className = "chip chip--compound";
    const open = document.createElement("button"); open.type = "button"; open.textContent = `${from} → ${to}`;
    open.addEventListener("click", () => { selectedFromCurrency = from; selectedToCurrency = to; syncCurrencyInputs(); convertCurrency({ saveHistory: true }); });
    const remove = document.createElement("button"); remove.type = "button"; remove.className = "chip__remove"; remove.textContent = "×"; remove.ariaLabel = `Remove ${from} to ${to}`;
    remove.addEventListener("click", () => { favorites = favorites.filter((item) => item.from !== from || item.to !== to); writeJson(STORAGE_KEYS.favorites, favorites); renderFavorites(); });
    chip.append(open, remove); els.favoritesList.append(chip);
  });
}

function renderQuickRates() {
  if (!ratesData) return;
  els.quickRatesPanel.hidden = !settings.showQuickRates;
  if (!settings.showQuickRates) return;
  const targets = ["EUR", "GBP", "RUB", "CNY", "JPY"].filter((code) => code !== selectedFromCurrency && ratesData.rates[code]);
  els.quickRates.innerHTML = "";
  targets.forEach((code) => {
    const value = convertCurrencyAmount(Number(els.amount.value) || 1, selectedFromCurrency, code, ratesData.rates);
    const div = document.createElement("div"); div.className = "quick-rate"; div.textContent = `${selectedFromCurrency} → ${code}: ${formatNumber(value)}`; els.quickRates.append(div);
  });
}

function renderCompareTable() {
  if (!ratesData) return;
  const amount = Number(els.amount.value) || 1;
  const codes = compareCurrencies.split(",").map((code) => code.trim().toUpperCase()).filter((code) => ratesData.rates[code]);
  els.compareTable.innerHTML = "";
  codes.forEach((code) => {
    const row = document.createElement("div"); row.className = "compare-row";
    row.innerHTML = `<strong>${code}</strong><span>${formatNumber(convertCurrencyAmount(amount, selectedFromCurrency, code, ratesData.rates))}</span>`;
    els.compareTable.append(row);
  });
}

function syncCurrencyInputs() { els.fromCurrencySearch.value = currencyDisplay(selectedFromCurrency); els.toCurrencySearch.value = currencyDisplay(selectedToCurrency); validateCurrencyInput(els.fromCurrencySearch, els.fromCurrencyHint); validateCurrencyInput(els.toCurrencySearch, els.toCurrencyHint); }
function populateCurrencies(codes) { els.currencyList.innerHTML = ""; [...codes].sort().forEach((code) => { const option = document.createElement("option"); option.value = currencyDisplay(code); els.currencyList.append(option); }); if (ratesData) syncCurrencyInputs(); }

function validateCurrencyInput(input, hint) {
  if (!ratesData || !input.value.trim()) { input.classList.remove("is-invalid"); hint.textContent = ""; return true; }
  const match = resolveCurrencyFromInput(input.value, ratesData.rates, { strict: false });
  input.classList.toggle("is-invalid", !match);
  hint.textContent = match ? suggestCurrencies(input.value, ratesData.rates).map(currencyDisplay).join(" · ") : t(locale, "invalidCurrency");
  return Boolean(match);
}

function applyCurrencySearch(searchValue, target, { strict = false, commit = false } = {}) {
  const match = resolveCurrencyFromInput(searchValue, ratesData?.rates, { strict });
  const input = target === "from" ? els.fromCurrencySearch : els.toCurrencySearch;
  const hint = target === "from" ? els.fromCurrencyHint : els.toCurrencyHint;
  validateCurrencyInput(input, hint);
  if (!match) return;
  if (target === "from") selectedFromCurrency = match; else selectedToCurrency = match;
  if (commit) syncCurrencyInputs();
  convertCurrency();
}

function convertCurrency({ saveHistory = false } = {}) {
  if (!ratesData) return;
  try {
    const amount = Number(els.amount.value); const result = convertCurrencyAmount(amount, selectedFromCurrency, selectedToCurrency, ratesData.rates);
    const text = `${formatNumber(amount)} ${selectedFromCurrency} = ${formatNumber(result)} ${selectedToCurrency}`;
    els.currencyResult.textContent = text;
    const ts = new Date(ratesData.time_last_update_unix * 1000);
    els.ratesInfo.textContent = `Обновление курсов: ${ts.toLocaleString(locale === "en" ? "en-US" : "ru-RU")}. Источник: ${ratesData.provider}. ${describeCacheAge(ratesData)}.`;
    els.errorHint.hidden = ratesData.mode !== "demo";
    if (ratesData.mode === "demo") els.errorHint.textContent = t(locale, "demoMode");
    renderQuickRates(); renderCompareTable();
    if (saveHistory) persistHistory(makeHistoryEntry("currency", { amount, from: selectedFromCurrency, to: selectedToCurrency, result }, text));
  } catch (error) { els.currencyResult.textContent = error.message; }
}

async function refreshRates() {
  els.dataStatus.textContent = t(locale, "loadingRates");
  try {
    const result = await loadCurrencyRates(); ratesData = result.ratesData;
    selectedFromCurrency = ratesData.rates[settings.defaultCurrency] ? settings.defaultCurrency : selectedFromCurrency;
    selectedToCurrency = ratesData.rates[selectedToCurrency] ? selectedToCurrency : ratesData.rates.EUR ? "EUR" : Object.keys(ratesData.rates)[0];
    populateCurrencies(Object.keys(ratesData.rates)); convertCurrency();
    els.dataStatus.textContent = result.usedDemo ? t(locale, "demoMode") : result.usedCache ? `Офлайн-режим: ${describeCacheAge(ratesData)}.` : `Онлайн-режим: курсы загружены через ${result.sourceName}.`;
    els.dataStatus.style.color = result.usedCache || result.usedDemo ? "var(--warn)" : "var(--ok)";
  } catch (error) { els.dataStatus.textContent = error.message; els.dataStatus.style.color = "var(--warn)"; els.errorHint.textContent = t(locale, "offlineHint"); els.errorHint.hidden = false; }
}

function populateUnitCategories() {
  Object.entries(unitDefinitions).forEach(([key, def]) => {
    const option = document.createElement("option"); option.value = key; option.textContent = `${def.icon} ${def.label}`; els.unitCategory.append(option);
    const card = document.createElement("button"); card.type = "button"; card.className = "category-card"; card.textContent = `${def.icon} ${def.label}`; card.addEventListener("click", () => { els.unitCategory.value = key; populateUnitsForCategory(); }); els.unitCategoryCards.append(card);
  });
  els.unitCategory.value = "length";
}
function markActiveCategory() { [...els.unitCategoryCards.children].forEach((card, index) => card.classList.toggle("is-active", Object.keys(unitDefinitions)[index] === els.unitCategory.value)); }
function populateUnitsForCategory() {
  const category = unitDefinitions[els.unitCategory.value]; const units = Object.entries(category.units);
  [els.fromUnit, els.toUnit].forEach((select) => { select.innerHTML = ""; units.forEach(([key, unit]) => { const option = document.createElement("option"); option.value = key; option.textContent = unit.label; select.append(option); }); });
  els.fromUnit.value = units[0][0]; els.toUnit.value = units[1]?.[0] || units[0][0]; markActiveCategory(); convertUnits();
}
function convertUnits({ saveHistory = false } = {}) {
  const categoryKey = els.unitCategory.value; const category = unitDefinitions[categoryKey]; const amount = Number(els.unitAmount.value); const from = els.fromUnit.value; const to = els.toUnit.value;
  try {
    const result = convertUnitValue(categoryKey, amount, from, to);
    const text = `${formatNumber(amount, 8)} ${category.units[from].label} = ${formatNumber(result, 8)} ${category.units[to].label}`;
    els.unitResult.textContent = text;
    if (saveHistory) persistHistory(makeHistoryEntry("unit", { amount, categoryKey, from, to, result }, text));
  } catch (error) { els.unitResult.textContent = error.message; }
}

function setTheme(theme) { document.documentElement.dataset.theme = theme; writeString(STORAGE_KEYS.theme, theme); els.themeToggle.textContent = theme === "light" ? t(locale, "darkTheme") : t(locale, "lightTheme"); }
function resetAll() { els.amount.value = "1"; selectedFromCurrency = ratesData?.rates[settings.defaultCurrency] ? settings.defaultCurrency : selectedFromCurrency; selectedToCurrency = ratesData?.rates.EUR ? "EUR" : selectedToCurrency; syncCurrencyInputs(); els.unitCategory.value = "length"; els.unitAmount.value = "1"; populateUnitsForCategory(); convertCurrency({ saveHistory: true }); }
function addFavorite() { const pair = { from: selectedFromCurrency, to: selectedToCurrency }; if (!favorites.some((item) => item.from === pair.from && item.to === pair.to)) { favorites = [pair, ...favorites].slice(0, 12); writeJson(STORAGE_KEYS.favorites, favorites); renderFavorites(); } }

async function copyText(text) { try { await navigator.clipboard.writeText(text); els.errorHint.textContent = t(locale, "copied"); els.errorHint.hidden = false; } catch { els.errorHint.textContent = t(locale, "copyFailed"); els.errorHint.hidden = false; } }
function exportHistoryCsv() {
  const header = ["createdAt", "type", "amount", "from", "to", "result", "text"];
  const rows = history.map((entry) => header.map((key) => `"${String(entry[key] ?? "").replaceAll('"', '""')}"`).join(","));
  const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "global-converter-history.csv"; link.click(); URL.revokeObjectURL(url);
}
function clearAllData() { Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key)); location.reload(); }

function bindEvents() {
  els.amount.addEventListener("input", () => convertCurrency()); els.amount.addEventListener("change", () => convertCurrency({ saveHistory: true }));
  els.fromCurrencySearch.addEventListener("input", (e) => applyCurrencySearch(e.target.value, "from", { strict: true })); els.toCurrencySearch.addEventListener("input", (e) => applyCurrencySearch(e.target.value, "to", { strict: true }));
  els.fromCurrencySearch.addEventListener("change", (e) => applyCurrencySearch(e.target.value, "from", { commit: true })); els.toCurrencySearch.addEventListener("change", (e) => applyCurrencySearch(e.target.value, "to", { commit: true }));
  [els.fromCurrencySearch, els.toCurrencySearch].forEach((input, index) => input.addEventListener("keydown", (e) => { if (e.key === "Enter") applyCurrencySearch(e.target.value, index === 0 ? "from" : "to", { commit: true }); }));
  els.swapBtn.addEventListener("click", () => { [selectedFromCurrency, selectedToCurrency] = [selectedToCurrency, selectedFromCurrency]; syncCurrencyInputs(); convertCurrency({ saveHistory: true }); });
  els.favoriteBtn.addEventListener("click", addFavorite); els.resetBtn.addEventListener("click", resetAll); els.refreshRatesBtn.addEventListener("click", refreshRates); els.copyCurrencyBtn.addEventListener("click", () => copyText(els.currencyResult.textContent));
  els.precisionSelect.addEventListener("change", () => { precision = Number(els.precisionSelect.value); writeString(STORAGE_KEYS.precision, String(precision)); convertCurrency(); convertUnits(); });
  els.themeToggle.addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));
  els.compareCurrencies.addEventListener("input", (e) => { compareCurrencies = e.target.value; writeString(STORAGE_KEYS.compareCurrencies, compareCurrencies); renderCompareTable(); });
  els.unitCategory.addEventListener("change", populateUnitsForCategory); els.unitAmount.addEventListener("input", () => convertUnits()); els.unitAmount.addEventListener("change", () => convertUnits({ saveHistory: true }));
  [els.fromUnit, els.toUnit].forEach((el) => el.addEventListener("change", () => convertUnits({ saveHistory: true }))); els.copyUnitBtn.addEventListener("click", () => copyText(els.unitResult.textContent));
  els.exportHistoryBtn.addEventListener("click", exportHistoryCsv); els.clearHistoryBtn.addEventListener("click", () => { history = []; writeJson(STORAGE_KEYS.history, history); renderHistory(); });
  els.languageSelect.addEventListener("change", (e) => { locale = e.target.value; writeString(STORAGE_KEYS.language, locale); applyTranslations(); });
  els.defaultCurrencyInput.addEventListener("change", (e) => { settings.defaultCurrency = e.target.value.trim().toUpperCase() || "USD"; saveSettings(); });
  els.historyLimitInput.addEventListener("change", (e) => { settings.historyLimit = Math.max(1, Math.min(50, Number(e.target.value) || 10)); saveSettings(); history = history.slice(0, settings.historyLimit); writeJson(STORAGE_KEYS.history, history); renderHistory(); });
  els.showQuickRatesToggle.addEventListener("change", (e) => { settings.showQuickRates = e.target.checked; saveSettings(); renderQuickRates(); });
  els.clearAllDataBtn.addEventListener("click", clearAllData);
}

function registerServiceWorker() { if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => { els.errorHint.textContent = "Service Worker не зарегистрирован, офлайн-оболочка может быть недоступна."; els.errorHint.hidden = false; }); }

function init() {
  els.precisionSelect.value = String(precision); els.languageSelect.value = locale; els.defaultCurrencyInput.value = settings.defaultCurrency; els.historyLimitInput.value = settings.historyLimit; els.showQuickRatesToggle.checked = settings.showQuickRates; els.compareCurrencies.value = compareCurrencies;
  setCurrencyLocale(locale); setTheme(readString(STORAGE_KEYS.theme, "dark")); applyTranslations(); updateClock(); setInterval(updateClock, 1000); populateUnitCategories(); populateUnitsForCategory(); renderFavorites(); renderHistory(); bindEvents(); refreshRates(); registerServiceWorker();
}
init();
