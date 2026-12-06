"""Small adapters for the official Wikidata, Crossref and OpenPGP directory APIs."""

import base64
import binascii
import json
import re
import unicodedata
from urllib.error import HTTPError
from urllib.parse import quote, urlencode


from europepmc import search_email


RESULT_LIMIT = 8


def _display(value, limit=400):
    """Make remote labels single-line, including in plain text terminals."""
    if not isinstance(value, str):
        return ""
    clean = "".join(" " if unicodedata.category(ch).startswith("C") else ch for ch in value)
    return " ".join(clean.split())[:limit]


def _json_object(data):
    try:
        obj = json.loads(data)
    except (ValueError, RecursionError) as exc:
        raise ValueError("Source returned invalid JSON") from exc
    if not isinstance(obj, dict):
        raise ValueError("Source returned an unexpected JSON object")
    return obj


def _wikidata(query, fetch):
    params = urlencode({
        "action": "wbsearchentities", "format": "json", "type": "item",
        "language": "en", "uselang": "en", "limit": RESULT_LIMIT, "search": query,
    })
    obj = _json_object(fetch("https://www.wikidata.org/w/api.php?" + params, "application/json"))
    if "error" in obj or not isinstance(obj.get("search"), list):
        raise ValueError("Wikidata search response is unavailable")
    results = []
    for item in obj["search"][:RESULT_LIMIT]:
        if not isinstance(item, dict):
            continue
        ident = item.get("id")
        title = _display(item.get("label"))
        if not title or not isinstance(ident, str) or not re.fullmatch(r"Q[1-9][0-9]{0,19}", ident):
            continue
        match = item.get("match")
        matched = _display(match.get("text")) if isinstance(match, dict) else ""
        evidence = "Wikidata name-search candidate"
        if matched:
            evidence += f' for “{matched}”'
        description = _display(item.get("description"))
        if description:
            evidence += ". " + description
        results.append({"title": title, "url": "https://www.wikidata.org/wiki/" + ident, "evidence": evidence})
    return results


def _name_words(value):
    return re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value).casefold())


def _matching_author(author, wanted):
    if not isinstance(author, dict):
        return ""
    given = _display(author.get("given"))
    family = _display(author.get("family"))
    name = _display(author.get("name"))
    first_words, last_words = _name_words(given), _name_words(family)
    forms = [first_words + last_words, last_words + first_words, last_words]
    if first_words and last_words:
        forms.append(first_words[:1] + last_words)
    if wanted and wanted in forms:
        return " ".join(part for part in (given, family) if part)
    if wanted and wanted == _name_words(name):
        return name
    return ""


def _crossref(query, fetch):
    params = urlencode({"query.author": query, "rows": 20, "select": "DOI,title,author"})
    obj = _json_object(fetch("https://api.crossref.org/works?" + params, "application/json"))
    message = obj.get("message")
    if obj.get("status") != "ok" or not isinstance(message, dict) or not isinstance(message.get("items"), list):
        raise ValueError("Crossref work search response is unavailable")
    wanted = _name_words(query)
    results = []
    seen = set()
    for work in message["items"][:20]:
        if not isinstance(work, dict):
            continue
        doi, titles, authors = (work.get(key) for key in ("DOI", "title", "author"))
        if not isinstance(doi, str) or not re.fullmatch(r"10\.[0-9]{4,9}/\S{1,2000}", doi):
            continue
        if doi.casefold() in seen or not isinstance(titles, list) or not titles or not isinstance(authors, list):
            continue
        title = _display(titles[0])
        if not title:
            continue
        for author in authors:
            match = _matching_author(author, wanted)
            if match:
                seen.add(doi.casefold())
                results.append({
                    "title": title,
                    "url": "https://api.crossref.org/works/" + quote(doi, safe=""),
                    "evidence": f'Crossref lists “{match}” as an author of this work.',
                })
                break
        if len(results) == RESULT_LIMIT:
            break
    return results


def _has_public_key(data):
    # Check the armor and public-key packet tag. The directory supplies the
    # association; this adapter does not verify signatures or key ownership.
    lines = data.strip().splitlines()
    if (len(lines) < 4 or lines[0] != b"-----BEGIN PGP PUBLIC KEY BLOCK-----"
            or lines[-1] != b"-----END PGP PUBLIC KEY BLOCK-----"):
        return False
    try:
        start = lines.index(b"", 1) + 1
    except ValueError:
        return False
    payload = lines[start:-1]
    if payload and payload[-1].startswith(b"="):
        payload.pop()
    try:
        packet = base64.b64decode(b"".join(payload), validate=True)
    except binascii.Error:
        return False
    if len(packet) < 3 or not packet[0] & 0x80:
        return False
    tag = packet[0] & 0x3F if packet[0] & 0x40 else (packet[0] >> 2) & 0x0F
    return tag == 6


def _openpgp(query, fetch):
    url = "https://keys.openpgp.org/vks/v1/by-email/" + quote(query, safe="")
    try:
        data = fetch(url, "application/pgp-keys")
    except HTTPError as exc:
        if exc.code == 404:
            return []
        raise
    if not _has_public_key(data):
        raise ValueError("Directory returned an unexpected public key response")
    return [{
        "title": "Public key directory listing",
        "url": url,
        "evidence": "The directory returned a public key for the exact email address. "
                    "Identity and key ownership require separate verification.",
    }]


def search_provider(source, query, fetch):
    """Fetch candidate records for one explicit provider using the caller's transport."""
    adapters = {"wikidata": _wikidata, "crossref": _crossref, "openpgp": _openpgp,
                "europepmc": search_email}
    if source not in adapters:
        raise ValueError("Unknown search provider")
    return adapters[source](query, fetch)
