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
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-16 text-center text-on-surface-variant">
        Đang tải thông tin sản phẩm...
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold">Không tìm thấy sản phẩm</h1>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold"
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
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10">
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="inline-flex items-center gap-1 text-sm font-bold text-on-surface-variant hover:text-primary mb-6"
        >
          <span className="material-symbols-outlined text-[18px]">arrow_back</span>
          <span>Quay lại cửa hàng</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6 space-y-3">
            <div className="stitch-card rounded-3xl p-4 bg-surface-container-low">
              <img
                src={currentImage}
                alt={product.name}
                className="w-full h-96 md:h-[460px] object-cover rounded-2xl"
              />
            </div>

            {gallery.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                {gallery.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`rounded-xl overflow-hidden border-2 transition-all ${
                      idx === activeImageIdx
                        ? 'border-primary ring-2 ring-primary/25'
                        : 'border-outline-variant/60 opacity-75 hover:opacity-100'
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

          <div className="lg:col-span-6 space-y-5">
            <span className="inline-block px-3 py-1 rounded-full bg-secondary-container text-on-secondary-fixed-variant text-xs font-bold">
              {product.category}
            </span>
            <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface">
              {product.name}
            </h1>
            <p className="text-2xl font-bold text-primary">{formatVND(product.price_vnd)}</p>
            <p className="text-base text-on-surface-variant leading-relaxed">
              {product.description || 'Sản phẩm len thủ công móc tay tỉ mỉ từ sợi Milk Cotton mềm mịn.'}
            </p>

            <div className="p-4 rounded-2xl bg-surface-container-low clean-card space-y-2 text-sm text-on-surface-variant">
              <p className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[18px]">check_circle</span>
                <span>Tình trạng: {product.stock > 0 ? `Còn ${product.stock} sản phẩm sẵn giao` : 'Tạm hết hàng'}</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[18px]">local_shipping</span>
                <span>Đóng gói hộp kraft chống sốc, kèm thiệp viết tay miễn phí</span>
              </p>
            </div>

            {product.stock > 0 && (
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <div className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-lowest">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="px-4 py-2.5 font-bold hover:text-primary"
                  >
                    -
                  </button>
                  <span className="px-3 font-bold text-sm">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(product.stock, q + 1))}
                    className="px-4 py-2.5 font-bold hover:text-primary"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onAddToCart(product, qty)}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors"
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
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-secondary text-on-secondary font-bold text-sm hover:opacity-90 transition-opacity"
                >
                  <span>Mua ngay</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {related.length > 0 && (
          <div className="mt-16">
            <h2 className="font-display text-2xl font-bold mb-6">Có thể bạn cũng thích</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {related.map((item) => (
                <article
                  key={item.id}
                  onClick={() => onNavigate(`/product/${item.id}`)}
                  className="cursor-pointer bg-surface-container-lowest stitch-card rounded-2xl overflow-hidden hover:-translate-y-1 transition-transform"
                >
                  <img
                    src={
                      item.image_url ||
                      'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=800&q=80'
                    }
                    alt={item.name}
                    className="w-full h-44 object-cover"
                  />
                  <div className="p-4">
                    <p className="text-xs font-bold text-secondary">{item.category}</p>
                    <h3 className="font-display font-bold text-on-surface mt-1">{item.name}</h3>
                    <p className="text-sm font-bold text-primary mt-1">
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
