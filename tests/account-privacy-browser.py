"""Exercise the account handoff and private export in Chromium with Playwright.

Run with python tests/account-privacy-browser.py after installing Playwright
and Chromium. All inputs are fictional, and remote navigation is intercepted.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import re
import shutil
import threading
import unittest

from playwright.sync_api import expect, sync_playwright


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class AccountWorkflow(unittest.TestCase):
    def test_account_actions_require_a_fresh_exact_subject(self):
        web = Path(__file__).resolve().parents[1] / "web"
        server = ThreadingHTTPServer(("127.0.0.1", 0), partial(StaticFiles, directory=str(web)))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        origin = "http://127.0.0.1:" + str(server.server_port)
        email = "operator@example.org"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-sandbox"])
            context = browser.new_context(viewport={"width": 390, "height": 844})
            remote = []
            context.on("request", lambda req: remote.append(req.url) if not req.url.startswith(origin) else None)
            context.route(re.compile(r"^https://"), lambda route: route.fulfill(body="Test destination"))
            page = context.new_page()
            page.add_init_script("""
                window.nativeCalls = []; window.copies = [];
                window.NativeHost = {request(id, url) {nativeCalls.push(url);window.SourceTraceReply(id,404,"");}};
                Object.defineProperty(navigator, "clipboard", {value:{writeText:async text => copies.push(text)}});
            """)
            page.goto(origin + "/", wait_until="networkidle")
            panel = page.locator("#account-privacy")
            action = page.locator("#account-provider")
            def mode(kind):
                page.locator(".kind").filter(has=page.locator('input[value="' + kind + '"]')).click()
            def choose_export(data):
                page.locator("#export-json").set_input_files({
                    "name": "fictional.json", "mimeType": "application/json",
                    "buffer": json.dumps(data).encode()
                })

            expect(panel).to_be_hidden()
            mode("email")
            page.locator("#query").fill("missing-domain")
            expect(panel).to_be_hidden()
            page.locator("#query").fill(email)
            expect(panel).to_be_visible()
            expect(action).to_have_attribute("href", "https://haveibeenpwned.com/")
            self.assertEqual([], remote)
            self.assertEqual([], page.evaluate("nativeCalls"))
            self.assertEqual([], page.evaluate("copies"))
            page.locator("#copy-account").click()
            self.assertEqual([email], page.evaluate("copies"))
            with context.expect_page() as popup:
                action.click()
            popup.value.wait_for_load_state()
            self.assertEqual("https://haveibeenpwned.com/", popup.value.url)
            popup.value.close()
            self.assertEqual(["https://haveibeenpwned.com/"], remote)

            page.locator("#verified-import summary").click()
            page.locator("#export-domain").fill("different.example")
            page.locator("#choose-export").click()
            expect(page.locator("#export-status")).to_contain_text("verified domain")
            page.locator("#export-domain").fill("example.org")
            choose_export({"operator": ["Dropbox"], "someone-else": ["Adobe"]})
            private_id = 'input[value="verified_domain_import"]'
            expect(page.locator("#source-options " + private_id)).to_be_checked()
            expect(page.locator("#follow-options " + private_id)).to_have_count(0)
            page.locator("#search-button").click()
            expect(page.locator("#results .record").first).to_contain_text("Dropbox")
            expect(page.locator("#results")).not_to_contain_text("Adobe")
            expect(page.locator("#save-report")).to_be_hidden()
            page.locator("#save-report").dispatch_event("click")
            self.assertIsNone(page.evaluate('localStorage.getItem("sourceTrace.snapshots.v1")'))
            self.assertEqual([], page.evaluate("nativeCalls"))
            page.locator("#query").fill("new@example.org")
            expect(page.locator("#source-options " + private_id)).to_have_count(0)
            expect(page.locator("#export-domain")).to_have_value("")
            expect(page.locator("#results")).not_to_contain_text("Dropbox")

            # An ordinary user-saved snapshot can be reopened without a browser
            # action. The account handoff returns only when the subject is edited.
            csv = "email,title,url\nnew@example.org,Test directory,https://example.org/test"
            page.locator("#csv-input").set_input_files({"name":"fictional.csv","mimeType":"text/csv","buffer":csv.encode()})
            page.locator("#search-button").click()
            page.locator("#save-report").click()
            expect(panel).to_be_hidden()
            page.locator("[data-page=snapshots]").click()
            page.get_by_role("button", name="new@example.org", exact=True).click()
            expect(panel).to_be_hidden()
            self.assertIsNone(action.get_attribute("href"))
            page.locator("#query").fill("fresh@example.org")
            expect(panel).to_be_visible()
            mode("phone")
            expect(panel).to_be_hidden()
            csv = "name,email,title,url\nExample Archive,desk@example.org,Fictional staff listing,https://example.org/desk"
            page.locator("#csv-input").set_input_files({"name":"fictional.csv","mimeType":"text/csv","buffer":csv.encode()})
            mode("name")
            page.locator("#query").fill("Example Archive")
            page.locator("#search-button").click()
            page.locator(".graph-node.node-email").first.click()
            expect(page.locator(".graph-inspect h4")).to_have_text("desk@example.org")
            expect(panel).to_be_hidden()
            self.assertIsNone(action.get_attribute("href"))
            self.assertEqual(["https://haveibeenpwned.com/"], remote)
            self.assertEqual([], page.evaluate("nativeCalls"))
            browser.close()


if __name__ == "__main__":
    unittest.main()
