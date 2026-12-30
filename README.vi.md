# CV Studio

CV Studio là ứng dụng web tạo và chỉnh sửa CV bằng tiếng Việt hoặc tiếng Anh. Bạn có thể xem trước bố cục và xuất PDF khổ A4.

[Dùng CV Studio](https://cv-studio-phi.vercel.app/)

## Tính năng

- Tạo CV từ mẫu theo ngành hoặc nhập từ PDF.
- Dùng Mục lục để tìm mục hoặc chuyển mục thẳng đến vị trí mới.
- Đổi bố cục, xem trước theo trang và xuất PDF A4.
- CV tự tạo và CV nhập từ PDF dùng lề của mẫu đang chọn trong bản xem trước có thể chỉnh sửa và PDF xuất mới. Đặt con trỏ ở dòng gạch đầu dòng rồi dùng **Thụt vào** / **Thụt ra** cho tối đa một cấp con. Xoá dòng cha đưa các dòng con lên cấp chính mà không đổi thứ tự hay mất nội dung. Bản PDF nhập mới được giữ nguyên tại **PDF gốc** nếu lưu thành công; ứng dụng không thể khôi phục tệp gốc không được lưu từ các lần nhập cũ. Tệp PDF lớn vẫn tính vào giới hạn lưu trữ và sao lưu.
- Lưu, so sánh phiên bản, sao lưu và khôi phục dữ liệu.
- Đối chiếu từ khóa với mô tả công việc và chia sẻ bản sao CV qua liên kết.

Trong cùng một CV, bản nháp và các phiên bản dùng chung chỉ một bản lưu trình duyệt cho mỗi PDF gốc giống hệt nhau. JSON v1 vẫn chứa đủ PDF gốc cho từng bản nháp và phiên bản; tệp sao lưu vẫn có thể vượt giới hạn nhập. Các PDF gốc khác nhau vẫn tính vào giới hạn lưu trữ.

Trình chỉnh sửa mới lưu riêng với bản cũ. Lần mở đầu tiên, ứng dụng sao chép kho dữ liệu cũ nếu đọc được và không ghi đè lên đó. Sau khi quay về bản cũ, cậu chỉ thấy dữ liệu thuộc bản cũ; các thay đổi ở hai bản không tự gộp. Dùng JSON v1 nếu cần chuyển dữ liệu giữa hai bản. Nếu trình duyệt không đủ chỗ để sao chép, dữ liệu cũ vẫn nguyên và có thể xuất JSON; bản sao mới chưa được lưu. Nếu kho dữ liệu lỗi không đọc được, **Tải dữ liệu khôi phục thô** tải bản thô để phục hồi, không phải JSON v1 có thể nhập trực tiếp. Hai nút xuất JSON thông thường chỉ lưu CV đang chỉnh trong phiên này và không ghi đè dữ liệu thô. **Xóa CV** chỉ xóa CV và các phiên bản khỏi trình chỉnh sửa hiện tại; nếu còn bản sao trong kho cũ thì bản đó vẫn nguyên.

Giới hạn tệp 24 MiB khác với hạn mức lưu trữ của trình duyệt. JSON v1 dưới 24 MiB vẫn có thể không nhập được vào bản cũ, vì bản đó lưu lại PDF gốc cho mỗi phiên bản. Chỉ bỏ bản sao lưu sau khi mở lại và thấy đủ CV cùng các phiên bản. Công cụ chia tệp không chia lịch sử của một CV. Nếu không lưu được PDF mới nhập, ứng dụng không thêm CV hay phiên bản vào kho; hãy giữ tệp gốc và giải phóng dung lượng hoặc dùng trình duyệt khác.

## Chạy trên máy

Cài Node.js 24 trở lên và npm. Chạy các lệnh sau từ thư mục dự án.

```sh
npm ci
npm test
npm run build
```

Bản dựng nằm trong thư mục `dist/`. Phục vụ thư mục đó bằng máy chủ HTTP tĩnh. Ví dụ, nếu có Python 3, chạy `python -m http.server 8000 --bind 127.0.0.1 --directory dist` rồi mở [localhost:8000](http://127.0.0.1:8000).

## Kiểm thử giao diện mobile

Cài Python 3 và chạy từ thư mục dự án.

```sh
npm ci
npx playwright install --with-deps chromium webkit
npm run test:e2e
```

Playwright chạy `npm run build`, phục vụ `dist/` qua HTTP trên loopback và mở CV mẫu Công nghệ. CI hiện có chạy cả `npm test` và bộ kiểm thử Playwright.

Bộ kiểm thử dùng WebKit với cấu hình iPhone 13 và Chromium với cấu hình Pixel 7 để kiểm tra thao tác chạm. Các ca hover và focus bàn phím dùng cùng kích thước viewport với chuột và bàn phím. Kiểm thử lấy màu chữ và nền thực tế từ trình duyệt và áp ngưỡng WCAG AA 4,5:1 cho chữ tab.

Safari trên iPhone thật cần được kiểm tra riêng. Mở cùng CV mẫu trên iPhone, chạm qua lại giữa hai tab, kiểm tra chữ vẫn đọc rõ sau mỗi lần chạm và xác nhận chỉ panel tương ứng hiển thị. Ghi lại mẫu iPhone, phiên bản iOS và kết quả.

## Dữ liệu CV

Bản nháp và lịch sử phiên bản được lưu trong trình duyệt. Dùng **Xuất CV này (JSON)** để chuyển CV đang mở và các phiên bản đã lưu, hoặc **Sao lưu tất cả** để sao chép toàn bộ. Trên thiết bị kia, chọn **Nhập tệp** rồi mở tệp JSON; ứng dụng thêm bản sao, không ghi đè CV cũ dù trùng tên. Đây là chuyển thủ công, không phải đồng bộ tự động, và không cần tài khoản hay máy chủ. Để lưu an toàn, hãy dùng trình duyệt mới trên HTTPS. Nếu tab khác lưu trước, hãy sao lưu các chỉnh sửa chưa lưu ở tab cũ trước khi tải lại trang và nhập lại. Tệp trên 24 MiB vẫn tải xuống đầy đủ với đuôi `-recovery.json` để giữ dữ liệu, nhưng không thể nhập trực tiếp bằng nút Nhập tệp. Nếu chỉ bản sao lưu tổng vượt giới hạn, hãy xuất từng CV. Tệp JSON không mã hóa và có thể chứa thông tin liên hệ, mục ẩn và PDF gốc; hãy giữ tệp ở nơi riêng tư. Liên kết mới chỉ chứa nội dung CV chỉnh sửa đang hiển thị và bố cục, không chứa mục ẩn, mục trống, PDF gốc hay lịch sử phiên bản. Hãy xem trước phạm vi dữ liệu trước khi tạo liên kết. Bất kỳ ai có liên kết đều có thể đọc nội dung; dữ liệu không được mã hóa bảo mật. Liên kết cũ vẫn mở được nhưng có thể chứa mục ẩn theo định dạng cũ. Tệp sao lưu vẫn giữ đầy đủ bản nháp và các phiên bản đã lưu.

JSON v1 giữ bullet con nếu nội dung mục chưa đổi. Nếu sửa nội dung ở bản cũ hoặc mất dữ liệu đối chiếu, lúc nhập lại ứng dụng giữ nguyên mọi dòng và bỏ thụt lề của mục đó để tránh gắn nhầm bullet cha. Dữ liệu đối chiếu chỉ tính vào kích thước tệp sao lưu, không tính vào kho trình duyệt.

Để chia backup recovery ngoại tuyến mà không mất bản nháp, phiên bản hay PDF gốc, xem [Phục hồi backup](docs/backup-recovery.vi.md).

## Đóng góp

Bạn có thể mở issue để báo lỗi hoặc gửi pull request. Khi báo lỗi liên quan đến nhập hoặc xuất CV, hãy dùng dữ liệu giả trong tệp đính kèm.

Xem [hướng dẫn đóng góp](CONTRIBUTING.md) (tiếng Anh) về thiết lập, dữ liệu giả và kiểm chứng.

## Người đóng góp

[![Ảnh đại diện người đóng góp](https://contrib.rocks/image?repo=altsun/cv-studio)](https://github.com/altsun/cv-studio/graphs/contributors)

Cảm ơn các thành viên cộng đồng có pull request đã được hợp nhất:

- [@Song-d-s](https://github.com/Song-d-s) — mẫu báo lỗi nhập/xuất CV bảo vệ quyền riêng tư ([#28](https://github.com/altsun/cv-studio/pull/28)).
- [@THEclaudi1](https://github.com/THEclaudi1) — kiểm thử metadata canonical và alternate song ngữ ([#34](https://github.com/altsun/cv-studio/pull/34)).
- [@hdphuc201](https://github.com/hdphuc201) - kiểm thử đồng bộ ngôn ngữ trình chỉnh sửa ([#42](https://github.com/altsun/cv-studio/pull/42)) và đích đến Studio từ các trang ví dụ bản địa hóa ([#43](https://github.com/altsun/cv-studio/pull/43)).

<!-- agent-ops:contributors:acknowledged-ids=83865270,110221789,362055748 -->
<!-- agent-ops:contributors:start -->
- [@atomic-10](https://github.com/atomic-10) ([#50](https://github.com/altsun/cv-studio/pull/50)) <!-- contributor-id:364823156 -->
- [@Yheo-Nr1](https://github.com/Yheo-Nr1) ([#32](https://github.com/altsun/cv-studio/pull/32)) <!-- contributor-id:193415854 -->
<!-- agent-ops:contributors:end -->

## Giấy phép

Mã nguồn của dự án được phát hành theo [giấy phép MIT](LICENSE).
