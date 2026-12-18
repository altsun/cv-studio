"""Offline, advisory-only OSV report for the exact committed npm lock."""
import datetime as dt
import email.utils
from io import BytesIO
import itertools
import json
from pathlib import Path
import re
import subprocess as sp
import sys
import tempfile
from urllib.parse import urlsplit
import zipfile
import zlib

IMAGE = "ghcr.io/google/osv-scanner:v2.8.0@sha256:50fc3820dc8119bb4475c8d2ae4a0c9483b66335595a9e0efa4dad230faa5b90"
DB_URL = "https://osv-vulnerabilities.storage.googleapis.com/npm/all.zip"
LOCK = "package-lock.json"
CLEAN, FINDINGS, UNKNOWN = "NO KNOWN FINDINGS", "FINDINGS", "NOT SCANNED"
NAME = r"(?:@[a-z0-9._-]+/)?[a-z0-9._-]+"
VERSION = r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?"


def distinct_object(pairs):
    result = {}
    for key, val in pairs:
        if key in result:
            raise ValueError("Duplicate JSON member")
        result[key] = val
    return result


def inventory(raw):
    """Only supported npm lock v3 registry entries; reject unknown input."""
    document = json.loads(raw, object_pairs_hook=distinct_object)
    if not isinstance(document, dict) or document.get("lockfileVersion") != 3:
        raise ValueError("Not npm lock v3")
    packages = document.get("packages")
    if not isinstance(packages, dict) or not isinstance(packages.get(""), dict):
        raise ValueError("Missing workspace root")
    expected = set()
    for path, record in packages.items():
        if not path:
            continue
        slots = path.split("node_modules/")
        if (slots[0] or not all(re.fullmatch(NAME + ("/" if i < len(slots) - 1 else ""), x)
                               for i, x in enumerate(slots[1:], 1)) or len(slots) < 2 or
                not isinstance(record, dict) or record.get("link")):
            raise ValueError("Unsupported npm dependency path or kind")
        name = record.get("name", slots[-1])
        version = record.get("version")
        resolved = record.get("resolved")
        if (not isinstance(name, str) or not re.fullmatch(NAME, name) or
                not isinstance(version, str) or not re.fullmatch(VERSION, version) or
                not isinstance(resolved, str)):
            raise ValueError("Unsupported npm package record")
        url = urlsplit(resolved)
        if (url.scheme, url.netloc) != ("https", "registry.npmjs.org") or url.query or url.fragment:
            raise ValueError("Unsupported package registry")
        expected.add((name, version))
    if not expected:
        raise ValueError("Empty npm package inventory")
    return expected


def classify(expected, status, payload, diagnostics=False):
    if not expected or diagnostics or status not in (0, 1) or not isinstance(payload, dict) or payload.get("errors"):
        return UNKNOWN, set()
    results = payload.get("results")
    if not isinstance(results, list) or len(results) != 1 or not isinstance(results[0], dict):
        return UNKNOWN, set()
    row = results[0]
    source = row.get("source")
    if not isinstance(source, dict) or source.get("path") not in (LOCK, "./" + LOCK, "/locks/" + LOCK):
        return UNKNOWN, set()
    packages = row.get("packages")
    if not isinstance(packages, list) or not packages:
        return UNKNOWN, set()
    seen, advisories = set(), set()
    for entry in packages:
        if not isinstance(entry, dict) or not isinstance(entry.get("package"), dict):
            return UNKNOWN, set()
        package = entry["package"]
        name, version = package.get("name"), package.get("version")
        if package.get("ecosystem") != "npm" or not isinstance(name, str) or not isinstance(version, str):
            return UNKNOWN, set()
        seen.add((name, version))
        results = entry.get("vulnerabilities", [])
        if not isinstance(results, list) or any(
            not isinstance(v, dict) or not isinstance(v.get("id"), str) or not v["id"].strip() for v in results
        ):
            return UNKNOWN, set()
        advisories.update(v["id"] for v in results)
    if seen != expected or status != int(bool(advisories)):
        return UNKNOWN, set()
    return (FINDINGS if advisories else CLEAN), advisories


