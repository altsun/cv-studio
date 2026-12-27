---
name: Résumé import / export bug report
about: Report a privacy-safe bug in PDF import, JSON backup/restore, recovery, or sharing
title: "[import/export]: "
labels: ["bug"]
assignees: ""
---

> **Privacy warning — do not attach real personal data.**
>
> CV Studio JSON exports and `-recovery.json` files are **not encrypted** and may contain contact details, hidden sections, version history, and the original PDF. Do **not** attach:
> - Real résumés (PDF or JSON)
> - Raw recovery files or `-recovery.json` backups
> - Private share links (anyone with a link can read it)
> - Credentials, tokens, or real contact information (email, phone, address)
>
> Replace everything with **fictional, synthetic data** before submitting.

## Environment

- **App / build:** (e.g. hosted URL `https://cv-studio-phi.vercel.app/` or local commit SHA)
- **Browser & version:** (e.g. Chrome 131 / Firefox 133 / Safari 18)
- **OS:** (e.g. macOS 15 / Windows 11 / Ubuntu 24.04)

## Operation

Which action triggered the problem? (Check or edit as needed)

- [ ] Import PDF
- [ ] Export this CV (JSON)
- [ ] Back up all (JSON)
- [ ] Import file (JSON)
- [ ] Oversized backup / recovery splitter (`docs/backup-recovery.md`)
- [ ] Download raw recovery data
- [ ] Share link

## Expected behavior

Describe what should have happened.

## Actual behavior

Describe what happened instead, including any exact error message (with personal filenames, paths, or values redacted).

## Fictional reproduction steps

1. Create or load a **fictional** résumé (see example below).
2. Perform the exact sequence of actions.
3. Observe the result.

### Example: safe vs. unsafe details

- **Safe (fictional):** Name `Alex Example`, email `alex@example.invalid`, phone `+1 555 0100`, employer `Northwind Demo Corp`, file name `sample-cv-synthetic.json`.
- **Unsafe (do not post):** Real full name, personal email/phone/home address, actual employer history, private share URL, or unredacted `-recovery.json` / original PDF.

## References

- [README — Résumé data & privacy notes](https://github.com/altsun/cv-studio/blob/main/README.md#r%C3%A9sum%C3%A9-data)
- [Backup recovery guide](https://github.com/altsun/cv-studio/blob/main/docs/backup-recovery.md)
- [JSON transfer verification guide](https://github.com/altsun/cv-studio/blob/main/verification/json-transfer/README.md)
- [Workspace PDF storage verification guide](https://github.com/altsun/cv-studio/blob/main/verification/workspace-pdf-storage/README.md)

## Privacy checklist

- [ ] All attached snippets, screenshots, and steps use fictional/synthetic data only.
- [ ] No real résumé PDF, raw recovery file, private share URL, credential, or contact detail is included.
