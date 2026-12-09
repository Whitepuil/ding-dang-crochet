import { useMemo, useState } from 'react';
import { formatVND } from '../api';
import type { Product } from '../types';

interface ShopPageProps {
  products: Product[];
  onNavigate: (path: string) => void;
  onAddToCart: (product: Product, qty?: number) => void;
}

export default function ShopPage({ products, onNavigate, onAddToCart }: ShopPageProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price-asc' | 'price-desc'>('newest');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category)));
    return ['all', ...unique];
  }, [products]);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchCategory = category === 'all' || p.category === category;
      const matchSearch =
        !keyword ||
        p.name.toLowerCase().includes(keyword) ||
        p.description.toLowerCase().includes(keyword);
      return matchCategory && matchSearch;
    });

    if (sortBy === 'price-asc') return [...list].sort((a, b) => a.price_vnd - b.price_vnd);
    if (sortBy === 'price-desc') return [...list].sort((a, b) => b.price_vnd - a.price_vnd);
    return list;
  }, [products, category, search, sortBy]);

  return (
    <div className="paper-grain min-h-[70vh]">
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10">
        <div className="mb-8">
          <span className="text-xs font-bold uppercase tracking-wider text-secondary">
            Bộ sưu tập thủ công
          </span>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1">
            Cửa hàng Ding Dang Crochet
          </h1>
          <p className="text-sm md:text-base text-on-surface-variant mt-2">
            Chọn món đồ len yêu thích của bạn — cập nhật trực tiếp từ kho hàng.
          </p>
        </div>

        {/* Filter Bar */}
        <div className="bg-surface-container-low clean-card rounded-2xl p-4 mb-8 flex flex-col md:flex-row gap-4 md:items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-bold transition-colors ${
                  category === cat
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary border border-outline-variant/80'
                }`}
              >
                {cat === 'all' ? 'Tất cả' : cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 md:w-56">
              <span className="material-symbols-outlined text-[18px] text-outline absolute left-3 top-1/2 -translate-y-1/2">
                search
              </span>
              <input
                type="text"
                placeholder="Tìm món đồ len..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-full bg-surface-container-lowest border border-outline-variant text-sm focus:outline-none focus:border-primary"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'price-asc' | 'price-desc')}
              className="px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant text-sm font-semibold focus:outline-none focus:border-primary"
            >
              <option value="newest">Mới nhất</option>
              <option value="price-asc">Giá thấp đến cao</option>
              <option value="price-desc">Giá cao đến thấp</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="text-center py-16 bg-surface-container-low rounded-2xl clean-card">
            <span className="material-symbols-outlined text-4xl text-outline">inventory_2</span>
            <p className="mt-2 font-display text-lg font-bold">Không tìm thấy sản phẩm phù hợp</p>
            <p className="text-sm text-on-surface-variant">
              Thử đổi từ khóa tìm kiếm hoặc chọn danh mục khác nhé.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filtered.map((p) => (
              <article
                key={p.id}
                className="group bg-surface-container-lowest stitch-card rounded-2xl overflow-hidden flex flex-col hover:-translate-y-1 transition-transform"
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
                    className="font-display text-lg font-bold text-on-surface text-left hover:text-primary"
                  >
                    {p.name}
                  </button>
                  <p className="text-sm text-on-surface-variant line-clamp-2 flex-1">
                    {p.description}
                  </p>
                  <div className="flex items-center justify-between text-xs text-outline pt-1">
                    <span>Còn {p.stock} sản phẩm</span>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/product/${p.id}`)}
                      className="text-primary font-bold hover:underline"
                    >
                      Chi tiết
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-outline-variant/50">
                    <span className="font-bold text-primary text-base">
                      {formatVND(p.price_vnd)}
                    </span>
                    <button
                      type="button"
                      disabled={p.stock === 0}
                      onClick={() => onAddToCart(p, 1)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        add_shopping_cart
                      </span>
                      <span>{p.stock === 0 ? 'Hết hàng' : 'Thêm giỏ'}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
