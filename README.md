# 🧶 Ding Dang Crochet — Secure Cloud E-Commerce Portfolio

Ứng dụng web thương mại điện tử bán đồ len thủ công, được xây dựng lại theo định hướng **Cloud Infrastructure & Application Security Portfolio** với **React (TypeScript) + Go (Gin) + PostgreSQL + Nginx + Docker + AWS EC2 + Netlify**.

---

## 1. Kiến trúc hệ thống

```mermaid
flowchart LR
    User["Người dùng (Browser / HTTPS)"] --> Netlify["Netlify (*.netlify.app)<br/>React SPA + Edge Function Proxy"]
    Netlify -- "/api/* + X-Origin-Secret" --> Nginx["AWS EC2: Nginx Reverse Proxy<br/>(Verify Secret, Rate Limit, Drop 444)"]
    Nginx -- "Docker edge network" --> GoAPI["Go API Container<br/>(distroless:nonroot, read-only FS)"]
    GoAPI -- "Docker internal network (no public port)" --> PG["PostgreSQL 16 Container"]
```

---

## 2. Các lớp bảo mật đã triển khai (Defense in Depth)

| Tầng | Cơ chế bảo mật |
| :--- | :--- |
| **Edge / Origin Cloaking** | Frontend trên Netlify giao tiếp qua **Netlify Edge Function** (`frontend/netlify/edge-functions/api-proxy.ts`), ẩn hoàn toàn IP thật của EC2 khỏi trình duyệt và tiêm header `X-Origin-Secret` từ biến môi trường bí mật. |
| **Reverse Proxy (Nginx)** | Chặn mọi truy cập đi thẳng vào IP EC2 thiếu `X-Origin-Secret` (trả `444`), bật **Rate Limiting** chống brute-force cho `/api/auth/*`, ẩn `server_tokens`, giới hạn kích thước request (`1MB`), thêm Security Headers. |
| **Container Security** | Go Backend build multi-stage chạy trên **`gcr.io/distroless/static-debian12:nonroot`** (~20MB, không shell, không user root), bật `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`. |
| **Network Isolation** | Tách 2 mạng Docker: `edge` và `internal` (`internal: true`). PostgreSQL nằm kín trong mạng `internal`, không mở port 5432 ra host. |
| **Application Security** | Mật khẩu băm bằng `bcrypt` (cost 12), xác thực JWT (chặn tấn công algorithm confusion), phân quyền RBAC (`customer` / `admin`), truy vấn tham số hóa chống SQL Injection, kiểm tra `X-Origin-Secret` bằng `crypto/subtle.ConstantTimeCompare`, tính tổng tiền đơn hàng hoàn toàn phía server trong PostgreSQL Transaction (`SELECT ... FOR UPDATE`). |
| **AWS EC2 Hardening** | Tắt mở port 22 SSH ra Internet (dùng **AWS SSM Session Manager**), Security Group tối thiểu — xem chi tiết tại [`docs/aws-security-deployment.md`](docs/aws-security-deployment.md). |
| **CI/CD & DevSecOps** | GitHub Actions ([`ci-security.yml`](.github/workflows/ci-security.yml)) tự động kiểm tra Go (`go vet`, `govulncheck`), React (`tsc`, `npm audit`), build Docker image và quét lỗ hổng bằng **Trivy**. |

---

## 3. Phân tách Trang Khách & Trang Quản trị
- **Trang Khách (`/`)**: Mua sắm, lọc danh mục, giỏ hàng, đăng ký/đăng nhập, xem đơn hàng cá nhân (không lộ menu quản trị).
- **Trang Admin (`/admin`)**: Cổng đăng nhập riêng được bảo vệ bởi RBAC `admin`, có bảng KPI tổng quan, quản lý sản phẩm (thêm/sửa/xóa) và cập nhật trạng thái đơn hàng.

---

## 3. Cấu trúc Monorepo

```text
ding-dang-crochet/
├── frontend/                  # React + TypeScript + Vite + Netlify Edge Proxy
├── backend/                   # Go (Gin) + pgx + JWT + Multi-stage distroless Dockerfile
├── nginx/templates/           # Cấu hình Nginx cho local và production (EC2)
├── docs/                      # Tài liệu triển khai & hardening AWS EC2 + Netlify
├── docker-compose.yml         # Chạy toàn bộ hệ thống trên máy local
├── docker-compose.prod.yml    # Chạy Nginx + Go API + PostgreSQL trên AWS EC2
└── .env.example               # Mẫu biến môi trường
```

---

## 4. Chạy & Kiểm thử toàn bộ hệ thống trên máy local bằng Docker

```bash
# 1. Tạo file .env từ mẫu (nếu chưa có)
cp .env.example .env

# 2. Build và khởi chạy toàn bộ 4 container (Nginx, React, Go API, PostgreSQL)
docker compose up --build -d

# 3. Truy cập trang web
# http://localhost:8080
```

Tài khoản Admin mặc định để test phân quyền (xem trong `.env.example`, đăng nhập tại `/auth` sẽ tự động chuyển vào `/admin`):
- **Tài khoản**: `admin` (hoặc `admin@dingdangcrochet.local`)
- **Mật khẩu**: `admin123`

Dừng và dọn container khi test xong:
```bash
docker compose down
```

---

## 5. Triển khai lên AWS EC2 & Netlify
Xem hướng dẫn chi tiết từng bước tại [docs/aws-security-deployment.md](docs/aws-security-deployment.md).
