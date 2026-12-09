# Zalo File Manager V1.3.1

Tiện ích Manifest V3 cho Microsoft Edge. Quét kho File của cuộc trò chuyện, chọn các mục cần tải và lưu trực tiếp vào thư mục tải xuống mặc định của Edge.

## Cài đặt và sử dụng

1. Mở `edge://extensions`, bật **Chế độ nhà phát triển**, chọn **Tải tiện ích đã giải nén** và trỏ vào thư mục có `manifest.json`. Nếu đã cài phiên bản cũ, tải lại tiện ích rồi làm mới Zalo Web.
2. Mở kho **File** của cuộc trò chuyện và bảng **Tải file hàng loạt**.
3. Bấm **Quét toàn bộ** hoặc **Quét đang hiện**. Tìm theo tên, lọc định dạng, chọn file rồi bấm **Tải đã chọn**.
4. Giữ tab Zalo và kho File mở trong lúc chạy. **Dừng** ngừng hàng đợi, còn các lượt Edge đã bắt đầu tiếp tục chạy. **Chọn file lỗi** đánh dấu các mục lỗi còn nút tải để bạn thử lại.

Tiện ích dùng nút tải gốc của Zalo. Edge quyết định tên lưu khi trùng tên và xử lý lời nhắc lưu file theo cài đặt của trình duyệt. Tùy chọn chờ nhận tải 30 giây, 120 giây hoặc 5 phút áp dụng cho bước nhận diện lượt tải. Khi có nhiều lượt phù hợp hoặc hết thời gian chờ, hàng đợi dừng để bạn kiểm tra `edge://downloads` trước khi thử lại.

Khi Zalo hiển thị tên thiếu đuôi file, tiện ích có thể đối chiếu với tên Edge đã lưu, ví dụ `Auth` và `Auth.zip`, nếu Edge nhận diện được nguồn Zalo và chỉ có một kết quả phù hợp.

## Thống kê và nhật ký

- Bảng hiển thị số file Zalo đã cho quét, tổng dung lượng ước tính, số mục chưa rõ dung lượng và thời gian quét. **Quét đang hiện** thống kê phần danh sách đang hiển thị.
- Thống kê đợt tải gồm số mục đã chọn, đã xong, đang xử lý, lỗi, chưa bắt đầu, dung lượng Edge đã nhận và thời gian đợt tải. Mỗi dòng cũng có trạng thái riêng.
- Sau mỗi đợt tải, Edge lưu `zalo-download-log-*.json` và `zalo-download-errors-*.json` ngay trong Downloads. Bản đầy đủ ghi cuộc trò chuyện, thống kê, tên gốc, tên lưu, dung lượng, thời điểm, thời lượng và trạng thái từng mục. Bản lỗi lọc các lượt bị gián đoạn, bị hủy trong Edge, thiếu nút tải hoặc chưa xác nhận được.
- **Xuất lại log** cập nhật hai bản JSON của đợt tải gần nhất trong bảng. Sau khi bấm Dừng, dùng nút này nếu muốn ghi vào JSON các trạng thái Edge cập nhật sau đó.
- Dấu `*` cho biết lượt tải khớp tên và thời điểm nhưng thiếu bằng chứng về nguồn. Tránh tải thủ công file cùng tên khi hàng đợi đang chạy.

Nhật ký của phiên bản 1.3 được xử lý cục bộ. Các file và thư mục đã tải bằng các phiên bản trước vẫn có thể xem ở vị trí đã lưu.

## Kiểm thử

- `node --test tests/core.test.cjs` kiểm tra dữ liệu hàng, đối chiếu tên, dung lượng và thống kê trạng thái.
- `ZFM_TEST_BROWSER=/usr/bin/microsoft-edge python tests/browser_test.py` kiểm tra quét danh sách ảo và tải theo lựa chọn.
- `python tests/edge_download_test.py` kiểm tra trên Edge với kho File giả lập, gồm tải thẳng vào Downloads, nhật ký tải và lỗi, đọc lại trạng thái sau khi làm mới và chọn lại file lỗi. Hai bài kiểm thử trình duyệt dùng Python Playwright.
- Chưa thử trên phiên Zalo Web đã đăng nhập thật.
