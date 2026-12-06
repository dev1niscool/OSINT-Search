import csv
import os
import tempfile
import unittest
from pathlib import Path

from local_source import MAX_BYTES, MAX_RESULTS, search_local


class LocalSourceTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name, "records.csv")
        self.header = ["name", "email", "title", "url"]
        self.record = ["María Lane", "ML@Example.ORG", "Contributor", "https://example.org/people/maria"]

    def write_rows(self, rows):
        with self.path.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.writer(stream)
            writer.writerow(self.header)
            writer.writerows(rows)

    def test_normalized_name_and_citation(self):
        self.write_rows([self.record])
        hit, = search_local(self.path, "name", "MARI\u0301A   LaNe")
        self.assertEqual(hit["title"], "Contributor")
        self.assertEqual(hit["url"], self.record[3])
        self.assertIn("line 2", hit["evidence"])
        self.assertIn("María Lane", hit["evidence"])
        self.assertFalse(search_local(self.path, "name", "Lane"))

    def test_email_preserves_local_part(self):
        self.write_rows([self.record])
        self.assertTrue(search_local(self.path, "email", "ML@example.org"))
        self.assertFalse(search_local(self.path, "email", "ml@example.org"))
        self.assertFalse(search_local(self.path, "email", "ML+notes@example.org"))

    def test_reordered_columns_and_missing_name(self):
        self.header = ["url", "title", "email", "name"]
        self.write_rows([[self.record[3], "Record, public", self.record[1], ""]])
        self.assertEqual(search_local(self.path, "email", self.record[1])[0]["title"], "Record, public")

    def test_rejects_malformed_rows_even_after_results(self):
        for bad_row in (["short"], ["", "", "Record", self.record[3]],
                        ["Person", "invalid", "Record", self.record[3]],
                        ["A" * 301, "", "Record", self.record[3]],
                        ["Person", "", "\x1b[2J", self.record[3]]):
            with self.subTest(bad_row=bad_row):
                self.write_rows([self.record, bad_row])
                with self.assertRaisesRegex(ValueError, "line 3"):
                    search_local(self.path, "name", self.record[0])

    def test_rejects_bad_citations(self):
        for url in ("http://example.org", "https://me:pass@example.org/", "javascript:bad",
                    "https://ex ample.org", "https://example.org/\x00",
                    "https://example.org/%0A", "https://example.org:99999",
                    "https://[::1]example.org/", "https://example.org\\evil.org"):
            with self.subTest(url=url):
                self.write_rows([self.record[:3] + [url]])
                with self.assertRaisesRegex(ValueError, "line 2"):
                    search_local(self.path, "name", self.record[0])

    def test_bad_header_encoding_size_and_csv(self):
        for raw, reason in [(b"name,name,title,url\n", "columns"),
                            (b"\xff", "UTF-8"), (b"x" * (MAX_BYTES + 1), "4 MiB"),
                            (b'name,email,title,url\n"x', "Malformed CSV")]:
            with self.subTest(reason=reason):
                self.path.write_bytes(raw)
                with self.assertRaisesRegex(ValueError, reason):
                    search_local(self.path, "name", "Person")

    def test_validates_row_limit_and_deduplicates(self):
        rows = [self.record, self.record] + [
            [*self.record[:3], f"https://example.org/{i}"] for i in range(MAX_RESULTS + 2)
        ]
        self.write_rows(rows)
        hits = search_local(self.path, "name", self.record[0])
        self.assertEqual(len(hits), MAX_RESULTS)
        self.assertEqual(hits[1]["url"], "https://example.org/0")
        self.write_rows([self.record] * 10_001)
        with self.assertRaisesRegex(ValueError, "10,000"):
            search_local(self.path, "name", self.record[0])

    @unittest.skipUnless(hasattr(os, "mkfifo"), "Named pipes unavailable")
    def test_rejects_non_regular_input(self):
        os.mkfifo(self.path)
        with self.assertRaisesRegex(ValueError, "regular"):
            search_local(self.path, "name", "Person")


if __name__ == "__main__":
    unittest.main()
