interface FooterProps {
  onNavigate: (path: string) => void;
}

export default function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-surface-container-low border-t border-outline-variant/75 mt-20">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-5 space-y-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-3 group text-left"
          >
            <img
              src="/logo.jpg"
              alt="Ding Dang Crochet Logo"
              className="w-14 h-14 rounded-full object-cover border-2 border-outline-variant/80 shadow-craft-sm transition-colors group-hover:border-primary/60"
            />
            <div>
              <span className="font-display text-xl font-bold text-on-surface group-hover:text-primary transition-colors block">
                Ding Dang Crochet
              </span>
              <span className="text-xs font-semibold text-on-surface-variant">
                Handmade with warmth &amp; care
              </span>
            </div>
          </button>
          <p className="text-sm text-on-surface-variant max-w-md leading-relaxed">
            Góc nhỏ dành cho những món đồ len thủ công đan móc tỉ mỉ bằng tay — lưu giữ sự ấm áp trong từng mũi len cho quà tặng và góc sống của bạn.
          </p>
        </div>

        <div className="md:col-span-3 space-y-3.5">
          <h3 className="font-display text-base font-bold text-on-surface tracking-tight">
            Khám phá
          </h3>
          <ul className="space-y-2.5 text-sm text-on-surface-variant">
            {[
              { label: 'Trang chủ', path: '/' },
              { label: 'Cửa hàng đồ len', path: '/shop' },
              { label: 'Blog & Chart miễn phí', path: '/blog' },
              { label: 'Giỏ hàng & Đơn hàng', path: '/checkout' },
            ].map((item) => (
              <li key={item.path}>
                <button
                  type="button"
                  onClick={() => onNavigate(item.path)}
                  className="group inline-flex items-center gap-1.5 font-semibold hover:text-primary transition-colors duration-200"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-outline-variant group-hover:bg-primary transition-colors" />
                  <span className="group-hover:translate-x-0.5 transition-transform duration-200">
                    {item.label}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="md:col-span-4 space-y-3.5">
          <h3 className="font-display text-base font-bold text-on-surface tracking-tight">
            Liên hệ
          </h3>
          <div className="space-y-2 text-sm text-on-surface-variant">
            <p className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">location_on</span>
              <span>TP. Hồ Chí Minh, Việt Nam</span>
            </p>
            <p className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">mail</span>
              <span>hello@dingdangcrochet.vn</span>
            </p>
            <p className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-secondary">verified</span>
              <span>Gói quà kraft &amp; thiệp viết tay miễn phí</span>
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-outline-variant/60">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-semibold text-outline">
          <span>© {new Date().getFullYear()} Ding Dang Crochet. Handmade with love.</span>
          <span>Đan móc thủ công • Giao hàng toàn quốc</span>
        </div>
      </div>
    </footer>
  );
}
