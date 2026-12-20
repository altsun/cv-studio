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
NO_MATCH = "SCANNER RETURNED NO MATCHES (DATABASE DECODING NOT FULLY VERIFIED)"
FINDINGS, UNKNOWN = "FINDINGS", "NOT SCANNED"
NAME = r"(?:@[a-z0-9._-]+/)?[a-z0-9._-]+"
# Known inverted SEMVER intervals in the official OSV npm snapshot. Treat only
# these exact source intervals as out-of-scope metadata when no such package
# is locked. Do not reconstruct, erase, or rewrite the data passed to OSV.
KNOWN_INVERTED_NPM_INTERVALS = frozenset({
    ("GHSA-4627-w373-375v", "grunt-radical",
     (("introduced", "0.0.14"), ("fixed", "0.0.13"))),
    ("GHSA-82jv-9wjw-pqh6", "derby",
     (("introduced", "4.0.0-beta1"), ("fixed", "4.0.0-beta.11"))),
})
VERSION = r"(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?"


def distinct_object(pairs):
    result = {}
    for key, val in pairs:
        if key in result:
            raise ValueError("Duplicate JSON member")
        result[key] = val
    return result


def package_at_path(path):
    """Parse node_modules directories, not substrings within package names."""
    parts = path.split("/")
    index = 0
    while index < len(parts):
        if parts[index] != "node_modules" or index + 1 >= len(parts):
            raise ValueError("Unsupported npm dependency path")
        start = index + 1
        index = start + (2 if parts[start].startswith("@") else 1)
        name = "/".join(parts[start:index])
        if not re.fullmatch(NAME, name):
            raise ValueError("Unsupported npm package path")
    return name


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
        slot = package_at_path(path)
        if not isinstance(record, dict) or record.get("link"):
            raise ValueError("Unsupported npm dependency kind")
        name = record.get("name", slot)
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
    return (FINDINGS if advisories else NO_MATCH), advisories


def osv_timestamp(value):
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
        r"(?:\.[0-9]{1,9})?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])", value,
    ):
        return False
    try:
        dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def semver_key(value):
    match = re.fullmatch(
        r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)"
        r"(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?"
        r"(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?",
        value,
    )
    if not match:
        raise ValueError("Invalid SEMVER endpoint")
    major, minor, patch, pre = match.groups()
    identifiers = pre.split(".") if pre else []
    if any(x.isdigit() and len(x) > 1 and x[0] == "0" for x in identifiers):
        raise ValueError("Invalid SEMVER prerelease")
    numeric_key = lambda x: (len(x), x)  # ASCII numerals; avoids converting unbounded numbers.
    return (1, *(numeric_key(x) for x in (major, minor, patch)), pre is None, tuple(
        (0, numeric_key(x)) if x.isdigit() else (1, x) for x in identifiers
    ))


def validate_semver_events(events, *, known_out_of_scope=False):
    starts, ends = [], []
    marks = set()
    for point in events:
        mark, value = next(iter(point.items()))
        marks.add(mark)
        if mark == "limit" and value == "*":
            continue
        key = (0,) if mark == "introduced" and value == "0" else semver_key(value)
        if mark == "introduced":
            starts.append(key)
        elif mark in ("fixed", "last_affected"):
            ends.append((mark, key))
    # OSV recommends sorted input but accepts unsorted events; limits are evaluated separately.
    if not starts or {"fixed", "last_affected"} <= marks:
        raise ValueError("Incomplete or inconsistent SEMVER range")
    first = min(starts)
    if any(end < first or (mark == "fixed" and end == first) for mark, end in ends):
        if known_out_of_scope:
            return False
        raise ValueError("SEMVER range ends before it begins")
    return True


def optional_fields(record, strings=(), string_lists=(), objects=()):
    for names, kind in ((strings, str), (string_lists, list), (objects, dict)):
        for name in names:
            if name in record and (not isinstance(record[name], kind) or
                    (kind is list and any(not isinstance(element, str) for element in record[name]))):
                raise ValueError("Malformed known advisory field")


