import { convertCurrencyAmount, currencyDisplay, describeCacheAge, loadCurrencyRates, resolveCurrencyFromInput } from "./currency.js";
import { readJson, readString, STORAGE_KEYS, writeJson, writeString } from "./storage.js";
import { convertUnitValue, unitDefinitions } from "./units.js";

let ratesData = null;
let selectedFromCurrency = "USD";
let selectedToCurrency = "EUR";
let history = readJson(STORAGE_KEYS.history, []);
let favorites = readJson(STORAGE_KEYS.favorites, [
  { from: "USD", to: "EUR" },
  { from: "EUR", to: "USD" }
]);
let precision = Number(readString(STORAGE_KEYS.precision, "4"));

const els = {
  liveClock: document.getElementById("liveClock"),
  dataStatus: document.getElementById("dataStatus"),
  amount: document.getElementById("amount"),
  fromCurrencySearch: document.getElementById("fromCurrencySearch"),
  toCurrencySearch: document.getElementById("toCurrencySearch"),
  currencyList: document.getElementById("currencyList"),
  swapBtn: document.getElementById("swapBtn"),
  favoriteBtn: document.getElementById("favoriteBtn"),
  resetBtn: document.getElementById("resetBtn"),
  refreshRatesBtn: document.getElementById("refreshRatesBtn"),
  themeToggle: document.getElementById("themeToggle"),
  precisionSelect: document.getElementById("precisionSelect"),
  currencyResult: document.getElementById("currencyResult"),
  ratesInfo: document.getElementById("ratesInfo"),
  errorHint: document.getElementById("errorHint"),
  favoritesList: document.getElementById("favoritesList"),
  quickRates: document.getElementById("quickRates"),
  unitCategoryCards: document.getElementById("unitCategoryCards"),
  unitCategory: document.getElementById("unitCategory"),
  unitAmount: document.getElementById("unitAmount"),
  fromUnit: document.getElementById("fromUnit"),
  toUnit: document.getElementById("toUnit"),
  unitResult: document.getElementById("unitResult"),
  historyList: document.getElementById("historyList"),
  clearHistoryBtn: document.getElementById("clearHistoryBtn")
};

function updateClock() {
  els.liveClock.textContent = new Date().toLocaleString("ru-RU", { dateStyle: "full", timeStyle: "medium" });
}

function formatNumber(value, maxDigits = precision) {
  return value.toLocaleString("ru-RU", { maximumFractionDigits: maxDigits });
}

function persistHistory(entry) {
  history = [entry, ...history].slice(0, 10);
  writeJson(STORAGE_KEYS.history, history);
  renderHistory();
}

function renderHistory() {
  els.historyList.innerHTML = "";
  if (!history.length) {
    els.historyList.innerHTML = '<li class="muted">История пока пуста.</li>';
    return;
  }
  history.forEach((entry) => {
    const li = document.createElement("li");
    li.textContent = `${entry.time} · ${entry.text}`;
    els.historyList.append(li);
  });
}

function renderFavorites() {
  els.favoritesList.innerHTML = "";
  favorites.forEach(({ from, to }) => {
    const button = document.createElement("button");
    button.className = "chip";
    button.type = "button";
    button.textContent = `${from} → ${to}`;
    button.addEventListener("click", () => {
      selectedFromCurrency = from;
      selectedToCurrency = to;
      syncCurrencyInputs();
      convertCurrency();
    });
    els.favoritesList.append(button);
  });
  if (!favorites.length) els.favoritesList.innerHTML = '<span class="muted">Добавьте пару кнопкой “★”.</span>';
}

function renderQuickRates() {
  if (!ratesData) return;
  const targets = ["EUR", "GBP", "RUB", "CNY", "JPY"].filter((code) => ratesData.rates[code]);
  els.quickRates.innerHTML = "";
  targets.forEach((code) => {
    const value = convertCurrencyAmount(Number(els.amount.value) || 1, selectedFromCurrency, code, ratesData.rates);
    const div = document.createElement("div");
    div.className = "quick-rate";
    div.textContent = `${selectedFromCurrency} → ${code}: ${formatNumber(value)}`;
    els.quickRates.append(div);
  });
}

function syncCurrencyInputs() {
  els.fromCurrencySearch.value = currencyDisplay(selectedFromCurrency);
  els.toCurrencySearch.value = currencyDisplay(selectedToCurrency);
}

