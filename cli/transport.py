"""Small, fixed-destination HTTPS client for Source Trace."""
import http.client
import queue
import re
import ssl
import threading
import time
from urllib.error import HTTPError
from urllib.parse import unquote, urlsplit
from urllib.request import getproxies


_ENDPOINTS = {
    "wikidata": ("www.wikidata.org", "/w/api.php"),
    "crossref": ("api.crossref.org", "/works"),
    "europepmc": ("www.ebi.ac.uk", "/europepmc/webservices/rest/search"),
    "openpgp": ("keys.openpgp.org", "/vks/v1/by-email/"),
}
TIME_LIMIT = 12.0
BYTE_LIMIT = 1024 * 1024


def _request_target(source, url):
    if not isinstance(url, str) or len(url) > 8192 or not re.fullmatch(r"[!-~]+", url):
        raise ValueError("Invalid source URL.")
    parts = urlsplit(url)
    host, path = _ENDPOINTS[source]
    if parts.scheme != "https" or parts.netloc != host or "#" in url or "\\" in url:
        raise ValueError("Unapproved source destination.")
    if source == "openpgp":
        prefix, matched, address = parts.path.partition(path)
        if prefix or not matched or not address or "?" in url or "/" in address:
            raise ValueError("Invalid directory lookup path.")
        decoded = unquote(address, errors="strict")
        if (decoded.count("@") != 1 or re.search(r"[/\\\x00-\x20\x7f]", decoded)
                or re.search(r"%(?![0-9a-fA-F]{2})", address)):
            raise ValueError("Invalid directory lookup address.")
    elif parts.path != path:
        raise ValueError("Unapproved source endpoint.")
    return host, parts.path + ("?" + parts.query if parts.query else "")


def _remaining(deadline):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError("Source request timed out.")
    return remaining


def _proxy_address():
    value = getproxies().get("https", "")
    if not re.fullmatch(r"http://(?:[A-Za-z0-9.-]+|\[[a-fA-F0-9:]+\])(?::[0-9]{1,5})?", value):
        raise ValueError("Set HTTPS_PROXY to an HTTP proxy origin without credentials.")
    try:
        parsed = urlsplit(value)
        port = parsed.port
        if port == 0:
            raise ValueError
    except ValueError:
        raise ValueError("Invalid HTTPS_PROXY address or port.") from None
    return parsed.hostname, port or 80


def _download(host, target, accept, deadline, env_proxy):
    # An explicit client context verifies certificates and ignores SSLKEYLOGFILE.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.load_default_certs()
    route = _proxy_address() if env_proxy else (host,)
    conn = http.client.HTTPSConnection(*route, timeout=_remaining(deadline), context=context)
    try:
        if env_proxy:
            # http.client validates the TLS peer using the tunnel destination.
            conn.set_tunnel(host, 443)
        try:
            conn.connect()
        except OSError:
            if env_proxy:
                raise OSError("Unable to establish a verified HTTPS tunnel.") from None
            raise
        conn.sock.settimeout(_remaining(deadline))
        conn.request("GET", target, headers={
            "Accept": accept,
            "Accept-Encoding": "identity",
            "User-Agent": "SourceTrace/1.0 (public-record lookup)",
        })
        with conn.getresponse() as response:
            if response.status != 200:
                # Keep the original query and arbitrary remote reason text out of errors.
                raise HTTPError("https://" + host, response.status,
                                "Source returned HTTP " + str(response.status), {}, None)
            if response.getheader("Content-Encoding", "identity").lower() != "identity":
                raise ValueError("Unexpected compressed source response.")
            length = response.getheader("Content-Length")
            if length is not None:
                if not length.isascii() or not length.isdigit() or len(length) > 10:
                    raise ValueError("Invalid source response length.")
                length = int(length)
                if length > BYTE_LIMIT:
                    raise ValueError("Source response exceeded the size limit.")
            data = bytearray()
            while len(data) <= BYTE_LIMIT:
                _remaining(deadline)
                chunk = response.read1(min(65536, BYTE_LIMIT + 1 - len(data)))
                if not chunk:
                    if length is not None and len(data) != length:
                        raise OSError("Incomplete source response.")
                    return bytes(data)
                data.extend(chunk)
            raise ValueError("Source response exceeded the size limit.")
    except http.client.HTTPException as error:
        raise OSError("Invalid HTTPS response from source.") from error
    finally:
        conn.close()


def fetch_for(source, *, env_proxy=False):
    """Return a single-request reader restricted to the named public API."""
    if source not in _ENDPOINTS:
        raise ValueError("Unknown source.")

    def fetch(url, accept):
        host, target = _request_target(source, url)
        if not isinstance(accept, str) or not re.fullmatch(r"[ -~]{1,200}", accept):
            raise ValueError("Invalid Accept header.")
        deadline = time.monotonic() + TIME_LIMIT
        result = queue.Queue(maxsize=1)

        # A socket timeout alone leaves DNS and trickling response headers unbounded.
        def run():
            try:
                result.put((True, _download(host, target, accept, deadline, env_proxy)))
            except Exception as error:
                result.put((False, error))

        threading.Thread(target=run, daemon=True).start()
        try:
            success, value = result.get(timeout=_remaining(deadline))
        except queue.Empty:
            raise TimeoutError("Source request timed out.") from None
        if success:
            return value
        raise value

    return fetch
