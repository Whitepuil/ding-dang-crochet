import { useEffect, useState } from 'react';
import { api, formatVND } from '../api';
import type { Product } from '../types';

interface ProductDetailPageProps {
  productId: number;
  allProducts: Product[];
  onNavigate: (path: string) => void;
  onAddToCart: (product: Product, qty?: number) => boolean;
}

export default function ProductDetailPage({
  productId,
  allProducts,
  onNavigate,
  onAddToCart,
}: ProductDetailPageProps) {
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  useEffect(() => {
    setLoading(true);
    setQty(1);
    setActiveImageIdx(0);
    api
      .getProduct(productId)
      .then((res) => setProduct(res.product))
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [productId]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 text-center text-on-surface-variant font-semibold">
        Đang tải thông tin sản phẩm...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-on-surface">Không tìm thấy sản phẩm</h1>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="btn-lift px-6 py-3 rounded-full bg-primary text-on-primary text-sm font-bold"
        >
          Quay lại cửa hàng
        </button>
      </div>
    );
  }

  const related = allProducts.filter((p) => p.id !== product.id).slice(0, 3);
  const gallery =
    product.images && product.images.length > 0
      ? product.images
      : [
          product.image_url ||
            'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=900&q=80',
        ];
  const currentImage = gallery[Math.min(activeImageIdx, gallery.length - 1)];

  return (
    <div className="paper-grain">
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10 md:py-14">
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="group inline-flex items-center gap-1.5 text-sm font-bold text-on-surface-variant hover:text-primary transition-colors mb-7"
        >
          <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:-translate-x-1">
            arrow_back
          </span>
          <span>Quay lại cửa hàng</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <div className="lg:col-span-6 space-y-3.5">
            <div className="stitch-card rounded-3xl p-4 bg-surface-container-lowest">
              <div className="overflow-hidden rounded-2xl bg-surface-container-low">
                <img
                  src={currentImage}
                  alt={product.name}
                  className="w-full h-96 md:h-[470px] object-cover transition-transform duration-500 ease-out hover:scale-[1.03]"
                />
              </div>
            </div>

            {gallery.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
                {gallery.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`rounded-xl overflow-hidden border-2 transition-all duration-200 ${
                      idx === activeImageIdx
                        ? 'border-primary ring-2 ring-primary/25 shadow-sm'
                        : 'border-outline-variant/65 opacity-75 hover:opacity-100 hover:border-primary/50'
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.name} góc ${idx + 1}`}
                      className="w-full h-16 object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <span className="inline-block px-3.5 py-1 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-extrabold tracking-wide">
                {product.category}
              </span>
              <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface leading-tight">
                {product.name}
              </h1>
              <p className="price-num text-2xl md:text-3xl font-extrabold text-primary">
                {formatVND(product.price_vnd)}
              </p>
            </div>

            <p className="text-base text-on-surface-variant leading-relaxed">
              {product.description ||
                'Sản phẩm len thủ công móc tay tỉ mỉ từ sợi Milk Cotton mềm mịn.'}
            </p>

            <div className="p-5 rounded-2xl bg-surface-container-lowest clean-card space-y-3 text-sm text-on-surface-variant">
              <p className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-secondary text-[20px]">
                  check_circle
                </span>
                <span className="font-semibold text-on-surface">
                  Tình trạng:{' '}
                  <span className="text-secondary">
                    {product.stock > 0 ? `Còn ${product.stock} sản phẩm sẵn giao` : 'Tạm hết hàng'}
                  </span>
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-secondary text-[20px]">
                  local_shipping
                </span>
                <span>Đóng gói hộp kraft chống sốc, kèm thiệp viết tay miễn phí</span>
              </p>
            </div>

            {product.stock > 0 && (
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <div className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-lowest shadow-sm">
                  <button
                    type="button"
                    aria-label="Giảm số lượng"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="px-4 py-2.5 font-extrabold text-on-surface hover:text-primary transition-colors"
                  >
                    −
                  </button>
                  <span className="price-num px-3.5 font-extrabold text-sm text-on-surface">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Tăng số lượng"
                    onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                    className="px-4 py-2.5 font-extrabold text-on-surface hover:text-primary transition-colors"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onAddToCart(product, qty)}
                  className="btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container shadow-craft-sm"
                >
                  <span className="material-symbols-outlined text-[18px]">add_shopping_cart</span>
                  <span>Thêm vào giỏ hàng</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const added = onAddToCart(product, qty);
                    if (added) onNavigate('/checkout');
                  }}
                  className="btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-full bg-secondary text-on-secondary font-bold text-sm hover:opacity-95 shadow-craft-sm"
                >
                  <span>Mua ngay</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {related.length > 0 && (
          <div className="mt-20">
            <div className="mb-7">
              <span className="text-xs font-extrabold uppercase tracking-widest text-secondary">
                Gợi ý dành cho bạn
              </span>
              <h2 className="font-display text-2xl md:text-3xl font-bold text-on-surface mt-1">
                Có thể bạn cũng thích
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-7">
              {related.map((item) => (
                <article
                  key={item.id}
                  onClick={() => onNavigate(`/product/${item.id}`)}
                  className="group cursor-pointer bg-surface-container-lowest stitch-card stitch-card-hover rounded-2xl overflow-hidden"
                >
                  <div className="overflow-hidden bg-surface-container-low">
                    <img
                      src={
                        item.image_url ||
                        'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=800&q=80'
                      }
                      alt={item.name}
                      className="w-full h-48 object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                  </div>
                  <div className="p-5 space-y-1.5">
                    <p className="text-xs font-extrabold text-secondary">{item.category}</p>
                    <h3 className="font-display text-lg font-bold text-on-surface group-hover:text-primary transition-colors">
                      {item.name}
                    </h3>
                    <p className="price-num text-sm font-extrabold text-primary">
                      {formatVND(item.price_vnd)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
