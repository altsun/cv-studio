# OSV dependency report for CV Studio

Risk L2: report integrity and accidental data disclosure. This adds an advisory check of the committed root `package-lock.json`, complementing Snyk. It does not claim code analysis, exploitability, browser behavior, deployed environment coverage, or guaranteed absence of undisclosed vulnerabilities.

On GitHub Actions, run **OSV dependency report (advisory)** manually on `main`. There is no schedule or automatic repository scan. The scanner is the same digest-pinned Linux AMD64 OSV v2.8.0 image used by the Agent Ops pilot. The job downloads an official [OSV npm database](https://google.github.io/osv-scanner/usage/offline-mode/), checks freshness and ZIP integrity, then isolates the scan with network disabled, read-only mounts, and only the exact lock exported from Git. No app credentials, résumé content, SARIF, artifacts, deployment, or raw scanner output. A database older than seven days, unsupported lock shape, partial receipt, timeout, or missing tool is **NOT SCANNED**, never green. Findings are advisory and only their count is printed.

## Reproduce the evidence

```sh
python3 verification/osv-report/report.py check
python3 verification/osv-report/report.py scanner-check
```

The policy checks enumerate exit codes, transfer diagnostics, source identity, coverage, advisory presence, and partial-result flags with an independent truth table. The only accepted cases are an exact complete zero-exit empty-advisory receipt and the exact complete exit-one receipt with an advisory. Additional controls reject duplicate lock members, stale or damaged ZIPs, and missing or invalid freshness metadata. The PR workflow exercises the real pinned offline scanner with a synthetic npm lock and database: the expected package/version set is literal, including an optional package that does not match the host OS. The known advisory is required by ID, and a deliberately wrong package inventory must be rejected. Neither command scans the repo against public advisories; the first merely verifies the tracked lock's format. This is bounded policy evidence, not a proof of npm, the advisory database, Docker, or OSV's entire extractor. The automated PR fixture runs only on relevant workflow/verifier changes and cannot invoke the real manual report.
