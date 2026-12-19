# Changelog

Tất cả các thay đổi đáng chú ý của dự án **CSE HitDad** được ghi nhận tại đây. Xem thêm ghi chú phát hành chi tiết trong thư mục [`docs/releases/`](docs/releases/).

---

## `v1.4.0` — 19/12/2026 (hiện tại)

Xem chi tiết: [docs/releases/v1.4.0.md](docs/releases/v1.4.0.md).

- **Trang Payment Dashboard (`/payments`) theo HitDad Design System**:
  - **Góc nhìn Thành viên (`Của tôi`)**: Thống kê tổng tiền cần thanh toán, số khoản chờ xác nhận và đã hoàn tất; bộ lọc trạng thái; danh sách trận cần đóng tiền kèm thao tác trực tiếp **Thanh toán VietQR** (`PayOSModal`) và **Báo đã chuyển**.
  - **Góc nhìn Quản lý thu tiền (`Admin` & `Payer`)**: Thống kê tổng chưa thu / số người đang nợ / chờ duyệt xác nhận / tổng đã thu (bấm trực tiếp để lọc); hỗ trợ 2 chế độ gom **Theo thành viên** và **Theo trận đấu** (có thanh tiến độ `HitDadMeter` và theo dõi thanh toán **Khách mời**); tìm kiếm theo tên, `@username`, SĐT, tên trận và xác nhận đã nhận ngay trên trang.
  - **Nhắc đóng tiền thông minh & Đồng bộ PayOS**: Gửi thông báo nhắc đóng tiền (Push + In-app, chống spam cooldown 60 phút mỗi thành viên) và nút **Đồng bộ PayOS** chủ động.
- **Điều hướng & Điểm nhắc nhanh**:
  - Bổ sung mục **Thanh toán** kèm badge đếm trực tiếp trên thanh điều hướng Desktop, menu tài khoản và `mobile-bottom-nav`.
  - Bổ sung banner nhắc nợ (cho thành viên đang có trận `PENDING`) và banner nhắc duyệt chuyển khoản (cho Admin/Payer) ngay đầu trang Lịch đá (`Dashboard`).
- **Backend API & Đồng bộ tài liệu**:
  - Bổ sung 4 endpoint mới: `GET /api/payments/my-summary`, `GET /api/payments/dashboard`, `POST /api/payments/remind`, `POST /api/payments/sync-payos`.
  - Cập nhật đồng bộ `v1.4.0` tại root, `client`, `server`, lockfile, Footer giao diện, `APP_VERSION` và OpenAPI/Swagger.

---

## `v1.3.0` — 06/12/2026

Xem chi tiết: [docs/releases/v1.3.0.md](docs/releases/v1.3.0.md).

- **Đồng bộ giao diện Web với Mobile & HitDad Figma Design System**:
  - Áp dụng bảng màu Royal Cobalt (`#1546C8`) · Navy (`#0A2A6B`) · Sky (`#E9F0FF`) · Crisp Line (`#D3DDF2`) cùng bộ font `Barlow Condensed` + `Be Vietnam Pro` qua `hitdad.css`, `HitDadIcons.jsx` và bộ icon SVG Figma.
  - Đồng bộ bố cục trang Lịch đá, Chi tiết trận đấu, Tạo trận, Thành viên, Hồ sơ, Phản hồi và các modal điểm danh/chia đội/thanh toán.
- **Chế độ Khách (chỉ xem) & trạng thái chờ Admin duyệt**:
  - Hỗ trợ xem lịch đá, chi tiết trận và danh sách thành viên công khai ở chế độ Khách (chưa đăng nhập hoặc tài khoản `GUEST` đang `PENDING` sau khi đăng ký OTP).
  - Bổ sung banner trạng thái Khách, trang Hồ sơ theo 3 trạng thái và ẩn thao tác ghi/thông tin riêng tư theo đúng quyền hạn.
- **iOS PWA Web Push & Hộp thư thông báo**:
  - Tích hợp `manifest.webmanifest`, Service Worker `sw.js`, banner hướng dẫn cài đặt PWA trên iOS 16.4+, chuông thông báo (`NotificationBell`), gửi thông báo hàng loạt cho Admin (`AdminBroadcastModal`) và thẻ cài đặt thiết bị trong Hồ sơ (`PushNotificationCard`).
- **An toàn thanh toán VietQR PayOS**:
  - Bổ sung bộ phân tích EMVCo TLV (`vietqr.js`) kiểm tra tag `54` để phát hiện mã QR cũ bị lệch số tiền, chống race condition khi chuyển khoản và cô lập thông tin người ứng tiền.

