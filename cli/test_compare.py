import json
import tempfile
import unittest
from pathlib import Path

from compare import MAX_BYTES, compare_reports


def snapshot(*urls, second_status="ok"):
    return {
        "version": 1,
        "kind": "name",
        "query": "Sample Author",
        "observed_at": "2026-12-06T08:00:00Z",
        "sources": {"one": {"status": "ok"}, "two": {"status": second_status}},
        "results": [
            {
                "url": url,
                "title": "Public record",
                "observations": [{"source": source, "evidence": "Author match"}],
            }
            for source, url in urls
        ],
    }


class CompareTests(unittest.TestCase):
    def setUp(self):
        managed = tempfile.TemporaryDirectory()
        self.addCleanup(managed.cleanup)
        self.folder = Path(managed.name)

    def write(self, name, obj):
        path = self.folder / name
        path.write_text(json.dumps(obj), encoding="utf-8")
        return path

    def compare(self, before, after):
        return compare_reports(self.write("old", before), self.write("new", after))

    def test_source_url_is_identity_and_failures_are_excluded(self):
        record = "https://example.org/1"
        old = snapshot(("one", record), ("two", record))
        old["results"][0]["observations"].append({"source": "one", "evidence": "Other evidence"})
        new = snapshot(("one", "https://example.org/2"), second_status="error")
        text = self.compare(old, new)
        self.assertIn("Skipped two (earlier ok, later error)", text)
        self.assertIn("Newly returned (1)", text)
        self.assertIn("No longer returned (1)", text)
        self.assertEqual(text.count(record), 1)
        self.assertIn("public record may still exist", text)
        switched = self.compare(snapshot(("one", record)), snapshot(("two", record)))
        self.assertIn("Newly returned (1)", switched)
        self.assertIn("No longer returned (1)", switched)

    def test_failed_sources_and_title_changes(self):
        old = snapshot(("one", "https://example.org/2"))
        new = snapshot(("one", "https://example.org/2"))
        new["results"][0]["title"] = "A revised title"
        self.assertIn("Returned in both snapshots (1", self.compare(old, new))
        for source in new["sources"]:
            new["sources"][source]["status"] = "error"
        self.assertIn("No source completed", self.compare(old, new))

    def test_incompatible_reports(self):
        for key, value in (("sources", {"one": {"status": "ok"}}), ("kind", "email"), ("query", "Another Author")):
            with self.subTest(key=key):
                with self.assertRaises(ValueError):
                    self.compare(snapshot(), {**snapshot(), key: value})

    def test_rejects_unknown_source_and_malformed_records(self):
        for report in (snapshot(("unconfigured", "https://example.org/")),
                       snapshot(("one", "file:///etc/invalid")), {**snapshot(), "version": True},
                       {**snapshot(), "results": [{}]}):
            with self.subTest(report=report):
                with self.assertRaises(ValueError):
                    self.compare(snapshot(), report)

    def test_unreadable_or_large_snapshots(self):
        old = self.write("old", snapshot())
        large = self.folder / "large"
        with large.open("wb") as output:
            output.truncate(MAX_BYTES + 1)
        for path in (large, self.folder / "missing", self.folder):
            with self.assertRaises(ValueError):
                compare_reports(old, path)

    def test_terminal_controls_in_text_are_escaped(self):
        old = snapshot()
        new = snapshot(("one", "https://example.org/2"))
        new["results"][0]["title"] = "\x1b[31m\r\nInjected\u202e"
        for report in old, new:
            report["query"] += "\x07"
        output = self.compare(old, new)
        self.assertIn("Injected", output)
        for control in ("\x1b", "\r", "\x07", "\u202e", "\nInjected"):
            self.assertNotIn(control, output)


if __name__ == "__main__":
    unittest.main()
