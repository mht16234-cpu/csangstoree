# CSANGSTORE — Cloudflare/WAF hardening + origin lock

## Mục tiêu
Cloudflare nên đứng **trước** máy chủ Node/Render và DNS record của website phải bật **Proxied**. Node đã có rate-limit, CSRF, CSP, security headers và giới hạn payload, nhưng **không có biện pháp nào cam kết DDoS 100%**.

## Thiết lập khuyến nghị
1. Trỏ domain về Cloudflare và bật proxy (đám mây màu cam).
2. SSL/TLS: `Full (strict)` và bật HTTPS.
3. Bật WAF Managed Rules.
4. Tạo Rate Limiting Rules cho `/api/*`, đặc biệt `/api/login`, `/api/register`, `/api/orders`, `/api/topup`.
5. Tạo challenge/block cho lưu lượng bất thường ở `/api/*`; không challenge các asset tĩnh nếu không cần.
6. Cache các asset `/assets/*` và bật Brotli/HTTP3 nếu gói Cloudflare hỗ trợ.
7. Không public trực tiếp origin IP. Nếu dùng VPS, firewall chỉ cho phép traffic từ Cloudflare IP ranges; với Render/managed hosting, giữ origin endpoint không được công khai ngoài nhu cầu vận hành.
8. Không đặt API keys, admin passwords hoặc secrets trong `public/`. Chúng phải nằm ở biến môi trường server.
9. Đổi `ORDER_CREDENTIAL_KEY` sang một secret ngẫu nhiên dài trước production.

## Origin hardening đã có trong code
- CSP, HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy.
- CSRF token cho request thay đổi dữ liệu.
- Rate-limit theo IP và global API limit.
- Giới hạn JSON body 4MB; ảnh review được giới hạn 1,5MB sau nén.
- Dữ liệu tài khoản game được mã hóa AES-256-GCM khi lưu.
- Dịch vụ/đánh giá chỉ được thay đổi qua API có quyền Admin.

## Giới hạn thực tế
Cloudflare giúp hấp thụ/giảm phần lớn lưu lượng tấn công ở edge, nhưng không thể bảo đảm một website **100% không thể bị DDoS**. Cách an toàn là kết hợp Cloudflare WAF/rate limiting với bảo vệ origin, monitoring và kế hoạch xử lý sự cố.


## Cloudflare Turnstile cho đăng ký

Có thể bật Turnstile để thay phép tính chống bot bằng Cloudflare challenge. Khi cả hai biến môi trường tồn tại, biểu mẫu đăng ký tự động dùng Turnstile; nếu chưa cấu hình, hệ thống tự quay về phép tính cộng và vẫn hoạt động bình thường.

Đặt trên server/Render, không đặt trong `public/`:

```text
CLOUDFLARE_TURNSTILE_SITE_KEY=<site-key>
CLOUDFLARE_TURNSTILE_SECRET_KEY=<secret-key>
```

Secret chỉ được dùng ở server để gọi endpoint xác minh của Cloudflare. Không commit secret vào Git và không nhúng secret vào JavaScript phía trình duyệt.


## Chặn truy cập trực tiếp Origin (khuyến nghị)

Để giảm khả năng lộ/khai thác endpoint origin, bản này hỗ trợ `ORIGIN_GATE_SECRET`. Khi biến này được đặt, Node sẽ từ chối request trực tiếp nếu thiếu header bí mật; `/health` vẫn được mở cho health check của hosting.

### 1. Trên Render/server
Tạo biến môi trường:

```text
ORIGIN_GATE_SECRET=<một-chuỗi-ngẫu-nhiên-dài-32-64-ký-tự>
ORIGIN_GATE_HEADER=x-origin-gate
NODE_ENV=production
TRUST_PROXY=1
```

Không đặt secret này trong `public/`, JavaScript trình duyệt, Git hoặc HTML.

### 2. Trên Cloudflare
Sau khi DNS đã bật **Proxied** (đám mây màu cam), tạo một **Request Header Modification / Transform Rule** để Cloudflare thêm:

```text
X-Origin-Gate: <đúng-secret-đã-đặt-trên-server>
```

Rule chỉ cần áp dụng cho hostname website. Header được thêm ở edge và không xuất hiện trong mã JavaScript của khách.

### 3. Kiểm tra
- Truy cập domain qua Cloudflare: website phải hoạt động bình thường.
- Truy cập trực tiếp origin mà không có header: phải nhận `403 Origin access denied.`
- `/health` có thể vẫn trả `200` để hosting kiểm tra tình trạng server.

**Quan trọng:** Cloudflare proxy không thể làm biến mất IP origin nếu origin vẫn bị công khai ở DNS/record khác hoặc bị công bố ở nơi khác. Không tạo bản ghi DNS `A/AAAA` trực tiếp đến origin ở chế độ DNS-only; kiểm tra cả subdomain phụ và lịch sử DNS.

## Cloudflare Turnstile

Có thể bật Turnstile bằng:

```text
CLOUDFLARE_TURNSTILE_SITE_KEY=<site-key>
CLOUDFLARE_TURNSTILE_SECRET_KEY=<secret-key>
```

Site key có thể xuất hiện phía client; **secret key tuyệt đối chỉ để ở server**.
