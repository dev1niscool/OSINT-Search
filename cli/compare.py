"""Compare two saved Source Trace reports locally."""

import json
import os
import stat
from dataclasses import dataclass
from urllib.parse import urlsplit


MAX_BYTES = 2 * 1024 * 1024


@dataclass
class Snapshot:
    query: str
    kind: str
    observed_at: str
    statuses: dict
    records: dict


def _object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError("Duplicate JSON key.")
        value[key] = item
    return value


def _text(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected a nonempty text field.")
    return value


def _safe(value):
    # isprintable excludes ANSI controls, embedded line breaks and bidi overrides.
    return "".join(char if char.isprintable() else ascii(char)[1:-1] for char in value)


def _load(path, label):
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_BINARY", 0))
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise ValueError(f"The {label} snapshot must be a regular file.")
            if info.st_size > MAX_BYTES:
                raise ValueError(f"The {label} snapshot exceeds 2 MiB.")
            raw = stream.read(MAX_BYTES + 1)
    except OSError:
        raise ValueError(f"Could not open the {label} snapshot for reading.") from None
    if len(raw) > MAX_BYTES:
        raise ValueError(f"The {label} snapshot exceeds 2 MiB.")

    try:
        report = json.loads(raw.decode("utf-8"), object_pairs_hook=_object)
        return _parse(report)
    except (KeyError, TypeError, AttributeError, ValueError, RecursionError):
        raise ValueError(f"The {label} file is not a valid version 1 Source Trace snapshot.") from None


def _parse(report):
    if type(report["version"]) is not int or report["version"] != 1:
        raise ValueError("Unsupported version.")
    query = _text(report["query"])
    kind = report["kind"]
    if kind not in ("name", "email"):
        raise ValueError("Invalid query kind.")
    observed_at = _text(report["observed_at"])
    statuses = {}
    for source, metadata in report["sources"].items():
        status = metadata["status"]
        if status not in ("ok", "error"):
            raise ValueError("Invalid source status.")
        statuses[_text(source)] = status
    if not statuses or not isinstance(report["results"], list):
        raise ValueError("Invalid sources or results.")
    records = {}
    for result in report["results"]:
        url = _text(result["url"])
        parsed = urlsplit(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError("Invalid result URL.")
        title = _text(result["title"])
        if not isinstance(result["observations"], list) or not result["observations"]:
            raise ValueError("Missing observations.")
        for observation in result["observations"]:
            source = _text(observation["source"])
            if source not in statuses:
                raise ValueError("Unknown source.")
            _text(observation["evidence"])
            records[(source, url)] = title
    return Snapshot(query, kind, observed_at, statuses, records)


def compare_reports(oldpath, newpath):
    """Return a terminal-safe comparison, or raise ValueError for unsuitable inputs."""
    old = _load(oldpath, "earlier")
    new = _load(newpath, "later")
    if (old.kind, old.query) != (new.kind, new.query):
        raise ValueError("Snapshots must have the same query text and query type.")
    if old.statuses.keys() != new.statuses.keys():
        raise ValueError("Snapshots must have the same set of sources.")

    excluded = {source for source in old.statuses if "error" in (old.statuses[source], new.statuses[source])}
    lines = [
        f"Snapshot comparison for {_safe(old.kind)} query “{_safe(old.query)}”",
        f"{_safe(old.observed_at)} → {_safe(new.observed_at)}",
    ]
    for source in sorted(excluded):
        lines.append(f"Skipped {_safe(source)} (earlier {old.statuses[source]}, later {new.statuses[source]}).")
    if len(excluded) == len(old.statuses):
        lines.append("No source completed successfully in both snapshots.")
        return "\n".join(lines)

    before = {key for key in old.records if key[0] not in excluded}
    after = {key for key in new.records if key[0] not in excluded}
    for label, keys, records in (
        ("Newly returned", after - before, new.records),
        ("No longer returned", before - after, old.records),
    ):
        lines.append(f"{label} ({len(keys)})")
        for source, url in sorted(keys):
            lines.append(f"  [{_safe(source)}] {_safe(records[(source, url)])} · {_safe(url)}")
    lines.append(f"Returned in both snapshots ({len(before & after)} source/URL pairs)")
    if before - after:
        lines.append("A missing result only indicates absence from the later search. The public record may still exist.")
    return "\n".join(lines)
