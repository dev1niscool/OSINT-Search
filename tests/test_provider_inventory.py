"""The in-app inventory and downloadable review must describe the same pinned modules."""
import csv
import json
from pathlib import Path
import unittest


class InventoryTest(unittest.TestCase):
    def test_gui_and_release_csv_agree(self):
        root = Path(__file__).resolve().parents[1]
        script = (root / "web/source-inventory.js").read_text()
        audit = json.loads(script.split("globalThis.SourceAudit = ", 1)[1].removesuffix(";\n"))
        with (root / "docs/source-review/provider-inventory.csv").open(newline="") as source:
            reader = csv.DictReader(source)
            rows = list(reader)
            fields = reader.fieldnames
        self.assertEqual(rows, [{k: row.get(k, "") for k in fields} for row in audit["rows"]])
        self.assertCountEqual(
            (row["project"] for row in rows),
            ["Subfinder"] * 51 + ["Amass"] * 76 + ["SpiderFoot"] * 233 + ["theHarvester"] * 74,
        )
        for row in rows:
            self.assertRegex(row["url"], r"^https://github\.com/[\w.-]+/[\w.-]+/blob/[a-f0-9]{40}/")
            if row["lookup_ids"]:
                self.assertNotIn("Reviewed only", row["delivery"])
            self.assertTrue(row["service"])
