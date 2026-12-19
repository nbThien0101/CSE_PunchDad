![HitDad project banner](assets/hitdad-banner-16x9.png)

# CSE HitDad · Sports Club Management Platform

![Version](https://img.shields.io/badge/version-v1.4.0-1546C8.svg?style=flat-square)
![Node](https://img.shields.io/badge/node-%3E%3D22.12-339933.svg?style=flat-square)
![React](https://img.shields.io/badge/React-19-61DAFB.svg?style=flat-square&logo=react&logoColor=000)
![Express](https://img.shields.io/badge/Express-4-000000.svg?style=flat-square&logo=express&logoColor=fff)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748.svg?style=flat-square&logo=prisma&logoColor=fff)
![OpenAPI](https://img.shields.io/badge/OpenAPI-3.0.3%20(76%20ops)-85EA2D.svg?style=flat-square&logo=swagger&logoColor=000)

Ứng dụng web full-stack quản lý câu lạc bộ thể thao **CSE HitDad**: lên lịch thi đấu, bình chọn nhiều khung giờ, điểm danh sân bãi, chia đội cân bằng theo trình độ, chia tiền sân & thanh toán **VietQR PayOS** tự động, thông báo đẩy (**iOS PWA Web Push / FCM / Expo**) và quản trị thành viên.

> Phiên bản hiện tại: **`v1.4.0`** (19/12/2026). Xem chi tiết thay đổi tại [CHANGELOG.md](CHANGELOG.md) và [docs/releases/v1.4.0.md](docs/releases/v1.4.0.md).

---

## Tính năng chính

| Nhóm | Chức năng |
| --- | --- |
| **Quản lý trận đấu** | Admin tạo/sửa trận đấu, địa điểm kèm bản đồ Google Maps nhúng, giới hạn quân số, hạn bình chọn và hủy trận có ghi chú lý do. Vòng đời: `VOTING` → `CONFIRMED` → `BOOKED` → `COMPLETED` / `CANCELLED`. |
| **Bình chọn & Khung giờ** | Mỗi trận hỗ trợ tối đa 20 khung giờ; thành viên vote `JOIN`/`DECLINE`, chọn nhiều giờ phù hợp hoặc đề xuất thêm khung giờ mới. Chặn `JOIN` tự động khi còn nợ tiền sân trận trước (vẫn cho phép báo vắng). |
| **Điểm danh & Khách mời** | Khóa bình chọn, điểm danh riêng lẻ/hàng loạt, thêm/sửa khách mời, phân loại thi đấu/dự bị và theo dõi trạng thái đóng tiền của khách. |
| **Chia đội cân bằng** | Tự động chia đội (5 người/đội) theo trình độ Tier (`S`–`D`) bằng **Greedy Snake Draft + 2-Opt Local Search** kết hợp xáo trộn cùng tier; ưu tiên người vote sớm, xử lý thủ môn (luân phiên/chia sẻ) và dự bị. |
| **Payment Dashboard & PayOS** | Trang `/payments` với 2 góc nhìn: **Thành viên** (xem nợ cá nhân, quét mã VietQR PayOS động có kiểm tra EMVCo tag `54`, báo đã chuyển) và **Admin/Payer** (gom công nợ theo người/theo trận kèm khách mời, xác nhận thu tiền, gửi nhắc đóng tiền chống spam 60 phút, đồng bộ & webhook PayOS HMAC-SHA256). |
| **Thành viên & Chế độ Khách** | Đăng ký xác thực OTP email, tài khoản mới vào chế độ `GUEST` (`PENDING`) chỉ xem cho tới khi Admin phê duyệt. Phân quyền dữ liệu chặt chẽ (ẩn email/SĐT theo role), hỗ trợ xuất danh sách Excel (`.xlsx`), quản lý hồ sơ, avatar và VietQR cá nhân. |
| **Thông báo Push & Hộp thư** | Hỗ trợ Web Push trên iOS 16.4+ PWA (`manifest.webmanifest`, `sw.js`, hướng dẫn Add to Home Screen), FCM & Expo Push cho mobile, hộp thư thông báo in-app và gửi thông báo hàng loạt từ Admin. |
| **Phản hồi thành viên** | Thành viên gửi báo lỗi/đề xuất/đánh giá (1–5 sao); Admin lọc, cập nhật trạng thái (`NEW` / `REVIEWING` / `RESOLVED`) và ghi chú xử lý. |

---

## Kiến trúc & Công nghệ

| Thành phần | Công nghệ |
| --- | --- |
| **Frontend** | React 19, Vite 8, React Router 7, gluestack UI Core v3, React Aria, React Native Web, Custom CSS Design System (HitDad) |
| **Backend** | Node.js (≥ 22.12), Express 4, Prisma ORM 6 |
| **Cơ sở dữ liệu** | PostgreSQL (hỗ trợ Neon Cloud / local PostgreSQL) |
| **Xác thực & Bảo mật** | JWT HS256 (Access + Refresh token + `authVersion`), `bcryptjs`, OTP Email 6 số, Helmet, HPP, Multi-tier Rate Limiting & Speed Bumps |
| **Tích hợp bên thứ ba** | PayOS SDK (VietQR & Webhook), Brevo HTTP API / Nodemailer SMTP, `web-push` (VAPID), Firebase Admin SDK (FCM), ExcelJS |
| **Tài liệu API** | OpenAPI 3.0.3 (`swagger-ui-express`, Redoc & static site tại `docs/swagger-web/`) |
| **Kiểm thử** | Node.js built-in Test Runner (`node:test`), 119+ automated unit tests (Backend + Frontend) & PostgreSQL security integration suite |

---

## Cấu trúc dự án

```text
CSE_PunchDad/
├── assets/                          # Banner và logo gốc độ phân giải cao
├── client/                          # Frontend React + Vite + PWA
│   ├── api/keepalive.js             # Vercel serverless function ping giữ backend Render thức
│   ├── public/                      # Favicon, logo SVG/PNG, PWA manifest, icons & sw.js
│   ├── src/
│   │   ├── assets/figma/            # Bộ icon vector SVG theo HitDad Design System
│   │   ├── components/              # Layout, Modal, SessionCard, Attendance, TeamGenerator, Payment, Notifications, Feedback, Vote, Toast, ui/
│   │   ├── context/                 # AuthContext, NotificationContext
│   │   ├── pages/                   # Dashboard, SessionDetail, CreateSession, PaymentDashboard, Members, Profile, FeedbackAdmin, Auth pages
│   │   ├── services/api.js          # Fetch client tự động refresh token
│   │   └── utils/                   # attendance, googleMaps, paymentDashboard, pushNotifications, teamBalance, timeSlots, vietqr
│   ├── tests/                       # Automated unit tests (*.test.js)
│   │   └── previews/                # HTML/JSX UI fixtures chạy cục bộ khi dev
│   ├── .env.example                 # Mẫu biến môi trường frontend
│   ├── UI.md                        # Kiến trúc UI & hướng dẫn xem preview cục bộ
│   ├── vercel.json                  # Cấu hình headers PWA & SPA rewrites trên Vercel
│   └── vite.config.js
├── server/                          # Backend Express + Prisma API
│   ├── prisma/                      # schema.prisma, migrations/, seed.js
│   ├── scripts/                     # Tiện ích vận hành (register-webhook.js, seed-24-voters.js)
│   ├── src/
│   │   ├── controllers/             # auth, otp, session, vote, attendance, payment, user, feedback, notification
│   │   ├── docs/                    # OpenAPI collections, swaggerDoc.js & swagger.json
│   │   ├── middleware/              # auth, error, security (rate-limit/slow-down), validation
│   │   ├── routes/                  # Định tuyến REST API (/api/*)
│   │   ├── services/                # token, email, excel, notification, payos, push, team-balancer
│   │   ├── utils/                   # Helpers nghiệp vụ (membership)
│   │   └── app.js                   # Điểm khởi chạy Express server & Swagger UI
│   ├── tests/                       # Automated unit & security tests (*.test.js)
│   │   └── manual/                  # Script kiểm thử tích hợp thủ công (api-test.sh, verify-*.js)
│   └── .env.example                 # Mẫu biến môi trường backend
├── docs/
│   ├── releases/                    # Release notes chi tiết (v1.2.4, v1.3.0, v1.4.0)
│   ├── swagger-web/                 # Static Swagger UI & Redoc sẵn sàng deploy độc lập
│   ├── push-notifications-guide-vi.md
│   └── security-audit-2026-10-17.md # Báo cáo rà soát & khắc phục bảo mật
├── CHANGELOG.md                     # Lịch sử phiên bản đầy đủ
├── render.yaml                      # Blueprint triển khai backend trên Render
└── package.json                     # Workspace scripts (dev, build, test, db, swagger)
```

---

## Cài đặt & Chạy trên máy (Local Development)

### 1. Yêu cầu hệ thống

- **Node.js `>= 22.12`** (tương thích Vite 8 & React 19)
- **npm** và **PostgreSQL** (local hoặc Neon)

### 2. Cài đặt phụ thuộc & cấu hình môi trường

```bash
npm run install:all
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Mở `server/.env` và điền các biến tối thiểu để chạy local:

- `DATABASE_URL`: Chuỗi kết nối PostgreSQL.
- `JWT_SECRET` và `JWT_REFRESH_SECRET`: **Hai khóa ngẫu nhiên độc lập**, mỗi khóa ít nhất 32 ký tự (server từ chối khởi động nếu để trống, dùng khóa mẫu hoặc trùng nhau). Tạo bằng cách chạy lệnh sau **2 lần**:
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```
- Tùy chọn cho tính năng nâng cao:
  - **Email OTP**: `BREVO_API_KEY` + `SMTP_EMAIL` (hoặc Gmail SMTP `SMTP_EMAIL` + `SMTP_PASSWORD`).
  - **PayOS VietQR**: `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`.
  - **Web Push / Mobile Push**: sinh VAPID key bằng `npm --prefix server run vapid:generate` và điền `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (cùng `FIREBASE_SERVICE_ACCOUNT_JSON` / `EXPO_ACCESS_TOKEN` nếu dùng app mobile).

> Ở môi trường local, Vite tự động proxy `/api` sang `http://localhost:5001` nên có thể để trống `VITE_API_URL` trong `client/.env`.

### 3. Khởi tạo Database & Seed dữ liệu mẫu

```bash
cd server
npx prisma generate
npx prisma migrate deploy
cd ..

# Tùy chọn: tạo dữ liệu demo (bị chặn tự động khi NODE_ENV=production)
npm run db:seed
```

### 4. Chạy ứng dụng

```bash
npm run dev
```

- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:5001`
- **Health Check**: `GET http://localhost:5001/api/health`
- **Swagger API Docs**: `http://localhost:5001/api-docs`

---

## Kiểm thử & Build

Từ thư mục gốc, chạy toàn bộ bộ kiểm thử tự động và kiểm tra build production:

```bash
# Chạy toàn bộ unit tests (Backend + Frontend)
npm test

# Hoặc chạy riêng từng phần
npm run test:server
npm run test:client

# Build production cho Frontend
npm run build
```

- **Backend (`server/tests/*.test.js`)**: Kiểm thử xác thực & bảo mật JWT, phân quyền thành viên, duyệt gia nhập CLB, xuất Excel, thuật toán chia đội cân bằng, tính số trận, khung giờ, hệ thống thông báo Push/In-app, Payment Dashboard, đồng bộ PayOS và độ phủ tài liệu Swagger.
- **PostgreSQL Integration Test (tùy chọn)**: Nhóm test tích hợp auth security sẽ tự động `SKIP` nếu không đặt `AUTH_SECURITY_TEST_DATABASE_URL`. Để chạy đủ với DB test riêng trên localhost, xem hướng dẫn tại [docs/releases/v1.2.4.md](docs/releases/v1.2.4.md#kiểm-thử-bản-phát-hành).
- **Frontend (`client/tests/*.test.js`)**: Kiểm thử chuẩn hóa tìm kiếm tiếng Việt, bộ lọc Payment Dashboard, thuật toán hoán đổi đội hình, chọn khung giờ, phân tích VietQR EMVCo TLV và cấu hình iOS PWA Push.

---

## Tài liệu API (OpenAPI / Swagger)

Hệ thống gồm **65 endpoint paths (76 operations)** được mô tả chuẩn **OpenAPI 3.0.3** và kiểm chứng đồng bộ bằng automated test (`server/tests/swagger-docs.test.js`):

- **Swagger UI tích hợp trên Backend**: `/api-docs`
- **Đặc tả JSON**: `/swagger.json` (và `/api-docs/swagger.json`)
- **Trang tài liệu tĩnh độc lập (Swagger UI & Redoc)**: thư mục [`docs/swagger-web/`](docs/swagger-web/README.md)

Khi cập nhật đặc tả API trong `server/src/docs/`, chạy lệnh sau để đồng bộ các file JSON:

```bash
npm run swagger:sync
```

---

## Bảo mật & Phân quyền

- **JWT nghiêm ngặt**: Access token mặc định `15m`, Refresh token `30d`, chỉ chấp nhận `HS256` và đúng `tokenType`; kiểm tra `User.authVersion` đối chiếu DB ở mỗi request xác thực/refresh để thu hồi toàn bộ phiên cũ khi đổi hoặc khôi phục mật khẩu.
- **OTP chống brute-force & race condition**: Mã 6 chữ số có hiệu lực 5 phút, giới hạn tối đa 5 lần thử lưu trong DB; tiêu thụ OTP và proof (`verificationToken`/`resetToken`, 10 phút, dùng 1 lần) trong Prisma transaction.
- **Kiểm soát truy cập**: Tài khoản mới ở trạng thái `PENDING` (`GUEST` chỉ xem) cho đến khi Admin duyệt; mọi route quản trị xác minh vai trò trực tiếp từ DB; script seed bị khóa cứng ở `NODE_ENV=production`.
- **Phòng vệ HTTP/DoS**: `helmet`, `hpp`, giới hạn kích thước JSON `3mb`, HTTP timeouts chống Slowloris, speed bump sau 80 req/15p và rate limiter đa tầng (API chung `200/15p`, Auth `15/15p`, OTP `5/15p` + cooldown 60s, Chia đội `20/1p`).
- Chi tiết quy trình kiểm tra và gia cố bảo mật: [docs/security-audit-2026-10-17.md](docs/security-audit-2026-10-17.md).

---

## Triển khai Production

- **Backend (Render)**: Đã cấu hình sẵn qua [`render.yaml`](render.yaml) (`rootDir: server`, build `npm install && npx prisma generate`, start `npx prisma migrate deploy && node src/app.js`). Cần thiết lập đầy đủ `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`, `NODE_ENV=production` và các khóa Email/PayOS/Push trên dashboard Render.
- **Frontend (Vercel)**: Đặt Root Directory là `client`, Build Command `npm run build`, Output Directory `dist`, cấu hình biến `VITE_API_URL=https://<backend-domain>/api`. Header cho Service Worker/PWA và SPA rewrite đã được khai báo trong [`client/vercel.json`](client/vercel.json).

---

## Tài liệu tham khảo thêm

- [CHANGELOG.md](CHANGELOG.md) — Lịch sử phát hành từ `v1.0.0` đến `v1.4.0`
- [docs/releases/v1.4.0.md](docs/releases/v1.4.0.md) — Ghi chú phát hành bản `v1.4.0` (Payment Dashboard)
- [docs/releases/v1.3.0.md](docs/releases/v1.3.0.md) — Ghi chú phát hành bản `v1.3.0` (HitDad UI, Guest mode & iOS PWA Push)
- [docs/releases/v1.2.4.md](docs/releases/v1.2.4.md) — Ghi chú phát hành bản `v1.2.4` (Security Hardening)
- [docs/push-notifications-guide-vi.md](docs/push-notifications-guide-vi.md) — Hướng dẫn cấu hình & kiểm thử Push Notifications
- [docs/swagger-web/README.md](docs/swagger-web/README.md) — Hướng dẫn triển khai trang tài liệu API Swagger/Redoc
- [client/UI.md](client/UI.md) — Kiến trúc gluestack UI / React Aria và hướng dẫn preview cục bộ

---

## Giấy phép

Phát triển cho **CSE HitDad Sports Club** © 2026.
