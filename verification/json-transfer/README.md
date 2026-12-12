# Manual JSON transfer: bounded verification

Run from the repository root:

```sh
node verification/json-transfer/check.mjs
npm run test:e2e -- tests/json-transfer.spec.js tests/section-fields.spec.js
```

**Properties.** Single-CV export serializes exactly the active CV and its
history; full export preserves the ordered workspace. For import, a successful
write appends new documents, preserves existing documents in place, and
selects the first copy. Failed writes, empty imports, and ID collisions must
not publish a new workspace; invalid input must not call the writer.

**Method and result.** Enumerate all lists of up to three documents drawn from
four symbolic local IDs, all valid initial selections, both export scopes, and
both storage outcomes. Compare the app's exported functions with an oracle
using ordered suffix/prefix checks and independent collision detection. All
202 export states and 17,170 import transitions matched. Replacement of
existing documents and publication after a failed write were both rejected.

**Limits.** The model assumes already-normalized incoming documents, a valid
existing workspace, one serialized storage write. Cross-tab scheduling is verified separately below. It does not verify browser quotas, file-picker behavior or access
control. Browser tests separately cover a round trip between independent
browser contexts at 320 px, version history, action spacing and simulated
storage failure. JSON is unencrypted and is never uploaded by this flow.

**Recovery size policy.** The verifier also checks both download scopes at six
boundary and representative sizes, including exactly 24 MiB and one byte over.
There must always be a download plan for serialized data. Above the limit it
uses a recovery filename and flags that direct import is unavailable; the
import size gate remains unchanged. Twelve cases passed and the blocked-export
and cap-bypass negative controls were both rejected. The browser regression
downloads a synthetic oversized live CV, verifies that the complete version
note survives in the file, and confirms the import picker still rejects it.
The size policy does not increase browser memory or storage capacity.

