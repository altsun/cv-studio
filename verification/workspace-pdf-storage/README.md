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
