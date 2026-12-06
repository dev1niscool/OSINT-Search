"""Search a bounded CSV of public records locally. Citation URLs are never visited."""

import csv
import io
import ipaddress
import os
import re
import stat
import unicodedata
from urllib.parse import unquote, urlsplit


MAX_BYTES = 4 * 1024 * 1024
MAX_ROWS = 10_000
MAX_RESULTS = 25
FIELD_LIMITS = {"name": 300, "email": 320, "title": 512, "url": 2048}
DNS_LABEL = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?")


def _control(text):
    return any(unicodedata.category(char) in {"Cc", "Cf", "Cs", "Zl", "Zp"} for char in text)


def _domain(host):
    try:
        hostname = host.rstrip(".").encode("idna").decode("ascii")
    except UnicodeError:
        return False
    return (bool(hostname) and len(hostname) <= 253 and
            all(DNS_LABEL.fullmatch(label) for label in hostname.split(".")))


def _citation(value):
    if (not value or "\\" in value or "\\" in unquote(value) or _control(unquote(value))
            or any(c.isspace() for c in value)):
        return False
    try:
        url = urlsplit(value)
        if url.scheme != "https" or not url.hostname or url.username is not None:
            return False
        if url.netloc.startswith("["):
            ipaddress.IPv6Address(url.hostname)
            if not re.fullmatch(r"\[[^\]]+\](?::[0-9]+)?", url.netloc):
                return False
        elif not _domain(url.hostname) or url.netloc.endswith(":"):
            return False
        return url.port is None or url.port > 0
    except ValueError:
        return False


def _key(kind, value):
    if kind == "name":
        return unicodedata.normalize("NFC", " ".join(value.casefold().split()))
    local, sep, domain = value.rpartition("@")
    if (not sep or not local or "@" in local or not domain.isascii()
            or any(c.isspace() for c in value) or not _domain(domain)):
        raise ValueError("Expected an email address with an ASCII domain")
    return local + "@" + domain.lower()


def _read_csv(path):
    def open_input(file_path, flags):
        return os.open(file_path, flags | getattr(os, "O_NONBLOCK", 0))

    with open(path, "rb", opener=open_input) as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode):
            raise ValueError("Expected a regular CSV file")
        if info.st_size > MAX_BYTES:
            raise ValueError("CSV exceeds 4 MiB")
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("CSV exceeds 4 MiB")
    try:
        return io.StringIO(raw.decode("utf-8-sig"), newline="")
    except UnicodeDecodeError as error:
        raise ValueError("Expected a UTF-8 CSV file") from error


def search_local(path, kind, query):
    """Return up to 25 distinct citation URLs, in file order."""
    if kind not in {"name", "email"}:
        raise ValueError("Expected name or email")
    query = query.strip()
    if not query or len(query) > FIELD_LIMITS[kind] or _control(query):
        raise ValueError("Invalid search term")
    wanted = _key(kind, query)
    results = []
    seen = set()

    with _read_csv(path) as stream:
        reader = csv.reader(stream, strict=True)
        try:
            header = next(reader, [])
            if len(header) != len(FIELD_LIMITS) or set(header) != set(FIELD_LIMITS):
                raise ValueError("CSV needs exactly the columns name, email, title and url")
            for row_number, fields in enumerate(reader, 1):
                if row_number > MAX_ROWS:
                    raise ValueError("CSV exceeds 10,000 rows")
                line = reader.line_num
                if len(fields) != len(header):
                    raise ValueError(f"CSV line {line} must contain four fields")
                row = dict(zip(header, fields))
                for label, value in row.items():
                    if len(value) > FIELD_LIMITS[label] or _control(value):
                        raise ValueError(f"Invalid {label} on CSV line {line}")
                    row[label] = value.strip()
                if not (row["name"] or row["email"]) or not row["title"]:
                    raise ValueError(f"CSV line {line} needs a name or email and a title")
                if not _citation(row["url"]):
                    raise ValueError(f"Expected an HTTPS citation on CSV line {line}")
                try:
                    email = _key("email", row["email"]) if row["email"] else ""
                except ValueError as error:
                    raise ValueError(f"Invalid email on CSV line {line}") from error
                value = email if kind == "email" else _key("name", row["name"])
                if value == wanted and row["url"] not in seen and len(results) < MAX_RESULTS:
                    seen.add(row["url"])
                    results.append({
                        "title": row["title"],
                        "url": row["url"],
                        "evidence": f'Local CSV line {line} matches the {kind} field “{row[kind]}”.',
                    })
        except csv.Error as error:
            raise ValueError(f"Malformed CSV near line {reader.line_num}") from error
    return results