def advisory_record(record, locked_names=None, out_of_scope=None):
    """Validate supported advisory fields, return whether active npm data exists."""
    if (not isinstance(record, dict) or not isinstance(record.get("id"), str) or
            not record["id"].strip() or not osv_timestamp(record.get("modified")) or
            ("withdrawn" in record and not osv_timestamp(record["withdrawn"]))):
        raise ValueError("Malformed advisory identity")
    # Bounded structural checks, not equivalence to the scanner's protobuf decoder.
    optional_fields(record, strings=("schema_version", "schemaVersion", "summary", "details"),
                    string_lists=("aliases", "upstream", "related"),
                    objects=("database_specific", "databaseSpecific"))
    if "published" in record and not osv_timestamp(record["published"]):
        raise ValueError("Malformed publication timestamp")
    affected = record.get("affected", [])
    if not isinstance(affected, list):
        raise ValueError("Malformed affected inventory")
    active_npm = False
    for entry in affected:
        if not isinstance(entry, dict):
            raise ValueError("Malformed affected package")
        optional_fields(entry, objects=("ecosystem_specific", "ecosystemSpecific",
                                        "database_specific", "databaseSpecific"))
        package = entry.get("package")
        if package is None:
            continue  # OSV can describe a repository without a package identity.
        if (not isinstance(package, dict) or not isinstance(package.get("ecosystem"), str)
                or not isinstance(package.get("name"), str) or not package["name"].strip()):
            raise ValueError("Malformed advisory package identity")
        optional_fields(package, strings=("purl",))
        if package["ecosystem"] != "npm":
            continue
        versions, ranges = entry.get("versions", []), entry.get("ranges", [])
        if (not isinstance(versions, list) or
                any(not isinstance(version, str) or not version for version in versions) or
                not isinstance(ranges, list)):
            raise ValueError("Malformed npm versions or ranges")
        usable = bool(versions)
        for span in ranges:
            if (not isinstance(span, dict) or span.get("type") not in ("SEMVER", "ECOSYSTEM", "GIT")
                    or not isinstance(span.get("events"), list) or not span["events"]):
                raise ValueError("Malformed npm range")
            optional_fields(span, strings=("repo",), objects=("database_specific", "databaseSpecific"))
            for point in span["events"]:
                if (not isinstance(point, dict) or len(point) != 1 or
                        next(iter(point)) not in ("introduced", "fixed", "last_affected", "limit") or
                        not isinstance(next(iter(point.values())), str) or not next(iter(point.values()))):
                    raise ValueError("Malformed npm range event")
            if span["type"] == "SEMVER":
                fingerprint = (record["id"], package["name"],
                               tuple(next(iter(point.items())) for point in span["events"]))
                known_out_of_scope = (
                    locked_names is not None and package["name"] not in locked_names
                    and fingerprint in KNOWN_INVERTED_NPM_INTERVALS
                )
                if not validate_semver_events(span["events"], known_out_of_scope=known_out_of_scope):
                    if out_of_scope is not None:
                        out_of_scope.add(fingerprint)
                    continue
            usable = True
        active_npm |= "withdrawn" not in record and usable
    return active_npm


