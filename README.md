# CV Studio

[![GitHub Sponsors](https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/altsun)

[Support this project on GitHub Sponsors](https://github.com/sponsors/altsun)

[Tiếng Việt](README.vi.md)

CV Studio is a web app for creating and editing résumés in English or Vietnamese. Preview your layout as you edit and export an A4 PDF.

[Open CV Studio](https://cv-studio-phi.vercel.app/)

## Features

- Start from an industry-specific template or import a PDF.
- Open the Section outline to find a section or move it directly to a new position.
- Switch layouts, preview page breaks, and export an A4 PDF.
- Typed and PDF-imported résumés follow the selected template in the editable preview and new exports. Place the cursor in a bullet and use **Indent bullet** / **Outdent bullet** for one child level. Deleting a parent promotes its children without moving or deleting their text. Newly imported PDFs stay available unchanged under **Original PDF** when saved; older imports that did not store the original cannot reconstruct it. Large originals still count towards the browser storage and backup limits.
- Save and compare versions, back up your data, and restore it later.
- Check your résumé against keywords in a job description and share a copy via a link.

## Run locally

Install Node.js 24 or later and npm. Run these commands from the project directory.

```sh
npm ci
npm test
npm run build
```

The build output is in `dist/`. Serve that directory with a static HTTP server. If you have Python 3, run `python -m http.server 8000 --bind 127.0.0.1 --directory dist` and open [localhost:8000](http://127.0.0.1:8000).

## Résumé data

Drafts and version history are stored in your browser. Use **Export this CV (JSON)** to move the open CV and its saved versions, or **Back up all** to copy the entire workspace. On the other device, use **Import file** and select the JSON; the app adds copies without overwriting existing CVs, even when their names match. This is manual transfer, not automatic sync. No account or server is required. Use a current browser on HTTPS for safe local saving. If another tab saves first, back up any unsaved edits in the stale tab before reloading it and retrying the import. Files over 24 MiB still download as complete `-recovery.json` files for safekeeping, but the file picker cannot import them. If only the combined backup exceeds the limit, export the CVs individually. JSON files are not encrypted and can include contact details, hidden sections and the original PDF; keep them private. New share links contain only the visible editable résumé and its layout settings, excluding hidden or empty sections, the original PDF, and version history. Review the exact sharing scope before creating the link. Anyone with the link can read its contents; it is not encrypted. Previously created links still open, but may contain hidden information from the old format. Backup files still contain complete drafts and saved versions.

When one résumé and its versions share an original PDF, the browser workspace keeps one local copy per distinct original in that résumé. Version 1 JSON backups remain self-contained and include the original in each relevant snapshot; their size can still exceed the import limit. Other distinct PDFs still count against browser storage.

The new editor stores its workspace separately from older builds. On first open it copies a readable legacy workspace without overwriting it; thereafter each build has its own edits. An older build shows its last legacy workspace, not later edits in the new one. Use a v1 JSON backup to carry data across builds intentionally. If the first copy cannot fit in browser storage, the legacy workspace remains intact and you can export it from the new editor; it has not been saved to the new workspace yet. If the stored workspace cannot be read, **Download raw recovery data** preserves its raw bytes; that file is not directly importable. The ordinary JSON export buttons cover only the CVs editable in this session and do not overwrite those bytes. **Delete resume** only removes the CV and its versions from the current editor. A legacy copy, if present, remains in the older workspace.

The 24 MiB picker limit is separate from browser storage quota. A v1 backup below that limit may still fail in an older build because that build stores a copy of the original in every version. Check that your CV and versions reopen after restoring before removing the backup. The splitter cannot divide one CV's history across files. If saving a newly imported PDF fails, it does not add the CV or version to the workspace; keep the source PDF and free space or try another browser.

A v1 backup retains nested bullets if their entry text is unchanged. If an older editor changes the text or drops the matching body information, importing the file keeps every line and flattens that entry’s nesting rather than attaching bullets to the wrong heading. The extra backup text does not count toward local browser storage.

To split an oversized recovery backup offline without losing drafts, versions, or original PDFs, see [Backup recovery](docs/backup-recovery.md).

## Contributing

Open an issue to report a bug or submit a pull request. If you attach a résumé to an import or export bug report, use fictional data.

Read the [contributor guide](CONTRIBUTING.md) for local setup, privacy-safe examples, and verification.

## Contributors

[![Repository contributors](https://contrib.rocks/image?repo=altsun/cv-studio)](https://github.com/altsun/cv-studio/graphs/contributors)

Thanks to the community contributors whose pull requests have been merged:

- [@Song-d-s](https://github.com/Song-d-s) — privacy-safe bug report template for résumé import/export ([#28](https://github.com/altsun/cv-studio/pull/28)).
- [@THEclaudi1](https://github.com/THEclaudi1) — bilingual canonical and alternate metadata tests ([#34](https://github.com/altsun/cv-studio/pull/34)).
- [@hdphuc201](https://github.com/hdphuc201) - editor language synchronization tests ([#42](https://github.com/altsun/cv-studio/pull/42)) and localized example Studio destination tests ([#43](https://github.com/altsun/cv-studio/pull/43)).

<!-- agent-ops:contributors:acknowledged-ids=83865270,110221789,362055748 -->
<!-- agent-ops:contributors:start -->
- [@atomic-10](https://github.com/atomic-10) ([#50](https://github.com/altsun/cv-studio/pull/50)) <!-- contributor-id:364823156 -->
- [@Yheo-Nr1](https://github.com/Yheo-Nr1) ([#32](https://github.com/altsun/cv-studio/pull/32)) <!-- contributor-id:193415854 -->
<!-- agent-ops:contributors:end -->

## License

[MIT](LICENSE)
