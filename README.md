# Zalo File Manager

Tiện ích Manifest V3 cho Microsoft Edge. Quét kho File của cuộc trò chuyện, tải các file đã chọn vào thư mục tải xuống mặc định của Edge và quản lý emoji trên tin nhắn gốc.

## Cài đặt và sử dụng

1. Giải nén file phát hành `zalo-file-manager-v*.zip`, hoặc dùng thư mục mã nguồn. Mở `edge://extensions`, bật **Chế độ nhà phát triển**, chọn **Tải tiện ích đã giải nén** và trỏ vào thư mục có `manifest.json`. Nếu đã cài phiên bản cũ, tải lại tiện ích rồi làm mới Zalo Web. [GitHub Releases](https://github.com/Hoang2004dev/zalo_file_manager/releases)
2. Mở kho **File** của cuộc trò chuyện và bảng **Tải file hàng loạt**.
3. Bấm **Quét toàn bộ** hoặc **Quét đang hiện**. Chọn một file rồi giữ **Shift** và bấm vào file cuối để chọn cả dải trong kết quả đang hiển thị. Các file đã chọn vẫn được giữ khi đổi bộ lọc.
4. Bấm **Tải đã chọn** để tải các file có nút tải khả dụng. Để xem, thả hoặc thu hồi emoji, bấm **☺** ở dòng file hoặc bấm **Emoji cho file đã chọn**.
5. Giữ tab Zalo và kho File mở trong lúc chạy. **Dừng** ngừng hàng đợi, còn các lượt Edge đã bắt đầu tiếp tục chạy. **Chọn file lỗi** đánh dấu các mục lỗi còn nút tải để bạn thử lại.

Mỗi dòng hiện các biểu tượng trong phần tóm tắt của Zalo, tổng lượt emoji và dấu hiệu khi có emoji của bạn. Bảng tự cập nhật khi tin nhắn gốc xuất hiện trong khung chat. Với tin nhắn cũ, chọn **Xem emoji** để tiện ích mở và đọc tin nhắn gốc. **Thu hồi emoji của tôi** dùng nút thu hồi của Zalo để gỡ các emoji do bạn thả trên file đó.

Tiện ích dùng nút tải gốc của Zalo. Edge quyết định tên lưu khi trùng tên và xử lý lời nhắc lưu file theo cài đặt của trình duyệt. Tùy chọn chờ nhận tải 30 giây, 120 giây hoặc 5 phút áp dụng cho bước nhận diện lượt tải. Khi có nhiều lượt phù hợp hoặc hết thời gian chờ, hàng đợi dừng để bạn kiểm tra `edge://downloads` trước khi thử lại.

Khi Zalo hiển thị tên thiếu đuôi file, tiện ích có thể đối chiếu với tên Edge đã lưu, ví dụ `Auth` và `Auth.zip`, nếu Edge nhận diện được nguồn Zalo và chỉ có một kết quả phù hợp.

## Xuất tên file

Bấm **Xuất tên file** để lưu tất cả tên đã quét thuộc định dạng đang chọn vào `zalo-file-names-*.txt` trong thư mục tải xuống. Chọn **Mọi định dạng** để lấy toàn bộ kết quả quét. Danh sách xuất bao gồm cả các file bị ẩn bởi ô tìm kiếm và các file chưa được đánh dấu tải.

Chọn **Mỗi tên một dòng** hoặc **Cùng một dòng** (phân cách bằng dấu phẩy). Bỏ dấu chọn **Giữ đuôi file** để bỏ phần đuôi cuối cùng, ví dụ `1-5.pdf` thành `1-5`. Dòng cuối ghi số file, tổng dung lượng đọc được và số file chưa rõ dung lượng nếu có.

## Thống kê và nhật ký

- Bảng hiển thị số file Zalo đã cho quét, tổng dung lượng ước tính, số mục chưa rõ dung lượng và thời gian quét. **Quét đang hiện** thống kê phần danh sách đang hiển thị.
- Thống kê đợt tải gồm số mục đã chọn, đã xong, đang xử lý, lỗi, chưa bắt đầu, dung lượng Edge đã nhận và thời gian đợt tải. Mỗi dòng cũng có trạng thái riêng.
- Lý do lỗi hiển thị ngay dưới tên file. Nếu Edge cung cấp mã lỗi, tiện ích hiển thị mã cùng phần giải thích.
- Khi đợt tải gần nhất đã kết thúc và có file lỗi, bấm **Xuất lỗi** để lưu `zalo-download-errors-*.json`. File JSON ghi thống kê đợt tải và thông tin của từng file lỗi, gồm tên, trạng thái, lý do và mã lỗi nếu có. Nhật ký được ghi trong tiện ích và chỉ xuất thành file khi bấm nút.
- Dấu `*` cho biết lượt tải khớp tên và thời điểm nhưng thiếu bằng chứng về nguồn. Tránh tải thủ công file cùng tên khi hàng đợi đang chạy.

Nhật ký của phiên bản 1.3 được xử lý cục bộ. Các file và thư mục đã tải bằng các phiên bản trước vẫn có thể xem ở vị trí đã lưu.

## Kiểm thử

- `node --test tests/core.test.cjs` kiểm tra dữ liệu hàng, đối chiếu tên, dung lượng và thống kê trạng thái.
- `ZFM_TEST_BROWSER=/usr/bin/microsoft-edge python tests/browser_test.py` kiểm tra quét danh sách ảo, chọn dải bằng Shift, tải theo lựa chọn và xem, thả, thu hồi emoji trên giao diện Zalo giả lập.
- `python tests/edge_download_test.py` kiểm tra trên Edge với kho File giả lập, gồm tải thẳng vào Downloads, xuất tên file và nhật ký lỗi theo yêu cầu, đọc lại trạng thái sau khi làm mới và chọn lại file lỗi. Hai bài kiểm thử trình duyệt dùng Python Playwright.
- Chưa thử trên phiên Zalo Web đã đăng nhập thật.

## Phát hành

Đóng gói bằng Python 3.10 trở lên.

```bash
python3 scripts/package_extension.py
```

Script lấy phiên bản từ `manifest.json` và ghi file ZIP cùng file `.zip.sha256` vào `dist/`. Nếu thêm tài nguyên được extension sử dụng, cập nhật danh sách `EXTENSION_FILES` trong script. Có thể kiểm tra SHA-256 bằng `sha256sum -c` trong thư mục chứa cả ZIP và file checksum.

Sau khi workflow **Release extension** có trên nhánh mặc định, dùng **Actions → Release extension → Run workflow** để chạy thử và tải bộ file từ **Artifacts**.

Để phát hành, commit thay đổi cùng phiên bản `X.Y.Z` trong `manifest.json`, rồi tạo và đẩy tag tương ứng. Các lệnh dưới đây dùng phiên bản `1.5.0`.

```bash
git tag -a v1.5.0 -m "Zalo File Manager v1.5.0"
git push origin v1.5.0
```

Workflow kiểm tra tag, chạy các bài kiểm thử Node.js và nạp gói đã giải nén vào Edge để kiểm thử. Khi tất cả đều đạt, GitHub Release sẽ kèm file ZIP, file SHA-256 và ghi chú phát hành tự động.
