"""Run with python tests/profile-directory-browser.py using Playwright and Chromium."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil
import threading
import unittest

from playwright.sync_api import expect, sync_playwright


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class DirectoryWorkflow(unittest.TestCase):
    def test_profile_handoffs_and_direct_sources(self):
        web = Path(__file__).resolve().parents[1] / "web"
        server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietFiles, directory=str(web)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        origin = "http://127.0.0.1:" + str(server.server_port)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"), args=["--no-sandbox"])
            for width in [390, 1280]:
                with self.subTest(width=width):
                    context = browser.new_context(viewport={"width": width, "height": 820})
                    external = []
                    context.on("request", lambda r: external.append(r.url) if not r.url.startswith(origin) else None)
                    context.route(re.compile(r"^https://"), lambda route: route.fulfill(body="Intercepted profile destination"))
                    page = context.new_page()
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.add_init_script("""
                      window.sent=[];
                      window.NativeHost={request(id,url,accept) {
                        window.sent.push(url);
                        const record = {id:"fixture",created:1750000000};
                        window.SourceTraceReply(id,200,JSON.stringify(record));
                      }};
                    """)
                    page.goto(origin + "/", wait_until="networkidle")
                    for kind in ["package", "doi", "archive_id"]:
                        expect(page.locator("#kinds input[value=" + kind + "]")).to_have_count(1)
                    page.locator('.kind').filter(has=page.locator('input[value=username]')).click()
                    expect(page.locator("#hosted-disclosure")).to_be_hidden()
                    expect(page.locator("#select-sources")).to_be_hidden()
                    expect(page.locator("#follow-panel")).to_be_hidden()
                    page.locator("#query").fill("fixture")
                    page.locator("#search-button").click()
                    expect(page.locator("#profile-sites button")).to_have_count(17)
                    expect(page.locator("#profile-preview a")).to_have_count(0)
                    page.locator("#profile-filter").fill("Y Combinator")
                    expect(page.locator("#profile-sites button")).to_have_count(1)
                    page.locator("#profile-sites button").click()
                    link = page.locator("#profile-preview a")
                    expect(link).to_have_attribute("href", "https://news.ycombinator.com/user?id=fixture")
                    self.assertEqual([], external)
                    self.assertEqual([], page.evaluate("sent"))
                    with context.expect_page() as popup:
                        link.click()
                    popup.value.wait_for_load_state()
                    self.assertEqual("https://news.ycombinator.com/user?id=fixture", popup.value.url)
                    popup.value.close()
                    expect(page.locator("#results")).to_contain_text("Ready to search")
                    page.locator("#profile-category").select_option("Creative work")
                    expect(page.locator("#profile-count")).to_have_text("No matching directories.")
                    expect(link).to_have_count(0)
                    page.locator("#profile-filter").fill("")
                    expect(page.locator("#profile-sites button")).to_have_count(3)
                    page.locator("#source-options input[value=github_profile]").check()
                    page.locator("#source-options input[value=hackernews_profile]").check()
                    expect(page.locator("#source-options input:checked")).to_have_count(1)
                    page.locator("#search-button").click()
                    expect(page.locator("#results .record")).to_contain_text("fixture · Hacker News")
                    request = "https://hacker-news.firebaseio.com/v0/user/fixture.json"
                    self.assertEqual([request], page.evaluate("sent"))
                    self.assertEqual(["https://news.ycombinator.com/user?id=fixture"], external)
                    expect(page.locator(".graph-node.node-record")).to_have_count(1)
                    page.locator("#save-report").click()
                    page.locator("[data-page=snapshots]").click()
                    page.get_by_role("button",name="fixture",exact=True).click()
                    expect(page.locator("#profile-directory")).to_be_hidden()
                    expect(link).to_have_count(0)
                    self.assertFalse(page.evaluate("document.body.scrollWidth > innerWidth"))
                    self.assertEqual([],errors)
                    context.close()
            browser.close()


if __name__ == "__main__":
    unittest.main()