**Two tabs.** The editor acquires a single exclusive same-origin [Web Lock](https://www.w3.org/TR/web-locks/)
for workspace writes, then compares the exact persisted string to the tab's
last successfully loaded/written snapshot. All normal autosaves, JSON imports,
and deletes use that boundary. A failed comparison must not write or advance
the tab's snapshot; unsaved edits remain available in a JSON backup. The
model passes 2,772 interleavings with zero or one simulated storage failure.
It rejects both an unconditional write and a write using a stale read taken
outside the lock. The browser regression uses two pages in one context and
exercises both a stale JSON import and a stale edit, then retries after reload.

The model assumes participating tabs use the same origin and lock, and only
one callback is inside the lock at a time. It does not protect against old
app versions that do not take the lock. Users should reload old tabs when
upgrading. Browsers without Web Locks cannot persist workspace changes;
the in-memory editor and JSON export still work.

**Queued writes.** The presentation checker exhausts 728 combinations of
pending operation lists (zero to five autosave, import or delete requests)
and whether there are unsaved edits. Every outstanding kind stays visible,
and leaving is guarded whenever at least one operation is pending or there
are unsaved edits. Both mutations (hiding import/delete, and dropping
protection for unsaved changes) are rejected. A browser regression holds the
real workspace lock in a second tab, queues both a JSON import and a
confirmed deletion, then checks pending state, unload cancellation and final
status when the lock is released. Navigation prompts are best effort:
browsers may suppress them, particularly on mobile or without interaction.

### Queued undo/redo and deletion follow-up

Run `node verification/json-transfer/check.mjs`. The final checker executes
the production autosave, version-form and deletion handlers in a Node VM with
a controlled storage/lock/DOM boundary. It exhausts 12 version-submit cases
(live, removed, or same-ID replacement target × changed/unchanged version ×
confirmation choice) and 6 save/delete cases (the same three target states ×
both completion orders). It verifies that pending autosave clears old success;
the obsolete form cannot mutate or close and keeps both entered fields; and a
canceled deletion neither mutates nor silently retargets the workspace, with a
notice that remains visible after autosave. All 18 cases pass. Mutating away
each of the three safeguards is detected.

The checker does not model all browser events, native dialogs, reload timing,
or more than one save and one delete in this final section. Playwright tests
hold a real Web Lock in another tab to check the redo/reload gap, deleted-form
submission, and cancellation after undo. The earlier two-tab snapshot and
pending-write models are unchanged.


### History targets and modal-safe failure

Run `node verification/json-transfer/check.mjs`. The checker exercises the
production handlers in a bounded VM model: four ways the confirmed CV content
can change before delete (unchanged, label, draft, or history); sixteen history
cases (four target dispositions × two actions × clean/dirty draft); and four
import-feedback cases (modal open/closed × notice present/absent). The checked
properties are that deletion cannot remove newly added content, an absent
target cannot be restored, a change of selection never moves a new version to
another CV, and rejection does not replace existing modal controls. Four
negative controls remove individual safeguards and must fail. The checker
passes all 24 cases and rejects all four negative controls.

The model substitutes storage and DOM primitives and doesn't prove browser
focus, layout, or multiple simultaneous imports. The two-tab browser tests
exercise both the pending Web Lock and release paths with real browser
storage.

### Stale section picker and version form leave warning

Run `node verification/json-transfer/check.mjs`. The bounded checker executes
the production picker for all seven section choices across five target
states: unchanged, switched, removed, no active CV, or replaced with a new
object of the same ID. Only the original still-active document may change;
refusal must leave documents untouched and show feedback.

The checker also executes the production form input and leave-guard handlers
for all 32 combinations of modal visibility, edited number, edited note,
pending write, and unsaved workspace. An open edited form must keep the leave
warning after the write queue drains and the workspace becomes clean;
restoring the suggested number and blank note removes the form's contribution
to the warning. All 67 cases pass and all three mutation controls are rejected.

The model uses mocked DOM/storage and does not prove a browser will display
its native warning (that depends on browser policy). Playwright supplements it
with real Web Locks in two tabs and checks that the app cancels a synthetic
beforeunload event while the edited form is open. A warning is not autosave:
the form fields are not in a JSON backup, and closing the modal explicitly
still discards them.

### Target of an imported PDF/text version

Run `node verification/json-transfer/check.mjs`. The checker exercises the
shared import review handler across three input shapes (text, PDF with
extracted text, image-only PDF) and six target states (same, switched, deleted
with another selected, no remaining CV, same-ID replacement, no initial CV).
Only the original live and still-selected CV can receive a version. A stale
action cannot replace the review or discard its edits; creating a separate CV
still uses the reviewed content. Both destinations retain the unmodified original
for PDFs, with or without extracted text. All 18 cases pass; both unguarded
controls and the control dropping the editable PDF's original fail. This is
bounded to the mocked review UI and its transitions:
PDF parsing and actual Web Lock timing are not modeled. Browser tests cover
the shared handler with a text file, using real lock contention for the two
stale-target cases; the existing PDF integration separately checks parsing.

### Offline recovery split

`node verification/json-transfer/check.mjs` runs the recovery checker against the
actual splitter. For every list of 1–4 synthetic documents from three payload
shapes and byte caps around singleton/full thresholds, an independent oracle
enumerates all ordered partitions of individually eligible CVs. It verifies
lossless conservation (including duplicate labels/IDs, hidden fields, embedded
PDF strings and history), eligibility, in-order grouping, minimum number of
import files, exact UTF-8 byte size and v1 parser acceptance. All **894** states
passed; three mutants (wrong byte units, dropped oversized records and removed
history) were rejected.

`npm test` separately exercises real 24 MiB and one-byte-over inputs, a single
CV whose own embedded PDF strings exceed 24 MiB, disk-based multi-file recovery,
invalid input, CLI exit status and refusing existing output paths. The proofs
are finite and do not model malformed hand-written JSON outside the app export
contract, OS permission enforcement, crashes, actual PDF rendering, browser
storage capacity or interrupted imports.

The PR branch `fix/offline-cv-backup-recovery` has an exact-branch Vercel
preview opt-out. The verifier checks the branch opt-out and rejects explicit
main or wildcard disables, without pinning build settings or unrelated branch
entries. It neither contacts Vercel nor acts as a deployment gate.

The same command checks **54** bounded single-writer import observations:
three starting counts, three part sizes, three commit states, and both
success-text states. The browser regression waits for the exact persisted
count per part before reloading. The status-only mutant is rejected because
a previous success message can remain after a later import starts or fails.
This check does not model another writer changing the count or actual browser
scheduling.
