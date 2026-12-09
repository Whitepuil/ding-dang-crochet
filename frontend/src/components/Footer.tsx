interface FooterProps {
  onNavigate: (path: string) => void;
}

export default function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-surface-container-low border-t border-outline-variant/70 mt-16">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2 space-y-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.jpg"
              alt="Ding Dang Crochet Logo"
              className="w-14 h-14 rounded-full object-cover border border-outline-variant shadow-sm"
            />
            <span className="font-display text-lg font-bold text-on-surface">
              Ding Dang Crochet
            </span>
          </div>
          <p className="text-sm text-on-surface-variant max-w-md leading-relaxed">
            Góc nhỏ dành cho những món đồ len thủ công đan móc tỉ mỉ bằng tay — lưu giữ sự ấm áp trong từng mũi len cho quà tặng và góc sống của bạn.
          </p>
        </div>

        <div className="space-y-2.5">
          <h3 className="font-display text-base font-bold text-on-surface">Khám phá</h3>
          <ul className="space-y-2 text-sm text-on-surface-variant">
            <li>
              <button type="button" onClick={() => onNavigate('/')} className="hover:text-primary">
                Trang chủ
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="hover:text-primary"
              >
                Cửa hàng đồ len
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('/blog')}
                className="hover:text-primary"
              >
                Blog &amp; Chart miễn phí
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('/checkout')}
                className="hover:text-primary"
              >
                Giỏ hàng &amp; Đơn hàng
              </button>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5">
          <h3 className="font-display text-base font-bold text-on-surface">Liên hệ</h3>
          <p className="text-sm text-on-surface-variant">TP. Hồ Chí Minh, Việt Nam</p>
          <p className="text-sm text-on-surface-variant">hello@dingdangcrochet.vn</p>
          <p className="text-xs text-outline pt-2">
            © {new Date().getFullYear()} Ding Dang Crochet. Handmade with love.
          </p>
        </div>
      </div>
    </footer>
  );
}
