# Playwright installation deadline (L2 CI configuration)

## Observed evidence and narrow change

Exact default-branch parent `1b4d005e989c361cd7c04f81bc4569708ba4aaaa`, root tree `f09341167cee3809ea25c1f1321b1e8aa06a075e`, workflow blob `577f204909e3de85093b3a6650f0883143a0f4ec`.

- [Contributor #50 existing run](https://github.com/altsun/cv-studio/actions/runs/52714149399/job/163145604109) was observed with prior steps successful, Playwright installation still in progress and E2E pending. The reviewed timing observation was 08:47:21Z start and still running 09:10Z. No root cause is established; do not label a package manager, network or browser-download fault without evidence.
- [Prior #32 successful run](https://github.com/altsun/cv-studio/actions/runs/52345493068/job/162094908036) completed installation and E2E; the prior reviewed timing observation was 28 s and 64 s respectively. That historical observation is not a guarantee of future runner performance.

Only name the existing install step and set its integer `timeout-minutes: 10`. Keep the exact existing `npx playwright install --with-deps chromium webkit` command. No retries, parallelization, new network destinations, cache changes, dependency changes, continue-on-error, conditional skip, or removal of E2E. Existing checkout/setup-node, npm CI, units, formal checks and exact `npm run test:e2e` remain in order. Repository permission stays `contents: read`. Package and lockfile blobs are unchanged; Playwright packages remain 1.66.1. Splitting browser/OS-dependency installation would introduce different CLI behavior without evidence it solves the issue, so this patch deliberately avoids it.

Official GitHub [step timeout syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) defines a positive-integer per-step limit; GitHub [status check expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#success) documents default success gating. On an install failure or timeout, E2E must not be reported as executed/passed; after successful installation it remains mandatory. The existing in-progress #50 run uses its old workflow, so this proposal does not change or stop it.

## Rerunnable bounded verification

From the repository root:

```sh
node verification/ci-install-timeout/check.mjs
```

The checker binds the independently transcribed immutable old workflow to its actual Git blob identity, verifies exactly one named, integer ten-minute installation step with unchanged command, all other workflow bytes and exact E2E order/default success gating. It also binds unchanged package/lockfile blobs, exact Playwright dependency pins and the existing E2E entry point. No YAML library, provider request, dependency or browser installation is needed.

The separate finite model abstracts the official deadline and default step-success rule. The literal independent oracle enumerates 13 prior-step / installation / E2E outcome vectors, including 599, 600, 601 seconds, slow and nonterminating installation, success, failure and preceding failure. Exact completion at the deadline is intentionally nondeterministic (no claim about runner scheduling); 5 outcomes reached, FP/FN 0 on this domain. Actual workflow mutation controls reject 13 concrete defects for expected reasons, including removed/longer/misplaced timeout, changed browser command, retry, masked failure, missing/reordered/always-run E2E, missing tests and permission widening; model counterexamples distinguish an omitted or weakened deadline. This verifies the configuration contract and finite abstract policy, not GitHub's runner implementation.

Native Windows exact local proof executed with existing Node 24.22.3 and Node 26.13.0, exit 0 both, identical evidence JSON. Independent existing PyYAML parse: exact effective YAML unchanged except the named timeout step, integer 10; E2E step unchanged. Existing hosted workflow and browser install/E2E NOT RUN for the candidate (no downloads or new CI authorized here); full unrelated test suite not run. No UI change, screenshots not applicable. No secrets, production, provider mutation, deploy or contributor branch change. Exact independent review and separately authorized ordinary PR CI remain required.