def accepted_database(headers, path, now, locked_names=None, out_of_scope=None):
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
            if (not 0 < len(members) <= 250000 or
                    len({entry.filename for entry in members}) != len(members) or
                    any(entry.file_size > 16 * 1024**2 for entry in members) or
                    not 0 < sum(entry.file_size for entry in members) <= 2 * 1024**3):
                return False
            found, identities = False, set()
            for entry in members:
                if entry.is_dir():
                    continue
                raw = archive.read(entry)  # Read to EOF: validates CRC even for non-JSON members.
                if not entry.filename.endswith(".json"):
                    continue
                record = json.loads(raw, object_pairs_hook=distinct_object)
                found |= advisory_record(record, locked_names, out_of_scope)
                key = record["id"]
                if key in identities:
                    return False
                identities.add(key)
            return found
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
    out_of_scope = set()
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
            locked_names = frozenset(name for name, _ in expected)
            if (result.returncode or result.stdout != b"200" or
                    not accepted_database(headers.read_text(), archive, dt.datetime.now(dt.timezone.utc),
                                          locked_names, out_of_scope)):
                raise ValueError("Fresh OSV npm archive unavailable")
            permit_mount_read(locks, db)
            verdict, ids = classify(expected, *scan_receipt(locks, db))
    except (ValueError, OSError, RecursionError, sp.SubprocessError):
        pass
    qualifier = f" ({len(ids)} distinct advisories)" if verdict == FINDINGS else ""
    print(f"{LOCK}: {verdict}{qualifier}")
    if verdict != UNKNOWN and out_of_scope:
        print(f"Known inverted upstream intervals outside this lock: {len(out_of_scope)} "
              "(archive unchanged; matching those package names fails closed)")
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
    # Literal lock witnesses: the package can contain the delimiter text.
    dependency = {"version": "1.2.3", "resolved": "https://registry.npmjs.org/item/-/item-1.2.3.tgz"}
    for path, name in (
        ("node_modules/my-node_modules/node_modules/child", "child"),
        ("node_modules/@cv-fixture/my-node_modules/node_modules/@child/node_modules-tools",
         "@child/node_modules-tools"),
    ):
        lock = {"lockfileVersion": 3, "packages": {"": {}, path: dependency}}
        assert inventory(json.dumps(lock)) == {(name, "1.2.3")}
    for path in ("not_node_modules/child", "node_modules//child", "node_modules/@scope",
                 "node_modules/parent/child", "node_modules/parent/node_modules/"):
        lock = {"lockfileVersion": 3, "packages": {"": {}, path: dependency}}
        try:
            inventory(json.dumps(lock))
        except ValueError:
            pass
        else:
            raise AssertionError(f"Invalid npm installation path accepted: {path}")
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
            (0, "both", LOCK, False, False, False): NO_MATCH,
            (1, "both", LOCK, False, True, False): FINDINGS,
        }
        case = status, exact, source, diagnostic, finding, error
        assert classify(KNOWN, status, payload, diagnostic)[0] == oracle.get(case, UNKNOWN), case
        count += 1

    now = dt.datetime(2026, 12, 18, tzinfo=dt.timezone.utc)
    stamp = lambda days: "Last-Modified: " + email.utils.format_datetime(
        now - dt.timedelta(days=days), usegmt=True)
    def zip_entry(value):
        archive_data = BytesIO()
        with zipfile.ZipFile(archive_data, "w") as zip_file:
            zip_file.writestr("fixture.json", value)
        return archive_data.getvalue()

    advisory = {"id": "SYNTHETIC-TEST-01", "modified": "2025-01-01T00:00:00Z",
                "affected": [{"package": {"ecosystem": "npm", "name": "synthetic-only"},
                              "versions": ["1.0.0"]}]}
    data = zip_entry(json.dumps(advisory))
    assert accepted_database(stamp(0), BytesIO(data), now)
    for headers in (stamp(8), stamp(-1), stamp(0) + "\n" + stamp(0), "Last-Modified: invalid", ""):
        assert not accepted_database(headers, BytesIO(data), now)
    assert not accepted_database(stamp(0), BytesIO(data.replace(b"1.0.0", b"2.0.0")), now)
    assert not accepted_database(stamp(0), BytesIO(), now)
    for bad in ("{not valid JSON", "{}", json.dumps({**advisory, "affected": []}),
                json.dumps({**advisory, "withdrawn": "2025-01-02T00:00:00Z"}),
                json.dumps({**advisory, "affected": [{
                    "package": {"ecosystem": "npm", "name": "synthetic-only"},
                    "ranges": [{"type": "SEMVER", "events": [{"unknown": "1.0.0"}]}],
                }]})):
        invalid_archive = zip_entry(bad)
        with zipfile.ZipFile(BytesIO(invalid_archive)) as verified_crc:
            assert verified_crc.testzip() is None
        assert not accepted_database(stamp(0), BytesIO(invalid_archive), now)
    # Independent table from OSV §§ ranges/events; sorting input is recommended, not required.
    good_events = (
        [{"introduced": "0"}, {"fixed": "1.0.0"}],
        [{"fixed": "1.0.0+build"}, {"introduced": "1.0.0-rc.1"}],
        [{"introduced": "1.0.0-rc.2"}, {"fixed": "1.0.0-rc.10"}, {"limit": "*"}],
        [{"introduced": "1.0.0"}, {"last_affected": "1.0.0"}],
    )
    bad_events = (
        [{"fixed": "1.0.0"}, {"introduced": "not-a-version"}],
        [{"fixed": "1.0.0"}],
        [{"introduced": "2.0.0"}, {"fixed": "1.0.0"}],
        [{"introduced": "1.0.0-rc.10"}, {"fixed": "1.0.0-rc.2"}],
        [{"introduced": "1.0.0-01"}],
        [{"introduced": "0"}, {"fixed": "0"}],
        [{"introduced": "0"}, {"fixed": "1.0.0"}, {"last_affected": "1.1.0"}],
    )
    def accepted(record):
        data = zip_entry(json.dumps(record))
        with zipfile.ZipFile(BytesIO(data)) as check_zip:
            assert check_zip.testzip() is None
        return accepted_database(stamp(0), BytesIO(data), now)

    for validity, sequences in ((True, good_events), (False, bad_events)):
        for events in sequences:
            entry = {**advisory["affected"][0], "ranges": [{"type": "SEMVER", "events": events}]}
            assert accepted({**advisory, "affected": [entry]}) is validity, events
    for kind, endpoint in (("GIT", "a" * 40), ("ECOSYSTEM", "1.0-r1")):
        entry = {**advisory["affected"][0], "ranges": [{
            "type": kind, "repo": "https://example.invalid/fixture",
            "events": [{"introduced": "0"}, {"fixed": endpoint}],
        }]}
        assert accepted({**advisory, "affected": [entry]})

    for value, valid in (("Z", True), ("+01:59", True), ("-23:59", True),
                         ("+01:60", False), ("-01:60", False), ("+24:00", False)):
        stamp_value = "2025-01-01T00:00:00" + value
        assert osv_timestamp(stamp_value) is valid
        for field in ("modified", "published"):
            assert accepted({**advisory, field: stamp_value}) is valid
        withdrawn = {**advisory, "id": "SYNTHETIC-TEST-02", "withdrawn": stamp_value}
        archive = BytesIO()
        with zipfile.ZipFile(archive, "w") as bundle:
            bundle.writestr("active.json", json.dumps(advisory))
            bundle.writestr("withdrawn.json", json.dumps(withdrawn))
        assert accepted_database(stamp(0), archive, now) is valid
    assert accepted({**advisory, "summary": "A valid typed field"})
    for known_field, invalid in (("summary", []), ("details", 7), ("aliases", [False]),
                                 ("database_specific", "not an object")):
        assert not accepted({**advisory, known_field: invalid}), known_field
    # Independent known-answer cases from the public snapshot. Indices encode
    # the two approved triples; every other identity/event pairing must fail.
    historical_keys = ("GHSA-4627-w373-375v", "GHSA-82jv-9wjw-pqh6", "SYNTHETIC-OTHER")
    historical_names = ("grunt-radical", "derby", "other-pkg")
    historical_events = (
        [{"introduced": "0.0.14"}, {"fixed": "0.0.13"}],
        [{"introduced": "4.0.0-beta1"}, {"fixed": "4.0.0-beta.11"}],
        [{"introduced": "4.0.0-beta1"}, {"fixed": "4.0.0-beta.10"}],
        [{"introduced": "0.0.14"}, {"fixed": "0.0.12"}],
    )
    permitted = {(0, 0, 0), (1, 1, 1)}
    interval_cases = 0
    for i, j, k in itertools.product(range(3), range(3), range(4)):
        sample = {
            **advisory, "id": historical_keys[i],
            "affected": [{
                "package": {"ecosystem": "npm", "name": historical_names[j]},
                "ranges": [{"type": "SEMVER", "events": historical_events[k]}],
            }],
        }
        for scope, absent in (
            (None, False),
            (frozenset({"synthetic-only"}), True),
            (frozenset({"synthetic-only", historical_names[j]}), False),
        ):
            # The bad interval alone must never satisfy the active-data floor;
            # a valid sibling makes an otherwise complete receipt reachable.
            for healthy_sibling in (False, True):
                bundle = BytesIO()
                with zipfile.ZipFile(bundle, "w") as archive:
                    archive.writestr("candidate.json", json.dumps(sample))
                    if healthy_sibling:
                        archive.writestr("valid.json", json.dumps(advisory))
                exceptions = set()
                actual = accepted_database(stamp(0), bundle, now, scope, exceptions)
                allowed = (i, j, k) in permitted and absent
                assert actual == (allowed and healthy_sibling), (i, j, k, scope)
                assert len(exceptions) == int(allowed), (i, j, k, scope)
                interval_cases += 1
    print(f"{interval_cases} interval identity, scope, and active-data partition controls")
    assert NO_MATCH == "SCANNER RETURNED NO MATCHES (DATABASE DECODING NOT FULLY VERIFIED)"
    print(f"{count} bounded receipt states, both outcome witnesses, and path/archive/schema controls passed.")