def accepted_database(headers, path, now):
    dates = [row.split(":", 1)[1].strip() for row in headers.splitlines()
             if row.lower().startswith("last-modified:")]
    if len(dates) != 1:
        return False
    try:
        fetched = email.utils.parsedate_to_datetime(dates[0])
        if fetched.tzinfo is None or not dt.timedelta(0) <= now - fetched <= dt.timedelta(days=7):
            return False
        with zipfile.ZipFile(path) as archive:
            members = archive.infolist()
            return (0 < len(members) <= 250000 and
                    len({entry.filename for entry in members}) == len(members) and
                    0 < sum(entry.file_size for entry in members) <= 2 * 1024**3 and
                    any(not entry.is_dir() and entry.filename.endswith(".json") and entry.file_size
                        for entry in members) and archive.testzip() is None)
    except (TypeError, ValueError, OverflowError, OSError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error):
        return False


def run(args, **options):
    return sp.run(args, check=False, stdin=sp.DEVNULL, **options)


def scan_receipt(locks, db):
    image = run(["docker", "pull", "--platform=linux/amd64", IMAGE],
                capture_output=True, timeout=180)
    if image.returncode:
        return 2, None, True
    # Only copied lock and fresh DB are mounted. Do not stream scanner output.
    command = ["docker", "run", "--rm", "--platform=linux/amd64", "--network=none",
               "--cap-drop=ALL", "--read-only", "--security-opt=no-new-privileges",
               "--user=65534:65534", "--tmpfs", "/tmp:rw,nosuid,nodev",
               "--env", "HOME=/tmp", "--env", "OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY=/db",
               "--mount", f"type=bind,src={locks},dst=/locks,readonly",
               "--mount", f"type=bind,src={db},dst=/db,readonly", "--workdir", "/locks",
               IMAGE, "scan", "source", "--offline", "--all-packages", "--format=json",
               "--verbosity=warn", "--config", "/locks/osv-scanner.toml",
               "--lockfile", "/locks/package-lock.json"]
    with tempfile.TemporaryFile() as stdout, tempfile.TemporaryFile() as stderr:
        result = run(command, stdout=stdout, stderr=stderr, timeout=180)
        if stderr.tell() or not 0 < stdout.tell() <= 16 * 1024**2:
            return result.returncode, None, True
        stdout.seek(0)
        return result.returncode, json.load(stdout, object_pairs_hook=distinct_object), False


def directories(base, raw):
    locks, db = Path(base) / "locks", Path(base) / "db"
    ecosystem = db / "osv-scalibr" / "npm"
    locks.mkdir()
    ecosystem.mkdir(parents=True)
    (locks / LOCK).write_bytes(raw)
    (locks / "osv-scanner.toml").write_text("\n", encoding="utf-8")
    return locks, db, ecosystem / "all.zip"


def permit_mount_read(locks, db):
    for root in (locks, db):
        for entry in itertools.chain([root], root.rglob("*")):
            entry.chmod(0o555 if entry.is_dir() else 0o444)


def report():
    verdict, ids = UNKNOWN, set()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            meta = sp.check_output(["git", "ls-tree", "HEAD", "--", LOCK], stdin=sp.DEVNULL, timeout=10)
            if not meta.startswith(b"100644 blob ") or not meta.endswith(b"\tpackage-lock.json\n"):
                raise ValueError("Not an ordinary committed root lock")
            raw = sp.check_output(["git", "show", "HEAD:" + LOCK], stdin=sp.DEVNULL, timeout=10)
            if not 0 < len(raw) <= 16 * 1024**2:
                raise ValueError("Empty or oversized lock")
            expected = inventory(raw)
            locks, db, archive = directories(tmp, raw)
            headers = Path(tmp) / "headers"
            result = run(["curl", "--disable", "--silent", "--fail", "--proto", "=https", "--max-time",
                          "180", "--max-filesize", "536870912", "--dump-header", str(headers),
                          "--output", str(archive), "--write-out", "%{http_code}", DB_URL],
                         capture_output=True, timeout=190)
            if (result.returncode or result.stdout != b"200" or
                    not accepted_database(headers.read_text(), archive, dt.datetime.now(dt.timezone.utc))):
                raise ValueError("Fresh OSV npm archive unavailable")
            permit_mount_read(locks, db)
            verdict, ids = classify(expected, *scan_receipt(locks, db))
    except (ValueError, OSError, RecursionError, sp.SubprocessError):
        pass
    qualifier = f" ({len(ids)} distinct advisories)" if verdict == FINDINGS else ""
    print(f"{LOCK}: {verdict}{qualifier}")
    # Operational incompleteness is visible. Findings do not block a merge.
    return 2 if verdict == UNKNOWN else 0


