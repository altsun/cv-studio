# Phase 1 merge and cleanup governance adoption

Risk L1: immutable policy-text identity with a strict no-operational-authority
boundary. Adopt only the canonical "Merge commits (required)" and "Post-merge
cleanup" sections through the final content-line LF, excluding the single
inter-section separator before "Source code provenance". The existing AGENTS.md
bytes, old rule pins, reviewer registry, attribution rules, receipts, app code,
dependency locks and all workflow bytes remain unchanged outside the additive
AGENTS.md section. No settings, hook, executor, scanner, deployment or real Git
cleanup is changed.

Exact CV Studio base `1aa7e67e545339561f40c7ca6014a3f09dda5690`, tree
`b04f1cd0c2ec44a6839e67299cb5dcdcb93b9d32`, old AGENTS.md blob
`54b31ca545fdc62ad0dff2c749af39224dbc782b`. Immutable Agent Ops canonical source
`320b1385ca3cde6140c07b17b60bebab3d491efb`, tree
`94807cef25676eba5d5a0988a5def1d8804041d7`, Git blob
`d7c3cc5ebf3db68f9d466c8846d085e8c331758b`, source SHA-256
`ad552438bec7f1661040a639dfbf916ac9dcbb29dc763d37a4eb8e6f9c490212`.
The full 14,635-byte public canonical-git.md is verification input only, not an
additional adopted rule. The exact 4,446-byte excerpt has SHA-256
`d854889acd1f950a5a92544c06860fb3f37f5723a807c17528c554b3b6b932ed`
and blob `3d56cd44ffcb3ba3b1b69d471dfd4b238d7f5049`. Relative links in the
byte-exact excerpt are canonical-repo links; follow the immutable canonical
links in AGENTS.md for evidence. The source was checked against the exact
merged Agent Ops commit and accepted Retry Policy Core #26 V2 proof, not a
moving branch. Applicable canonical main CI and CodeQL are separate gates.

The checker directly reuses the accepted RPC V2 proof at
`b0f61cdf9d8eaaec29f2128819b6282852ff0c79` (merged RPC #26); only BASE,
BASE_AGENTS and the synthetic temporary fixture prefix are adapted. It
verifies exact path membership and new paths against the old tree, prior
AGENTS blob and strict append, full canonical Git blob and SHA-256, unique
section boundaries, exact snapshot bytes/digest, five ordinary 100644 blob
entries with stage 0, and exactly one ordered parent for a candidate commit.
The earlier RPC V1 false accepts (symlink mode and extra parent) are not
accepted evidence; V2 checks actual metadata with an isolated Git index and
unreferenced synthetic commits in a disposable repository. Alternate object
store is read-only. No actual symlink checkout, real refs, hooks, or remotes.
The fixture requires exact BASE and its first parent locally; unavailable
history fails rather than relaxing the rule.

Reproduce from a clean exact-base candidate checkout after staging the five
paths:

    python -I -B verification/shared-rule-merge-cleanup-adoption/check.py --staged
    python -I -B -O verification/shared-rule-merge-cleanup-adoption/check.py --staged

For an exact one-parent candidate commit replace --staged with its SHA.
Independent 64-world Boolean identity oracle (one valid admission), literal
negatives and six actual content omission mutants exercise the byte checker.
Seven literal safety witnesses independently corroborate canonical semantics.
Actual metadata oracle exercises two ordinary positives, 20 mode negatives
(120000/100755 for all five paths in index and tree), nonzero stage, three
wrong parent shapes (extra, wrong, root), and missing entry: 25 actual
negatives. Four reason-specific actual metadata guard omission mutants must
accept their counterexample as well as the ordinary positive. Explicit errors
survive optimized mode. Bounded identity proof is not evidence of live
GitHub policy/enforcement, ownership, CI authority, safe deletion or deployment.

## Read-only preflight (observed at preparation)

Active public nonfork owner-controlled CV Studio, protected default main.
Active baseline ruleset 30976211 and strict quality gate 31047179, no bypass
actors in either, no linear-history or merge-queue requirement observed.
Existing merge, squash, rebase and automatic branch deletion enabled;
automatic merge disabled. The future separately authorized native setting
and baseline-rule change must disable squash/rebase and automatic deletion,
allow only merge, and retain all other protections and required status gate.
No setting changes made or authorized by this file.

Open contributor #39 is disjoint (app.js, index.html,
tests/workspace-layout.spec.js); preserve work and recheck before push.
Existing public hosted CV Studio tests run on pull_request (Ubuntu, Node 24,
npm ci/test, existing verifiers, Playwright Chromium/WebKit install/e2e).
The existing main push ScanCode license inventory and dynamic CodeQL remain
unchanged; the path-filtered OSV report does not match the five adopted paths.
Merge-gate trigger and pinned policy revision remain unchanged. No GitHub
Pages/environments/deployments observed, but the exact existing main commit's
Vercel status is success ("Deployment has completed"), so existing integration
auto-CD can apply. Owner separately allowed existing auto-CD for eligible #288
Phase 1 consumers; no manual deployment, provider calls or settings changes.
No paid CI, extra scanner or workflow dispatch. Existing ordinary CI and
approved automatic CD remain independent gates, not verified by this proof.

Phase 1 only; retain all real refs and worktrees even if ELIGIBLE dry-run
and successful post-merge CI. No actual cleanup, automatic deletion, cleanup
task/executor or hook installation. Phase 2 (#309) is HOLD; overall #288 stays
open.

## Actual offline staged receipt

Native Windows CPython 3.12.0 / Git 2.45.2.windows.1 and WSL CPython
3.10.12 / Git 2.34.1 (unprivileged network-isolated namespace, unshare -Urn),
normal and optimized, all four commands exit 0. Each reports 64 identity
worlds / 1 admit / FP 0 / FN 0, seven safety witnesses, 15 reason-specific
negative controls, six content omission mutants killed, two actual Git
positives, 25 actual negatives, four metadata omission mutants killed, and
authority NONE. Resulting AGENTS blob a5f2e862a711124aa4019581fcd945c6c4d2139b.
All executable and canonical content blobs are byte-identical to the tested
stage; this factual receipt only adds text. Exact staged diff check passed.
No full app/browser CI was run locally for this identity-only adoption.
Existing applicable hosted CI and approved auto-CD remain separate gates.