def verify_workflow_routing(workflow):
    """Constrain the checked-in workflow and execute only its audited guard."""
    prefix = """name: OSV dependency report (advisory)
on:
  pull_request:
    branches: [main]
    paths:
      - '.github/workflows/osv-dependency-report.yml'
      - 'verification/osv-report/**'
  push:
    branches: [main]
    paths:
      - 'package-lock.json'
      - '.github/workflows/osv-dependency-report.yml'
      - 'verification/osv-report/report.py'
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: osv-dependency-report-${{ github.event_name }}-${{ github.ref }}
  cancel-in-progress: false
jobs:
  fixture:
    if: github.repository == 'altsun/cv-studio' && github.event_name == 'pull_request' && github.event.pull_request.head.repo.full_name == github.repository
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
        with:
          persist-credentials: false
      - name: Verify receipt policy and current npm lock format
        run: python3 verification/osv-report/report.py check
      - name: Exercise isolated scanner against synthetic npm lock and database
        run: python3 verification/osv-report/report.py scanner-check
  report:
    if: github.repository == 'altsun/cv-studio' && github.ref == 'refs/heads/main' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch')
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - name: Require exact main report context
        shell: bash
        run: |
"""
    suffix = """      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
        with:
          persist-credentials: false
          ref: ${{ github.sha }}
      - name: Report from the committed npm lock
        run: python3 verification/osv-report/report.py report
"""
    if not workflow.startswith(prefix) or not workflow.endswith(suffix):
        raise AssertionError("workflow trigger, job guard, checkout, or privilege drift")
    guard = workflow[len(prefix):-len(suffix)]
    # Never execute arbitrary workflow content: admit this one small grammar.
    pattern = r'''          case "\$GITHUB_REPOSITORY:\$GITHUB_REF:\$GITHUB_EVENT_NAME" in
            ([A-Za-z0-9/|:_-]+)\) ;;
            \*\) printf '%s\\n' 'NOT SCANNED \(out-of-scope event\)'; exit 2 ;;
          esac
'''
    guard_shape = re.fullmatch(pattern, guard)
    if not guard_shape:
        raise AssertionError("unexpected exact-context guard")

    owner = "altsun/cv-studio"
    main = "refs/heads/main"
    # Independent permitted routes, expressed as positive semantic witnesses.
    paths = ("package-lock.json", ".github/workflows/osv-dependency-report.yml",
             "verification/osv-report/report.py", "verification/osv-report/README.md",
             "PACKAGE-LOCK.JSON", "src/editor.js")
    allowed_exact = {(owner, main, event) for event in ("push", "workflow_dispatch")}
    # The finite execution witnesses cannot exclude an arm outside the domain.
    # Check the complete parsed arm list before executing any policy scenario.
    expected_arms = {":".join(context) for context in allowed_exact}
    actual_arms = guard_shape.group(1).split("|")
    if len(actual_arms) != len(expected_arms) or set(actual_arms) != expected_arms:
        raise AssertionError("case-sensitive report context policy alternatives changed")
    events = ("push", "workflow_dispatch", "pull_request", "pull_request_target", "schedule")
    refs = (main, "refs/heads/MAIN", "refs/heads/topic", "refs/tags/main", "refs/pull/2/merge")
    repos = (owner, "altsun/CV-Studio", "fork/cv-studio")
    allowed_report_paths = set(re.findall(r"^      - '([^']+)'$", prefix.split("  push:\n", 1)[1],
                                         re.MULTILINE))
    cases = reports = fixtures = 0
    for repo, ref, event in itertools.product(repos, refs, events):
        intent = (repo, ref, event) in allowed_exact
        proof = sp.run(["bash", "--noprofile", "--norc", "-c", guard],
                       env={"GITHUB_REPOSITORY": repo, "GITHUB_REF": ref, "GITHUB_EVENT_NAME": event},
                       text=True, capture_output=True, check=False, timeout=3)
        expected_guard = (0, "", "") if intent else (2, "NOT SCANNED (out-of-scope event)\n", "")
        if (proof.returncode, proof.stdout, proof.stderr) != expected_guard:
            raise AssertionError("case-sensitive report context policy changed")
        for bits, same_repo, base in itertools.product(range(1 << len(paths)), (True, False),
                                                       ("main", "feature")):
            changed = {path for index, path in enumerate(paths) if bits & (1 << index)}
            report_trigger = event == "workflow_dispatch" or (
                event == "push" and ref == main and bool(changed & allowed_report_paths)
            )
            # GitHub expression string comparisons are case-insensitive; the
            # separately executed Bash guard must enforce the exact identity.
            report = report_trigger and repo.lower() == owner and ref.lower() == main and proof.returncode == 0
            fixture_trigger = (
                event == "pull_request" and base == "main" and
                any(path == ".github/workflows/osv-dependency-report.yml" or
                    path.startswith("verification/osv-report/") for path in changed)
            )
            fixture = fixture_trigger and repo.lower() == owner and same_repo
            expected_report = intent and (event == "workflow_dispatch" or bool(bits & 0b111))
            expected_fixture = (
                repo != "fork/cv-studio" and event == "pull_request" and base == "main" and same_repo
                and bool(bits & 0b001110)
            )
            if (report, fixture) != (expected_report, expected_fixture) or report and fixture:
                raise AssertionError((repo, ref, event, bits, same_repo, base))
            cases += 1
            reports += int(report)
            fixtures += int(fixture)
    if (cases, reports, fixtures) != (19200, 480, 560):
        raise AssertionError(("missing supported-route witnesses", cases, reports, fixtures))
    return cases, reports, fixtures


