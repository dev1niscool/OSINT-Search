import base64
import json
import unittest
from unittest.mock import Mock
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from providers import search_provider


def mock_json(obj):
    return Mock(return_value=json.dumps(obj).encode())


class ProviderTests(unittest.TestCase):
    def test_wikidata_cites_local_item_and_preserves_query(self):
        fetch = mock_json({"search": [
            {"id": "Q12", "label": "A\x1bb", "url": "https://wrong.example",
             "description": "Public\nrecord", "match": {"text": "A&B"}},
            {"id": "../private", "label": "Invalid"},
        ]})
        rows = search_provider("wikidata", "A&B", fetch)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["url"], "https://www.wikidata.org/wiki/Q12")
        self.assertEqual(rows[0]["title"], "A b")
        self.assertIn("Public record", rows[0]["evidence"])
        self.assertEqual(parse_qs(urlsplit(fetch.call_args.args[0]).query)["search"], ["A&B"])

    def test_crossref_requires_matching_author_and_deduplicates(self):
        work = {"DOI": "10.1111/abc", "title": ["One"], "author": [
            {"given": "Jane", "family": "Smith"}, {"given": "Ana M.", "family": "Cruz"}
        ]}
        fetch = mock_json({"status": "ok", "message": {"items": [
            {**work, "author": [{"given": "Ana", "family": "Jones"}, {"given": "P", "family": "Cruz"}]},
            {**work, "DOI": "//wrong.example/abc"},
            work, {**work, "DOI": "10.1111/ABC"},
        ]}})
        rows = search_provider("crossref", "Ana Cruz", fetch)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["url"], "https://api.crossref.org/works/10.1111%2Fabc")
        self.assertIn("Ana M. Cruz", rows[0]["evidence"])

    def test_openpgp_directory_response(self):
        packet = base64.b64encode(b"\xc6\x02\x04\x00")
        fetch = Mock(return_value=b"-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n" + packet +
                     b"\n-----END PGP PUBLIC KEY BLOCK-----\n")
        row, = search_provider("openpgp", "test+alias@example.org", fetch)
        self.assertEqual(row["url"], "https://keys.openpgp.org/vks/v1/by-email/test%2Balias%40example.org")
        self.assertIn("exact email", row["evidence"])

    def test_error_status_is_distinct_from_empty_results(self):
        for provider, code in (("wikidata", 404), ("crossref", 404), ("openpgp", 429)):
            with self.subTest(provider=provider), self.assertRaises(HTTPError):
                search_provider(provider, "q", Mock(side_effect=HTTPError("url", code, "error", {}, None)))
        self.assertEqual(search_provider("openpgp", "q", Mock(side_effect=HTTPError("url", 404, "", {}, None))), [])

    def test_malformed_and_error_responses(self):
        for provider, reply in (("openpgp", b"<html>please sign in</html>"), ("wikidata", b"[]"),
                                ("wikidata", b'{"error":{},"search":[]}'), ("crossref", b"invalid"),
                                ("crossref", b'{"status":"ok","message":{}}')):
            with self.subTest(provider=provider, reply=reply), self.assertRaises(ValueError):
                search_provider(provider, "q", Mock(return_value=reply))

    def test_empty_results_and_empty_name_match(self):
        self.assertEqual(search_provider("wikidata", "x", mock_json({"search": []})), [])
        work = {"DOI": "10.1111/abc", "title": ["Work"], "author": [{"family": "Ally"}]}
        fetch = mock_json({"status": "ok", "message": {"items": [work]}})
        self.assertEqual(search_provider("crossref", "...", fetch), [])

    def test_unknown_provider_never_calls_fetch(self):
        fetch = Mock()
        with self.assertRaises(ValueError):
            search_provider("unknown", "name", fetch)
        fetch.assert_not_called()


if __name__ == "__main__":
    unittest.main()
