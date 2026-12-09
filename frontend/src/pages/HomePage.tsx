import { formatVND } from '../api';
import type { BlogPost, Product } from '../types';

interface HomePageProps {
  products: Product[];
  posts: BlogPost[];
  onNavigate: (path: string) => void;
  onAddToCart: (product: Product, qty?: number) => void;
}

export default function HomePage({
  products,
  posts,
  onNavigate,
  onAddToCart,
}: HomePageProps) {
  const featured = products.slice(0, 4);
  const latestPosts = posts.slice(0, 3);

  return (
    <div className="paper-grain">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-12 md:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-bold tracking-wide uppercase">
              <span className="material-symbols-outlined text-[16px]">eco</span>
              100% Đan móc thủ công bằng tay
            </span>
            <h1 className="font-display text-4xl md:text-5xl font-bold text-on-surface leading-tight">
              Từng mũi len nhỏ, gói trọn sự ấm áp cho người bạn thương
            </h1>
            <p className="text-base md:text-lg text-on-surface-variant max-w-xl leading-relaxed">
              Từ móc khóa gấu bông, bó hoa tulip không tàn đến túi tote vintage — mọi sản phẩm tại Ding Dang Crochet đều được chăm chút tỉ mỉ từ sợi len Milk Cotton mềm mịn.
            </p>
            <div className="flex flex-wrap gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors shadow-sm"
              >
                <span>Khám phá cửa hàng</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/blog')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-surface-container-low border border-outline-variant text-on-surface font-bold text-sm hover:bg-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">menu_book</span>
                <span>Học đan móc miễn phí</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="stitch-card rounded-3xl p-4 bg-surface-container-low">
              <img
                src="https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=900&q=80"
                alt="Len thủ công Ding Dang Crochet"
                className="w-full h-80 md:h-96 object-cover rounded-2xl"
              />
              <div className="mt-4 flex items-center justify-between px-2">
                <div>
                  <p className="font-display font-bold text-on-surface">Bộ sưu tập Mùa Thu</p>
                  <p className="text-xs text-on-surface-variant">Giao hàng toàn quốc • Gói quà tặng</p>
                </div>
                <span className="px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold">
                  Mới ra mắt
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-secondary">
              Được yêu thích nhất
            </span>
            <h2 className="font-display text-3xl font-bold text-on-surface mt-1">
              Sản phẩm nổi bật
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
          >
            <span>Xem tất cả sản phẩm</span>
            <span className="material-symbols-outlined text-[18px]">chevron_right</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {featured.map((p) => (
            <article
              key={p.id}
              className="group bg-surface-container-lowest stitch-card rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-1"
            >
              <button
                type="button"
                onClick={() => onNavigate(`/product/${p.id}`)}
                className="relative overflow-hidden text-left"
              >
                <img
                  src={
                    p.image_url ||
                    'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=800&q=80'
                  }
                  alt={p.name}
                  className="w-full h-56 object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-surface/90 text-secondary text-xs font-bold">
                  {p.category}
                </span>
              </button>
              <div className="p-4 flex flex-col flex-1 gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate(`/product/${p.id}`)}
                  className="font-display text-lg font-bold text-on-surface text-left hover:text-primary transition-colors"
                >
                  {p.name}
                </button>
                <p className="text-sm text-on-surface-variant line-clamp-2 flex-1">
                  {p.description}
                </p>
                <div className="flex items-center justify-between pt-2">
                  <span className="font-bold text-primary text-base">
                    {formatVND(p.price_vnd)}
                  </span>
                  <button
                    type="button"
                    disabled={p.stock === 0}
                    onClick={() => onAddToCart(p, 1)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[16px]">add_shopping_cart</span>
                    <span>{p.stock === 0 ? 'Hết' : 'Thêm'}</span>
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Craft Story Banner */}
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10">
        <div className="rounded-3xl bg-surface-container p-8 md:p-12 clean-card grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <span className="w-11 h-11 rounded-2xl bg-primary-fixed text-primary flex items-center justify-center">
              <span className="material-symbols-outlined">favorite</span>
            </span>
            <h3 className="font-display text-xl font-bold">Móc tay từng chiếc</h3>
            <p className="text-sm text-on-surface-variant">
              Không sản xuất đại trà — mỗi sản phẩm được đan tỉ mỉ, kiểm tra kỹ đường kim mũi chỉ trước khi đóng gói.
            </p>
          </div>
          <div className="space-y-2">
            <span className="w-11 h-11 rounded-2xl bg-secondary-container text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined">verified</span>
            </span>
            <h3 className="font-display text-xl font-bold">Sợi len an toàn</h3>
            <p className="text-sm text-on-surface-variant">
              Ưu tiên sợi Milk Cotton và Cotton tự nhiên mềm nhẹ, không gây kích ứng da và giữ màu bền theo thời gian.
            </p>
          </div>
          <div className="space-y-2">
            <span className="w-11 h-11 rounded-2xl bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center">
              <span className="material-symbols-outlined">redeem</span>
            </span>
            <h3 className="font-display text-xl font-bold">Gói quà thủ công</h3>
            <p className="text-sm text-on-surface-variant">
              Tặng kèm thiệp viết tay và hộp giấy kraft xinh xắn cho mọi đơn quà tặng sinh nhật, kỷ niệm.
            </p>
          </div>
        </div>
      </section>

      {/* Latest Blog Posts */}
      {latestPosts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 md:px-8 py-12">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-secondary">
                Góc chia sẻ
              </span>
              <h2 className="font-display text-3xl font-bold text-on-surface mt-1">
                Blog &amp; Hướng dẫn đan móc
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/blog')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
            >
              <span>Đọc thêm bài viết</span>
              <span className="material-symbols-outlined text-[18px]">chevron_right</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {latestPosts.map((post) => (
              <article
                key={post.id}
                onClick={() => onNavigate('/blog')}
                className="cursor-pointer bg-surface-container-lowest stitch-card rounded-2xl overflow-hidden flex flex-col hover:-translate-y-1 transition-transform"
              >
                <img
                  src={
                    post.image_url ||
                    'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=800&q=80'
                  }
                  alt={post.title}
                  className="w-full h-44 object-cover"
                />
                <div className="p-5 flex-1 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-secondary">{post.category}</span>
                    <span className="text-outline">{post.read_minutes} phút đọc</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-on-surface leading-snug">
                    {post.title}
                  </h3>
                  <p className="text-sm text-on-surface-variant line-clamp-2 flex-1">
                    {post.excerpt}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
