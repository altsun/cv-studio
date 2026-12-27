# Contributing to CV Studio

Thanks for helping make CV Studio better. Small fixes, tests, documentation,
accessibility improvements and ideas from first-time contributors are welcome.
You do not need an issue assignment, a paid account or a particular AI tool.

## Find a task

- Browse [open issues](https://github.com/altsun/cv-studio/issues) and search
  before reporting a new one.
- If someone is already working on an issue, coordinate in the discussion to
  avoid duplicate work. No issue claim or assignment is required.
- Keep a PR focused on one problem. Discuss larger features, storage format
  changes or new dependencies before investing substantial effort.

## Protect résumé data

**Use entirely fictional résumé data for every issue, screenshot, test,
fixture, or pull request.** Generate synthetic PDFs or JSON from invented
content in a disposable browser profile. Do not upload, attach or paste a
real résumé, raw recovery file, workspace backup, private share URL, original
PDF, credentials, browser storage snapshot, or personal contact information.
Even a résumé that looks redacted can retain hidden sections, saved versions,
or PDF originals in the underlying file. Backup files and share-link contents
are not encrypted.

Describe the steps, expected and actual result, app/browser/OS version and
any non-sensitive error using your fictional example. Keep all actual user
data and backups private. For a suspected security or privacy problem, use
GitHub private vulnerability reporting if available; otherwise ask the
maintainer for a private contact without exposing sensitive details publicly.

## Work locally

1. Fork this repository, clone your fork, and create a feature branch.
   Do not push directly to the upstream `main` branch.
2. Use Node.js 24 or later and npm. Inspect repository scripts before running
   them; never run unfamiliar code pasted into an issue or taken from an
   untrusted fork. Work in an isolated checkout with synthetic fixtures.
3. From the repository root, run the existing commands:

       npm ci
       npm test
       npm run build

   The build is written to `dist/`. For local review, if Python 3 is installed:

       python -m http.server 8000 --bind 127.0.0.1 --directory dist

   Open `http://127.0.0.1:8000`. Stop the server with Ctrl+C.

4. For browser behavior, use the existing Playwright suite (`npm run test:e2e`)
   with Chromium/WebKit when available; see the [mobile testing notes](README.vi.md#kiểm-thử-giao-diện-mobile).
   Use a fresh test context and fictional inputs, never your personal saved CVs.
   Note any unavailable check in the PR rather than claiming it passed.

## Verification and boundaries

Read [AGENTS.md](AGENTS.md) and the relevant existing verification guides:

- [Bullet hierarchy and layout](verification/bullet-layout/README.md)
- [Section outline and move dialog](verification/section-outline/README.md)
- [JSON transfer and recovery](verification/json-transfer/README.md)
- [Shared PDF originals and storage](verification/workspace-pdf-storage/README.md)

Preserve the privacy and data-loss boundaries documented in [README.md](README.md)
and [backup recovery](docs/backup-recovery.md). Keep editable drafts, saved
versions, original PDF bytes, import limits, split/restore behavior and
cross-tab storage rules intact unless the change explicitly addresses them
with appropriate proof. A successful export or import is not a reason to
delete the user's original or backup. Do not introduce telemetry, automatic
uploads, remote storage, credentials, unauthorized network calls or release
changes.

For behavior changes, include reproducible synthetic cases, relevant positive
and negative controls, and independent expected results. Important data
integrity or safety invariants need risk-appropriate formal verification;
prefer reusing the existing versioned checkers when their scope applies.
For documentation-only changes, check links, consistency and unchanged
application content instead. Explain the scope, commands, pass/fail results
and limitations; green CI alone is not proof of every behavior.

## Open a pull request

Push your feature branch normally and open a PR against `altsun/cv-studio:main`.
Do not force-push or bypass hooks. If the upstream changes, integrate its
current tip normally or discuss a separate branch. Preserve author,
copyright and license attribution; use your own signing identity where
applicable and disclose signature evidence gaps rather than sharing a key.

Describe the problem, the change, synthetic reproduction and verification
results. Mention relevant risk and anything not run. Do not include real
résumé data in the PR, screenshots, or logs.

Maintainers handle the current exact-HEAD CI and independent review gates
under the shared policy; contributors do not need to buy a private review
service or use a designated AI tool. Existing CI may run when the PR opens;
do not trigger release or production deployment yourself. Merge and release
decisions remain with the maintainers.

Contributions are offered under the [MIT License](LICENSE).
