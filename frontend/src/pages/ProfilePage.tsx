import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, formatVND } from '../api';
import SearchableSelect from '../components/SearchableSelect';
import VietQRModal from '../components/VietQRModal';
import { VN_34_PROVINCES } from '../data/vnLocations';
import type { Order, OrderPaymentStatus, User } from '../types';

interface ProfilePageProps {
  user: User | null;
  onUserUpdated: (user: User) => void;
  onOrdersChanged: () => Promise<void>;
  onNavigate: (path: string) => void;
}

type ProfileTab = 'info' | 'orders' | 'password';

interface ProvinceOption {
  code: number;
  name: string;
}

interface WardOption {
  code: number;
  name: string;
}

const FALLBACK_PROVINCES: ProvinceOption[] = VN_34_PROVINCES.map((name, idx) => ({
  code: -(idx + 1),
  name,
}));

const statusBadge: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Chờ xác nhận', cls: 'bg-amber-100 text-amber-900' },
  confirmed: { label: 'Đã xác nhận', cls: 'bg-blue-100 text-blue-900' },
  shipped: { label: 'Đang giao hàng', cls: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: 'Đã hủy', cls: 'bg-red-100 text-red-800' },
};

export default function ProfilePage({
  user,
  onUserUpdated,
  onOrdersChanged,
  onNavigate,
}: ProfilePageProps) {
  const [tab, setTab] = useState<ProfileTab>('info');

  // Profile form state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [defaultAddress, setDefaultAddress] = useState(user?.default_address || '');
  const [defaultProvince, setDefaultProvince] = useState(user?.default_province || '');
  const [defaultWard, setDefaultWard] = useState(user?.default_ward || '');
  const [provinceCode, setProvinceCode] = useState('');
  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [wards, setWards] = useState<WardOption[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [qrOrder, setQrOrder] = useState<OrderPaymentStatus | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Feedback
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    setPhone(user.phone || '');
    setDefaultAddress(user.default_address || '');
    setDefaultProvince(user.default_province || '');
    setDefaultWard(user.default_ward || '');
  }, [user]);

  useEffect(() => {
    let active = true;
    fetch('https://provinces.open-api.vn/api/v2/p/')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: ProvinceOption[]) => {
        if (active && Array.isArray(data) && data.length > 0) {
          setProvinces(data);
        } else if (active) {
          setProvinces(FALLBACK_PROVINCES);
        }
      })
      .catch(() => {
        if (active) setProvinces(FALLBACK_PROVINCES);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!defaultProvince || provinces.length === 0) return;
    const match = provinces.find((p) => p.name === defaultProvince);
    if (match) setProvinceCode(String(match.code));
  }, [defaultProvince, provinces]);

  useEffect(() => {
    const codeNum = Number(provinceCode);
    if (!provinceCode || codeNum < 0) {
      setWards([]);
      return;
    }
    let active = true;
    fetch(`https://provinces.open-api.vn/api/v2/p/${codeNum}?depth=2`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: { wards?: WardOption[] }) => {
        if (active && Array.isArray(data.wards)) setWards(data.wards);
      })
      .catch(() => {
        if (active) setWards([]);
      });
    return () => {
      active = false;
    };
  }, [provinceCode]);

  const loadOrders = useCallback(async () => {
    if (!user) return;
    setLoadingOrders(true);
    try {
      const res = await api.listOrders();
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được lịch sử đơn hàng');
    } finally {
      setLoadingOrders(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadOrders();
    }
  }, [user, loadOrders]);

  if (!user) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-3xl font-bold text-on-surface">Tài khoản của tôi</h1>
        <p className="text-on-surface-variant">
          Vui lòng đăng nhập để quản lý hồ sơ, địa chỉ giao hàng và theo dõi đơn hàng của bạn.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/auth')}
          className="px-7 py-3 rounded-full bg-primary text-on-primary font-bold"
        >
          Đăng nhập ngay
        </button>
      </main>
    );
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone && !/^0\d{9}$/.test(cleanPhone)) {
      setError('Số điện thoại phải bắt đầu bằng số 0 và gồm đúng 10 chữ số.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        full_name: fullName.trim(),
        phone: cleanPhone,
        default_address: defaultAddress.trim(),
        default_province: defaultProvince,
        default_ward: defaultWard,
      });
      onUserUpdated(res.user);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu hồ sơ');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (newPassword.length < 8) {
      setError('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onUserUpdated({ ...user, has_password: true });
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn hủy đơn hàng #${order.id} (${order.payment_code}) không? Tồn kho sản phẩm sẽ được hoàn lại tự động.`
      )
    ) {
      return;
    }
    setError(null);
    setSuccess(null);
    setCancellingId(order.id);
    try {
      const res = await api.cancelOrder(order.id);
      setSuccess(res.message);
      await Promise.all([loadOrders(), onOrdersChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hủy đơn hàng');
    } finally {
      setCancellingId(null);
    }
  };

  const openVietQR = (order: Order) => {
    setQrOrder({
      id: order.id,
      status: order.status,
      payment_method: order.payment_method,
      payment_status: order.payment_status,
      payment_code: order.payment_code,
      paid_at: order.paid_at,
      total_vnd: order.total_vnd,
      vietqr_url: order.vietqr_url,
      bank_id: order.bank_id,
      account_no: order.account_no,
      account_name: order.account_name,
    });
  };

  return (
    <main className="max-w-5xl mx-auto px-4 md:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-on-surface">
            Xin chào, {user.full_name}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {user.email} {user.username ? `• @${user.username}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/shop')}
          className="px-5 py-2.5 rounded-full border border-outline-variant text-sm font-bold text-on-surface hover:border-primary hover:text-primary transition-colors"
        >
          Tiếp tục mua sắm
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-outline-variant/60 pb-3">
        {[
          { id: 'info' as const, label: 'Hồ sơ & Địa chỉ', icon: 'badge' },
          { id: 'orders' as const, label: `Đơn hàng của tôi (${orders.length})`, icon: 'receipt_long' },
          { id: 'password' as const, label: 'Đổi mật khẩu', icon: 'lock' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setError(null);
              setSuccess(null);
            }}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-bold transition-colors ${
              tab === item.id
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}
      {success && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
          {success}
        </div>
      )}

      {/* TAB 1: Profile & Default Shipping Address */}
      {tab === 'info' && (
        <form
          onSubmit={handleSaveProfile}
          className="clean-card p-6 md:p-8 space-y-5 max-w-2xl"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-on-surface">
              Thông tin cá nhân &amp; Địa chỉ mặc định
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Địa chỉ lưu ở đây sẽ tự động điền sẵn mỗi khi bạn đặt hàng tại trang Thanh toán.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-on-surface mb-1.5">Họ và tên</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-on-surface mb-1.5">
                Số điện thoại (10 số)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="0912345678"
                className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-on-surface mb-1.5">
                Tỉnh / Thành phố (34 tỉnh sáp nhập)
              </label>
              <SearchableSelect
                value={provinceCode}
                placeholder="Chọn Tỉnh / Thành phố"
                searchPlaceholder="Gõ tên tỉnh, thành phố..."
                options={provinces.map((p) => ({ value: String(p.code), label: p.name }))}
                onChange={(val) => {
                  setProvinceCode(val);
                  const found = provinces.find((p) => String(p.code) === val);
                  setDefaultProvince(found ? found.name : '');
                  setDefaultWard('');
                }}
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-on-surface mb-1.5">
                Phường / Xã / Đặc khu
              </label>
              {wards.length > 0 ? (
                <SearchableSelect
                  value={defaultWard}
                  placeholder="Chọn Phường / Xã"
                  searchPlaceholder="Gõ tên phường, xã..."
                  options={wards.map((w) => ({ value: w.name, label: w.name }))}
                  onChange={(val) => setDefaultWard(val)}
                />
              ) : (
                <input
                  type="text"
                  value={defaultWard}
                  onChange={(e) => setDefaultWard(e.target.value)}
                  placeholder="Nhập Phường / Xã"
                  className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-on-surface mb-1.5">
              Số nhà, tên đường
            </label>
            <input
              type="text"
              value={defaultAddress}
              onChange={(e) => setDefaultAddress(e.target.value)}
              placeholder="Ví dụ: 123 Nguyễn Trãi"
              className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="px-7 py-3 rounded-full bg-primary text-on-primary font-bold hover:opacity-95 disabled:opacity-60 transition-opacity"
          >
            {savingProfile ? 'Đang lưu...' : 'Lưu thông tin'}
          </button>
        </form>
      )}

      {/* TAB 2: Orders History & Self-Cancel */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {loadingOrders ? (
            <p className="text-sm text-on-surface-variant">Đang tải danh sách đơn hàng...</p>
          ) : orders.length === 0 ? (
            <div className="clean-card p-10 text-center space-y-3">
              <p className="text-on-surface-variant font-semibold">Bạn chưa có đơn hàng nào.</p>
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="px-6 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold"
              >
                Khám phá cửa hàng len
              </button>
            </div>
          ) : (
            orders.map((order) => {
              const badge = statusBadge[order.status] || {
                label: order.status,
                cls: 'bg-surface-container text-on-surface',
              };
              const canCancel = order.status === 'pending' && order.payment_status !== 'paid';
              const canPayQR =
                order.payment_method === 'vietqr' &&
                order.payment_status !== 'paid' &&
                order.status !== 'cancelled';

              return (
                <div key={order.id} className="clean-card p-5 md:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/50 pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display font-bold text-lg text-on-surface">
                          Đơn #{order.id}
                        </span>
                        <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                          {order.payment_code}
                        </span>
                        <span className={`text-xs font-bold px-3 py-1 rounded-full ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full ${
                            order.payment_status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {order.payment_method === 'vietqr' ? 'VietQR' : 'COD'} •{' '}
                          {order.payment_status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1">
                        Đặt lúc {new Date(order.created_at).toLocaleString('vi-VN')} • {order.phone}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-display font-bold text-xl text-primary">
                        {formatVND(order.total_vnd)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-sm">
                    {order.items.map((it) => (
                      <div key={it.id} className="flex justify-between gap-2">
                        <span className="text-on-surface">
                          {it.product_name} <strong className="text-on-surface-variant">x{it.quantity}</strong>
                        </span>
                        <span className="font-bold text-on-surface">
                          {formatVND(it.unit_price_vnd * it.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-on-surface-variant pt-1">
                    <strong>Giao đến:</strong> {order.shipping_address}
                  </div>

                  {(canPayQR || canCancel) && (
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      {canPayQR && (
                        <button
                          type="button"
                          onClick={() => openVietQR(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold hover:opacity-95"
                        >
                          <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                          <span>Quét mã VietQR thanh toán</span>
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingId === order.id}
                          onClick={() => handleCancelOrder(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-red-300 text-red-700 text-xs font-bold hover:bg-red-50 disabled:opacity-60"
                        >
                          <span className="material-symbols-outlined text-[16px]">cancel</span>
                          <span>{cancellingId === order.id ? 'Đang hủy...' : 'Hủy đơn hàng'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: Change Password */}
      {tab === 'password' && (
        <form
          onSubmit={handleChangePassword}
          className="clean-card p-6 md:p-8 space-y-4 max-w-lg"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-on-surface">
              {user.has_password ? 'Đổi mật khẩu' : 'Đặt mật khẩu cho tài khoản Google'}
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              {user.has_password
                ? 'Nhập mật khẩu hiện tại và mật khẩu mới (tối thiểu 8 ký tự).'
                : 'Tài khoản của bạn đăng ký qua Google. Đặt thêm mật khẩu để có thể đăng nhập bằng cả mật khẩu lẫn Google.'}
            </p>
          </div>

          {user.has_password && (
            <div>
              <label className="block text-sm font-bold text-on-surface mb-1.5">
                Mật khẩu hiện tại
              </label>
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-on-surface mb-1.5">
              Mật khẩu mới (tối thiểu 8 ký tự)
            </label>
            <input
              type={showPw ? 'text' : 'password'}
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-on-surface mb-1.5">
              Xác nhận mật khẩu mới
            </label>
            <input
              type={showPw ? 'text' : 'password'}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant focus:outline-none focus:border-primary"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface-variant cursor-pointer">
            <input
              type="checkbox"
              checked={showPw}
              onChange={(e) => setShowPw(e.target.checked)}
              className="rounded border-outline-variant"
            />
            <span>Hiển thị mật khẩu</span>
          </label>

          <div>
            <button
              type="submit"
              disabled={savingPassword}
              className="px-7 py-3 rounded-full bg-primary text-on-primary font-bold hover:opacity-95 disabled:opacity-60"
            >
              {savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            </button>
          </div>
        </form>
      )}

      {qrOrder && (
        <VietQRModal
          orderId={qrOrder.id}
          initialData={qrOrder}
          onClose={() => setQrOrder(null)}
          onPaid={() => {
            loadOrders();
          }}
        />
      )}
    </main>
  );
}