function populateCurrencies(codes) {
  const sorted = [...codes].sort();
  els.currencyList.innerHTML = "";
  sorted.forEach((code) => {
    const option = document.createElement("option");
    option.value = currencyDisplay(code);
    els.currencyList.append(option);
  });
  selectedFromCurrency = sorted.includes(selectedFromCurrency) ? selectedFromCurrency : sorted.includes("USD") ? "USD" : sorted[0];
  selectedToCurrency = sorted.includes(selectedToCurrency) ? selectedToCurrency : sorted.includes("EUR") ? "EUR" : sorted[1] || sorted[0];
  syncCurrencyInputs();
}

function applyCurrencySearch(searchValue, target, { strict = false, commit = false } = {}) {
  const match = resolveCurrencyFromInput(searchValue, ratesData?.rates, { strict });
  if (!match) return;
  if (target === "from") selectedFromCurrency = match;
  else selectedToCurrency = match;
  if (commit) syncCurrencyInputs();
  convertCurrency();
}

function convertCurrency({ saveHistory = false } = {}) {
  if (!ratesData) return;
  try {
    const amount = Number(els.amount.value);
    const result = convertCurrencyAmount(amount, selectedFromCurrency, selectedToCurrency, ratesData.rates);
    const text = `${formatNumber(amount)} ${selectedFromCurrency} = ${formatNumber(result)} ${selectedToCurrency}`;
    els.currencyResult.textContent = text;
    const ts = new Date(ratesData.time_last_update_unix * 1000);
    els.ratesInfo.textContent = `Обновление курсов: ${ts.toLocaleString("ru-RU")}. Источник: ${ratesData.provider}. ${describeCacheAge(ratesData)}.`;
    els.errorHint.hidden = true;
    renderQuickRates();
    if (saveHistory) persistHistory({ time: new Date().toLocaleTimeString("ru-RU"), text });
  } catch (error) {
    els.currencyResult.textContent = error.message;
  }
}

async function refreshRates() {
  els.dataStatus.textContent = "Загрузка курсов...";
  els.errorHint.hidden = true;
  try {
    const result = await loadCurrencyRates();
    ratesData = result.ratesData;
    populateCurrencies(Object.keys(ratesData.rates));
    convertCurrency();
    els.dataStatus.textContent = result.usedCache
      ? `Офлайн-режим: используются последние сохранённые курсы (${describeCacheAge(ratesData)}).`
      : `Онлайн-режим: курсы загружены через ${result.sourceName}.`;
    els.dataStatus.style.color = result.usedCache ? "var(--warn)" : "var(--ok)";
  } catch (error) {
    els.dataStatus.textContent = error.message;
    els.dataStatus.style.color = "var(--warn)";
    els.errorHint.textContent = "Не удалось загрузить курсы. Проверьте интернет и попробуйте нажать “Обновить курсы”.";
    els.errorHint.hidden = false;
  }
}

function populateUnitCategories() {
  Object.entries(unitDefinitions).forEach(([key, def]) => {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = `${def.icon} ${def.label}`;
    els.unitCategory.append(option);

    const card = document.createElement("button");
    card.type = "button";
    card.className = "category-card";
    card.textContent = `${def.icon} ${def.label}`;
    card.addEventListener("click", () => {
      els.unitCategory.value = key;
      populateUnitsForCategory();
    });
    els.unitCategoryCards.append(card);
  });
  els.unitCategory.value = "length";
}

function markActiveCategory() {
  [...els.unitCategoryCards.children].forEach((card, index) => {
    const key = Object.keys(unitDefinitions)[index];
    card.classList.toggle("is-active", key === els.unitCategory.value);
  });
}

function populateUnitsForCategory() {
  const category = unitDefinitions[els.unitCategory.value];
  const units = Object.entries(category.units);
  [els.fromUnit, els.toUnit].forEach((select) => {
    select.innerHTML = "";
    units.forEach(([key, unit]) => {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = unit.label;
      select.append(option);
    });
  });
  els.fromUnit.value = units[0][0];
  els.toUnit.value = units[1]?.[0] || units[0][0];
  markActiveCategory();
  convertUnits();
}