---

## `v1.2.4` — 17/10/2026

Xem chi tiết: [docs/releases/v1.2.4.md](docs/releases/v1.2.4.md) và [docs/security-audit-2026-10-17.md](docs/security-audit-2026-10-17.md).

- Siết cấu hình và xác thực JWT; phân biệt access/refresh, mặc định access token 15 phút.
- Thêm `authVersion`, kiểm tra user/phiên khi refresh; thu hồi mọi phiên sau đổi/reset mật khẩu.
- Sửa OTP nhận sai kiểu; giới hạn 5 lần thử theo challenge; ngăn dùng lại mã/proof qua request đồng thời.
- Thêm migration bảo mật, vô hiệu hóa OTP/proof trước bản vá và yêu cầu đăng nhập lại.
- Chặn seed demo trên production; bổ sung bộ kiểm thử bảo mật với PostgreSQL riêng.
- Tích hợp gluestack UI Core v3, React Aria, giao diện responsive, duyệt thành viên và cải tiến thuật toán chia đội.
- Admin xem email; số trận thành viên dựa vào điểm danh ở trận hoàn tất; giữ đúng vòng đời trận khi xác nhận thanh toán.
- Cập nhật bộ nhận diện logo, favicon, banner và tên hiển thị **CSE HitDad**.

---

## `v1.2.3`

- **Bình chọn Nhiều Khung giờ**: Hỗ trợ tối đa 20 phương án thời gian cho mỗi trận; thành viên chọn nhiều giờ phù hợp và có thể đề xuất thêm giờ khi bình chọn còn mở; admin chốt khung giờ khi đặt sân.
- **Admin Điều chỉnh Bình chọn**: Bổ sung modal cho Admin điều chỉnh sang Tham gia, Báo vắng hoặc xóa lượt vote của thành viên.
- **Ghi chú Hủy Trận đấu**: Yêu cầu lý do hủy (tối đa 500 ký tự), hiển thị cho toàn bộ thành viên và tự động xóa ghi chú khi khôi phục trận.

---

## `v1.2.2`

- **Tích hợp Google Maps cho Địa điểm Sân**: Lưu link Google Maps HTTPS tùy chọn, nhúng bản đồ trực tiếp trên trang chi tiết trận đấu kèm fallback tìm theo tên sân.
- **Khôi phục Mật khẩu qua OTP Email**: Tìm tài khoản qua Email/Username, che mờ email hiển thị, OTP 6 chữ số (5 phút) và `resetToken` một lần (10 phút).
- **Quản lý Vai trò Thủ môn**: Admin chỉ định/hủy thủ môn trực tiếp trên trang Thành viên và modal Điểm danh.
- **Chặn Vote Khi Nợ Tiền Sân (Debt-Gated Voting)**: Tự động phát hiện khoản nợ chưa xác nhận từ trận trước để chặn `JOIN` (vẫn cho phép `DECLINE`), kèm banner thanh toán nhanh.
- **Tích hợp PayOS VietQR**: Sinh mã VietQR động và xử lý webhook HMAC-SHA256 tự động gạch nợ theo thời gian thực.

---

## `v1.2.1`

- **Hàng rào Bảo vệ Chống DoS/DDoS**: `express-rate-limit` đa cấp, `express-slow-down`, `helmet`, `hpp`, HTTP timeouts chống Slowloris và `trust proxy`.
- **Thuật toán Chia Đội Ngẫu nhiên hóa**: Fisher-Yates same-tier shuffle kết hợp Random Tie-Breaking.
- **Universal Modal Portal**: `createPortal(..., document.body)` với backdrop blur toàn màn hình và khóa cuộn nền.

---

## `v1.2.0`

- Triển khai tính năng tự động chia đội hình (5 người/đội) theo Tier (S, A, B, C, D) bằng Greedy Snake Draft + 2-Opt Local Search Swap, hỗ trợ Thủ môn, ưu tiên lượt vote sớm và danh sách Dự bị.

---

## `v1.1.0`

- Nâng cấp giao diện UI với vector SVG icons, modal chỉnh sửa trận đấu, ảnh đại diện (Avatar), mã VietQR cá nhân và xác thực đăng ký bằng OTP qua Brevo Email API.

---

## `v1.0.0`

- Khởi tạo hệ thống cốt lõi: đăng nhập/đăng ký JWT, quản lý trận đấu, bình chọn tham gia và chia tiền sân.
