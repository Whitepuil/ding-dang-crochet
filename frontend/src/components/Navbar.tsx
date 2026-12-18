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
    <header className="sticky top-0 z-50 w-full bg-surface/90 backdrop-blur-lg border-b border-outline-variant/65 shadow-craft-sm">
      <div className="max-w-7xl mx-auto px-4 md:px-8 flex justify-between items-center py-3.5">
        <button
          type="button"
          onClick={() => go('/')}
          className="flex items-center gap-3.5 group text-left"
        >
          <img
            src="/logo.jpg"
            alt="Ding Dang Crochet Logo"
            className="w-14 h-14 md:w-16 md:h-16 rounded-full object-cover border-2 border-outline-variant/80 shadow-craft-sm transition-all duration-300 group-hover:border-primary/60 group-hover:shadow-craft-md"
          />
          <div>
            <span className="font-display text-xl md:text-2xl font-bold tracking-tight text-on-surface group-hover:text-primary transition-colors duration-200 block leading-tight">
              Ding Dang Crochet
            </span>
            <span className="text-xs md:text-sm text-on-surface-variant font-semibold tracking-wide">
              Tiệm len thủ công ấm áp
            </span>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-2 lg:gap-3" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const active = isActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => go(item.path)}
                className={`relative px-4 py-2 rounded-full text-[15px] font-bold transition-all duration-200 ${
                  active
                    ? 'text-primary bg-primary-fixed/65 shadow-sm'
                    : 'text-on-surface-variant hover:text-primary hover:bg-surface-container/75'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {user ? (
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => go(user.role === 'admin' ? '/admin' : '/profile')}
                className="inline-flex items-center gap-1.5 text-sm font-bold px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-variant/80 text-on-surface hover:border-primary/60 hover:text-primary hover:shadow-craft-sm transition-all duration-200"
                title={user.role === 'admin' ? 'Trang quản trị' : 'Tài khoản & Đơn hàng'}
              >
                <span className="material-symbols-outlined text-[18px] text-primary">person</span>
                <span className="max-w-[140px] truncate">{user.full_name}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="text-sm font-bold px-4 py-2.5 rounded-full border border-outline-variant/80 text-on-surface-variant hover:text-primary hover:border-primary/60 hover:bg-surface-container-lowest transition-all duration-200"
              >
                Đăng xuất
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => go('/auth')}
              className="hidden sm:inline-flex items-center gap-2 text-sm font-bold px-5 py-2.5 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:border-primary hover:text-primary hover:shadow-craft-sm transition-all duration-200"
            >
              <span className="material-symbols-outlined text-[19px]">person</span>
              <span>Đăng nhập</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Giỏ hàng"
            onClick={() => go('/checkout')}
            className="relative p-2.5 md:p-3 rounded-full bg-surface-container-lowest border border-outline-variant/70 hover:border-primary/60 hover:bg-primary-fixed/40 hover:shadow-craft-sm transition-all duration-200"
          >
            <span className="material-symbols-outlined text-on-surface text-[24px]">
              shopping_bag
            </span>
            {cartCount > 0 && (
              <span className="price-num absolute -top-1 -right-1 bg-primary text-on-primary text-[11px] font-extrabold min-w-[22px] h-[22px] px-1 rounded-full flex items-center justify-center shadow-sm">
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label="Menu"
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2.5 rounded-xl text-on-surface hover:bg-surface-container transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[26px]">
              {mobileOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant/60 px-6 py-5 space-y-2.5 shadow-craft-md">
          {navItems.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => go(item.path)}
              className={`block w-full text-left px-4 py-2.5 rounded-xl text-base font-bold transition-colors ${
                isActive(item.path)
                  ? 'bg-primary-fixed/70 text-primary'
                  : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 mt-2 border-t border-outline-variant/60">
            {user ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => go(user.role === 'admin' ? '/admin' : '/profile')}
                  className="block w-full text-left px-4 py-2.5 rounded-xl text-base font-bold text-on-surface hover:bg-surface-container-low"
                >
                  Tài khoản ({user.full_name})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="block w-full text-left px-4 py-2.5 rounded-xl text-base font-bold text-primary hover:bg-primary-fixed/40"
                >
                  Đăng xuất
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => go('/auth')}
                className="block w-full text-center px-4 py-3 rounded-full bg-primary text-on-primary text-base font-bold"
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
