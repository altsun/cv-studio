# Shared PDF originals in browser storage / Dùng chung PDF gốc khi lưu cục bộ

Run / Chạy: `node verification/workspace-pdf-storage/check.mjs` (also in `npm test`).

The private localStorage codec stores an identical PDF original once per CV
when multiple snapshots refer to it. The in-memory model and external v1
backup use complete PDF data URLs. A distinct original is never replaced by
another document's or version's bytes. Legacy plain workspaces still open.
Malformed private references fail closed rather than silently removing an
original. The existing one-key Web Lock and compare-and-write remain in place.

The finite model checks 480 states (one or two CVs, up to four snapshots per
primary CV, with absent, identical, or distinct originals). For every case
it checks exact round-trip of fields and bytes, stable encoding, one stored
copy per distinct original per CV, independent v1 restore, and successful,
failed-quota and stale atomic write outcomes. Six malformed-reference
negative controls are rejected. This is not a proof of browser storage quotas,
backward compatibility with an older running build after rollback, or all
browser crash/recovery behavior. Export v1 JSON before switching builds.
Browser regression saves and reloads a named version of a synthetic original (2 MiB in Chromium, 1 MiB in WebKit) and checks the exported draft and version both contain exact bytes;
another regression checks corrupt local data is not overwritten.

Mô hình hữu hạn kiểm tra 480 trạng thái: dữ liệu khôi phục đúng từng byte,
mỗi PDF gốc giống nhau chỉ có một bản lưu trong một CV và JSON v1 vẫn đầy đủ.
Sáu đối chứng tham chiếu hỏng bị từ chối. Hồi quy trình duyệt dùng dữ liệu
giả 2 MiB trên Chromium và 1 MiB trên WebKit để kiểm tra lưu, tải lại và xuất JSON; không khẳng định hạn mức
lưu của mọi thiết bị. PDF khác nhau vẫn tính vào hạn mức; JSON v1 không đổi
cách đóng gói và có thể lớn hơn dữ liệu lưu trong trình duyệt.

## Version boundary / Ranh giới giữa hai bản ứng dụng

The new reader selects v2 if present, otherwise a v1 snapshot. The first v2
write compares both the absence of a competing v2 writer and the unchanged
v1 snapshot while holding the same cross-tab lock. Later v2 writes compare
v2 only; only the v2 key can be written by the new code. The empty v2 workspace
is a committed state, not a signal to resurrect v1. A failed migration writes
neither key. An obsolete bullet link may be removed from legacy input, but
the body's text, other CVs and saved versions are not rewritten in the old key.

The same command checks 72 bounded read/commit outcomes over old/new edits
and write failures, and three negative controls. Browser regressions exercise
legacy import, a simulated legacy-only write on rollback, stale bullet links,
a quota failure with the export still available, and raw snapshot recovery when
v2 cannot be decoded. Both keys share the origin's browser quota, so the first
copy is not guaranteed to fit; migration does not delete v1 to make room. This
checks separation and preservation within the shared Web Lock model, not
arbitrary developer-tools writes, browser eviction, or automatic merging of
edits across versions.

## Recovery exports and PDF import transactions

The same command checks 96 export states (readable/unreadable, raw absent or
present including empty input, empty/populated document sets, active present or
missing) and 24 PDF transaction states (same, different or detached document;
saved, conflicting, unavailable or unreadable writes). Ordinary v1 exports
contain exactly the requested in-memory CVs. Only the explicit raw action
returns the saved unreadable snapshot. A failed PDF creation or version import
does not add anything to the workspace. Success preserves the original PDF
bytes and any unrelated CV. Three weakened controls (raw on normal export,
optimistic version commit and optimistic new-CV commit) must fail.

Browser regression uses synthetic JSON and a generated PDF. The bounded model
assumes a shared lock, synchronous compare-and-write, and atomic Storage writes;
it does not prove native quota limits, restoration into an older build, or
what survives browser eviction. / Kiểm tra 96 trạng thái xuất và 24 trạng thái
nhập PDF; loại ba đối chứng sai. Không khẳng định hạn mức mọi trình duyệt.

## PDF inputs while saving and v1 rollback edits

For PDF commits, controls containing submitted values stay disabled while the
shared lock is pending and become editable again after failure, without
clearing the submitted values. Browser tests hold a real lock while attempting
both a new CV and a version, then simulate a refused write. The JSON-transfer
handler checker explores four version outcomes and rejects a weakened input
freeze; it also checks the creation review field while queued.

The external v1 JSON carries an exact body witness for entries with nesting.
The checker covers 40 round trips with draft and saved-version edits, duplicate
labels, and direct or split JSON. A matching witness retains valid links;
an edited body drops its links rather than guessing the parent. The check
rejects a variant that trusts indices without the old body. It assumes an
older editor preserves the witness or drops it, not that it can authenticate
arbitrary hand-edited JSON. The witness is never needed in local storage.

Khi đang chờ lưu PDF, ô nhập tạm thời không sửa được; nếu lỗi, giá trị vẫn còn
và có thể sửa tiếp. Có 40 ca chuyển JSON qua bản cũ: bỏ liên kết thụt lề nếu
nội dung đã đổi, giữ chữ, thứ tự và phiên bản. Dấu đối chiếu chỉ nằm trong JSON.

Archival preservation is separate from editor normalization: 12 cases verify
that normal and oversized split parts retain original draft/version metadata
with matching, absent, or stale body witnesses. The editor still drops
unverified links on import. A mutant that normalizes records before splitting
must fail. The result compares JSON values, not whitespace or key formatting.
