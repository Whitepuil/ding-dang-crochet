import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api';
import Footer from './components/Footer';
import Navbar from './components/Navbar';
import AdminPage from './pages/AdminPage';
import AuthPage from './pages/AuthPage';
import BlogPage from './pages/BlogPage';
import CheckoutPage from './pages/CheckoutPage';
import HomePage from './pages/HomePage';
import ProductDetailPage from './pages/ProductDetailPage';
import ProfilePage from './pages/ProfilePage';
import ShopPage from './pages/ShopPage';
import VerifyGooglePage from './pages/VerifyGooglePage';
import type { BlogPost, CartItem, Product, User } from './types';

const LOGIN_REDIRECT_MS = 3000;
const CART_STORAGE_KEY = 'ddc_cart_v1';

function loadStoredCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        Boolean(item.product) &&
        typeof item.product.id === 'number' &&
        typeof item.quantity === 'number' &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname);
  const [products, setProducts] = useState<Product[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [cart, setCart] = useState<CartItem[]>(() => loadStoredCart());
  const [user, setUser] = useState<User | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      if (cart.length === 0) {
        window.localStorage.removeItem(CART_STORAGE_KEY);
      } else {
        window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
      }
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [cart]);

  // Sync persisted cart items against latest server product prices & stock
  useEffect(() => {
    if (products.length === 0) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const synced: CartItem[] = [];
      for (const item of prev) {
        const latest = byId.get(item.product.id);
        if (!latest || latest.stock <= 0) {
          changed = true;
          continue;
        }
        const clampedQty = Math.min(item.quantity, latest.stock);
        if (
          clampedQty !== item.quantity ||
          latest.price_vnd !== item.product.price_vnd ||
          latest.stock !== item.product.stock ||
          latest.name !== item.product.name ||
          latest.image_url !== item.product.image_url
        ) {
          changed = true;
        }
        synced.push({ product: latest, quantity: clampedQty });
      }
      return changed ? synced : prev;
    });
  }, [products]);

  const navigate = (to: string) => {
    const nextPath = to.split('?')[0];
    if (to !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', to);
      setPath(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (redirectTimerRef.current) window.clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const refreshStoreData = async () => {
    try {
      const [prodRes, postRes] = await Promise.all([api.listProducts(), api.listPosts()]);
      setProducts(prodRes.products);
      setPosts(postRes.posts);
    } catch {
      // ignore initial offline error
    }
  };

  useEffect(() => {
    refreshStoreData();
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null));
  }, []);

  const showToast = (msg: string, duration = 2800) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), duration);
  };

  const addToCart = (product: Product, qty = 1): boolean => {
    if (!user) {
      showToast('Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng!', LOGIN_REDIRECT_MS);
      if (redirectTimerRef.current) window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = window.setTimeout(() => {
        redirectTimerRef.current = null;
        navigate('/auth?mode=register');
      }, LOGIN_REDIRECT_MS);
      return false;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: Math.min(item.quantity + qty, product.stock) }
            : item
        );
      }
      return [...prev, { product, quantity: Math.min(qty, product.stock) }];
    });
    showToast(`Đã thêm "${product.name}" vào giỏ hàng`);
    return true;
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: Math.min(Math.max(0, item.quantity + delta), item.product.stock) }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setUser(null);
    setCart([]);
    showToast('Đã đăng xuất');
    navigate('/');
  };

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  // Isolated Admin Portal (no storefront header/footer)
  if (path.startsWith('/admin')) {
    return (
      <AdminPage
        onNavigate={navigate}
        onLogout={async () => {
          try {
            await api.logout();
          } catch {
            // ignore
          }
          setUser(null);
          setCart([]);
        }}
      />
    );
  }

  // Google Email Verification callback page
  if (path.startsWith('/verify-google')) {
    return (
      <VerifyGooglePage
        onVerified={(u) => {
          setUser(u);
          showToast(`Chào mừng ${u.full_name}!`);
        }}
        onNavigate={navigate}
      />
    );
  }

  // Standalone Auth Page (no header/footer)
  if (path.startsWith('/auth')) {
    return (
      <AuthPage
        onAuthSuccess={(u) => {
          setUser(u);
          showToast(`Chào mừng ${u.full_name}!`);
        }}
        onNavigate={navigate}
      />
    );
  }

  const productMatch = path.match(/^\/product\/(\d+)/);
  const productId = productMatch ? Number(productMatch[1]) : null;

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar
        currentPath={path}
        cartCount={cartCount}
        user={user}
        onNavigate={navigate}
        onLogout={handleLogout}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-5 py-3 rounded-full bg-inverse-surface text-inverse-on-surface text-sm font-bold shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex-1">
        {productId ? (
          <ProductDetailPage
            productId={productId}
            allProducts={products}
            onNavigate={navigate}
            onAddToCart={addToCart}
          />
        ) : path.startsWith('/shop') ? (
          <ShopPage products={products} onNavigate={navigate} onAddToCart={addToCart} />
        ) : path.startsWith('/checkout') ? (
          <CheckoutPage
            cart={cart}
            user={user}
            onUpdateQty={updateCartQty}
            onClearCart={() => setCart([])}
            onOrderCreated={refreshStoreData}
            onNavigate={navigate}
          />
        ) : path.startsWith('/profile') ? (
          <ProfilePage
            user={user}
            onUserUpdated={(updated) => {
              setUser(updated);
              showToast('Đã cập nhật thông tin tài khoản');
            }}
            onOrdersChanged={refreshStoreData}
            onNavigate={navigate}
          />
        ) : path.startsWith('/blog') ? (
          <BlogPage posts={posts} />
        ) : (
          <HomePage
            products={products}
            posts={posts}
            onNavigate={navigate}
            onAddToCart={addToCart}
          />
        )}
      </div>

      <Footer onNavigate={navigate} />
    </div>
  );
}
