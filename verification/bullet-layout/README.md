# CV bullet hierarchy and layout / Cấp gạch đầu dòng và bố cục CV

Run / Chạy: `node verification/bullet-layout/check.mjs` (also included in `npm test`).
The checker compares the production transformations with a reference over explicit
line identities. It exhausts reachable states with up to five distinct rows,
different leading whitespace, and a prose row. At each state it checks insertion,
deletion, indent, and outdent, including redundant or disallowed actions.

- No nesting comes from whitespace. A child has an explicit prior root in the
  same uninterrupted list, with no grandchildren.
- Deleting a parent never moves its children under an unrelated preceding root.
  The original text remains in order; only grouping metadata changes.
- The checked model reached **1,346 states** and **21,432 transitions**.
  **Five negative controls** were rejected (infer from whitespace, adopt orphan,
  add a grandchild, cross prose, or lose a deliberate child).

This is a bounded state check, not a proof for arbitrary textarea events, IME,
copy/paste, browser/PDF geometry or storage capacity. Separate unit tests cover
CRLF, duplicate line ambiguity, inline edits and transfer. Browser regressions
use only synthetic resumes, compare imported and typed geometry in NodeFlair,
exercise buttons and reload, check multipage print layout, and compare the
downloaded original PDF bytes with the synthetic input. If an unsupported text
edit cannot identify line identity safely, ambiguous nesting is dropped rather
than attaching a child to a guessed parent.

Mô hình riêng dùng danh tính từng dòng, duyệt tất cả trạng thái trong phạm vi
tối đa năm dòng. Không tạo cấp từ khoảng trắng, không có cấp cháu, và xoá dòng
cha không chuyển con sang một cha khác. Kết quả: **1.346 trạng thái, 21.432 chuyển
tiếp**, loại được **5 đối chứng sai**. Giới hạn: mô hình không kiểm chứng mọi
kiểu nhập liệu, kết xuất PDF hay hạn mức lưu trữ; các luồng giao diện và PDF có
bộ hồi quy riêng với dữ liệu giả.

The same command verifies the exact PR branch preview opt-out without changing
`main` deployment behavior. It rejects three invalid configurations: preview
enabled, an overlapping glob, or blocking `main`. This is a static check of
repository configuration; it does not invoke Vercel or deploy anything.

The preview regression waits for measurable geometry after a mobile tab switch.
It still compares every measured bullet to the same expected offset, rather than
skipping or retrying a failed geometric comparison. The checker covers 24 geometry
samples, rejecting zero-sized layout and stale-content controls. This models
selection of the measurement, not browser scheduling.

Sixteen bounded formatting/replacement cases also check that the editor's
explicit Bold action retains a fully selected parent or child label only when
the new text is exactly the old label wrapped in bold markers. A genuine
replacement or deletion must still detach the relationship; pasting text that
happens to contain the same markers is not treated as a toolbar action.

The separator check covers 162 combinations of supported horizontal whitespace,
vertical boundaries, literal bullet markers and prefixes. It rejects ASCII-only
and multiline whitespace controls. Horizontal spaces alone never create nesting.
