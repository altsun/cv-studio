# Phục hồi backup CV Studio quá lớn, không cần mạng

[English](backup-recovery.md)

Dùng Node.js 24 trở lên. Công cụ chỉ cần các tệp trong repo và thư viện chuẩn
của Node, không cần cài gói, không truy cập mạng, không tải tệp lên và không
đụng vào dữ liệu lưu trong trình duyệt. JSON không mã hóa; đừng đưa backup
hay các tệp đã chia lên Git hoặc thư mục chia sẻ.

```sh
node tools/recover-backup.mjs check "cv-studio-backup-recovery.json"
node tools/recover-backup.mjs split "cv-studio-backup-recovery.json" "recovered-cvs"
```

- `check` dùng bộ kiểm tra v1 của CV Studio cho backup UTF-8 do ứng dụng xuất,
  rồi báo cách chia mà không ghi tệp. Nhận cả bản v1 cũ không có trường
  `version`; mọi tệp đầu ra đều ghi version 1. Công cụ không sửa backup lỗi
  hoặc xác thực nguồn gốc backup hay PDF nhúng.
- `split` yêu cầu **thư mục đầu ra chưa tồn tại** và không sửa tệp nguồn.
  Mỗi `import-*.json` không quá 24 MiB tính theo byte UTF-8, gồm cả phần
  cấu trúc JSON. Công cụ chỉ chia giữa các CV, giữ thứ tự những CV nhập
  được, bản nháp, mục ẩn, lịch sử phiên bản và PDF gốc nhúng. `manifest.json`
  ghi kích thước và vị trí từ 1 của từng CV trong backup, kể cả tên hay ID
  trùng. Không in tên hoặc nội dung CV.
- Đợi lệnh chạy xong và kiểm tra manifest trước khi nhập. Mã thoát 0: tất cả
  CV vừa giới hạn. Mã 2: đã xử lý xong, nhưng có CV quá lớn (xem bên dưới).
  Mã 1: lỗi; không dùng tệp ghi dở, hãy chạy lại vào thư mục mới. Giữ backup
  gốc cho tới khi đã kiểm tra bản phục hồi. Trên Windows, chọn thư mục chỉ
  tài khoản của cậu có quyền đọc; chế độ quyền POSIX không thiết lập ACL Windows.

Bản chia giữ nguyên dữ liệu của mỗi CV trong JSON nguồn, kể cả dữ liệu bố cục.
Khi nhập một phần, CV Studio kiểm tra dữ liệu bố cục có còn khớp nội dung không.
Nếu không khớp, ứng dụng giữ nguyên nội dung và bỏ thụt lề chưa xác nhận; tệp
sao lưu không bị sửa.

## Nếu chỉ riêng một CV đã quá lớn

Khi một tệp v1 gọn nhất do công cụ xuất cho đúng một CV vẫn quá 24 MiB, chia
theo CV không thể làm nó nhập được. Công cụ lưu **nguyên CV** đó vào
`oversized-recovery-*.json` và đánh dấu trong manifest; các CV đủ nhỏ vẫn
được xuất riêng. Đừng chọn tệp quá lớn trong CV Studio. Không tách, cắt hay
bỏ phiên bản/PDF. Giữ backup gốc và tệp recovery để bảo toàn dữ liệu; muốn
khôi phục CV này vào ứng dụng cần một cơ chế phục hồi khác được hỗ trợ.
Đổi tên tệp không thay đổi giới hạn.

Nhập lần lượt các tệp `import-*.json` theo số thứ tự. CV Studio vẫn cấp ID
mới và có thể chuẩn hóa giao diện/ngôn ngữ từ bản cũ như bình thường. Công cụ
giữ nguyên các trường trong tệp, không sửa bộ nhập của ứng dụng. Tệp dưới
24 MiB **không đảm bảo lưu được**: dung lượng lưu trữ của trình duyệt có thể
thấp hơn 24 MiB và nhiều tệp nhỏ cộng lại vẫn có thể vượt quota. Đừng xóa
CV đang có để giải phóng chỗ trước khi kiểm tra bản sao lưu. Nếu trình duyệt
không lưu được, giữ cả backup gốc và tệp đã chia. Công cụ xử lý backup trong
RAM; chọn máy còn đủ bộ nhớ và dung lượng đĩa.

### Tiếp tục sau khi nhập lỗi

Nhập từng tệp một. Dùng manifest làm danh sách kiểm tra: chỉ đánh dấu một tệp
sau khi thấy các bản sao trong danh sách CV và xác nhận chúng vẫn còn sau khi
tải lại trang. Nếu tệp sau bị lỗi, các bản sao đã lưu trước đó vẫn còn. Chỉ
tiếp tục từ tệp đầu tiên chưa xác nhận **sau khi kiểm tra rằng nó chưa được lưu**.
Ứng dụng không theo dõi tệp nào đã nhập: nhập lại tệp đã lưu sẽ tạo bản trùng.
Nếu không chắc tệp đã lưu hay chưa, hãy dừng và đối chiếu danh sách CV với
manifest và backup gốc thay vì nhập lại từ đầu.
