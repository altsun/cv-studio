"""Exact shared UI screenshot policy adoption check (L1, docs/evidence only).

Source 28ce57b54b022b04572abd018be936395418f13a; canonical blob 342cb5bc...
Reuses the canonical shared-rule delivery contract and independent Git framing,
not the screenshot behavior model. From this consumer root, with a local
Agent Ops checkout containing that immutable commit (no network needed):
  python -I -B verification/shared-rule-ui-screenshot-sync.py --canonical PATH
  python -I -B -O verification/shared-rule-ui-screenshot-sync.py --canonical PATH
Normal exit 0: exact intended paths, full tree identity, 1 positive and 8
negative controls. Optimized exit 1: explicit guard. Actual native Windows
Python 3.12.0 run and expected exact base/other-entry count/AGENTS blob below.
Before commit use --candidate <staged git write-tree SHA>; default is HEAD.
No product UI change: screenshots NOT APPLICABLE. No actual browser, runtime,
provider, production, enforcement, or overall security verification claimed.
"""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess

BASE = "c60fca13560656aa62e834d13d2b534954da20af"
OTHER_ENTRIES = 63
AGENTS_BLOB = "aba4230103d1d4babb110d079c523ac47ce6eb25"
SOURCE = "28ce57b54b022b04572abd018be936395418f13a"
SOURCE_PATH = "catalog/rules/core/verification.md"
RULE = ".agents/rules/shared/verification.md"
AGENTS = "AGENTS.md"
EVIDENCE = "verification/shared-rule-ui-screenshot-sync.py"
RULE_OLD = "50035f0dd5e8453e4c2f9b0d0dd5508f4b05aa85"
RULE_NEW = "342cb5bcf6cf8a1dd880ba7d22f8315dfdc7f65a"
OLD_PIN = b"https://github.com/altsun/agent-ops/blob/7eab7d8c434f9c68a3164d7cdfd50f1403964bd0/catalog/rules/core/verification.md"
NEW_PIN = b"https://github.com/altsun/agent-ops/blob/28ce57b54b022b04572abd018be936395418f13a/catalog/rules/core/verification.md"


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def git_text(repo, *args):
    return git(repo, *args).decode("ascii").strip()


def blob(data):
    return hashlib.sha1(
        f"blob {len(data)}\0".encode() + data, usedforsecurity=False
    ).hexdigest()


def entries(repo, rev):
    out = {}
    for record in filter(
        None, git(repo, "ls-tree", "-rz", "--full-tree", rev).split(b"\0")
    ):
        info, name = record.split(b"\t", 1)
        mode, typ, oid = info.decode("ascii").split()
        out[name.decode("utf-8")] = (mode, typ, oid)
    return out


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def main():
    if not __debug__:
        raise SystemExit("verification requires assertions enabled")
    parser = argparse.ArgumentParser()
    parser.add_argument("--canonical", required=True, type=Path)
    parser.add_argument("--candidate", default="HEAD")
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    require(
        git_text(args.canonical, "rev-parse", f"{SOURCE}:{SOURCE_PATH}") == RULE_NEW,
        "source blob",
    )
    before = entries(repo, BASE)
    require(
        EVIDENCE not in before and len(before) - 2 == OTHER_ENTRIES,
        "existing tree inventory",
    )
    old_rule = git(repo, "show", f"{BASE}:{RULE}")
    old_agents = git(repo, "show", f"{BASE}:{AGENTS}")
    new_rule = git(args.canonical, "show", f"{SOURCE}:{SOURCE_PATH}")
    require(
        blob(old_rule) == RULE_OLD and before[RULE][2] == RULE_OLD, "prior shared blob"
    )
    require(blob(new_rule) == RULE_NEW, "canonical bytes")
    require(
        old_agents.count(OLD_PIN) == 1 and NEW_PIN not in old_agents, "prior AGENTS pin"
    )
    expected_agents = old_agents.replace(OLD_PIN, NEW_PIN, 1)
    require(
        expected_agents.replace(NEW_PIN, OLD_PIN, 1) == old_agents, "reversible pin"
    )
    require(blob(expected_agents) == AGENTS_BLOB, "known answer AGENTS blob")
    expected = dict(before)
    expected[AGENTS] = (*before[AGENTS][:2], AGENTS_BLOB)
    expected[RULE] = (*before[RULE][:2], RULE_NEW)
    # Only platform checkout CRLF normalization is permitted for this new
    # verifier. Bind the actual executing source to the exact candidate blob.
    evidence_bytes = Path(__file__).read_bytes().replace(b"\r\n", b"\n")
    require(b"\r" not in evidence_bytes, "evidence LF framing")
    expected[EVIDENCE] = ("100644", "blob", blob(evidence_bytes))
    tree = git_text(repo, "rev-parse", f"{args.candidate}^{{tree}}")
    actual = entries(repo, tree)
    require(actual == expected, "complete expected tree map")
    require(
        git(repo, "show", f"{tree}:{RULE}") == new_rule, "actual rule byte identity"
    )
    require(
        git(repo, "show", f"{tree}:{AGENTS}") == expected_agents,
        "actual AGENTS byte identity",
    )
    changed = sorted(
        k for k in set(before) | set(actual) if before.get(k) != actual.get(k)
    )
    require(changed == sorted((AGENTS, RULE, EVIDENCE)), "exact changed paths")
    controls = {}
    for name, path, data in (
        ("stale-pin", AGENTS, old_agents),
        ("wrong-pin", AGENTS, expected_agents.replace(SOURCE.encode(), b"0" * 40, 1)),
        ("tampered-rule", RULE, new_rule + b"\n"),
        ("stale-rule", RULE, old_rule),
    ):
        candidate = dict(actual)
        candidate[path] = (*candidate[path][:2], blob(data))
        require(candidate != expected, name)
        controls[name] = "PASS rejected"
    candidate = dict(actual)
    candidate["unexpected.txt"] = ("100644", "blob", blob(b"unexpected"))
    require(candidate != expected, "extra path")
    controls["extra-path"] = "PASS rejected"
    for path in (AGENTS, EVIDENCE):
        candidate = dict(actual)
        candidate.pop(path)
        require(candidate != expected, "missing " + path)
        controls["missing-" + path] = "PASS rejected"
    candidate = dict(actual)
    candidate[AGENTS] = ("100755", *candidate[AGENTS][1:])
    require(candidate != expected, "mode change")
    controls["mode-change"] = "PASS rejected"
    print(
        json.dumps(
            {
                "base": BASE,
                "tree": tree,
                "source": SOURCE,
                "rule_blob": RULE_NEW,
                "rule_sha256": hashlib.sha256(new_rule).hexdigest(),
                "old_rule_blob": RULE_OLD,
                "agents_blob": AGENTS_BLOB,
                "evidence_blob": expected[EVIDENCE][2],
                "other_entries": len(before) - 2,
                "changed": changed,
                "positive": 1,
                "negative": controls,
                "limits": "Git byte/tree delivery only; no UI behavior, screenshot authenticity or enforcement proof",
            },
            sort_keys=True,
        )
    )


if __name__ == "__main__":
    main()