def workflow_route_controls(workflow):
    counts = verify_workflow_routing(workflow)
    mutations = (
        ("  push:\n    branches: [main]", "  push:\n    branches: [main, feature]", "trigger"),
        ("      - 'package-lock.json'\n", "      - 'src/editor.js'\n", "trigger"),
        ("  contents: read", "  contents: write", "privilege"),
        ("github.event.pull_request.head.repo.full_name == github.repository", "true", "job guard"),
        ("          ref: ${{ github.sha }}", "          ref: main", "checkout"),
        ("            altsun/cv-studio:refs/heads/main:push|", "            ", "context policy"),
        ("altsun/cv-studio:refs/heads/main:workflow_dispatch) ;;",
         "altsun/cv-studio:refs/heads/main:workflow_dispatch|altsun/cv-studio:refs/heads/MAIN:workflow_dispatch) ;;",
         "context policy"),
        ("altsun/cv-studio:refs/heads/main:workflow_dispatch) ;;",
         "altsun/cv-studio:refs/heads/main:workflow_dispatch|altsun/cv-studio:refs/heads/main:workflow_run) ;;",
         "context policy alternatives"),
        ("altsun/cv-studio:refs/heads/main:workflow_dispatch) ;;",
         "altsun/cv-studio:refs/heads/main:workflow_dispatch|altsun/cv-studio:refs/heads/main:push) ;;",
         "context policy alternatives"),
    )
    for before, after, reason in mutations:
        if workflow.count(before) != 1:
            raise AssertionError("mutation anchor drift")
        try:
            verify_workflow_routing(workflow.replace(before, after, 1))
        except AssertionError as exc:
            if reason not in str(exc):
                raise
        else:
            raise AssertionError(f"routing mutation escaped: {before}")
    print(f"{counts[0]} bounded route states, {counts[1]} report and {counts[2]} fixture witnesses, "
          f"{len(mutations)} rejected routing controls")


