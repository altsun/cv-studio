# Contributor recognition L1 evidence

Exact base: `7a61ff9ab1b0fb588c9aafa503051e8b6de34a99`. Maintained main branch; GitHub pull metadata read through authenticated connector, confirmed merged=true, author @hdphuc201, base=main, merge commit as listed. Literal independent receipt:

- [#42](https://github.com/altsun/cv-studio/pull/42) — `3dbfafbcd3392e89f9935af5ecf76dbfcc80d76b`
- [#43](https://github.com/altsun/cv-studio/pull/43) — `dc79e5f7600b94d20b9aa5d20b6f266d53b023c2`

The checker verifies exact path set, reversible insertion and unchanged README bytes, one contributor identity per README and exact PR links against the frozen literal receipt; local merge ancestry is checked separately. Other tracked paths/modes are preserved. Positive/negative controls check actual predicate. This is scoped L1 documentation evidence, not an authentication or live GitHub verification claim. No avatar request, live workflow, runtime test or release authority.

Existing CV Studio PR tests and Vercel checks may apply. ScanCode is main-push/dispatch only; Vercel existing auto-CD scope must be reviewed before merge.

Native Windows CPython 3.12.0: `python -I -B verification/contributor-recognition-20261229/check.py --staged` exit 0; one positive candidate, six named refusal controls (extra/missing paths, duplicate/wrong contributor, wrong PR, unrelated edit), all merged commit ancestry checks pass. Optimized `python -I -B -O verification/contributor-recognition-20261229/check.py --staged` explicit refusal exit 1. `git diff --cached --check` exit 0. After signing, replay checker with `HEAD`. No runtime or provider execution, live avatar fetching or deployment.
