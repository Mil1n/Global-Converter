"""UI regression suite. Uses an ephemeral local server and deterministic rate fixtures."""
import os
import threading
import time
import unittest
from datetime import datetime, timezone, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright, expect


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def rates(route):
    url = urlparse(route.request.url)
    today = datetime.now(timezone.utc).date()
    if url.hostname == "open.er-api.com":
        data = {
            "result": "success", "base_code": "USD",
            "rates": {"USD": 1, "EUR": .9, "GBP": .8, "JPY": 150, "RUB": 85, "CNY": 7},
            "time_last_update_unix": int(time.time()),
        }
    elif url.hostname == "api.frankfurter.dev":
        query = parse_qs(url.query)
        data = [
            {"date": str(today - timedelta(days=i)), "rate": .9 - .001 * i,
             "base": query["base"][0], "quote": query["quotes"][0]}
            for i in range(366)
        ]
    elif url.hostname == "cdn.jsdelivr.net":
        version = url.path.split("@")[-1].split("/")[0]
        data = {
            "date": str(today) if version == "latest" else version,
            "usd": {"usd": 1, "btc": .00002, "eth": .0004, "sol": .01,
                    "usdt": 1, "bnb": .002, "doge": 5, "xrp": .5},
        }
    else:
        return route.abort()
    route.fulfill(json=data, headers={"Access-Control-Allow-Origin": "*"})


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.errors = []
        self.page = self.browser.new_page(reduced_motion="reduce")
        self.page.on("pageerror", lambda error: self.errors.append(error.message))
        self.page.context.route("https://*/**", rates)
        self.page.goto(self.base)
        self.el = self.page.locator
        expect(self.el("#dataStatus")).to_have_text("Обновлено")
        expect(self.el("#currencyResult")).to_have_text("900")

    def tearDown(self):
        self.page.context.close()
        self.assertEqual(self.errors, [])

    def query(self, text):
        self.page.keyboard.press("/")
        expect(self.el("#query")).to_be_focused()
        self.page.keyboard.insert_text(text)
        self.page.keyboard.press("Enter")

    def test_smart_input_history_csv(self):
        self.query("(150 + 350) евро в доллары")
        expect(self.el("#amount")).to_have_value("500")
        expect(self.el("#chartPair")).to_have_text("EUR / USD")
        self.query("#FF5733 в rgb")
        expect(self.el("#unitResult")).to_have_text("rgb(255, 87, 51)")
        self.page.click("#swapUnits")
        expect(self.el("#unitResult")).to_have_text("#FF5733")
        self.page.click('nav a[href="#history"]')
        with self.page.expect_download() as download:
            self.page.click("#exportHistoryBtn")
        self.assertIn("500 EUR", download.value.path().read_text())
        self.el("#historyList button").last.click()
        expect(self.el("#amount")).to_have_value("500")
        expect(self.el("#currency")).to_be_visible()

    def test_commission_crypto_and_comparison(self):
        self.page.fill("#fee", "2,5")
        expect(self.el("#currencyResult")).to_have_text("877,5")
        self.page.fill("#amount", "0")
        expect(self.el("#compareTable button > strong").first).to_have_text("0")
        self.page.fill("#amount", "1000")
        self.page.click("#editCompare")
        self.page.fill("#compareCurrencies", "btc, EUR, GBP, BTC")
        self.page.click("#compareForm .primary")
        expect(self.el("#compareTable button")).to_have_count(3)
        expect(self.el("#compareTable button > strong").first).to_have_text("0,0195")
        self.page.click("#toCurrency")
        self.page.click('[data-filter="crypto"]')
        self.page.fill("#currencySearch", "btc")
        self.page.press("#currencySearch", "Enter")
        expect(self.el("#currencyResult")).to_have_text("0,0195")
        expect(self.el("#chartSource")).to_contain_text("Currency API")
        self.page.fill("#fee", "101")
        expect(self.el("#currencyError")).to_be_visible()
        expect(self.el("#copyCurrencyBtn")).to_be_disabled()

    def test_chart_periods_and_alert(self):
        for days, count in [(30, 31), (365, 366), (7, 8), (1, 2)]:
            self.page.click(f'[data-days="{days}"]')
            expect(self.el("#plot")).to_be_visible()
            self.assertEqual(self.el("#line").get_attribute("d").count("L"), count-1)
        self.page.focus("#plot")
        self.page.keyboard.press("ArrowLeft")
        expect(self.el("#chartTooltip")).to_contain_text("0,899")
        self.page.context.grant_permissions(["notifications"])
        self.page.click("#openAlert")
        self.page.fill("#targetRate", "0.89")
        self.page.click("#alertForm .primary")
        expect(self.el("#alertList")).to_contain_text("Курс достигнут")
        self.page.click("#alertList button")
        expect(self.el("#alertList")).to_be_empty()

    def test_mobile_localization_and_categories(self):
        self.page.set_viewport_size({"width": 360, "height": 720})
        self.page.select_option("#languageSelect", "en")
        self.page.click("#openSettings")
        self.page.select_option("#themeSelect", "dark")
        self.page.select_option("#accentSelect", "teal")
        self.page.keyboard.press("Escape")
        self.page.click('nav a[href="#units"]')
        self.page.reload()
        expect(self.el("html")).to_have_attribute("data-theme", "dark")
        expect(self.el("html")).to_have_attribute("data-accent", "teal")
        expect(self.el("#pageTitle")).to_have_text("Unit converter")
        expect(self.el("#unitCategoryCards button")).to_have_count(18)
        for card in self.el("#unitCategoryCards button").all():
            card.click()
            expect(self.el("#unitError")).to_be_hidden()
            self.assertTrue(self.page.evaluate("document.body.scrollWidth <= innerWidth"))
        self.page.select_option("#unitCategory", "temperature")
        self.page.fill("#unitAmount", "100")
        expect(self.el("#unitResult")).to_have_text("212")
        self.page.select_option("#languageSelect", "uk")
        expect(self.el("#unitResult")).to_have_text("212")
        expect(self.el("#pageTitle")).to_have_text("Конвертер одиниць")

    def test_offline_hash_route_and_cache(self):
        self.page.wait_for_function("navigator.serviceWorker.controller != null")
        self.page.click('nav a[href="#units"]')
        self.page.context.unroute("https://*/**")
        self.page.context.set_offline(True)
        self.page.reload()
        expect(self.el("#units")).to_be_visible()
        self.page.click('nav a[href="#currency"]')
        expect(self.el("#dataStatus")).to_have_text("Из кэша")
        expect(self.el("#currencyResult")).to_have_text("900")
        expect(self.el("#plot")).to_be_visible()

    def test_browser_smoke(self):
        self.page.goto(self.base+"tests.html")
        expect(self.el("#output")).to_contain_text("Все 8 тестов пройдены.")


if __name__ == "__main__":
    unittest.main(verbosity=2)
