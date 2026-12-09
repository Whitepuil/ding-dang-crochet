# Hướng Dẫn Triển Khai & Hardening AWS EC2 + Netlify

Tài liệu này mô tả quy trình triển khai `ding-dang-crochet` lên **AWS EC2** (chạy Nginx + Go API + PostgreSQL qua Docker Compose) và **Netlify** (chạy React Frontend + Edge Function Proxy), tập trung vào các nguyên tắc bảo mật hạ tầng (Cloud Security / DevSecOps).

---

## 1. Chuẩn bị AWS EC2 theo nguyên tắc Least Privilege

### 1.1. Khởi tạo EC2 Instance
- **AMI**: Ubuntu Server 24.04 LTS hoặc Amazon Linux 2023.
- **Instance type**: `t3.micro` hoặc `t2.micro` (đủ chạy mượt bộ stack vì Go container chỉ tốn ~20–40MB RAM).
- **Storage**: 15–20GB GP3 (bật mã hóa EBS Encryption).
- **IAM Instance Profile**: Gắn một IAM Role có policy `AmazonSSMManagedInstanceCore` để quản trị qua **AWS Systems Manager (SSM Session Manager)** mà **không cần mở port 22 SSH ra Internet**.

### 1.2. Cấu hình Security Group (Firewall tầng AWS)
| Direction | Port | Protocol | Source | Mục đích |
| :--- | :--- | :--- | :--- | :--- |
| Inbound | `80` | TCP | `0.0.0.0/0` | Nhận traffic từ Netlify Edge Proxy (Nginx tự drop mọi request thiếu `X-Origin-Secret`) |
| Inbound | `22` | TCP | **KHÔNG MỞ** | Dùng SSM Session Manager thay vì SSH public |
| Inbound | `5432`, `8080` | TCP | **KHÔNG MỞ** | PostgreSQL và Go API nằm kín trong Docker internal network |
| Outbound | All | All | `0.0.0.0/0` | Pull Docker image và cập nhật bản vá bảo mật OS |

> **Lưu ý về đánh đổi kiến trúc (Trade-off):** Vì dùng tên miền miễn phí `*.netlify.app` và không mua domain riêng cho EC2, đoạn kết nối từ Netlify Edge → EC2 đi qua HTTP port 80 và được bảo vệ bằng `X-Origin-Secret` + Rate Limiting. Khi nâng cấp lên tên miền riêng hoặc đặt AWS CloudFront phía trước EC2, bạn có thể mã hóa HTTPS đầu-cuối và khóa chặt Security Group chỉ cho phép IP của CloudFront.

---

## 2. Cài đặt Docker & Chạy Backend trên EC2

Kết nối vào EC2 bằng **AWS Console → EC2 → Connect → Session Manager**, sau đó cài Docker và Docker Compose plugin:

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Clone repo và tạo file `.env` với secret ngẫu nhiên mạnh:

```bash
git clone <YOUR_GITHUB_REPO_URL> ding-dang-crochet
cd ding-dang-crochet
cp .env.example .env

# Sinh secret ngẫu nhiên bằng openssl
openssl rand -hex 32
```

Điền `POSTGRES_PASSWORD`, `JWT_SECRET`, `ORIGIN_SECRET`, `ADMIN_PASSWORD` vào `.env`, sau đó khởi chạy:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

### Kiểm thử chống truy cập trực tiếp IP EC2
```bash
# 1. Gọi thẳng không có header -> Nginx tự ngắt kết nối (empty reply / 444)
curl -i http://<EC2_PUBLIC_IP>/api/products

# 2. Gọi có đúng X-Origin-Secret -> Trả về 200 OK
curl -i -H "X-Origin-Secret: <YOUR_ORIGIN_SECRET>" http://<EC2_PUBLIC_IP>/api/products
```

---

## 3. Triển khai Frontend & Edge Proxy lên Netlify

1. Vào Netlify → **Add new site → Import an existing project** → chọn repo GitHub này.
2. Cấu hình Build settings:
   - **Base directory**: `frontend`
   - **Build command**: `npm run build`
   - **Publish directory**: `dist`
3. Vào **Site configuration → Environment variables**, thêm 2 biến môi trường (đánh dấu *Contains secret values*):
   - `BACKEND_ORIGIN` = `http://<EC2_PUBLIC_IP>`
   - `ORIGIN_SECRET` = `<CHUỖI_ORIGIN_SECRET_TRÙNG_VỚI_EC2>`
4. Deploy lại site. Truy cập `https://<your-site>.netlify.app`:
   - Mở DevTools → tab Network: mọi request chỉ gọi tới `https://<your-site>.netlify.app/api/...`, hoàn toàn **không lộ IP của EC2** và **không lộ `ORIGIN_SECRET`**.

---

## 4. Checklist Bảo mật bổ sung nên thực hiện trên EC2
- Bật tự động cập nhật bản vá bảo mật: `sudo apt-get install -y unattended-upgrades`.
- Tạo cronjob định kỳ chạy `pg_dump` nén file lưu trực tiếp vào thư mục backup riêng trên EBS volume của EC2 (nhớ bật EBS Snapshot nếu muốn phòng sự cố phần cứng).
- Dùng `docker stats` và `docker compose -f docker-compose.prod.yml logs -f` để giám sát tài nguyên và log truy cập bất thường.

---

## 5. Bật CI/CD tự động deploy lên EC2 qua GitHub Actions (Không cần mở SSH port 22)

Repo đã cấu hình sẵn 2 workflow trong `.github/workflows/`:
1. **`ci-security.yml` (CI):** Chạy mỗi khi push lên `main` — kiểm tra Go (`go vet`, `govulncheck`), React (`tsc`, `npm audit`), build Docker và quét lỗ hổng bằng **Trivy**.
2. **`cd-deploy-ec2.yml` (CD):** Tự động chạy sau khi CI xanh — gọi **AWS SSM Send-Command** để EC2 tự kéo code mới, rebuild `docker-compose.prod.yml` và dọn image cũ.

Để kích hoạt CD sau khi bạn tạo xong EC2:
1. Tạo 1 IAM User riêng cho CI/CD với quyền tối thiểu (`ssm:SendCommand` cho đúng `EC2_INSTANCE_ID` và `ssm:GetCommandInvocation`).
2. Vào GitHub Repo → **Settings → Secrets and variables → Actions → New repository secret**, thêm 4 biến:
   - `AWS_ACCESS_KEY_ID`
   - `AWS_SECRET_ACCESS_KEY`
   - `AWS_REGION` (VD: `ap-southeast-1`)
   - `EC2_INSTANCE_ID` (VD: `i-0123456789abcdef0`)
3. *(Tùy chọn)* Nếu bạn clone repo vào thư mục khác `/home/ubuntu/ding-dang-crochet` trên EC2, thêm biến `EC2_APP_DIR` trong mục **Variables**.
