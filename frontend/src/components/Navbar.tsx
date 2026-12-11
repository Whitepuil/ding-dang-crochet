import { useState } from 'react';
import type { User } from '../types';

interface NavbarProps {
  currentPath: string;
  cartCount: number;
  user: User | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const navItems = [
  { label: 'Trang chủ', path: '/' },
  { label: 'Cửa hàng', path: '/shop' },
  { label: 'Blog & Hướng dẫn', path: '/blog' },
  { label: 'Giỏ hàng', path: '/checkout' },
];

export default function Navbar({
  currentPath,
  cartCount,
  user,
  onNavigate,
  onLogout,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (path: string) => {
    if (path === '/') return currentPath === '/';
    return currentPath.startsWith(path);
  };

  const go = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-surface/95 backdrop-blur-md border-b border-outline-variant/60 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 md:px-8 flex justify-between items-center py-4">
        <button
          type="button"
          onClick={() => go('/')}
          className="flex items-center gap-3.5 group text-left"
        >
          <img
            src="/logo.jpg"
            alt="Ding Dang Crochet Logo"
            className="w-16 h-16 rounded-full object-cover border border-outline-variant shadow-sm transition-transform duration-200 group-hover:scale-105"
          />
          <div>
            <span className="font-display text-2xl font-bold tracking-tight text-on-surface block leading-tight">
              Ding Dang Crochet
            </span>
            <span className="text-sm text-on-surface-variant font-semibold">
              Tiệm len thủ công ấm áp
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-8" aria-label="Điều hướng chính">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => go(item.path)}
              className={`text-base font-bold pb-1 transition-colors ${
                isActive(item.path)
                  ? 'text-primary border-b-2 border-primary'
                  : 'text-on-surface-variant hover:text-primary'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <div className="hidden sm:flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => go(user.role === 'admin' ? '/admin' : '/profile')}
                className="inline-flex items-center gap-1.5 text-sm font-bold px-4 py-2 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-high transition-colors"
                title={user.role === 'admin' ? 'Trang quản trị' : 'Tài khoản & Đơn hàng'}
              >
                <span className="material-symbols-outlined text-[18px] text-primary">person</span>
                <span>{user.full_name}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="text-sm font-bold px-4 py-2 rounded-full border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary transition-colors"
              >
                Đăng xuất
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => go('/auth')}
              className="hidden sm:inline-flex items-center gap-2 text-base font-bold px-5 py-2.5 rounded-full border border-outline-variant text-on-surface hover:border-primary hover:text-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">person</span>
              <span>Đăng nhập</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Giỏ hàng"
            onClick={() => go('/checkout')}
            className="relative p-3 rounded-full bg-surface-container-low hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-on-surface text-[26px]">
              shopping_bag
            </span>
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-primary text-on-primary text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2.5 rounded-lg text-on-surface hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-[26px]">
              {mobileOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-surface-container-low border-t border-outline-variant/60 px-6 py-4 space-y-3.5">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => go(item.path)}
              className={`block w-full text-left text-base font-bold ${
                isActive(item.path) ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2.5 border-t border-outline-variant/60">
            {user ? (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => go(user.role === 'admin' ? '/admin' : '/profile')}
                  className="block text-base font-bold text-on-surface"
                >
                  Tài khoản ({user.full_name})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="block text-base font-bold text-primary"
                >
                  Đăng xuất
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => go('/auth')}
                className="text-base font-bold text-primary"
              >
                Đăng nhập / Đăng ký
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
