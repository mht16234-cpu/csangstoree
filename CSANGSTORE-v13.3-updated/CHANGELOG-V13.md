# CSANGSTORE v13

## Storefront
- Gắn ảnh riêng cho Tối Ưu PC, Regmouse, Fiza Aim, Aim Cổ, Bypass, Panel EX, ADR và Panel Aim Bot + Tele.
- Thêm gallery cho các panel với khung ảnh responsive.
- Thêm dịch vụ TikTok View SV1, TikTok Yêu thích, Zalo Chia sẻ, Facebook Comment và Facebook Chia sẻ theo giá yêu cầu.
- Thêm chi tiết dịch vụ và phần liên hệ hỗ trợ trong luồng mua.
- Thêm ô Mã key cho PC Game.

## Reviews
- Khách đã có đơn được duyệt/thanh toán có thể đánh giá 1–5 sao.
- Hỗ trợ nội dung và 1 ảnh; ảnh được nén phía trình duyệt và giới hạn phía server.
- Hiển thị điểm trung bình trên card và danh sách đánh giá trong chi tiết dịch vụ.
- Admin có tab xem toàn bộ đánh giá.

## Admin
- CRUD dịch vụ trực tiếp trong Admin: thêm, sửa, ẩn/hiện, xóa.
- Admin xem được ghi chú, liên hệ và Mã key khách nhập trong chi tiết đơn.

## Security
- CSP, HSTS khi chạy production/HTTPS, security headers, CSRF và rate limiting.
- Giới hạn payload API 4MB.
- Review image tối đa 1,5MB sau khi nén.
- Production yêu cầu `ORDER_CREDENTIAL_KEY`.
- Cloudflare/WAF deployment instructions in `CLOUDFLARE_SETUP.md`.

## V13.1 — Bot check + Cloudflare Turnstile
- Fixed registration anti-bot flow with a refreshable arithmetic CAPTCHA and better answer normalization.
- Added optional Cloudflare Turnstile for registration via `CLOUDFLARE_TURNSTILE_SITE_KEY` + `CLOUDFLARE_TURNSTILE_SECRET_KEY`.
- Added Cloudflare Turnstile CSP allowances and server-side token verification.
- Added Optimize PC and Regmouse thumbnails directly into the sidebar entries.
- Bumped frontend cache versions to `20260822-5`.
