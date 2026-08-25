# CSANGSTORE v9 – Telegram & giao diện đặt đơn

Đã cập nhật:
- Trang chủ có nút Đăng nhập / Đăng ký ở phần tài khoản và khu vực dưới dịch vụ.
- Thêm mục Telegram vào sidebar.
- Dịch vụ Telegram nổi bật trên trang chủ: Member, Online Member, View, Tăng cảm xúc.
- Giá Telegram:
  - Member: 50đ / 1
  - Online Member: 100đ / 1
  - View: 400đ / 1
  - Reaction: 500đ / 1
- Số lượng có thể tùy chỉnh từ 1 đến 99.999; thành tiền tự động = đơn giá × số lượng.
- Form đặt đơn hiển thị rõ link/ID, số lượng, đơn giá, thành tiền, liên hệ và ghi chú.
- Admin có nút Chi tiết cho từng đơn để xem đầy đủ thông tin khách gửi.
- Hiển thị nút Nạp thẻ cào ở trang Nạp tiền; thông tin thẻ được gửi vào khu vực duyệt của Admin.
- Giữ ảnh riêng theo nền tảng: Facebook, TikTok, Instagram, Telegram, Zalo và PC.

## Security hardening
- Server-authoritative service/package pricing and balance checks remain enforced; client-submitted packagePrice is ignored.
- Added per-IP rate limiting for login, registration, orders, top-ups, and admin mutations.
- Added CSRF tokens for authenticated state-changing requests.
- Added security response headers including CSP, X-Frame-Options and nosniff.
- Added exact QR top-up intent binding: amount, user and QR token must match the server-created intent.
- Added strict allowed card denominations for card top-up requests.
- Added secure session cookies automatically when running behind HTTPS/production.
- Reduced JSON request body limit to 1 MB with a 413 response.
- Added cleanup of CSRF state on logout.
