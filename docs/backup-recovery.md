# Recover oversized CV Studio backups offline

[Tiếng Việt](backup-recovery.vi.md)

Use Node.js 24 or later. These commands use only the files in this checkout
and Node's standard library. There is no installation, network access, upload,
or connection to browser storage. Keep unencrypted backups and split files
out of Git and shared folders.

```sh
node tools/recover-backup.mjs check "cv-studio-backup-recovery.json"
node tools/recover-backup.mjs split "cv-studio-backup-recovery.json" "recovered-cvs"
```

- `check` validates an app-generated UTF-8 backup with CV Studio's v1 parser
  and reports the plan without writing. Legacy versionless v1 exports are
  accepted; outputs always declare version 1. The tool does not repair
  malformed input or authenticate a backup or embedded PDF.
- `split` requires a **new** output directory and never modifies the input.
  It writes `import-*.json` at most 24 MiB **including** the JSON envelope,
  measured as UTF-8 bytes. It packs whole documents in their original order
  among importable documents, preserving drafts, hidden sections, versions,
  and embedded original PDFs without normalization. `manifest.json` maps
  each file to 1-based positions in the source, including duplicate names
  or IDs, and records exact file sizes. No names or document data are logged.
- Wait for the command to finish and check the manifest before importing.
  On exit 0, all documents fit. Exit 2 means processing completed but at
  least one CV cannot be imported directly (see below). Exit 1 means failure;
  do not use partial outputs. Retry in a new directory. Keep the source until
  you have verified the recovered copies. On Windows, use a folder restricted
  to your account: POSIX permission modes don't configure Windows ACLs.

Split files preserve each document exactly as represented in the source JSON,
including its layout metadata. CV Studio validates whether that metadata still
matches the text when you import a part. If not, the editor opens the same text
without unverified nesting; the archived record is not rewritten.

## When one CV is too large

If a compact v1 backup with just that CV still exceeds 24 MiB, splitting by
document cannot make it importable. The tool saves the **whole** document in
`oversized-recovery-*.json`, flags it in the manifest, and still exports
importable documents separately. Do not select the oversized file in CV Studio.
A version or PDF is not detached, truncated or silently discarded. The original
backup and the isolated recovery file are the lossless copies; restoring the CV
inside the app requires a separate supported recovery path. Changing the
filename does not change the size gate.

Import the `import-*.json` files individually in CV Studio, in numbered order.
The app creates fresh IDs and can normalize legacy layouts/languages as usual.
This tool preserves those fields in the exported files but does not change
the importer. Passing the file-size gate does **not** guarantee a save:
a browser's storage quota can be smaller than 24 MiB, and several individually
eligible files may exceed it together. Don't remove existing CVs to free space
without making and checking a backup. If the browser rejects a save, keep the
original and split files. The CLI processes the backup in memory; use a machine
with enough free memory and disk space.

### Resume after a failed import

Import one file at a time. Use the manifest as a checklist and mark each file
only after confirming that its copies appear in the CV list and still appear
after a reload. If a later file fails, previously saved copies remain. Resume
from the first unconfirmed file **only after checking that it did not save**.
The app does not track which parts were imported: replaying a saved file
creates duplicates. If you cannot tell whether a file saved, stop and compare
the workspace with the manifest and source rather than replaying the set.
