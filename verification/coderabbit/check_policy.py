"""Bounded check for the repository's manual-only CodeRabbit policy.

Run from a checkout: python3 verification/coderabbit/check_policy.py
Optional: pass a path to a different policy file for an offline check.

Property: the declared policy admits no modeled automatic review on open or
update, including labeled, keyword, and draft cases. An explicit manual request
for a non-draft still has a path in the model. Other write-like automation
switches must also be explicitly disabled.

Method: parse the checked-in policy, enumerate 64 Boolean input valuations and
run five negative controls. The dependency-free parser intentionally implements
only the policy's small mapping subset; unknown syntax, fields, duplicates,
aliases and missing fields are rejected. This is a configuration model, not a
proof of CodeRabbit's hosted behavior, API access or review quality.
Recorded result for the merged policy: 64/64 valuations passed, and all five
negative controls were rejected.
"""
import re
from itertools import product
from pathlib import Path
import sys

REVIEW = "reviews."
AUTO = REVIEW + "auto_review."
DISABLED = {
    REVIEW + key
    for key in (
        "request_changes_workflow", "review_status", "review_progress",
        "commit_status", "slop_detection.enabled", "auto_approvals.enabled",
        "finishing_touches.autofix.enabled", "finishing_touches.fix_ci.enabled",
        "finishing_touches.unit_tests.enabled",
    )
} | {"early_access", "chat.auto_reply"}
BOOLEAN = DISABLED | {AUTO + k for k in ("enabled", "auto_incremental_review", "drafts")}
ALLOWED = {key: {"false", "true"} for key in BOOLEAN}
ALLOWED.update({
    "version": {"2"},
    "language": {"en-US"},
    REVIEW + "profile": {"chill"},
    AUTO + "description_keyword": {'""', '"fixture"'},
    AUTO + "labels": {"[]", '["fixture"]'},
})
PARENTS = {
    ".".join(key.split(".")[:i])
    for key in ALLOWED
    for i in range(1, len(key.split(".")))
}
LINE = re.compile(r"( *)([a-z_][a-z_0-9]*):(?: +(.+))?")


def parse(text):
    path, seen, scalars = [], set(), {}
    for line in text.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        match = LINE.fullmatch(line.rstrip(" "))
        if match is None:
            raise ValueError("unsupported YAML syntax")
        indent, key, value = match.groups()
        depth, odd = divmod(len(indent), 2)
        if odd or depth > len(path):
            raise ValueError("invalid mapping indentation")
        path = path[:depth] + [key]
        field = ".".join(path)
        if field in seen:
            raise ValueError(f"duplicate policy key: {field}")
        seen.add(field)
        if value is None:
            if field not in PARENTS:
                raise ValueError(f"unexpected mapping: {field}")
        elif value not in ALLOWED.get(field, ()):
            raise ValueError(f"unexpected policy field or value: {field}")
        else:
            scalars[field] = value
    if scalars.keys() != ALLOWED.keys():
        raise ValueError("missing required policy fields")
    return scalars


def automatic(policy, opened, updated, draft, label_matches, keyword_matches):
    if draft and policy[AUTO + "drafts"] != "true":
        return False
    enabled = policy[AUTO + "enabled"] == "true"
    opening = opened and enabled
    incremental = updated and enabled and policy[AUTO + "auto_incremental_review"] == "true"
    labeled = opened and label_matches and policy[AUTO + "labels"] != "[]"
    keyword = opened and keyword_matches and policy[AUTO + "description_keyword"] != '""'
    return opening or incremental or labeled or keyword


def verify(text):
    policy = parse(text)
    refused = sorted(key for key in DISABLED if policy[key] != "false")
    if refused:
        raise ValueError("unexpected automation enabled: " + ", ".join(refused))

    cases = 0
    for opened, updated, draft, label, keyword, manual in product((False, True), repeat=6):
        inputs = (opened, updated, draft, label, keyword)
        implicit = automatic(policy, *inputs)
        # The manual branch is part of the assumed model, not a service probe.
        requested = implicit or (manual and not draft)
        if implicit or requested != (manual and not draft):
            raise ValueError(f"automatic review counterexample: {inputs}")
        cases += 1
    # The baseline policy also pins options that may affect a conditional later change.
    if policy[AUTO + "auto_incremental_review"] != "false" or policy[AUTO + "drafts"] != "false":
        raise ValueError("incremental reviews and draft reviews must be explicitly disabled")
    return cases


def self_check(text):
    controls = {
        "automatic open": text.replace("    enabled: false", "    enabled: true", 1),
        "description trigger": text.replace('description_keyword: ""', 'description_keyword: "fixture"'),
        "label trigger": text.replace("labels: []", 'labels: ["fixture"]'),
        "duplicate key": text + "\nversion: 2\n",
        "unknown override": text + '\nextra_config: "fixture"\n',
    }
    for label, mutant in controls.items():
        try:
            verify(mutant)
        except ValueError:
            continue
        raise ValueError(f"negative control was not detected: {label}")
    return len(controls)


def main(argv):
    if len(argv) > 1:
        raise SystemExit("Usage: check_policy.py [config-path]")
    path = Path(argv[0]) if argv else Path(__file__).resolve().parents[2] / ".coderabbit.yaml"
    try:
        text = path.read_text(encoding="utf-8")
        cases = verify(text)
        controls = self_check(text)
    except (OSError, UnicodeError, ValueError) as exc:
        raise SystemExit(f"FAILED: {exc}") from None
    print(f"PASS: {cases} bounded policy valuations; {controls} negative controls rejected")


if __name__ == "__main__":
    main(sys.argv[1:])
