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
existing workspace, one serialized storage write, and no concurrent-tab
writes. It does not verify browser quotas, file-picker behavior or access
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
