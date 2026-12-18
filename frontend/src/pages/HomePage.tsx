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
      <section className="max-w-7xl mx-auto px-4 md:px-8 pt-12 pb-16 md:pt-20 md:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
          <div className="lg:col-span-7 space-y-7">
            <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-extrabold tracking-widest uppercase shadow-sm">
              <span className="material-symbols-outlined text-[16px]">eco</span>
              100% Đan móc thủ công bằng tay
            </span>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold text-on-surface leading-[1.12] tracking-tight">
              Từng mũi len nhỏ, gói trọn{' '}
              <span className="text-primary">sự ấm áp</span> cho người bạn thương
            </h1>

            <p className="text-base md:text-lg text-on-surface-variant max-w-xl leading-relaxed">
              Từ móc khóa gấu bông, bó hoa tulip không tàn đến túi tote vintage — mọi sản phẩm tại
              Ding Dang Crochet đều được chăm chút tỉ mỉ từ sợi len Milk Cotton mềm mịn.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="group btn-lift inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container shadow-craft-sm"
              >
                <span>Khám phá cửa hàng</span>
                <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1">
                  arrow_forward
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/blog')}
                className="btn-lift inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-bold text-sm hover:border-primary/60 hover:text-primary"
              >
                <span className="material-symbols-outlined text-[18px]">menu_book</span>
                <span>Học đan móc miễn phí</span>
              </button>
            </div>

            <div className="pt-4 border-t border-outline-variant/60 flex flex-wrap gap-x-8 gap-y-3 text-xs font-bold text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-secondary">check_circle</span>
                Len Milk Cotton an toàn
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-secondary">redeem</span>
                Tặng hộp kraft &amp; thiệp tay
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px] text-secondary">local_shipping</span>
                Giao hàng toàn quốc
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="group stitch-card stitch-card-hover rounded-[28px] p-4 bg-surface-container-lowest">
              <div className="overflow-hidden rounded-2xl">
                <img
                  src="https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=900&q=80"
                  alt="Len thủ công Ding Dang Crochet"
                  className="w-full h-80 md:h-[400px] object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
              </div>
              <div className="mt-4 flex items-center justify-between gap-3 px-2 pb-1">
                <div>
                  <p className="font-display text-lg font-bold text-on-surface">
                    Bộ sưu tập Mùa Thu
                  </p>
                  <p className="text-xs font-semibold text-on-surface-variant mt-0.5">
                    Giao hàng toàn quốc • Gói quà tặng miễn phí
                  </p>
                </div>
                <span className="shrink-0 px-3.5 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-extrabold">
                  Mới ra mắt
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-9">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-widest text-secondary">
              Được yêu thích nhất
            </span>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1.5">
              Sản phẩm nổi bật
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold text-primary hover:bg-primary-fixed/55 transition-colors duration-200"
          >
            <span>Xem tất cả sản phẩm</span>
            <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1">
              chevron_right
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-7">
          {featured.map((p) => (
            <article
              key={p.id}
              className="group bg-surface-container-lowest stitch-card stitch-card-hover rounded-2xl overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onNavigate(`/product/${p.id}`)}
                className="relative overflow-hidden text-left bg-surface-container-low"
              >
                <img
                  src={
                    p.image_url ||
                    'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=800&q=80'
                  }
                  alt={p.name}
                  className="w-full h-60 object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                />
                <span className="absolute top-3 left-3 px-3 py-1 rounded-full bg-surface-container-lowest/92 backdrop-blur-sm text-secondary text-xs font-extrabold shadow-sm">
                  {p.category}
                </span>
              </button>
              <div className="p-5 flex flex-col flex-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate(`/product/${p.id}`)}
                  className="font-display text-lg font-bold text-on-surface text-left leading-snug group-hover:text-primary transition-colors duration-200"
                >
                  {p.name}
                </button>
                <p className="text-sm text-on-surface-variant leading-relaxed line-clamp-2 flex-1">
                  {p.description}
                </p>
                <div className="flex items-center justify-between pt-3 mt-1 border-t border-outline-variant/50">
                  <span className="price-num font-extrabold text-primary text-base">
                    {formatVND(p.price_vnd)}
                  </span>
                  <button
                    type="button"
                    disabled={p.stock === 0}
                    onClick={() => onAddToCart(p, 1)}
                    className="btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-extrabold hover:bg-primary hover:text-on-primary disabled:opacity-50"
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
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-12">
        <div className="rounded-3xl bg-surface-container-low/90 p-7 md:p-12 clean-card grid grid-cols-1 md:grid-cols-3 gap-7">
          {[
            {
              icon: 'favorite',
              badgeCls: 'bg-primary-fixed text-primary',
              title: 'Móc tay từng chiếc',
              desc: 'Không sản xuất đại trà — mỗi sản phẩm được đan tỉ mỉ, kiểm tra kỹ đường kim mũi chỉ trước khi đóng gói.',
            },
            {
              icon: 'verified',
              badgeCls: 'bg-secondary-container text-secondary',
              title: 'Sợi len an toàn',
              desc: 'Ưu tiên sợi Milk Cotton và Cotton tự nhiên mềm nhẹ, không gây kích ứng da và giữ màu bền theo thời gian.',
            },
            {
              icon: 'redeem',
              badgeCls: 'bg-tertiary-fixed text-on-tertiary-fixed',
              title: 'Gói quà thủ công',
              desc: 'Tặng kèm thiệp viết tay và hộp giấy kraft xinh xắn cho mọi đơn quà tặng sinh nhật, kỷ niệm.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="p-5 rounded-2xl bg-surface-container-lowest/80 border border-outline-variant/55 clean-card-hover space-y-3"
            >
              <span
                className={`w-12 h-12 rounded-2xl ${item.badgeCls} flex items-center justify-center shadow-sm`}
              >
                <span className="material-symbols-outlined text-[24px]">{item.icon}</span>
              </span>
              <h3 className="font-display text-xl font-bold text-on-surface">{item.title}</h3>
              <p className="text-sm text-on-surface-variant leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Latest Blog Posts */}
      {latestPosts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 md:px-8 py-14">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-9">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-secondary">
                Góc chia sẻ
              </span>
              <h2 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1.5">
                Blog &amp; Hướng dẫn đan móc
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/blog')}
              className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold text-primary hover:bg-primary-fixed/55 transition-colors duration-200"
            >
              <span>Đọc thêm bài viết</span>
              <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:translate-x-1">
                chevron_right
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            {latestPosts.map((post) => (
              <article
                key={post.id}
                onClick={() => onNavigate('/blog')}
                className="group cursor-pointer bg-surface-container-lowest stitch-card stitch-card-hover rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="overflow-hidden bg-surface-container-low">
                  <img
                    src={
                      post.image_url ||
                      'https://images.unsplash.com/photo-1584992236310-6edddc08acff?auto=format&fit=crop&w=800&q=80'
                    }
                    alt={post.title}
                    className="w-full h-48 object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                </div>
                <div className="p-6 flex-1 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant">
                      {post.category}
                    </span>
                    <span className="text-outline">{post.read_minutes} phút đọc</span>
                  </div>
                  <h3 className="font-display text-lg font-bold text-on-surface leading-snug group-hover:text-primary transition-colors duration-200">
                    {post.title}
                  </h3>
                  <p className="text-sm text-on-surface-variant leading-relaxed line-clamp-2 flex-1">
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
