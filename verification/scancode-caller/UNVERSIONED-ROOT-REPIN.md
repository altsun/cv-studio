# ScanCode CV Studio caller: immutable unversioned-root receipt repin

L2 scoped caller identity/admission update, with the same fail-closed central
admission and receipt authority boundaries. Base `7b4acd674859165fa217bcc15605546197314abe`
(tree `b39eb966798c9865b3853e780d924a4289963f23`) is the active owner-controlled public,
nonfork default main. [Existing hosted inventory run 52341868662](https://github.com/altsun/cv-studio/actions/runs/52341868662)
at this base concluded failure; neither a successful scan nor clearance is inferred.

Central Agent Ops #176 merged Verified `75d9264d0b63f81ba454ffa07cc8257028d37cb2`,
tree `18ffa30f4f4df129f7019c0182980d40c6aa0d69`, central workflow blob
`20464cd1b71ce0a9db06d52194f01e88d75e3778`. Its runner pin is the separately
merged #175. The central contract accepts a validated typed count of at most
one unversioned private first-party root, with corresponding conservative
scope, but requires REVIEW_REQUIRED even with all known license counters.
The count is not an identity, PURL, completeness claim, security result or
legal clearance. Central and runner verification are separate evidence, not
replaced by caller verification. Independently verify central main CI, signature,
exact blob, and the exact consumer HEAD/gates before publication.

The only workflow-byte change replaces the old immutable central pin
`1704716d9a285b4b6e9c8182a584486400942348`. Push/main and dispatch/no-input
triggers, repository/ref/default/owner/public/nonfork gate, contents:read,
no secrets/extra steps/options/raw artifacts and existing Vercel auto-CD
remain unchanged. No changes to app, package manifest, lock, version,
shared rules or historical receipt/checker. Existing contributor PRs
#32 and #39 are disjoint from these three paths at the reviewed base;
OSV workflow path filters exclude these paths. Existing PR Tests still apply.
No UI change (paired screenshots not applicable).

Replay requires read-only exact central workflow bytes exported from a trusted
Agent Ops checkout holding the above signed commit; for example, from a
terminal in that checkout, export without text conversion:

```sh
python -c "import subprocess, pathlib; pathlib.Path('/absolute/scratch/central-workflow.yml').write_bytes(subprocess.check_output(['git','show','75d9264d0b63f81ba454ffa07cc8257028d37cb2:.github/workflows/scancode-license-receipt.yml']))"
```

Store that scratch file outside the CV repository. From CV checkout, replay:

```sh
python -I -B verification/scancode-caller/check-unversioned-root-repin.py --staged /path/to/central-workflow.yml
python -I -B -O verification/scancode-caller/check-unversioned-root-repin.py --staged /path/to/central-workflow.yml
python -I -B verification/scancode-caller/check-unversioned-root-repin.py HEAD /path/to/central-workflow.yml
```

Use the staged form before commit and HEAD form after exact signed commit;
optimized execution must explicitly reject. The verifier independently binds
the base caller, central workflow and frozen historical evidence by exact
Git blob IDs. It checks the full three-path status set and exact one-pin-byte
replacement; executes only the frozen v1 model and independent literal
known-answer tuples from the base, not the supplied central workflow file.
Two admitted positive event worlds are reachable; 13,122 total worlds,
10 modeled guard mutants, 13 original byte/path controls and 28 typed-false
negative controls are reused. Additional negative identity controls cover
old/wrong pin, extra call option, missing/wrong central bytes and changed
base caller. Four prior-draft continuity controls are preserved.

Limits: bounded caller model, not proof of actual GitHub expression semantics
or hosted execution; local verifier cannot establish remote branch/signature,
required checks, central implementation behavior, provenance of scanner data,
or the current inventory result. Actual hosted inventory must still be validated
after authorized merge. No actual scan, deployment, paid call, data or
workflow dispatch was performed by this verifier.

## Actual staged native receipt

Windows CPython 3.12.0, exact working base confirmed from GitHub and local Git.
Read-only GitHub source retrieval at the merged central SHA produced the same
exact central Git blob `20464cd1b71ce0a9db06d52194f01e88d75e3778` and SHA256
`71dbf78156aa583d77e02b4422edc649d0576b9d968fec8be22b285e479fe5b7`.
Normal replay exit 0; optimized replay exit 1 with the explicit message
`caller repin verifier requires assertions enabled`. Staged diff check exit 0.
13,122 worlds, 2 admitted, FP=0/FN=0 within the model. Ten guard mutants all
detected (8 omissions: 4 witnesses each; 2 loose-type mutants: 2 each).
13 source-byte/path, 28 typed-false, 4 historical-draft and 6 repin identity
negative controls passed. Historical base checker and README blobs are preserved
exactly. New caller blob `80c36fdc45154127fb0a103079cb1419fe306ecb`, SHA256
`b7a41505685393c8787712d3a509b7b316392563561781495984cb155a1fff0e`.
No full app suite or browser test executed locally (unmodified app; existing
PR CI remains required). No actual ScanCode invocation, hosted run, Vercel
deployment or CV dataset access by this preparation.
