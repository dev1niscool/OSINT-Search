import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import trace as app


class CliTests(unittest.TestCase):
    def invoke(self, argv, stdin=""):
        out, err = io.StringIO(), io.StringIO()
        with (contextlib.redirect_stdout(out), contextlib.redirect_stderr(err),
              patch("sys.stdin", io.StringIO(stdin))):
            code = app.main(argv)
        return code, out.getvalue(), err.getvalue()

    def test_default_noninteractive_and_plan_never_connect(self):
        with patch("trace.fetch_for", side_effect=AssertionError("network")):
            code, _, err = self.invoke(["search", "Ada Lovelace"])
            self.assertEqual(code, 2)
            self.assertIn("--source", err)
            code, _, err = self.invoke(["search", "--plan"], "test@example.org\n")
            self.assertEqual(code, 0)
            self.assertIn("keys.openpgp.org", err)
            self.assertNotIn("wikidata", err)

    def test_declining_prompt_keeps_query_local(self):
        class Terminal(io.StringIO):
            def isatty(self):
                return True
        with (patch("sys.stdin", Terminal("Test Name\nn\n")), patch("trace.collect") as collect,
              contextlib.redirect_stderr(io.StringIO())):
            self.assertEqual(app.main([]), 0)
            collect.assert_not_called()

    def test_failed_provider_preserves_other_results(self):
        def run(source, query, fetch):
            if source == "wikidata":
                raise HTTPError("unused", 429, "rate limit", {}, None)
            return [{"title": "Work", "url": "https://example.org/work", "evidence": "Sample"}]
        with patch("trace.search_provider", side_effect=run):
            code, out, err = self.invoke(["search", "Ada Lovelace", "--source", "wikidata",
                                          "--source", "crossref", "--json"])
        report = json.loads(out)
        self.assertEqual(code, 1)
        self.assertEqual(report["sources"]["wikidata"]["status"], "error")
        self.assertEqual(report["results"][0]["observations"][0]["source"], "crossref")
        self.assertIn("api.crossref.org", err)

    def test_local_save_compare_and_no_overwrite(self):
        sample = str(Path(__file__).with_name("example.csv"))
        with tempfile.TemporaryDirectory() as folder, patch("trace.fetch_for", side_effect=AssertionError):
            path = Path(folder) / "first.json"
            argv = ["search", "avery@EXAMPLE.ORG", "--csv", sample, "--save", str(path)]
            self.assertEqual(self.invoke(argv)[0], 0)
            raw = path.read_bytes()
            self.assertEqual(json.loads(raw)["sources"]["local"]["matches"], 1)
            self.assertEqual(self.invoke(argv)[0], 2)
            self.assertEqual(path.read_bytes(), raw)
            self.assertEqual(self.invoke(["compare", str(path), str(path)])[0], 0)
            self.assertEqual(list(path.parent.iterdir()), [path])

    def test_rejects_mismatched_sources_and_control_characters(self):
        for args in (["a@example.org", "--source", "wikidata"], ["Bad\x1bName", "--plan"],
                     ["xx@@example.org", "--plan"]):
            self.assertEqual(self.invoke(["search", *args])[0], 2)
