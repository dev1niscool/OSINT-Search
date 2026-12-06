import json
import unittest
from urllib.parse import parse_qs, urlsplit

from europepmc import search_email


class EuropePMCTests(unittest.TestCase):
    email = "M.Lane+pub@example.org"

    def article(self, affiliation):
        return {
            "source": "MED", "id": "12345678", "title": "Example publication",
            "authorList": {"author": [{
                "fullName": "Lane M", "authorAffiliationDetailsList": {
                    "authorAffiliation": [{"affiliation": affiliation}]},
            }]},
        }

    def search(self, articles, query=None):
        def fetch(url, accept):
            self.url = url
            self.assertEqual(accept, "application/json")
            return json.dumps({"resultList": {"result": articles}}).encode()
        return search_email(query or self.email, fetch)

    def test_linked_evidence_and_conservative_output(self):
        article = self.article("Health Lab, M.Lane+pub@EXAMPLE.ORG. Also other@example.org, +1 555 0100.")
        hit, = self.search([article, article])
        self.assertEqual(hit["url"], "https://europepmc.org/article/MED/12345678")
        self.assertEqual(hit["title"], "Example publication")
        self.assertIn("Lane M", hit["evidence"])
        self.assertNotIn("other@", str(hit))
        self.assertNotIn("555", str(hit))
        parts = urlsplit(self.url)
        self.assertEqual(parts.netloc, "www.ebi.ac.uk")
        self.assertEqual(parts.path, "/europepmc/webservices/rest/search")
        self.assertEqual(parse_qs(parts.query), {
            "query": [f'AFF:"{self.email}"'], "format": ["json"], "resultType": ["core"], "pageSize": ["5"],
        })

    def test_no_near_matches_or_article_level_contacts(self):
        for name in ("m.Lane+pub@example.org", ".M.Lane+pub@example.org",
                     "x+" + self.email, "ß" + self.email, self.email + ".uk",
                     self.email + "-other", self.email + "2", self.email + "@evil.org"):
            with self.subTest(name=name):
                article = self.article(name)
                article["affiliation"] = self.email
                self.assertEqual(self.search([article]), [])

    def test_rejects_invalid_citations_or_unstructured_records(self):
        self.assertEqual(self.search([None, {}, self.article(None),
                                      dict(self.article(self.email), id="../path"),
                                      dict(self.article(self.email), source="//host")]), [])

    def test_bad_source_response_reports_error(self):
        for payload in (b"no", b'[]', b'{"resultList":{}}', b'{"resultList":{"result":null}}'):
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                search_email(self.email, lambda url, accept: payload)

    def test_provider_expression_cannot_be_extended(self):
        self.search([], query='a"b\\c@example.org')
        self.assertEqual(parse_qs(urlsplit(self.url).query)["query"],
                         ['AFF:"a\\"b\\\\c@example.org"'])

    def test_response_without_usable_author_name(self):
        article = self.article(f"Lab ({self.email})")
        article["authorList"]["author"][0]["fullName"] = "notify@another.example"
        hit, = self.search([article])
        self.assertIn("a listed author", hit["evidence"])
        self.assertNotIn("notify", str(hit))


if __name__ == "__main__":
    unittest.main()
