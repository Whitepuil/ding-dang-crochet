import { FormEvent, useEffect, useMemo, useState } from 'react';
import { api, formatVND } from '../api';
import type { AuditLog, BlogPost, Order, Product, User } from '../types';

type AdminTab = 'overview' | 'orders' | 'products' | 'customers' | 'blog' | 'audit';

interface AdminPageProps {
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export default function AdminPage({ onNavigate, onLogout }: AdminPageProps) {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState<AdminTab>('overview');

  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditStatusFilter, setAuditStatusFilter] = useState<string>('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Product Form
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState('Móc khóa');
  const [pDesc, setPDesc] = useState('');
  const [pPrice, setPPrice] = useState('120000');
  const [pStock, setPStock] = useState('10');
  const [pImages, setPImages] = useState<string[]>([]);
  const [uploadingProductImgs, setUploadingProductImgs] = useState(false);

  // Blog Post Form
  const [bTitle, setBTitle] = useState('');
  const [bCategory, setBCategory] = useState('Cơ bản');
  const [bExcerpt, setBExcerpt] = useState('');
  const [bContent, setBContent] = useState('');
  const [bImage, setBImage] = useState('');
  const [bReadMin, setBReadMin] = useState('5');
  const [uploadingBlogImg, setUploadingBlogImg] = useState(false);

  const clearMessages = () => {
    setError(null);
    setNotice(null);
  };

  const loadAll = async () => {
    try {
      const [prodRes, ordRes, userRes, postRes, auditRes] = await Promise.all([
        api.listProducts(),
        api.listOrders(),
        api.listUsers(),
        api.listPosts(),
        api.listAuditLogs({ limit: 150 }),
      ]);
      setProducts(prodRes.products);
      setOrders(ordRes.orders);
      setUsers(userRes.users);
      setPosts(postRes.posts);
      setAuditLogs(auditRes.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu quản trị');
    }
  };

  useEffect(() => {
    api
      .me()
      .then((res) => {
        if (res.user.role !== 'admin') {
          onNavigate('/');
          return;
        }
        setUser(res.user);
        loadAll();
      })
      .catch(() => {
        setUser(null);
        onNavigate('/auth');
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const kpis = useMemo(() => {
    const revenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + o.total_vnd, 0);
    const pendingOrders = orders.filter((o) => o.status === 'pending').length;
    const lowStock = products.filter((p) => p.stock <= 5).length;
    return {
      revenue,
      pendingOrders,
      lowStock,
      orderCount: orders.length,
      productCount: products.length,
      customerCount: users.filter((u) => u.role === 'customer').length,
      postCount: posts.length,
    };
  }, [orders, products, users, posts]);

  const handleLogout = () => {
    setUser(null);
    setProducts([]);
    setOrders([]);
    setUsers([]);
    setPosts([]);
    onLogout();
    onNavigate('/auth');
  };

  const resetProductForm = () => {
    setEditingId(null);
    setPName('');
    setPCategory('Móc khóa');
    setPDesc('');
    setPPrice('120000');
    setPStock('10');
    setPImages([]);
  };

  const startEditProduct = (p: Product) => {
    clearMessages();
    setEditingId(p.id);
    setPName(p.name);
    setPCategory(p.category);
    setPDesc(p.description);
    setPPrice(String(p.price_vnd));
    setPStock(String(p.stock));
    const list = p.images && p.images.length > 0 ? p.images : p.image_url ? [p.image_url] : [];
    setPImages(list);
  };

  const handleUploadProductFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    clearMessages();
    setUploadingProductImgs(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        const res = await api.uploadImage(file);
        uploaded.push(res.url);
      }
      setPImages((prev) => [...prev, ...uploaded]);
      setNotice(`Đã tải lên ${uploaded.length} ảnh sản phẩm.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tải ảnh thất bại');
    } finally {
      setUploadingProductImgs(false);
    }
  };

  const handleUploadBlogFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    clearMessages();
    setUploadingBlogImg(true);
    try {
      const res = await api.uploadImage(files[0]);
      setBImage(res.url);
      setNotice('Đã tải lên ảnh bìa bài viết.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tải ảnh bìa thất bại');
    } finally {
      setUploadingBlogImg(false);
    }
  };

  const handleProductSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearMessages();
    if (pImages.length === 0) {
      setError('Vui lòng tải lên ít nhất 1 ảnh cho sản phẩm.');
      return;
    }
    const payload = {
      name: pName,
      category: pCategory,
      description: pDesc,
      price_vnd: Number(pPrice),
      stock: Number(pStock),
      image_url: pImages[0],
      images: pImages,
    };
    try {
      if (editingId) {
        await api.updateProduct(editingId, payload);
        setNotice(`Đã cập nhật sản phẩm #${editingId}.`);
      } else {
        await api.createProduct(payload);
        setNotice('Đã thêm sản phẩm mới.');
      }
      resetProductForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lưu sản phẩm thất bại');
    }
  };

  const handleDeleteProduct = async (id: number) => {
    clearMessages();
    try {
      await api.deleteProduct(id);
      setNotice(`Đã xóa sản phẩm #${id}.`);
      if (editingId === id) resetProductForm();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa sản phẩm');
    }
  };

  const handleOrderStatus = async (orderId: number, status: string) => {
    clearMessages();
    try {
      await api.updateOrderStatus(orderId, status);
      setNotice(`Đã cập nhật đơn #${orderId} → ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cập nhật trạng thái thất bại');
    }
  };

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    clearMessages();
    try {
      await api.createPost({
        title: bTitle,
        category: bCategory,
        excerpt: bExcerpt,
        content: bContent,
        image_url: bImage,
        read_minutes: Number(bReadMin) || 5,
      });
      setBTitle('');
      setBExcerpt('');
      setBContent('');
      setBImage('');
      setNotice('Đã đăng bài viết Blog mới.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng bài viết');
    }
  };

  const handleDeletePost = async (id: number) => {
    clearMessages();
    try {
      await api.deletePost(id);
      setNotice(`Đã xóa bài viết #${id}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa bài viết');
    }
  };

  if (checkingAuth || !user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-surface paper-grain flex items-center justify-center text-on-surface-variant">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  }

  const sidebarItems: { id: AdminTab; icon: string; label: string; badge?: number }[] = [
    { id: 'overview', icon: 'dashboard', label: 'Tổng quan' },
    { id: 'orders', icon: 'receipt_long', label: 'Đơn hàng', badge: kpis.pendingOrders },
    { id: 'products', icon: 'inventory_2', label: 'Sản phẩm' },
    { id: 'customers', icon: 'group', label: 'Khách hàng' },
    { id: 'blog', icon: 'edit_note', label: 'Bài viết Blog' },
    {
      id: 'audit',
      icon: 'shield',
      label: 'Nhật ký bảo mật',
      badge: auditLogs.filter((l) => l.status === 'blocked').length,
    },
  ];

  return (
    <div className="min-h-screen bg-surface paper-grain flex flex-col md:flex-row">
      {/* Left Admin Sidebar (matching admin.html mockup) */}
      <aside className="w-full md:w-64 shrink-0 bg-surface-container-low border-b md:border-b-0 md:border-r border-outline-variant/70 flex flex-col justify-between p-5 gap-6">
        <div className="space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b border-outline-variant/70">
            <img
              src="/logo.jpg"
              alt="Ding Dang Crochet Logo"
              className="w-14 h-14 rounded-full object-cover border border-outline-variant shadow-sm"
            />
            <div>
              <span className="font-display text-lg font-bold text-on-surface block leading-tight">
                Ding Dang
              </span>
              <span className="text-xs font-bold text-primary">Quản trị viên</span>
            </div>
          </div>

          <nav className="flex md:flex-col gap-1.5 overflow-x-auto" aria-label="Menu quản trị">
            {sidebarItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  clearMessages();
                  setTab(item.id);
                }}
                className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:bg-surface-container hover:text-primary'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-outline-variant/70">
          <div className="text-xs text-on-surface-variant truncate">{user.email}</div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-bold hover:text-primary"
          >
            <span className="material-symbols-outlined text-[16px]">storefront</span>
            <span>Xem trang khách</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-error-container text-on-error-container text-xs font-bold"
          >
            <span className="material-symbols-outlined text-[16px]">logout</span>
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Content */}
      <main className="flex-1 p-5 md:p-8 space-y-6 overflow-x-hidden">
        {error && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-sm font-semibold">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-4 rounded-xl bg-secondary-container text-on-secondary-fixed text-sm font-semibold">
            {notice}
          </div>
        )}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-3xl font-bold text-on-surface">Tổng quan cửa hàng</h1>
              <p className="text-sm text-on-surface-variant">
                Số liệu trực tiếp từ PostgreSQL trên Docker / AWS EC2.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-surface-container-lowest clean-card clean-card-hover rounded-2xl p-5">
                <span className="text-xs font-bold text-on-surface-variant">Doanh thu (trừ hủy)</span>
                <p className="price-num font-display text-2xl font-bold text-primary mt-1.5">
                  {formatVND(kpis.revenue)}
                </p>
              </div>
              <div className="bg-surface-container-lowest clean-card clean-card-hover rounded-2xl p-5">
                <span className="text-xs font-bold text-on-surface-variant">Đơn hàng</span>
                <p className="price-num font-display text-2xl font-bold text-on-surface mt-1.5">
                  {kpis.orderCount}{' '}
                  <span className="text-xs font-sans text-primary">
                    ({kpis.pendingOrders} chờ duyệt)
                  </span>
                </p>
              </div>
              <div className="bg-surface-container-lowest clean-card clean-card-hover rounded-2xl p-5">
                <span className="text-xs font-bold text-on-surface-variant">Sản phẩm</span>
                <p className="price-num font-display text-2xl font-bold text-on-surface mt-1.5">
                  {kpis.productCount}{' '}
                  <span className="text-xs font-sans text-secondary">
                    ({kpis.lowStock} sắp hết)
                  </span>
                </p>
              </div>
              <div className="bg-surface-container-lowest clean-card clean-card-hover rounded-2xl p-5">
                <span className="text-xs font-bold text-on-surface-variant">
                  Khách hàng / Bài viết
                </span>
                <p className="price-num font-display text-2xl font-bold text-on-surface mt-1.5">
                  {kpis.customerCount} / {kpis.postCount}
                </p>
              </div>
            </div>
          </div>
        )}

        {tab === 'orders' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold">Quản lý Đơn hàng ({orders.length})</h1>
            {orders.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Chưa có đơn hàng nào.</p>
            ) : (
              <div className="space-y-4">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="bg-surface-container-lowest clean-card rounded-2xl p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="font-display text-lg">
                          Đơn #{o.id} — {o.customer_email}
                        </strong>
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-xs font-mono font-bold text-on-surface-variant">
                          {o.payment_code}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            o.payment_status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {o.payment_method === 'vietqr' ? 'VietQR' : 'COD'} •{' '}
                          {o.payment_status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {o.payment_status !== 'paid' && o.status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              clearMessages();
                              try {
                                const nextStatus = o.status === 'pending' ? 'confirmed' : o.status;
                                await api.updateOrderStatus(o.id, nextStatus, 'paid');
                                setNotice(`Đã xác nhận thanh toán cho đơn #${o.id}`);
                                await loadAll();
                              } catch (err) {
                                setError(
                                  err instanceof Error ? err.message : 'Không thể xác nhận thanh toán'
                                );
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold hover:bg-emerald-200 transition-colors"
                          >
                            Xác nhận đã nhận tiền
                          </button>
                        )}
                        <select
                          value={o.status}
                          onChange={(e) => handleOrderStatus(o.id, e.target.value)}
                          className="px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant text-xs font-bold"
                        >
                        <option value="pending">pending (Chờ xác nhận)</option>
                        <option value="confirmed">confirmed (Đã xác nhận)</option>
                        <option value="shipped">shipped (Đang giao)</option>
                        <option value="cancelled">cancelled (Đã hủy)</option>
                        </select>
                      </div>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      SĐT: {o.phone} • Địa chỉ: {o.shipping_address}
                    </p>
                    <ul className="text-sm space-y-1">
                      {o.items.map((it) => (
                        <li key={it.id}>
                          • {it.product_name} × {it.quantity} ({formatVND(it.unit_price_vnd)})
                        </li>
                      ))}
                    </ul>
                    <p className="font-bold text-primary">Tổng: {formatVND(o.total_vnd)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'products' && (
          <div className="space-y-6">
            <h1 className="font-display text-2xl font-bold">Quản lý Sản phẩm</h1>
            <form
              onSubmit={handleProductSubmit}
              className="bg-surface-container-lowest clean-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5"
            >
              <input
                required
                placeholder="Tên sản phẩm"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <input
                required
                placeholder="Danh mục (Móc khóa, Túi xách, Hoa len...)"
                value={pCategory}
                onChange={(e) => setPCategory(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <input
                type="number"
                required
                placeholder="Giá (VNĐ)"
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <input
                type="number"
                required
                placeholder="Số lượng tồn kho"
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <div className="md:col-span-2 space-y-2.5">
                <label className="block text-xs font-bold text-on-surface-variant">
                  Hình ảnh sản phẩm <span className="text-error">(tối thiểu 1 ảnh, có thể chọn nhiều góc nhìn)</span>
                </label>
                <label className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-xl border-2 border-dashed border-outline-variant bg-surface hover:border-primary cursor-pointer transition-colors">
                  <span className="material-symbols-outlined text-primary text-[26px]">
                    add_photo_alternate
                  </span>
                  <span className="text-xs font-bold text-on-surface">
                    {uploadingProductImgs
                      ? 'Đang tải ảnh lên...'
                      : 'Bấm để chọn ảnh từ máy (JPG, PNG, WEBP — tối đa 5MB/ảnh)'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    disabled={uploadingProductImgs}
                    onChange={(e) => {
                      handleUploadProductFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>

                {pImages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {pImages.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="relative group rounded-xl overflow-hidden border border-outline-variant bg-surface-container-low"
                      >
                        <img
                          src={imgUrl}
                          alt={`Ảnh ${idx + 1}`}
                          className="w-full h-24 object-cover"
                        />
                        {idx === 0 ? (
                          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                            Ảnh chính
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setPImages((prev) => [imgUrl, ...prev.filter((_, i) => i !== idx)])
                            }
                            className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-surface/90 text-on-surface text-[10px] font-bold hover:bg-primary hover:text-on-primary"
                          >
                            Đặt chính
                          </button>
                        )}
                        <button
                          type="button"
                          title="Xóa ảnh này"
                          onClick={() => setPImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-error text-on-error flex items-center justify-center text-xs font-bold"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <textarea
                placeholder="Mô tả chi tiết sản phẩm"
                rows={2}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                className="md:col-span-2 px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <div className="md:col-span-2 flex gap-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold"
                >
                  {editingId ? `Lưu sản phẩm #${editingId}` : 'Thêm sản phẩm'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="px-5 py-2.5 rounded-full border border-outline-variant text-sm font-bold"
                  >
                    Hủy sửa
                  </button>
                )}
              </div>
            </form>

            <div className="bg-surface-container-lowest clean-card rounded-2xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-surface-container-low text-xs uppercase text-on-surface-variant">
                  <tr>
                    <th className="p-3.5">ID</th>
                    <th className="p-3.5">Sản phẩm</th>
                    <th className="p-3.5">Danh mục</th>
                    <th className="p-3.5">Giá</th>
                    <th className="p-3.5">Tồn</th>
                    <th className="p-3.5">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3.5 font-bold">#{p.id}</td>
                      <td className="p-3.5 font-semibold">{p.name}</td>
                      <td className="p-3.5">{p.category}</td>
                      <td className="p-3.5 font-bold text-primary">{formatVND(p.price_vnd)}</td>
                      <td className="p-3.5">{p.stock}</td>
                      <td className="p-3.5">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => startEditProduct(p)}
                            className="px-3 py-1 rounded-full bg-surface-container text-xs font-bold"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p.id)}
                            className="px-3 py-1 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'customers' && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold">
              Danh sách Tài khoản ({users.length})
            </h1>
            <div className="bg-surface-container-lowest clean-card rounded-2xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-surface-container-low text-xs uppercase text-on-surface-variant">
                  <tr>
                    <th className="p-3.5">ID</th>
                    <th className="p-3.5">Họ và tên</th>
                    <th className="p-3.5">Email</th>
                    <th className="p-3.5">Quyền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3.5 font-bold">#{u.id}</td>
                      <td className="p-3.5 font-semibold">{u.full_name}</td>
                      <td className="p-3.5">{u.email}</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            u.role === 'admin'
                              ? 'bg-primary text-on-primary'
                              : 'bg-secondary-container text-on-secondary-fixed-variant'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'blog' && (
          <div className="space-y-6">
            <h1 className="font-display text-2xl font-bold">Quản lý Bài viết Blog</h1>
            <form
              onSubmit={handleCreatePost}
              className="bg-surface-container-lowest clean-card rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5"
            >
              <input
                required
                placeholder="Tiêu đề bài viết"
                value={bTitle}
                onChange={(e) => setBTitle(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <input
                required
                placeholder="Chủ đề (Cơ bản, Chọn len, Chart miễn phí...)"
                value={bCategory}
                onChange={(e) => setBCategory(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <div className="space-y-2">
                <label className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-outline-variant bg-surface hover:border-primary cursor-pointer text-xs font-bold text-on-surface">
                  <span className="material-symbols-outlined text-primary text-[20px]">
                    upload
                  </span>
                  <span>
                    {uploadingBlogImg
                      ? 'Đang tải ảnh bìa...'
                      : bImage
                        ? 'Đổi ảnh bìa từ máy'
                        : 'Tải ảnh bìa từ máy'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    disabled={uploadingBlogImg}
                    onChange={(e) => {
                      handleUploadBlogFile(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {bImage && (
                  <div className="relative inline-block">
                    <img
                      src={bImage}
                      alt="Ảnh bìa Blog"
                      className="h-20 w-32 object-cover rounded-xl border border-outline-variant"
                    />
                    <button
                      type="button"
                      onClick={() => setBImage('')}
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-error text-on-error text-xs font-bold"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
              <input
                type="number"
                min={1}
                max={60}
                placeholder="Số phút đọc"
                value={bReadMin}
                onChange={(e) => setBReadMin(e.target.value)}
                className="px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <input
                required
                placeholder="Tóm tắt ngắn (Excerpt)"
                value={bExcerpt}
                onChange={(e) => setBExcerpt(e.target.value)}
                className="md:col-span-2 px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <textarea
                required
                rows={4}
                placeholder="Nội dung chi tiết hướng dẫn đan móc..."
                value={bContent}
                onChange={(e) => setBContent(e.target.value)}
                className="md:col-span-2 px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm"
              />
              <div className="md:col-span-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold"
                >
                  Đăng bài viết
                </button>
              </div>
            </form>

            <div className="space-y-3">
              {posts.map((bp) => (
                <div
                  key={bp.id}
                  className="bg-surface-container-lowest clean-card rounded-2xl p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <span className="text-xs font-bold text-secondary">
                      {bp.category} • {bp.read_minutes} phút đọc
                    </span>
                    <h3 className="font-display font-bold text-on-surface">{bp.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeletePost(bp.id)}
                    className="px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold shrink-0"
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-bold">
                  Nhật ký Bảo mật &amp; Hệ thống ({auditLogs.length})
                </h1>
                <p className="text-xs text-on-surface-variant">
                  Ghi nhận tự động các sự kiện đăng nhập, chặn brute-force, SePay Webhook và thao tác đơn hàng.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { value: '', label: 'Tất cả' },
                  { value: 'success', label: 'Thành công' },
                  { value: 'warning', label: 'Cảnh báo' },
                  { value: 'blocked', label: 'Đã chặn' },
                ].map((f) => (
                  <button
                    key={f.value || 'all'}
                    type="button"
                    onClick={() => setAuditStatusFilter(f.value)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                      auditStatusFilter === f.value
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={loadAll}
                  className="px-3.5 py-1.5 rounded-full border border-outline-variant text-xs font-bold hover:border-primary hover:text-primary"
                >
                  Làm mới
                </button>
              </div>
            </div>

            <div className="bg-surface-container-lowest clean-card rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-low border-b border-outline-variant/60 text-on-surface-variant">
                  <tr>
                    <th className="py-3 px-4 font-bold">Thời gian</th>
                    <th className="py-3 px-4 font-bold">Trạng thái</th>
                    <th className="py-3 px-4 font-bold">Sự kiện</th>
                    <th className="py-3 px-4 font-bold">Tài khoản / Nguồn</th>
                    <th className="py-3 px-4 font-bold">IP</th>
                    <th className="py-3 px-4 font-bold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/40">
                  {auditLogs
                    .filter((l) => !auditStatusFilter || l.status === auditStatusFilter)
                    .map((log) => (
                      <tr key={log.id} className="hover:bg-surface-container-low/50">
                        <td className="py-2.5 px-4 whitespace-nowrap text-on-surface-variant">
                          {new Date(log.created_at).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold ${
                              log.status === 'blocked'
                                ? 'bg-red-100 text-red-800'
                                : log.status === 'warning'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono font-bold text-on-surface">
                          {log.action}
                        </td>
                        <td className="py-2.5 px-4 text-on-surface">
                          {log.actor_email || '—'}{' '}
                          <span className="text-on-surface-variant">({log.actor_role})</span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-on-surface-variant">
                          {log.ip_address || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-on-surface">{log.details}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {auditLogs.filter((l) => !auditStatusFilter || l.status === auditStatusFilter)
                .length === 0 && (
                <p className="p-6 text-center text-sm text-on-surface-variant">
                  Chưa có bản ghi nhật ký nào khớp bộ lọc.
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