# Fixed names and positive/negative expectations, independent of npm parser/OSV output.
FIXTURE = {
    "name": "synthetic-cv-lock", "lockfileVersion": 3,
    "packages": {
        "": {"name": "synthetic-cv-lock", "dependencies": {"@cv-fixture/item": "1.2.3"},
             "optionalDependencies": {"optional-fixture": "4.0.0"}},
        "node_modules/@cv-fixture/item": {"version": "1.2.3",
                                         "resolved": "https://registry.npmjs.org/@cv-fixture/item/-/item-1.2.3.tgz"},
        "node_modules/optional-fixture": {"version": "4.0.0", "optional": True, "os": ["darwin"],
                                          "resolved": "https://registry.npmjs.org/optional-fixture/-/optional-fixture-4.0.0.tgz"},
    },
}
KNOWN = {("@cv-fixture/item", "1.2.3"), ("optional-fixture", "4.0.0")}
ADVISORY = "GHSA-hh3w-4fxx-97hv"


def policy_check(raw_lock):
    assert inventory(json.dumps(FIXTURE)) == KNOWN
    assert inventory(raw_lock)
    try:
        inventory('{"lockfileVersion":3,"packages":{"":{},"":{}}}')
    except ValueError:
        pass
    else:
        raise AssertionError("Duplicate lock entry not rejected")
    count = 0
    for status, exact, source, diagnostic, finding, error in itertools.product(
            (0, 1, 2, 124), ("both", "first", "none"), (LOCK, "other"),
            (False, True), (False, True), (False, True)):
        entries = [{"package": {"name": n, "version": v, "ecosystem": "npm"}}
                   for n, v in sorted(KNOWN)]
        if finding:
            entries[0]["vulnerabilities"] = [{"id": ADVISORY}]
        entries = entries[:{"both": 2, "first": 1, "none": 0}[exact]]
        payload = {"results": [{"source": {"path": source}, "packages": entries}]}
        if error:
            payload["errors"] = ["synthetic partial scan"]
        oracle = {
            (0, "both", LOCK, False, False, False): CLEAN,
            (1, "both", LOCK, False, True, False): FINDINGS,
        }
        case = status, exact, source, diagnostic, finding, error
        assert classify(KNOWN, status, payload, diagnostic)[0] == oracle.get(case, UNKNOWN), case
        count += 1

    now = dt.datetime(2026, 12, 18, tzinfo=dt.timezone.utc)
    stamp = lambda days: "Last-Modified: " + email.utils.format_datetime(
        now - dt.timedelta(days=days), usegmt=True)
    archive_data = BytesIO()
    with zipfile.ZipFile(archive_data, "w") as zip_file:
        zip_file.writestr("fixture.json", "{12345}")
    data = archive_data.getvalue()
    assert accepted_database(stamp(0), BytesIO(data), now)
    for headers in (stamp(8), stamp(-1), stamp(0) + "\n" + stamp(0), "Last-Modified: invalid", ""):
        assert not accepted_database(headers, BytesIO(data), now)
    assert not accepted_database(stamp(0), BytesIO(data.replace(b"{12345}", b"{54321}")), now)
    assert not accepted_database(stamp(0), BytesIO(), now)
    print(f"{count} bounded receipt states, both outcome witnesses, duplicate/partial and archive controls passed.")


def scanner_check():
    with tempfile.TemporaryDirectory() as folder:
        locks, db, archive = directories(folder, json.dumps(FIXTURE).encode())
        with zipfile.ZipFile(archive, "w") as zip_file:
            zip_file.writestr(ADVISORY + ".json", json.dumps({
                "schema_version": "1.7.0", "id": ADVISORY,
                "modified": "2025-01-01T00:00:00Z", "published": "2025-01-01T00:00:00Z",
                "summary": "Synthetic coverage fixture only",
                "affected": [{"package": {"ecosystem": "npm", "name": "@cv-fixture/item"},
                              "versions": ["1.2.3"]}],
            }))
        permit_mount_read(locks, db)
        receipt = scan_receipt(locks, db)
        assert classify(KNOWN, *receipt) == (FINDINGS, {ADVISORY}), "Actual offline scanner did not prove coverage"
        assert classify({("@cv-fixture/item", "1.2.3")}, *receipt) == (UNKNOWN, set()), (
            "Synthetic missing-package negative control was accepted")
    print("Pinned offline OSV scanner: known advisory and optional package coverage witnessed; wrong coverage rejected.")


if __name__ == "__main__":
    command = sys.argv[1:]
    if command == ["report"]:
        raise SystemExit(report())
    if command == ["check"]:
        policy_check(Path(LOCK).read_bytes())
    elif command == ["scanner-check"]:
        scanner_check()
    else:
        raise SystemExit("Usage: report.py {report|check|scanner-check}")
