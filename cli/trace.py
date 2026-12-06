"""Search public records and retain the evidence for each match."""
import argparse
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import unicodedata
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError

from compare import compare_reports
from local_source import search_local
from providers import search_provider
from transport import fetch_for


SOURCES = {
    "wikidata": ("name", "www.wikidata.org", "public entity labels and aliases"),
    "crossref": ("name", "api.crossref.org", "author names in publication metadata"),
    "europepmc": ("email", "www.ebi.ac.uk", "published author affiliations containing the address"),
    "openpgp": ("email", "keys.openpgp.org", "addresses published in the public key directory"),
}


def printable(value):
    return "".join(c if c.isprintable() else " " for c in value)


def prepare_query(raw, kind):
    query = raw.strip()
    if not query or len(query) > 254 or any(not c.isprintable() for c in raw):
        raise ValueError("Enter 1–254 printable characters.")
    if kind == "auto":
        kind = "email" if "@" in query else "name"
    if kind == "email":
        # Support the common unquoted mailbox form. Preserve local-part case.
        local, separator, domain = query.rpartition("@")
        labels = domain.split(".")
        if (not separator or not re.fullmatch(r"[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}", local)
                or local.startswith(".") or local.endswith(".") or ".." in local
                or len(labels) < 2 or any(not re.fullmatch(
                    r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?", label
                ) for label in labels)):
            raise ValueError("Enter an email address such as avery@example.org.")
        query = local + "@" + domain.lower()
    else:
        if "@" in query:
            raise ValueError("Use email mode for an email address.")
        query = unicodedata.normalize("NFC", " ".join(query.split()))
    return kind, query


def error_text(exc, source):
    if isinstance(exc, HTTPError):
        if exc.code == 429:
            return "Provider rate limit reached. Try again later."
        return f"Provider returned HTTP {exc.code}."
    if source == "local":
        return printable(str(exc))[:300]
    if isinstance(exc, (OSError, URLError)):
        return "Connection failed. Check connectivity and provider availability."
    return "Provider response could not be used."


def collect(query, kind, sources, csv_path, env_proxy=False):
    report = {
        "version": 1, "kind": kind, "query": query,
        "observed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sources": {}, "results": [],
    }
    grouped = {}
    for source in sources:
        try:
            if source == "local":
                hits = search_local(csv_path, kind, query)
            else:
                hits = search_provider(source, query, fetch_for(source, env_proxy=env_proxy))
        except (OSError, ValueError) as exc:
            report["sources"][source] = {"status": "error", "message": error_text(exc, source)}
            continue
        report["sources"][source] = {"status": "ok", "matches": len(hits)}
        for hit in hits:
            url = hit["url"]
            item = grouped.setdefault(url, {"url": url, "title": hit["title"], "observations": []})
            obs = {"source": source, "evidence": hit["evidence"]}
            if obs not in item["observations"]:
                item["observations"].append(obs)
    report["results"] = list(grouped.values())
    return report


def render(report):
    print(f"{report['kind'].title()} search · {report['query']} · {report['observed_at']}")
    for source, state in report["sources"].items():
        msg = state.get("message") or f"{state['matches']} matching record(s) returned"
        print(f"  {source}  {msg}")
    for i, result in enumerate(report["results"], 1):
        print(f"\n{i}. {printable(result['title'])}\n   {printable(result['url'])}")
        for obs in result["observations"]:
            print(f"   [{obs['source']}] {printable(obs['evidence'])}")
    if report["results"]:
        print("\nA record match alone does not establish a person's identity.")


def save_new(path, payload):
    # Publish only a fully written snapshot. A competing save cannot replace it.
    fd, temp = tempfile.mkstemp(dir=path.parent, prefix=".source-trace-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            out.write(payload + "\n")
        os.link(temp, path)
    finally:
        os.unlink(temp)


def parser_for_cli():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    search = sub.add_parser("search", help="Find matching public records")
    search.add_argument("query", nargs="?", help="Name or email. Omit to enter at the prompt.")
    search.add_argument("--kind", choices=["auto", "name", "email"], default="auto")
    search.add_argument("--source", choices=list(SOURCES), action="append", default=[],
                        help="Send the query to this provider. Repeat to select another.")
    search.add_argument("--csv", type=Path, help="Search a local UTF-8 public-record CSV")
    search.add_argument("--plan", action="store_true", help="Show destinations without searching")
    search.add_argument("--env-proxy", action="store_true",
                        help="Route selected online searches through the configured HTTPS proxy")
    search.add_argument("--json", action="store_true", help="Print the report as JSON")
    search.add_argument("--save", type=Path, help="Save the report to a new JSON file")
    compare = sub.add_parser("compare", help="Compare two saved reports offline")
    compare.add_argument("before")
    compare.add_argument("after")
    sub.add_parser("sources", help="List sources and disclosures")
    return parser


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if not argv and sys.stdin.isatty():
        argv = ["search"]
    parser = parser_for_cli()
    args = parser.parse_args(argv)
    try:
        if args.command == "compare":
            print(compare_reports(args.before, args.after))
            return 0
        if args.command == "sources":
            for source, (kind, host, detail) in SOURCES.items():
                print(f"{source:9}  {kind:5}  {host:19}  {detail}")
            print("local      name/email  offline              your public-record CSV")
            return 0
        raw = args.query
        if raw is None:
            print("Name or email: ", end="", file=sys.stderr, flush=True)
            raw = input()
        kind, query = prepare_query(raw, args.kind)
        sources = list(dict.fromkeys(args.source))
        available = [s for s, (k, _, _) in SOURCES.items() if k == kind]
        if any(s not in available for s in sources):
            raise ValueError(f"Online sources for {kind} searches: {', '.join(available)}.")
        if args.csv:
            sources.insert(0, "local")
        preview = args.plan or (not sources and not sys.stdin.isatty())
        chosen = sources or available
        print(f"Query: {query}", file=sys.stderr)
        for source in chosen:
            message = (f"Read locally: {printable(str(args.csv))}" if source == "local" else
                       f"{source} receives the query at {SOURCES[source][1]}")
            print("  " + message, file=sys.stderr)
        if args.env_proxy and any(s != "local" for s in chosen):
            print("  Network route: configured HTTPS proxy", file=sys.stderr)
        if preview:
            if not args.plan:
                print("Select an online provider with --source or a local file with --csv.", file=sys.stderr)
            return 0 if args.plan else 2
        if not sources:
            print("Run this online search? [y/N] ", end="", file=sys.stderr, flush=True)
            if input().strip().lower() not in {"y", "yes"}:
                print("Search cancelled.", file=sys.stderr)
                return 0
        report = collect(query, kind, chosen, args.csv, args.env_proxy)
        payload = json.dumps(report, indent=2, ensure_ascii=False)
        if args.json:
            print(payload)
        else:
            render(report)
        if args.save:
            save_new(args.save, payload)
        return int(any(s["status"] == "error" for s in report["sources"].values()))
    except (OSError, ValueError, EOFError) as exc:
        print("Error: " + (printable(str(exc)) or "Input ended."), file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
