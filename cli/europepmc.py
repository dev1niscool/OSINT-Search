"""Look up published author affiliations using the Europe PMC metadata API."""

import json
import re
import unicodedata
from urllib.parse import urlencode


ENDPOINT = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
PAGE_SIZE = 5


def _address_pattern(query):
    local, sep, domain = query.rpartition("@")
    if (not sep or not local or "@" in local or not domain.isascii()
            or not domain or len(query) > 320 or any(c.isspace() or
            unicodedata.category(c).startswith("C") for c in query)):
        raise ValueError("Expected an email address with an ASCII domain")
    # A terminal full stop is ordinary citation punctuation. A following domain
    # label or local-part prefix would instead identify a different address.
    return re.compile(
        r"(?<![\w.!#$%&'*+/=?^`{|}~@-])"
        + re.escape(local) + "@" + "(?ai:" + re.escape(domain) + ")"
        + r"(?![\w@-]|\.[.\w-])"
    )


def _text(value):
    if not isinstance(value, str):
        return ""
    return " ".join("".join(
        " " if unicodedata.category(c).startswith("C") else c for c in value
    ).split())[:400]


def _items(record, container, key):
    group = record.get(container)
    items = group.get(key) if isinstance(group, dict) else None
    return [item for item in items if isinstance(item, dict)] if isinstance(items, list) else []


def search_email(query, fetch):
    """Return publications whose individual author metadata includes the address."""
    address = _address_pattern(query)
    phrase = query.replace("\\", "\\\\").replace('"', '\\"')
    params = urlencode({
        "query": f'AFF:"{phrase}"', "resultType": "core", "format": "json", "pageSize": PAGE_SIZE,
    })
    try:
        payload = json.loads(fetch(ENDPOINT + "?" + params, "application/json"))
    except (json.JSONDecodeError, UnicodeDecodeError, RecursionError) as error:
        raise ValueError("Europe PMC returned invalid JSON") from error
    results = payload.get("resultList") if isinstance(payload, dict) else None
    if not isinstance(results, dict) or not isinstance(results.get("result"), list):
        raise ValueError("Europe PMC returned an unexpected search response")
    hits = []
    seen = set()
    for work in results["result"][:PAGE_SIZE]:
        if not isinstance(work, dict):
            continue
        ident, source, title = work.get("id"), work.get("source"), _text(work.get("title"))
        if not (title and isinstance(ident, str) and isinstance(source, str)
                and re.fullmatch("[A-Z]{2,10}", source)
                and re.fullmatch("[A-Za-z0-9][A-Za-z0-9_-]{0,63}", ident)):
            continue
        url = f"https://europepmc.org/article/{source}/{ident}"
        if url in seen:
            continue
        for author in _items(work, "authorList", "author"):
            details = _items(author, "authorAffiliationDetailsList", "authorAffiliation")
            if not any(isinstance(row.get("affiliation"), str)
                       and address.search(row["affiliation"]) for row in details):
                continue
            name = _text(author.get("fullName"))
            named = name and all(c.isalpha() or unicodedata.category(c).startswith("M")
                                 or c in " .-'’" for c in name)
            who = f'“{name}”' if named else "a listed author"
            hits.append({
                "title": title,
                "url": url,
                "evidence": f"Europe PMC lists the exact email in the affiliation for {who}.",
            })
            seen.add(url)
            break
    return hits
