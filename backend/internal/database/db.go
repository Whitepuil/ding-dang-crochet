package database

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

func Connect(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	cfg.MaxConns = 10
	cfg.MinConns = 2
	cfg.MaxConnLifetime = 30 * time.Minute

	var pool *pgxpool.Pool
	for attempt := 1; attempt <= 15; attempt++ {
		pool, err = pgxpool.NewWithConfig(ctx, cfg)
		if err == nil {
			pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
			err = pool.Ping(pingCtx)
			cancel()
			if err == nil {
				log.Println("Connected to PostgreSQL")
				return pool, nil
			}
			pool.Close()
		}
		log.Printf("Waiting for PostgreSQL (attempt %d/15): %v", attempt, err)
		time.Sleep(2 * time.Second)
	}

	return nil, fmt.Errorf("connect to postgres failed after retries: %w", err)
}

func MigrateAndSeed(ctx context.Context, pool *pgxpool.Pool, adminEmail, adminPassword string) error {
	schema := `
	CREATE TABLE IF NOT EXISTS users (
		id BIGSERIAL PRIMARY KEY,
		username VARCHAR(60) UNIQUE,
		email VARCHAR(120) UNIQUE NOT NULL,
		full_name VARCHAR(100) NOT NULL,
		phone VARCHAR(20) NOT NULL DEFAULT '',
		password_hash TEXT,
		google_id VARCHAR(120),
		is_verified BOOLEAN NOT NULL DEFAULT TRUE,
		verify_token_hash TEXT,
		verify_expires_at TIMESTAMPTZ,
		otp_hash TEXT,
		otp_expires_at TIMESTAMPTZ,
		otp_attempts INT NOT NULL DEFAULT 0,
		otp_last_sent_at TIMESTAMPTZ,
		role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);

	ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(60) UNIQUE;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20) NOT NULL DEFAULT '';
	ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(120);
	ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN NOT NULL DEFAULT TRUE;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_token_hash TEXT;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS verify_expires_at TIMESTAMPTZ;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_hash TEXT;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_attempts INT NOT NULL DEFAULT 0;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_last_sent_at TIMESTAMPTZ;
	ALTER TABLE users ADD COLUMN IF NOT EXISTS default_address TEXT NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS default_province VARCHAR(120) NOT NULL DEFAULT '';
	ALTER TABLE users ADD COLUMN IF NOT EXISTS default_ward VARCHAR(120) NOT NULL DEFAULT '';
	UPDATE users SET username = 'admin' WHERE role = 'admin' AND (username IS NULL OR username = '');

	CREATE TABLE IF NOT EXISTS auth_attempts (
		id BIGSERIAL PRIMARY KEY,
		action VARCHAR(20) NOT NULL,
		identifier VARCHAR(120) NOT NULL,
		ip_address VARCHAR(64) NOT NULL,
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_auth_attempts_lookup ON auth_attempts (action, identifier, created_at);
	CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip ON auth_attempts (action, ip_address, created_at);

	CREATE TABLE IF NOT EXISTS products (
		id BIGSERIAL PRIMARY KEY,
		name VARCHAR(150) NOT NULL,
		category VARCHAR(60) NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		price_vnd BIGINT NOT NULL CHECK (price_vnd > 0),
		stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
		image_url TEXT NOT NULL DEFAULT '',
		images JSONB NOT NULL DEFAULT '[]'::jsonb,
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
		updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);

	ALTER TABLE products ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT '[]'::jsonb;
	UPDATE products SET images = jsonb_build_array(image_url) WHERE image_url <> '' AND jsonb_array_length(images) = 0;

	CREATE TABLE IF NOT EXISTS orders (
		id BIGSERIAL PRIMARY KEY,
		user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		shipping_address TEXT NOT NULL,
		phone VARCHAR(20) NOT NULL,
		status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'shipped', 'cancelled')),
		payment_method VARCHAR(20) NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'vietqr')),
		payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
		payment_code VARCHAR(40) UNIQUE,
		paid_at TIMESTAMPTZ,
		sepay_tx_id BIGINT UNIQUE,
		total_vnd BIGINT NOT NULL CHECK (total_vnd >= 0),
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);

	ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(20) NOT NULL DEFAULT 'cod';
	ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid';
	ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_code VARCHAR(40) UNIQUE;
	ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
	ALTER TABLE orders ADD COLUMN IF NOT EXISTS sepay_tx_id BIGINT UNIQUE;
	UPDATE orders SET payment_code = 'DDC' || id::text WHERE payment_code IS NULL;

	CREATE TABLE IF NOT EXISTS audit_logs (
		id BIGSERIAL PRIMARY KEY,
		actor_id BIGINT,
		actor_email VARCHAR(120) NOT NULL DEFAULT '',
		actor_role VARCHAR(20) NOT NULL DEFAULT 'anonymous',
		action VARCHAR(60) NOT NULL,
		target_type VARCHAR(40) NOT NULL DEFAULT '',
		target_id VARCHAR(60) NOT NULL DEFAULT '',
		ip_address VARCHAR(64) NOT NULL DEFAULT '',
		status VARCHAR(20) NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'warning', 'blocked')),
		details TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);
	CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action, created_at DESC);

	CREATE TABLE IF NOT EXISTS order_items (
		id BIGSERIAL PRIMARY KEY,
		order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
		product_id BIGINT NOT NULL REFERENCES products(id),
		product_name VARCHAR(150) NOT NULL,
		quantity INT NOT NULL CHECK (quantity > 0),
		unit_price_vnd BIGINT NOT NULL CHECK (unit_price_vnd > 0)
	);

	CREATE TABLE IF NOT EXISTS blog_posts (
		id BIGSERIAL PRIMARY KEY,
		title VARCHAR(200) NOT NULL,
		slug VARCHAR(220) UNIQUE NOT NULL,
		category VARCHAR(60) NOT NULL,
		excerpt TEXT NOT NULL,
		content TEXT NOT NULL,
		image_url TEXT NOT NULL DEFAULT '',
		read_minutes INT NOT NULL DEFAULT 5,
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
	);
	`

	if _, err := pool.Exec(ctx, schema); err != nil {
		return fmt.Errorf("run schema migration: %w", err)
	}

	// Seed or sync admin account credentials
	hash, err := bcrypt.GenerateFromPassword([]byte(adminPassword), 12)
	if err != nil {
		return fmt.Errorf("hash admin password: %w", err)
	}
	var adminCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM users WHERE role = 'admin'`).Scan(&adminCount); err != nil {
		return fmt.Errorf("check admin user: %w", err)
	}
	if adminCount == 0 {
		_, err = pool.Exec(ctx,
			`INSERT INTO users (username, email, full_name, phone, password_hash, role) VALUES ('admin', $1, $2, '0900000000', $3, 'admin')`,
			adminEmail, "Ding Dang Admin", string(hash),
		)
		if err != nil {
			return fmt.Errorf("seed admin user: %w", err)
		}
		log.Printf("Seeded default admin account: admin (%s)", adminEmail)
	} else {
		_, err = pool.Exec(ctx,
			`UPDATE users SET username = 'admin', email = $1, password_hash = $2 WHERE role = 'admin'`,
			adminEmail, string(hash),
		)
		if err != nil {
			return fmt.Errorf("sync admin credentials: %w", err)
		}
	}

	// Seed sample crochet products if table is empty
	var productCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM products`).Scan(&productCount); err != nil {
		return fmt.Errorf("check product count: %w", err)
	}
	if productCount == 0 {
		seedProducts := []struct {
			name, category, desc, image string
			price                       int64
			stock                       int
		}{
			{
				name:     "Móc Khóa Gấu Bông Len Milk Cotton",
				category: "Móc khóa",
				desc:     "Gấu bông móc tay từ len Milk Cotton mềm mịn, cao 10cm, kèm khoen hợp kim chắc chắn.",
				price:    85000,
				stock:    25,
				image:    "https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=800&q=80",
			},
			{
				name:     "Túi Tote Hoa Cúc Móc Tay Vintage",
				category: "Túi xách",
				desc:     "Túi tote họa tiết hoa cúc nổi phối màu kem - vàng pastel, đựng vừa laptop 14 inch.",
				price:    320000,
				stock:    12,
				image:    "https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80",
			},
			{
				name:     "Bó Hoa Tulip Len 5 Bông Handmade",
				category: "Hoa len",
				desc:     "Bó 5 bông tulip len bền màu theo thời gian, gói giấy kraft kèm thiệp viết tay.",
				price:    195000,
				stock:    18,
				image:    "https://images.unsplash.com/photo-1520763185298-1b434c919102?auto=format&fit=crop&w=800&q=80",
			},
			{
				name:     "Mũ Bucket Len Kẻ Sọc Mùa Thu",
				category: "Phụ kiện",
				desc:     "Mũ bucket đan móc thủ công thoáng nhẹ, giữ form tốt, phù hợp đi biển và dạo phố.",
				price:    210000,
				stock:    15,
				image:    "https://images.unsplash.com/photo-1576871337632-b9aef4c17ab9?auto=format&fit=crop&w=800&q=80",
			},
		}

		for _, p := range seedProducts {
			_, err := pool.Exec(ctx,
				`INSERT INTO products (name, category, description, price_vnd, stock, image_url) VALUES ($1, $2, $3, $4, $5, $6)`,
				p.name, p.category, p.desc, p.price, p.stock, p.image,
			)
			if err != nil {
				return fmt.Errorf("seed product %s: %w", p.name, err)
			}
		}
		log.Println("Seeded sample crochet products")
	}

	// Seed sample crochet blog posts if table is empty
	var postCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM blog_posts`).Scan(&postCount); err != nil {
		return fmt.Errorf("check blog post count: %w", err)
	}
	if postCount == 0 {
		seedPosts := []struct {
			title, slug, category, excerpt, content, image string
			readMin                                        int
		}{
			{
				title:    "Hướng dẫn 4 mũi móc cơ bản cho người mới bắt đầu",
				slug:     "huong-dan-4-mui-moc-co-ban",
				category: "Cơ bản",
				excerpt:  "Làm quen với vòng tròn ma thuật, mũi bính (ch), mũi đơn (sc) và mũi kép (dc) chỉ trong 15 phút thực hành.",
				content:  "Bắt đầu đan móc len không hề khó như bạn nghĩ. Chỉ cần một cuộn len Milk Cotton 50g và kim móc 2.5mm–3.0mm, bạn đã có thể tạo nên chiếc lót ly hoặc móc khóa đầu tiên. Hãy giữ tay thả lỏng để các mũi móc đều nhau, bắt đầu từ mũi bính (Chain) tạo dây nền, sau đó luyện mũi đơn (Single Crochet) để làm thú bông và mũi kép (Double Crochet) để móc khăn hoặc túi tote.",
				image:    "https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=900&q=80",
				readMin:  6,
			},
			{
				title:    "Cách chọn len Milk Cotton, Cotton Việt Nam hay Len Nhung Đũa?",
				slug:     "cach-chon-len-phu-hop",
				category: "Chọn len",
				excerpt:  "So sánh độ mềm, độ đứng form và kích cỡ kim móc cho từng loại len phổ biến khi làm thú bông, hoa len và túi xách.",
				content:  "Len Milk Cotton 125g mềm mại, ít xù, rất hợp để móc thú bông và hoa tulip. Cotton Việt Nam có sợi chắc và đứng form tốt hơn, phù hợp cho móc khóa nhỏ hoặc túi đựng bình nước. Trong khi đó, len nhung đũa siêu êm và móc rất nhanh, lý tưởng cho gấu bông cỡ lớn hoặc gối ôm trang trí phòng ngủ.",
				image:    "https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=900&q=80",
				readMin:  5,
			},
			{
				title:    "Bí quyết giặt và bảo quản đồ len thủ công luôn bền đẹp",
				slug:     "bi-quyet-giat-bao-quan-do-len",
				category: "Bảo quản",
				excerpt:  "Tránh dão sợi và xù lông với 3 bước giặt tay bằng nước ấm nhẹ và phơi ngang đúng cách.",
				content:  "Đồ len handmade cần được giặt tay nhẹ nhàng với nước mát pha chút dầu gội dịu nhẹ hoặc nước giặt đồ len. Tuyệt đối không vắt xoắn mạnh tay; thay vào đó hãy đặt sản phẩm lên khăn bông sạch, cuộn lại thấm bớt nước rồi phơi ngang ở nơi thoáng gió, tránh ánh nắng gay gắt trực tiếp.",
				image:    "https://images.unsplash.com/photo-1576871337632-b9aef4c17ab9?auto=format&fit=crop&w=900&q=80",
				readMin:  4,
			},
			{
				title:    "Chart móc bó hoa Tulip len tặng người thương không bao giờ tàn",
				slug:     "chart-moc-hoa-tulip-len",
				category: "Chart miễn phí",
				excerpt:  "Từng hàng mũi móc chi tiết cho cánh hoa, lá tulip và cách quấn kẽm cành gọn đẹp như ngoài tiệm.",
				content:  "Chuẩn bị len màu pastel cho bông hoa, len xanh lá cho cành lá, kẽm cành 30cm và bông gòn nhồi. Bắt đầu bằng vòng tròn ma thuật 6 mũi đơn, tăng đều đến hàng 4 đạt 24 mũi, giữ nguyên 8 hàng tiếp theo rồi nhồi bông và khâu chéo miệng hoa thành 4 múi đặc trưng của hoa Tulip.",
				image:    "https://images.unsplash.com/photo-1520763185298-1b434c919102?auto=format&fit=crop&w=900&q=80",
				readMin:  8,
			},
		}

		for _, bp := range seedPosts {
			_, err := pool.Exec(ctx,
				`INSERT INTO blog_posts (title, slug, category, excerpt, content, image_url, read_minutes)
				 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				bp.title, bp.slug, bp.category, bp.excerpt, bp.content, bp.image, bp.readMin,
			)
			if err != nil {
				return fmt.Errorf("seed blog post %s: %w", bp.slug, err)
			}
		}
		log.Println("Seeded sample crochet blog posts")
	}

	return nil
}
