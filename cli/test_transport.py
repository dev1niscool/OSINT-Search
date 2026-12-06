import io
import ssl
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import transport


WIKI = "https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Ada"


class Reply(io.BytesIO):
    def __init__(self, data, status, headers):
        super().__init__(data)
        self.status = status
        self.headers = headers

    def getheader(self, name, default=None):
        return self.headers.get(name, default)


class TransportTests(unittest.TestCase):
    def setUp(self):
        patcher = patch("transport.http.client.HTTPSConnection")
        self.ctor = patcher.start()
        self.addCleanup(patcher.stop)
        self.conn = self.ctor.return_value
        self.fetch = transport.fetch_for("wikidata")

    def reply(self, data=b"ok", status=200, **headers):
        self.conn.getresponse.return_value = Reply(data, status, headers)

    def test_request_is_direct_validated_and_has_no_identity_headers(self):
        self.reply(**{"Content-Length": "2"})
        self.assertEqual(self.fetch(WIKI, "application/json"), b"ok")
        host, = self.ctor.call_args.args
        context = self.ctor.call_args.kwargs["context"]
        self.assertEqual(host, "www.wikidata.org")
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(context.check_hostname)
        self.assertIsNone(context.keylog_filename)
        method, path = self.conn.request.call_args.args
        self.assertEqual((method, path), ("GET", WIKI.split(".org", 1)[1]))
        self.assertEqual(set(self.conn.request.call_args.kwargs["headers"]),
                         {"Accept", "Accept-Encoding", "User-Agent"})
        self.conn.close.assert_called_once()

    def test_source_specific_routes(self):
        urls = {
            "wikidata": WIKI,
            "crossref": "https://api.crossref.org/works?query.author=Ada",
            "europepmc": "https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=Ada",
            "openpgp": "https://keys.openpgp.org/vks/v1/by-email/a%2Bb%40example.org",
        }
        for source, url in urls.items():
            with self.subTest(source=source):
                self.reply()
                self.assertEqual(transport.fetch_for(source)(url, "*/*"), b"ok")

    def test_reject_unapproved_urls_before_connecting(self):
        bad_urls = [
            WIKI.replace("https", "http"), WIKI.replace("www.", ""),
            WIKI.replace(".org/", ".org.example.org/"), WIKI + "#fragment",
            WIKI.replace("www.", "user@www."), WIKI.replace(".org/", ".org:443/"),
            WIKI.replace("/w/api.php", "/w/other"), WIKI.replace(".org/", ".org\\/"),
            WIKI.replace("/w/api.php", "/w/../w/api.php"), WIKI + "\r\n",
            "https://api.crossref.org/works",
        ]
        for url in bad_urls:
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.fetch(url, "*/*")
        self.ctor.assert_not_called()

    def test_europepmc_restricts_host_and_path(self):
        fetch = transport.fetch_for("europepmc")
        for url in [
            "https://www.ebi.ac.uk/europepmc/webservices/rest/searchExtra",
            "https://ebi.ac.uk/europepmc/webservices/rest/search",
        ]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                fetch(url, "application/json")
        self.ctor.assert_not_called()

    def test_proxy_only_used_by_explicit_request(self):
        with patch("transport.getproxies", return_value={"https": "http://proxy.example:8080"}) as env:
            self.reply()
            self.fetch(WIKI, "*/*")
            env.assert_not_called()
            self.conn.set_tunnel.assert_not_called()
            self.reply()
            transport.fetch_for("wikidata", env_proxy=True)(WIKI, "*/*")
            self.assertEqual(self.ctor.call_args.args, ("proxy.example", 8080))
            self.conn.set_tunnel.assert_called_once_with("www.wikidata.org", 443)
            self.assertTrue(self.ctor.call_args.kwargs["context"].check_hostname)

    def test_invalid_proxy_is_rejected_before_connecting(self):
        for value in ["", "https://proxy.example", "http://bob:secret@proxy",
                      "http://proxy/path", "http://proxy:99999", "http://proxy:0",
                      "http://proxy#", "http://[bad]"]:
            with self.subTest(value=value), patch("transport.getproxies", return_value={"https": value}):
                with self.assertRaises(ValueError) as caught:
                    transport.fetch_for("crossref", env_proxy=True)("https://api.crossref.org/works", "*/*")
                if value:
                    self.assertNotIn(value, str(caught.exception))
        self.ctor.assert_not_called()

    def test_directory_only_accepts_one_encoded_address(self):
        base = "https://keys.openpgp.org/vks/v1/by-email/"
        for suffix in ["", "someone", "../by-email/foo", "%2Fetc%40a", "a%40b?more",
                       "a%40b%0A", "a%40b%5Cfile", "a%G0b%40c"]:
            with self.subTest(suffix=suffix), self.assertRaises(ValueError):
                transport.fetch_for("openpgp")(base + suffix, "*/*")
        self.ctor.assert_not_called()

    def test_bad_source_or_header(self):
        with self.assertRaises(ValueError):
            transport.fetch_for("external")
        with self.assertRaises(ValueError):
            self.fetch(WIKI, "application/json\r\nX-Other: true")
        self.ctor.assert_not_called()

    def test_rate_limit_and_redirect_do_not_retry(self):
        for status in (302, 429):
            with self.subTest(status=status):
                self.reply(status=status, Location="https://example.org/redirect")
                with self.assertRaises(HTTPError) as raised:
                    self.fetch(WIKI, "*/*")
                self.assertEqual(raised.exception.code, status)
                self.assertNotIn("Ada", raised.exception.url)
                self.conn.request.assert_called_once()
                self.conn.reset_mock()

    def test_response_size_content_encoding_and_completeness(self):
        with patch("transport.BYTE_LIMIT", 8):
            for data, headers, problem in [
                (b"", {"Content-Length": "9"}, ValueError),
                (b"123456789", {}, ValueError),
                (b"", {"Content-Length": "bad"}, ValueError),
                (b"", {"Content-Encoding": "gzip"}, ValueError),
                (b"abc", {"Content-Length": "5"}, OSError),
            ]:
                with self.subTest(headers=headers), self.assertRaises(problem):
                    self.reply(data, **headers)
                    self.fetch(WIKI, "*/*")
            self.reply(b"12345678")
            self.assertEqual(self.fetch(WIKI, "*/*"), b"12345678")

    def test_caller_deadline_during_stalled_connection(self):
        release = threading.Event()
        self.conn.connect.side_effect = lambda: release.wait(2)
        try:
            with patch("transport.TIME_LIMIT", 0.05), self.assertRaises(TimeoutError):
                self.fetch(WIKI, "*/*")
        finally:
            release.set()
        self.conn.request.assert_not_called()


if __name__ == "__main__":
    unittest.main()
