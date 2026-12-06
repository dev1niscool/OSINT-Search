#!/usr/bin/env python3
"""Rebuild the offline public incident-metadata snapshot, using only fixed catalogs."""
import argparse
import datetime
import json
from pathlib import Path
import re
import tempfile
import unicodedata
import urllib.parse
import urllib.request

WA = "https://data.wa.gov/resource/sb4j-ca4h.json?" + urllib.parse.urlencode({
    "$select": "name,id,datesubmitted,datestart,databreachcause,washingtoniansaffected",
    "$order": "id", "$limit": 20001,
})
HIBP = "https://haveibeenpwned.com/api/v3/"
ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 16 * 1024 * 1024


class FixedOrigin(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError("Unexpected redirect from a catalog")


def load(url):
    request = urllib.request.Request(url, headers={"Accept": "application/json",
        "User-Agent": "SourceTrace/1.3 (public incident metadata index)"})
    with urllib.request.build_opener(FixedOrigin()).open(request, timeout=30) as response:
        raw = response.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Catalog exceeded the size bound")
    return json.loads(raw)


def plain(value, size):
    if not isinstance(value, str) or not value.strip() or len(value) > size:
        raise ValueError("Malformed public label")
    if any(unicodedata.category(c)[0] == "C" or c in "<>" for c in value):
        raise ValueError("Unexpected markup or control character in public label")
    if re.search(r"https?://|\S+@\S+\.\S+", value, re.I):
        raise ValueError("Unexpected URL or mailbox in a public label")
    return " ".join(value.split())


def date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d\d-\d\d(?:T[0-2]\d:[0-5]\d:[0-5]\d(?:\.\d{1,6})?Z?)?",value):
        raise ValueError("Malformed date in catalog")
    return datetime.date.fromisoformat(value[:10]).isoformat()


def count(value):
    if isinstance(value, bool) or not re.fullmatch(r"\d{1,15}", str(value)):
        raise ValueError("Malformed published count")
    return int(value)


def domain(value):
    if not isinstance(value, str) or len(value) > 253 or not value.isascii():
        return None
    labels = value.lower().split(".")
    if len(labels) > 1 and re.fullmatch(r"[a-z][a-z0-9-]*", labels[-1]) and all(
        re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label) for label in labels):
        return ".".join(labels)
    return None


def compile_snapshot(wa, hibp, categories, as_of):
    for rows in (wa, hibp):
        if not isinstance(rows, list) or not 1 <= len(rows) <= 20000:
            raise ValueError("Missing or oversized catalog; inspect before replacing the index")
    if not isinstance(categories, list) or not 1 <= len(categories) <= 512 or not all(
        isinstance(c, str) and re.fullmatch(r"[a-zA-Z][a-zA-Z ()'-]{0,79}", c) for c in categories):
        raise ValueError("Unexpected HIBP data-class vocabulary")
    approved_classes = set(categories)
    government, operator = [], []
    for row in wa:
        ident = str(row["id"])
        if not re.fullmatch(r"[1-9]\d{0,13}",ident):
            raise ValueError("Unexpected Washington record ID")
        filed = date(row["datesubmitted"])
        start = date(row["datestart"]) if row.get("datestart") else None
        if start and start > filed:
            start = None  # The source dates conflict; retain only the filing date.
        record = {"id":ident, "organization":plain(row["name"],200), "filed":filed}
        if start:
            record["started"] = start
        if row.get("databreachcause") in ("Cyberattack", "Unauthorized Access", "Theft or Mistake"):
            record["cause"] = row["databreachcause"]
        if row.get("washingtoniansaffected") is not None:
            record["affected"] = count(row["washingtoniansaffected"])
        government.append(record)
    for row in hibp:
        host = domain(row.get("Domain"))
        if (not host or row.get("IsVerified") is not True or "Attribution" not in row
                or row["Attribution"] not in (None, "")):
            continue
        if any(row.get(k) is not False for k in ("IsRetired","IsFabricated","IsSpamList","IsMalware","IsStealerLog")):
            continue
        ident = row["Name"]
        if not isinstance(ident,str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]{0,99}", ident):
            raise ValueError("Unexpected HIBP record ID")
        classes = row["DataClasses"]
        if not isinstance(classes,list) or len(classes)>100 or any(c not in approved_classes for c in classes):
            raise ValueError("Unrecognized HIBP data class")
        operator.append({"id":ident, "title":plain(row["Title"],150), "domain":host,
            "incident":date(row["BreachDate"]), "indexed":date(row["AddedDate"]),
            "accounts":count(row["PwnCount"]), "classes":sorted(set(classes))})
    for group in (government, operator):
        if not group or len({r["id"] for r in group}) != len(group):
            raise ValueError("Missing records or duplicated catalog ID")
    government.sort(key=lambda r:(r["filed"],r["id"]), reverse=True)
    operator.sort(key=lambda r:(r["incident"],r["id"]), reverse=True)
    return {"asOf":date(as_of), "washington":government, "hibp":operator}


def write_snapshot(snapshot, path):
    # A validation failure or interrupted write leaves the previous snapshot intact.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False, encoding="utf-8") as output:
        temp = Path(output.name)
        try:
            output.write("// Generated by scripts/refresh-notice-index.py. See docs/source-review/incident-index.md.\n")
            output.write('globalThis.NoticeSnapshot = {\n  "asOf": ' + json.dumps(snapshot["asOf"]))
            for key in ("washington","hibp"):
                output.write(',\n  "' + key + '": [\n')
                output.write(",\n".join("    " + json.dumps(r,ensure_ascii=True,separators=(",",":")) for r in snapshot[key]))
                output.write("\n  ]")
            output.write("\n};\n")
            output.flush()
            output.close()
            temp.replace(path)
        finally:
            temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-dir", type=Path, help="Read wa.json, hibp.json, classes.json from a local source snapshot")
    parser.add_argument("--as-of", default=datetime.datetime.now(datetime.timezone.utc).date().isoformat(), help="UTC acquisition date")
    args = parser.parse_args()
    if args.from_dir:
        def raw(name):
            p = args.from_dir / name
            if p.stat().st_size > MAX_BYTES:
                raise ValueError("Local catalog exceeded the size bound")
            return json.loads(p.read_bytes())
        wa, hibp, classes = (raw(n) for n in ("wa.json", "hibp.json", "classes.json"))
    else:
        wa, hibp, classes = load(WA), load(HIBP + "breaches"), load(HIBP + "dataclasses")
    snapshot = compile_snapshot(wa, hibp, classes, args.as_of)
    write_snapshot(snapshot, ROOT / "web/notice-data.js")
    print(f'{len(snapshot["washington"])} Washington filings and {len(snapshot["hibp"])} HIBP listings as of {snapshot["asOf"]}.')


if __name__ == "__main__":
    main()