function convertUnits({ saveHistory = false } = {}) {
  const categoryKey = els.unitCategory.value;
  const category = unitDefinitions[categoryKey];
  const value = Number(els.unitAmount.value);
  const from = els.fromUnit.value;
  const to = els.toUnit.value;
  try {
    const result = convertUnitValue(categoryKey, value, from, to);
    const text = `${formatNumber(value, 8)} ${category.units[from].label} = ${formatNumber(result, 8)} ${category.units[to].label}`;
    els.unitResult.textContent = text;
    if (saveHistory) persistHistory({ time: new Date().toLocaleTimeString("ru-RU"), text });
  } catch (error) {
    els.unitResult.textContent = error.message;
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  writeString(STORAGE_KEYS.theme, theme);
  els.themeToggle.textContent = theme === "light" ? "🌙 Тёмная тема" : "☀️ Светлая тема";
}

function resetAll() {
  els.amount.value = "1";
  selectedFromCurrency = ratesData?.rates.USD ? "USD" : selectedFromCurrency;
  selectedToCurrency = ratesData?.rates.EUR ? "EUR" : selectedToCurrency;
  syncCurrencyInputs();
  els.unitCategory.value = "length";
  els.unitAmount.value = "1";
  populateUnitsForCategory();
  convertCurrency({ saveHistory: true });
}

function addFavorite() {
  const pair = { from: selectedFromCurrency, to: selectedToCurrency };
  if (!favorites.some((item) => item.from === pair.from && item.to === pair.to)) {
    favorites = [pair, ...favorites].slice(0, 8);
    writeJson(STORAGE_KEYS.favorites, favorites);
    renderFavorites();
  }
}

function bindEvents() {
  els.amount.addEventListener("input", () => convertCurrency());
  els.amount.addEventListener("change", () => convertCurrency({ saveHistory: true }));
  els.fromCurrencySearch.addEventListener("input", (e) => applyCurrencySearch(e.target.value, "from", { strict: true }));
  els.toCurrencySearch.addEventListener("input", (e) => applyCurrencySearch(e.target.value, "to", { strict: true }));
  els.fromCurrencySearch.addEventListener("change", (e) => applyCurrencySearch(e.target.value, "from", { commit: true }));
  els.toCurrencySearch.addEventListener("change", (e) => applyCurrencySearch(e.target.value, "to", { commit: true }));
  [els.fromCurrencySearch, els.toCurrencySearch].forEach((input, index) => {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyCurrencySearch(e.target.value, index === 0 ? "from" : "to", { commit: true });
    });
  });
  els.swapBtn.addEventListener("click", () => {
    [selectedFromCurrency, selectedToCurrency] = [selectedToCurrency, selectedFromCurrency];
    syncCurrencyInputs();
    convertCurrency({ saveHistory: true });
  });
  els.favoriteBtn.addEventListener("click", addFavorite);
  els.resetBtn.addEventListener("click", resetAll);
  els.refreshRatesBtn.addEventListener("click", refreshRates);
  els.precisionSelect.addEventListener("change", () => {
    precision = Number(els.precisionSelect.value);
    writeString(STORAGE_KEYS.precision, String(precision));
    convertCurrency();
    convertUnits();
  });
  els.themeToggle.addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light"));
  els.unitCategory.addEventListener("change", populateUnitsForCategory);
  els.unitAmount.addEventListener("input", () => convertUnits());
  els.unitAmount.addEventListener("change", () => convertUnits({ saveHistory: true }));
  [els.fromUnit, els.toUnit].forEach((el) => el.addEventListener("change", () => convertUnits({ saveHistory: true })));
  els.clearHistoryBtn.addEventListener("click", () => {
    history = [];
    writeJson(STORAGE_KEYS.history, history);
    renderHistory();
  });
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      els.errorHint.textContent = "Service Worker не зарегистрирован, офлайн-оболочка может быть недоступна.";
      els.errorHint.hidden = false;
    });
  }
}

function init() {
  setTheme(readString(STORAGE_KEYS.theme, "dark"));
  els.precisionSelect.value = String(precision);
  updateClock();
  setInterval(updateClock, 1000);
  populateUnitCategories();
  populateUnitsForCategory();
  renderFavorites();
  renderHistory();
  bindEvents();
  refreshRates();
  registerServiceWorker();
}

init();
