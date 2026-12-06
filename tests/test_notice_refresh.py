import copy
import importlib.util
from pathlib import Path
import unittest

path = Path(__file__).resolve().parents[1] / "scripts" / "refresh-notice-index.py"
spec = importlib.util.spec_from_file_location("notice_refresh", path)
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)


class NoticeRefreshTests(unittest.TestCase):
    def setUp(self):
        self.wa = {"id":"23","name":"Example filing","datesubmitted":"2025-03-01T00:00:00.000",
                   "datestart":"2025-03-03T00:00:00.000","washingtoniansaffected":"300","PrivateAttachment":"ignore"}
        self.entry = {"Name":"Example","Title":"Example Service","Domain":"example.org","Attribution":None,
                      "IsVerified":True,"IsRetired":False,"IsFabricated":False,"IsSpamList":False,"IsMalware":False,
                      "IsStealerLog":False,"BreachDate":"2021-01-01","AddedDate":"2025-01-01T01:02:03Z","PwnCount":100,
                      "Description":"<raw untrusted html>","DataClasses":["Email addresses"],"UnexpectedPII":"never copy"}
        self.classes = ["Email addresses"]

    def build(self, extra=None):
        return refresh.compile_snapshot([self.wa],[self.entry, *(extra or [])],self.classes,"2026-12-06")

    def test_filters_custom_attribution_and_unsafe_or_unverified_groups(self):
        suppress = [{"Attribution":{"Name":"Third-party credit"}},{"IsVerified":False},{"Domain":"not a domain"},
                    {"IsSpamList":True},{"IsFabricated":True},{"IsStealerLog":True},{"IsRetired":True},{"IsMalware":True}]
        rows = [{**self.entry,"Name":"Filtered" + str(i),**flags} for i,flags in enumerate(suppress)]
        missing_credit = dict(self.entry, Name="MissingCredit")
        del missing_credit["Attribution"]
        rows.append(missing_credit)
        data = self.build(rows)
        self.assertEqual([row["id"] for row in data["hibp"]], ["Example"])
        self.assertNotIn("started",data["washington"][0])
        self.assertEqual(data["hibp"][0]["indexed"],"2025-01-01")
        self.assertNotIn("Description",str(data))
        self.assertNotIn("PrivateAttachment",str(data))
        self.assertNotIn("UnexpectedPII",str(data))

    def test_invalid_remote_identifiers_categories_or_titles_fail_build(self):
        for key, value in [("Name","../../unsafe"),("DataClasses",["a@personal.test"]),("Title","<script>"),
                           ("PwnCount","-2"),("BreachDate","2023-02-31")]:
            with self.subTest(field=key):
                invalid = copy.deepcopy(self.entry)
                invalid["Name"] = "Second"
                invalid[key] = value
                with self.assertRaises(ValueError):
                    self.build([invalid])

    def test_duplicate_ids_and_missing_data_fail(self):
        with self.assertRaises(ValueError):
            self.build([self.entry])
        with self.assertRaises(ValueError):
            refresh.compile_snapshot([],[],self.classes,"2026-12-06")


if __name__ == "__main__":
    unittest.main()