def scanner_check():
    with tempfile.TemporaryDirectory() as folder:
        locks, db, archive = directories(folder, json.dumps(FIXTURE).encode())
        record = {
            "schema_version": "1.7.0", "id": ADVISORY,
            "modified": "2025-01-01T00:00:00Z", "published": "2025-01-01T00:00:00Z",
            "summary": "Synthetic coverage fixture only",
            "affected": [{"package": {"ecosystem": "npm", "name": "@cv-fixture/item"},
                          "ranges": [{"type": "SEMVER", "events": [
                              {"introduced": "1.2.0"}, {"fixed": "1.2.4"},
                          ]}]}],
        }
        now = dt.datetime(2026, 12, 18, tzinfo=dt.timezone.utc)
        header = "Last-Modified: " + email.utils.format_datetime(now, usegmt=True)
        for entry, accepted in (({**record, "summary": []}, False), (record, True)):
            with zipfile.ZipFile(archive, "w") as zip_file:
                zip_file.writestr(ADVISORY + ".json", json.dumps(entry))
            assert accepted_database(header, archive, now) is accepted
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
        workflow = Path(__file__).resolve().parents[2] / ".github/workflows/osv-dependency-report.yml"
        workflow_route_controls(workflow.read_text(encoding="utf-8"))
        policy_check(Path(LOCK).read_bytes())
    elif command == ["scanner-check"]:
        scanner_check()
    else:
        raise SystemExit("Usage: report.py {report|check|scanner-check}")
