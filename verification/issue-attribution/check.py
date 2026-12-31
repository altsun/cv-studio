#!/usr/bin/env python3
"""Offline exact documentation-distribution checker; no GitHub writes."""
import hashlib
import itertools
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = json.loads((Path(__file__).with_name("manifest.json")).read_text(encoding="utf-8"))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def normal(path):
    # Git text normalization on Windows: CRLF checkout is equivalent to LF.
    return path.read_bytes().replace(b"\r\n", b"\n")


def segments(snapshot, agents):
    a, b, c, d = (item["length"] for item in MANIFEST["chunks"])
    return (snapshot[:a], snapshot[a:], agents[:c], agents[c:])


def verify(snapshot, agents, ignored=-1):
    parts = segments(snapshot, agents)
    return all(i == ignored or (len(part) == item["length"] and
               digest(part) == item["sha256"])
               for i, (part, item) in enumerate(zip(parts, MANIFEST["chunks"])))


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def mutate(part):
    # Replace one byte without changing chunk boundaries.
    return bytes([part[0] ^ 1]) + part[1:]


def run():
    snapshot = normal(ROOT / ".agents/rules/shared/pr-attribution.md")
    agents = normal(ROOT / "AGENTS.md")
    baseline = segments(snapshot, agents)
    expected = MANIFEST["whole_sha256"]
    # Independent oracle compares whole-file hashes, not checker segment logic.
    def oracle(s, a):
        return digest(s) == expected["snapshot"] and digest(a) == expected["agents"]

    worlds = fp = fn = admitted = 0
    for flags in itertools.product((False, True), repeat=4):
        x, y, z, w = (mutate(part) if flag else part for part, flag in zip(baseline, flags))
        s, a = x + y, z + w
        want, got = oracle(s, a), verify(s, a)
        require(want == (not any(flags)), "independent fixture/oracle mismatch")
        worlds += 1
        admitted += int(got)
        fp += int(got and not want)
        fn += int(want and not got)
        require(got == want, "distribution decision mismatch")

    # Four guard-omission mutants, each with its unique independent witness.
    mutants = 0
    for i in range(4):
        parts = list(baseline)
        parts[i] = mutate(parts[i])
        s, a = parts[0] + parts[1], parts[2] + parts[3]
        require(not oracle(s, a) and not verify(s, a) and verify(s, a, ignored=i),
                "mutation witness absent")
        mutants += 1
    for s, a in ((snapshot + b"extra", agents), (snapshot, agents[:-1]),
                 (snapshot[:-1], agents), (snapshot, agents + b"extra")):
        require(not oracle(s, a) and not verify(s, a), "boundary control")
    require((worlds, admitted, fp, fn, mutants) == (16, 1, 0, 0, 4), "nonvacuity")
    print(json.dumps({"worlds": worlds, "admitted": admitted, "FP": fp, "FN": fn,
                      "guard_omission_mutants_killed": mutants, "boundary_controls": 4,
                      "live_issue_writes": 0}, sort_keys=True))


if __name__ == "__main__":
    run()
