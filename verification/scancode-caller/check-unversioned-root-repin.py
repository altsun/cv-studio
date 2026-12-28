"""Exact CV Studio caller repin; read-only replay of the frozen v1 verifier."""
import hashlib
import json
import sys
from pathlib import Path

BASE = "7b4acd674859165fa217bcc15605546197314abe"
OLD_PIN = "1704716d9a285b4b6e9c8182a584486400942348"
PIN = "75d9264d0b63f81ba454ffa07cc8257028d37cb2"
CENTRAL_BLOB = "20464cd1b71ce0a9db06d52194f01e88d75e3778"
CALLER = ".github/workflows/scancode-license-inventory.yml"
V1_CHECK = "verification/scancode-caller/check.py"
V1_RECEIPT = "verification/scancode-caller/README.md"
SELF = "verification/scancode-caller/check-unversioned-root-repin.py"
RECEIPT = "verification/scancode-caller/UNVERSIONED-ROOT-REPIN.md"
EXPECTED_PATHS = {CALLER, SELF, RECEIPT}
FROZEN = {
    CALLER: "4c53a4bccfecdb20a4653ea18e468ff0e0498fb3",
    V1_CHECK: "8ae2d56edfd8c16dd67365ba07451c9ba31c6977",
    V1_RECEIPT: "c963af889a59221605784032fc94811f5045ab16",
}
ROOT = Path(__file__).resolve().parents[2]


def require(ok, label):
    if not ok:
        raise SystemExit(label)


def git(*args):
    import subprocess
    return subprocess.check_output(["git", "-C", str(ROOT), *args],
                                   stderr=subprocess.DEVNULL)


def oid(raw):
    return hashlib.sha1(f"blob {len(raw)}\0".encode() + raw,
                        usedforsecurity=False).hexdigest()


def preserve(old, new):
    return (oid(old) == FROZEN[CALLER]
            and old.count(OLD_PIN.encode()) == 1
            and PIN.encode() not in old
            and new == old.replace(OLD_PIN.encode(), PIN.encode(), 1)
            and new.count(PIN.encode()) == 1)


def central_identity(raw):
    # Exact remote workflow source is a separate read-only input, not vendored.
    return oid(raw) == CENTRAL_BLOB


def source_controls(old, new, central):
    variants = (
        ("old-pin", old, central),
        ("wrong-pin", new.replace(PIN.encode(), b"0" * 40), central),
        ("extra-call-option", new + b"    with:\n      ref: topic\n", central),
        ("missing-central-byte", new, central[:-1]),
        ("wrong-central-blob", new, b"unrelated workflow\n"),
    )
    for label, candidate, workflow in variants:
        require(candidate != new or workflow != central, label + ": unchanged")
        require(not (preserve(old, candidate) and central_identity(workflow)),
                label + ": identity control")
    require(not preserve(old + b"\n", new), "wrong base caller accepted")
    return [label for label, _, _ in variants] + ["wrong-base-caller"]


def main():
    require(__debug__, "caller repin verifier requires assertions enabled")
    require(len(sys.argv) == 3, "expected --staged or exact SHA or HEAD, and central workflow file")
    arg, central_path = sys.argv[1:]
    staged = arg == "--staged"
    if staged:
        require(git("rev-parse", "HEAD").decode().strip() == BASE, "staged base mismatch")
        diff = git("diff", "--cached", "--name-status", "-z", BASE)
        prefix = ":"
    else:
        require(arg == "HEAD" or (len(arg) == 40 and all(c in "0123456789abcdef" for c in arg)),
                "exact candidate required")
        require(git("rev-parse", arg + "^").decode().strip() == BASE, "candidate base mismatch")
        diff = git("diff", "--name-status", "-z", BASE, arg)
        prefix = arg + ":"
    parts = diff.decode("utf-8").split("\0")
    require(parts[-1] == "" and len(parts) == 7, "unexpected change count")
    changes = dict(zip(parts[1::2], parts[::2]))
    require(changes == {CALLER: "M", SELF: "A", RECEIPT: "A"}, "unexpected changed paths/status")
    old = git("show", BASE + ":" + CALLER)
    new = git("show", prefix + CALLER)
    central = Path(central_path).read_bytes()
    require(preserve(old, new), "caller bytes changed beyond exact pin")
    require(central_identity(central), "central workflow blob mismatch")

    # Run only the exact historical check source from the frozen base, not
    # an arbitrary working-tree Python module or central workflow code.
    frozen = {}
    for path, expected in FROZEN.items():
        frozen[path] = git("show", BASE + ":" + path)
        require(oid(frozen[path]) == expected, "base blob mismatch: " + path)
        if path != CALLER:
            require(git("show", prefix + path) == frozen[path], "historical file changed: " + path)
    model = {"__name__": "frozen_v1", "__file__": str(ROOT / V1_CHECK)}
    exec(compile(frozen[V1_CHECK], V1_CHECK, "exec"), model)
    require(model["PIN"] == OLD_PIN and model["expected"]() == old, "v1 caller mismatch")
    require(model["draft_preserved"](old, frozen[V1_RECEIPT]), "v1 receipt continuity mismatch")
    previous_draft_controls = model["draft_controls"](old, frozen[V1_RECEIPT])
    # Model's exact literal template differs by only the immutable pin.
    # Its original guard, literal known-answer oracle and mutants stay frozen.
    model["PIN"] = PIN
    model["EXPECTED_PATHS"] = EXPECTED_PATHS
    require(model["accepted"](new, set(changes)), "v1 exact caller template mismatch")
    result = model["finite"]()
    result.update({
        "status": "PASS", "base": BASE, "previous_pin": OLD_PIN, "central_pin": PIN,
        "central_workflow_blob": CENTRAL_BLOB, "workflow_blob": oid(new),
        "workflow_sha256": hashlib.sha256(new).hexdigest(),
        "previous_receipts_preserved": True,
        "previous_draft_negative_controls": previous_draft_controls,
        "typed_false_negative_controls": model["typed_controls"](),
        "v1_byte_path_controls": model["controls"](new, set(changes)),
        "repin_identity_negative_controls": source_controls(old, new, central),
        "changed_paths": changes,
        "scope": "caller bytes and finite guard only; central bound by blob; no workflow execution",
    })
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
