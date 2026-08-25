# CSANGSTORE VN

## Chạy local
```bash
npm start
```
Mở `http://localhost:3000`.

## Tài khoản admin
- Username: `csang`
- Mật khẩu: lấy từ secret/biến môi trường triển khai; không lưu mật khẩu plaintext trong README.

## Tính năng số dư
- User mới có số dư `0đ`.
- Số dư hiển thị trên thanh trên cùng, trang chủ, tài khoản và popup mua hàng.
- Khi bấm mua, frontend lấy lại số dư từ server.
- Server tính tổng tiền từ gói + số lượng và kiểm tra số dư trước khi tạo đơn.
- Nếu thiếu tiền: không tạo đơn và không trừ số dư.
- Với Regmouse: nếu đủ tiền, server thanh toán ngay, trừ số dư, tăng số đã bán/giảm kho và trả link tải REG.
- Với các dịch vụ khác: server tạo đơn chờ Admin duyệt; chỉ khi duyệt mới trừ số dư.
- Admin có thể sửa `balance` của user trong Admin Dashboard → Tài khoản • Số dư • Thông tin.
- Admin có thể thêm/sửa/ẩn/xóa dịch vụ trực tiếp trong tab Dịch vụ; không cần sửa JSON.
- Khách có thể đánh giá dịch vụ bằng sao + nội dung + 1 ảnh; chỉ tài khoản đã mua/được duyệt mới đánh giá được.

## Admin
Admin Dashboard cho phép sửa settings, dịch vụ, tải xuống, bài viết và danh sách user. User cũ giữ mật khẩu hiện tại khi chỉnh JSON thông tin/balance.


## CSANGSTORE cập nhật
- Admin: `csang` / mật khẩu đã cấu hình trong `db.json` (không hiển thị trên giao diện).
- Admin có thể duyệt đơn, duyệt nạp tiền, cộng/đặt số dư, tạo/xóa user, xem truy cập và chỉnh dịch vụ/tải xuống/bài viết.
- Đơn mua thông thường ở trạng thái `pending_admin`; Regmouse được thanh toán ngay để phát file REG.
- Tải xuống đã thêm Noka Hax, FF V7A, MSI App Player, BlueStacks và ảnh NunezFPS/panel.


## Admin Panel mới
- Truy cập `http://localhost:3000/admin` để vào màn hình đăng nhập Admin riêng trước khi mở Dashboard.
- Dashboard có sidebar, thống kê, đơn hàng, nạp tiền, tài khoản, dịch vụ và cài đặt theo phong cách giao diện quản trị tối.
- Đơn hàng có nút **Duyệt**, **Từ chối** và **Chỉnh trạng thái**.
- Khi bấm **Duyệt**, server kiểm tra số dư rồi mới trừ tiền; chỉ một lần duyệt được thanh toán.
- **Chỉnh trạng thái** không tự trừ tiền; các trạng thái gồm Chờ duyệt, Đang xử lý, Hoàn thành, Từ chối và Đã hủy.
- Quản trị viên có thể **Cộng tiền** trực tiếp cho từng tài khoản hoặc **Đặt số dư**.
- Yêu cầu nạp tiền có nút **Duyệt + tiền** để cộng số dư sau khi đối soát.

## Tính năng mới: Chat + Regmouse + tài khoản FF
- Trang **Liên hệ CSKH** có chat trực tiếp với Admin; Admin có tab **Chat khách hàng** để trả lời.
- Các sản phẩm **Regmouse** được thanh toán ngay bằng số dư. Khi mua thành công, hệ thống hiện nút **TẢI REG NGAY** và đơn hàng cũng có nút tải lại.
- File REG được tạo theo preset Regmouse V1/V2 hiện có trong server. Nếu muốn thay đổi nội dung preset, chỉnh hàm `regFileForService()` trong `server.js`.
- Các sản phẩm **PC Game / FF** có thêm 2 ô **Tài khoản FF** và **Mật khẩu FF**. Server mã hóa hai trường này trước khi lưu; Admin xem bằng nút **TK/MK** trong đơn hàng.
- Các sản phẩm **TikTok** và **Facebook** có thêm 2 ô **Gmail hoặc SĐT** và **Mật khẩu**; thông tin cũng được mã hóa trước khi lưu và chỉ Admin mới xem được.
- Với các sản phẩm **PC Game / key**, sau khi chọn gói key sẽ có khu vực **Chat với Admin để lấy key**, tự gửi nội dung yêu cầu vào hệ thống chat CSKH.
- Nên đặt biến môi trường `ORDER_CREDENTIAL_KEY` bằng một chuỗi bí mật riêng khi deploy để mã hóa thông tin tài khoản game.
- Các trường tài khoản/mật khẩu game không được trả về API đơn hàng thông thường; chỉ endpoint Admin đã xác thực mới giải mã.

## CSANGSTORE v13 — cập nhật storefront
- Ảnh dịch vụ mới: Tối Ưu PC, Regmouse, Fiza Aim, Aim Cổ PC, Bypass PC, Panel EX, ADR và Panel Aim Bot + Tele.
- Panel có gallery nhiều ảnh tham khảo; ảnh được crop/fit trong khung responsive.
- Thêm TikTok View SV1 `200đ / 1`, TikTok Yêu thích `100đ / 1`, Zalo Chia sẻ `500đ / 1`, Facebook Comment `1,2đ / 1`, Facebook Chia sẻ `300đ / 1`.
- Thêm ô Mã key cho dịch vụ PC Game và hiển thị thông tin liên hệ hỗ trợ ngay trong modal mua.
- Mỗi dịch vụ có chi tiết, đánh giá 1–5 sao và hỗ trợ gửi 1 ảnh đánh giá; Admin có tab xem đánh giá.
- Admin có thể thêm, sửa, ẩn/hiện hoặc xóa dịch vụ trực tiếp trong tab Dịch vụ.
- Loại các mục ảnh tham khảo trùng khỏi khu vực Tải xuống.
- Bổ sung Cloudflare/WAF hardening và hướng dẫn trong `CLOUDFLARE_SETUP.md`. Không có hệ thống nào cam kết chống DDoS 100%.
- Production bắt buộc đặt `ORDER_CREDENTIAL_KEY` trong secret của hosting.


### Chống bot nâng cao

Nếu muốn dùng Cloudflare Turnstile cho trang đăng ký, thêm `CLOUDFLARE_TURNSTILE_SITE_KEY` và `CLOUDFLARE_TURNSTILE_SECRET_KEY` vào biến môi trường. Nếu bỏ trống, hệ thống dùng CAPTCHA cộng 2 số tích hợp sẵn.


## V13.1 update
- Sau khi đăng nhập, banner/video chào mừng ở đầu Trang chủ sẽ tự ẩn; khi đăng xuất, banner xuất hiện lại.
- Mục `Nạp tiền & lịch sử` hiển thị lịch sử yêu cầu nạp theo tài khoản. Dữ liệu được server lưu trong `db.json` (hoặc `DB_FILE`/`DATA_DIR` nếu cấu hình).


## Bảo vệ Cloudflare / ẩn Origin
Bản v13.3 hỗ trợ Cloudflare proxy, WAF, Turnstile và origin gate. Muốn hạn chế truy cập trực tiếp origin, đặt `ORIGIN_GATE_SECRET` trên server và cấu hình Cloudflare thêm header `X-Origin-Gate` với đúng secret. Không có giải pháp nào cam kết DDoS/ẩn IP 100%; cần cấu hình DNS proxy và không công khai origin ở DNS-only/subdomain khác.
