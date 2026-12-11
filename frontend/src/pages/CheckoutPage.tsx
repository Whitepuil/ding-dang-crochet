import { FormEvent, useEffect, useState } from 'react';
import { api, formatVND } from '../api';
import SearchableSelect from '../components/SearchableSelect';
import VietQRModal from '../components/VietQRModal';
import { VN_34_PROVINCES } from '../data/vnLocations';
import type { CartItem, Order, OrderPaymentStatus, User } from '../types';

interface CheckoutPageProps {
  cart: CartItem[];
  user: User | null;
  onUpdateQty: (productId: number, delta: number) => void;
  onClearCart: () => void;
  onOrderCreated: () => Promise<void>;
  onNavigate: (path: string) => void;
}

interface ProvinceOption {
  code: number;
  name: string;
}

interface WardOption {
  code: number;
  name: string;
}

type CheckoutField = 'recipientName' | 'phone' | 'streetAddress' | 'province' | 'ward';

const statusLabel: Record<string, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipped: 'Đang giao hàng',
  cancelled: 'Đã hủy',
};

const FALLBACK_PROVINCES: ProvinceOption[] = VN_34_PROVINCES.map((name, idx) => ({
  code: -(idx + 1),
  name,
}));

export default function CheckoutPage({
  cart,
  user,
  onUpdateQty,
  onClearCart,
  onOrderCreated,
  onNavigate,
}: CheckoutPageProps) {
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [provinceCode, setProvinceCode] = useState('');
  const [provinceName, setProvinceName] = useState('');
  const [wardName, setWardName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'vietqr'>('cod');
  const [activeQR, setActiveQR] = useState<OrderPaymentStatus | null>(null);

  const [provinces, setProvinces] = useState<ProvinceOption[]>([]);
  const [wards, setWards] = useState<WardOption[]>([]);
  const [loadingProvinces, setLoadingProvinces] = useState(true);
  const [loadingWards, setLoadingWards] = useState(false);

  const [touched, setTouched] = useState<Partial<Record<CheckoutField, boolean>>>({});
  const [orders, setOrders] = useState<Order[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const total = cart.reduce((sum, item) => sum + item.product.price_vnd * item.quantity, 0);

  const markTouched = (field: CheckoutField) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  // Load all 34 merged Vietnam provinces from open-api v2 (with local fallback)
  useEffect(() => {
    let active = true;
    setLoadingProvinces(true);
    fetch('https://provinces.open-api.vn/api/v2/p/')
      .then((res) => {
        if (!res.ok) throw new Error('API unavailable');
        return res.json();
      })
      .then((data: ProvinceOption[]) => {
        if (active && Array.isArray(data) && data.length > 0) {
          setProvinces(data);
        } else if (active) {
          setProvinces(FALLBACK_PROVINCES);
        }
      })
      .catch(() => {
        if (active) setProvinces(FALLBACK_PROVINCES);
      })
      .finally(() => {
        if (active) setLoadingProvinces(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load wards/communes (2-tier model) whenever selected province changes
  useEffect(() => {
    if (!provinceCode) {
      setWards([]);
      return;
    }
    const codeNum = Number(provinceCode);
    if (codeNum < 0) {
      setWards([]);
      return;
    }

    let active = true;
    setLoadingWards(true);
    fetch(`https://provinces.open-api.vn/api/v2/p/${codeNum}?depth=2`)
      .then((res) => {
        if (!res.ok) throw new Error('Ward API unavailable');
        return res.json();
      })
      .then((data: { wards?: WardOption[] }) => {
        if (active) setWards(Array.isArray(data.wards) ? data.wards : []);
      })
      .catch(() => {
        if (active) setWards([]);
      })
      .finally(() => {
        if (active) setLoadingWards(false);
      });

    return () => {
      active = false;
    };
  }, [provinceCode]);

  useEffect(() => {
    if (user) {
      setRecipientName((prev) => prev || user.full_name || '');
      if (user.phone) {
        setPhone((prev) => prev || user.phone!.replace(/\D/g, '').slice(0, 10));
      }
      setEmail((prev) => prev || user.email || '');
      if (user.default_address) {
        setStreetAddress((prev) => prev || user.default_address || '');
      }
      if (user.default_province) {
        setProvinceName((prev) => prev || user.default_province || '');
      }
      if (user.default_ward) {
        setWardName((prev) => prev || user.default_ward || '');
      }
    }
  }, [user]);

  useEffect(() => {
    if (!provinceName || provinceCode || provinces.length === 0) return;
    const found = provinces.find((p) => p.name === provinceName);
    if (found) setProvinceCode(String(found.code));
  }, [provinceName, provinceCode, provinces]);

  const loadMyOrders = async () => {
    if (!user) return;
    try {
      const res = await api.listOrders();
      setOrders(res.orders);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMyOrders();
  }, [user]);

  // Phone smart validation:
  // - Non-zero first digit -> immediate red error
  // - Starts with 0 and < 10 digits -> live countdown of remaining digits (red on blur)
  // - Empty + touched -> red error
  // - Starts with 0 and === 10 digits -> valid
  const phoneStartsWrong = phone.length > 0 && !phone.startsWith('0');
  const phoneRemaining = phone.startsWith('0') ? Math.max(0, 10 - phone.length) : 0;
  const phoneValid = /^0[0-9]{9}$/.test(phone);

  const getPhoneError = (): string | null => {
    if (phoneStartsWrong) {
      return 'Số điện thoại phải bắt đầu bằng số 0, vui lòng nhập lại';
    }
    if (touched.phone && !phone) {
      return 'Vui lòng nhập số điện thoại';
    }
    if (touched.phone && phone.startsWith('0') && phone.length < 10) {
      return `Chưa đủ 10 số — còn thiếu ${phoneRemaining} chữ số nữa`;
    }
    return null;
  };

  const fieldErrors: Record<CheckoutField, string | null> = {
    recipientName: !recipientName.trim()
      ? 'Vui lòng nhập họ và tên người nhận'
      : recipientName.trim().length < 2
        ? 'Họ và tên cần tối thiểu 2 ký tự'
        : null,
    phone: getPhoneError(),
    streetAddress: !streetAddress.trim()
      ? 'Vui lòng nhập địa chỉ cụ thể'
      : streetAddress.trim().length < 4
        ? 'Địa chỉ cụ thể quá ngắn'
        : null,
    province: !provinceName ? 'Vui lòng chọn Tỉnh / Thành phố' : null,
    ward: wards.length > 0 && !wardName ? 'Vui lòng chọn Phường / Xã / Đặc khu' : null,
  };

  const showError = (field: CheckoutField): string | null => {
    if (field === 'phone') return fieldErrors.phone;
    return touched[field] ? fieldErrors[field] : null;
  };

  const inputClass = (field: CheckoutField, extra = '') => {
    const hasErr = Boolean(showError(field));
    return `w-full px-4 py-2.5 rounded-xl text-sm transition-all focus:outline-none ${
      hasErr
        ? 'bg-error-container/25 border-2 border-error ring-2 ring-error/15 text-on-surface'
        : 'bg-surface border border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15'
    } ${extra}`;
  };

  const handlePhoneChange = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 10);
    setPhone(digitsOnly);
  };

  const handleProvinceSelect = (codeStr: string) => {
    setProvinceCode(codeStr);
    const found = provinces.find((p) => String(p.code) === codeStr);
    setProvinceName(found ? found.name : '');
    setWardName('');
  };

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!user) {
      onNavigate('/auth');
      return;
    }
    if (cart.length === 0) return;

    setTouched({
      recipientName: true,
      phone: true,
      streetAddress: true,
      province: true,
      ward: true,
    });

    if (
      fieldErrors.recipientName ||
      !phoneValid ||
      fieldErrors.streetAddress ||
      fieldErrors.province ||
      fieldErrors.ward
    ) {
      setError('Vui lòng điền đầy đủ và chính xác thông tin người nhận được đánh dấu đỏ.');
      return;
    }

    const locationParts = [streetAddress.trim(), wardName, provinceName].filter(Boolean).join(', ');
    const fullShippingAddress = `${recipientName.trim()} — ${locationParts}${
      email.trim() ? ` (${email.trim()})` : ''
    }`;

    setSubmitting(true);
    try {
      const res = await api.createOrder({
        shipping_address: fullShippingAddress,
        phone,
        payment_method: paymentMethod,
        items: cart.map((c) => ({ product_id: c.product.id, quantity: c.quantity })),
      });
      onClearCart();
      setTouched({});
      setSuccess(
        `Đặt hàng thành công! Mã đơn hàng của bạn là #${res.order.id} (${res.order.payment_code}).`
      );
      if (paymentMethod === 'vietqr') {
        setActiveQR({
          id: res.order.id,
          status: res.order.status,
          payment_method: res.order.payment_method,
          payment_status: res.order.payment_status,
          payment_code: res.order.payment_code,
          paid_at: res.order.paid_at,
          total_vnd: res.order.total_vnd,
          vietqr_url: res.order.vietqr_url,
          bank_id: res.order.bank_id,
          account_no: res.order.account_no,
          account_name: res.order.account_name,
        });
      }
      await onOrderCreated();
      await loadMyOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đặt hàng thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="paper-grain min-h-[75vh]">
      <section className="max-w-7xl mx-auto px-4 md:px-8 py-10 space-y-8">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-secondary">
            Thanh toán đơn hàng
          </span>
          <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1">
            Giỏ hàng &amp; Thanh toán
          </h1>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-error-container text-on-error-container text-sm font-semibold">
            {error}
          </div>
        )}
        {success && (
          <div className="p-4 rounded-xl bg-secondary-container text-on-secondary-fixed text-sm font-semibold">
            {success}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Recipient Info + Payment Method */}
          <div className="lg:col-span-7 space-y-6">
            {!user ? (
              <div className="bg-surface-container-lowest clean-card rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold">Đăng nhập để tiếp tục đặt hàng</h2>
                <p className="text-sm text-on-surface-variant">
                  Vui lòng đăng nhập tài khoản để điền thông tin giao hàng và theo dõi trạng thái đơn hàng của bạn.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/auth')}
                  className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors"
                >
                  Đăng nhập / Đăng ký
                </button>
              </div>
            ) : (
              <form id="checkout-form" onSubmit={handleCheckout} noValidate className="space-y-6">
                {/* 1. Recipient Information */}
                <div className="bg-surface-container-lowest clean-card rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-primary text-[22px]">
                      location_on
                    </span>
                    <h2 className="font-display text-xl font-bold text-on-surface">
                      1. Thông tin người nhận
                    </h2>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Họ và tên
                    </label>
                    <input
                      type="text"
                      placeholder="Nhập họ và tên người nhận"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      onBlur={() => markTouched('recipientName')}
                      className={inputClass('recipientName')}
                    />
                    {showError('recipientName') && (
                      <p className="mt-1 text-xs font-semibold text-error">
                        {showError('recipientName')}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Số điện thoại{' '}
                        <span className="text-error font-semibold">(bắt đầu 0, đủ 10 số)</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="0912345678"
                        value={phone}
                        onChange={(e) => handlePhoneChange(e.target.value)}
                        onBlur={() => markTouched('phone')}
                        className={inputClass('phone')}
                      />
                      {showError('phone') ? (
                        <p className="mt-1 text-xs font-semibold text-error">
                          {showError('phone')}
                        </p>
                      ) : phone.startsWith('0') && phoneRemaining > 0 ? (
                        <p className="mt-1 text-xs font-semibold text-primary">
                          Còn {phoneRemaining} số nữa ({phone.length}/10)
                        </p>
                      ) : phoneValid ? (
                        <p className="mt-1 text-xs font-semibold text-secondary">
                          ✓ Số điện thoại hợp lệ (10/10)
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Email <span className="text-outline font-normal">(không bắt buộc)</span>
                      </label>
                      <input
                        type="email"
                        placeholder="ban@gmail.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-surface border border-outline-variant text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                      Địa chỉ cụ thể
                    </label>
                    <input
                      type="text"
                      placeholder="Số nhà, tên đường, tòa nhà..."
                      value={streetAddress}
                      onChange={(e) => setStreetAddress(e.target.value)}
                      onBlur={() => markTouched('streetAddress')}
                      className={inputClass('streetAddress')}
                    />
                    {showError('streetAddress') && (
                      <p className="mt-1 text-xs font-semibold text-error">
                        {showError('streetAddress')}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Tỉnh / Thành phố
                      </label>
                      <SearchableSelect
                        options={provinces.map((prov) => ({
                          value: String(prov.code),
                          label: prov.name,
                        }))}
                        value={provinceCode}
                        disabled={loadingProvinces}
                        hasError={Boolean(showError('province'))}
                        placeholder={
                          loadingProvinces
                            ? 'Đang tải 34 Tỉnh / Thành phố...'
                            : '-- Chọn Tỉnh / Thành phố --'
                        }
                        searchPlaceholder="Gõ tên tỉnh / thành phố..."
                        onChange={handleProvinceSelect}
                        onBlur={() => markTouched('province')}
                      />
                      {showError('province') && (
                        <p className="mt-1 text-xs font-semibold text-error">
                          {showError('province')}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-on-surface-variant mb-1.5">
                        Phường / Xã / Đặc khu
                      </label>
                      <SearchableSelect
                        options={wards.map((w) => ({
                          value: w.name,
                          label: w.name,
                        }))}
                        value={wardName}
                        disabled={!provinceCode || loadingWards}
                        hasError={Boolean(showError('ward'))}
                        placeholder={
                          !provinceCode
                            ? '-- Chọn Tỉnh/TP trước --'
                            : loadingWards
                              ? 'Đang tải Phường / Xã...'
                              : '-- Chọn Phường / Xã / Đặc khu --'
                        }
                        searchPlaceholder="Gõ tên phường / xã..."
                        onChange={setWardName}
                        onBlur={() => markTouched('ward')}
                      />
                      {showError('ward') && (
                        <p className="mt-1 text-xs font-semibold text-error">
                          {showError('ward')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. Payment Method */}
                <div className="bg-surface-container-lowest clean-card rounded-2xl p-6 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-primary text-[22px]">
                      credit_card
                    </span>
                    <h2 className="font-display text-xl font-bold text-on-surface">
                      2. Phương thức thanh toán
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label
                      className={`flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                        paymentMethod === 'cod'
                          ? 'border-primary bg-primary-fixed/30'
                          : 'border-outline-variant bg-surface'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                        className="accent-[#944520] w-4 h-4"
                      />
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        payments
                      </span>
                      <span className="text-sm font-bold text-on-surface">
                        Thanh toán khi nhận hàng (COD)
                      </span>
                    </label>

                    <label
                      className={`flex items-center gap-3 p-4 rounded-xl border-2 cursor-pointer transition-colors ${
                        paymentMethod === 'vietqr'
                          ? 'border-primary bg-primary-fixed/30'
                          : 'border-outline-variant bg-surface'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'vietqr'}
                        onChange={() => setPaymentMethod('vietqr')}
                        className="accent-[#944520] w-4 h-4"
                      />
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        qr_code_2
                      </span>
                      <div>
                        <span className="text-sm font-bold text-on-surface block">
                          Chuyển khoản VietQR
                        </span>
                        <span className="text-[11px] text-on-surface-variant">
                          Quét QR động, tự xác nhận 24/7
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              </form>
            )}
          </div>

          {/* Right Column: Order Summary & Cart Controls */}
          <div className="lg:col-span-5 bg-surface-container-lowest clean-card rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Đơn hàng của bạn ({cart.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/shop')}
                className="text-xs font-bold text-primary hover:underline"
              >
                Thêm sản phẩm
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <span className="material-symbols-outlined text-4xl text-outline">
                  shopping_bag
                </span>
                <p className="text-on-surface-variant text-sm">Giỏ hàng của bạn đang trống.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('/shop')}
                  className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold"
                >
                  Khám phá cửa hàng
                </button>
              </div>
            ) : (
              <>
                <div className="divide-y divide-outline-variant/60">
                  {cart.map((item) => (
                    <div key={item.product.id} className="py-3.5 flex items-center gap-3.5">
                      <img
                        src={
                          item.product.image_url ||
                          'https://images.unsplash.com/photo-1615486363973-f79d875780cf?auto=format&fit=crop&w=300&q=80'
                        }
                        alt={item.product.name}
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-outline-variant/60"
                      />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-display text-sm font-bold text-on-surface truncate">
                          {item.product.name}
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          {formatVND(item.product.price_vnd)} × {item.quantity}
                        </p>
                        <div className="mt-1.5 inline-flex items-center rounded-full border border-outline-variant bg-surface">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.product.id, -1)}
                            className="px-2.5 py-0.5 text-xs font-bold hover:text-primary"
                          >
                            -
                          </button>
                          <span className="px-2 text-xs font-bold">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.product.id, 1)}
                            className="px-2.5 py-0.5 text-xs font-bold hover:text-primary"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <span className="font-bold text-sm text-on-surface shrink-0">
                        {formatVND(item.product.price_vnd * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-3 border-t border-outline-variant/70 text-sm">
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Tạm tính</span>
                    <span className="font-semibold text-on-surface">{formatVND(total)}</span>
                  </div>
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Phí vận chuyển</span>
                    <span className="font-bold text-secondary">Miễn phí</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-outline-variant/70">
                  <span className="font-bold text-base text-on-surface">Tổng cộng</span>
                  <span className="font-display text-2xl font-bold text-primary">
                    {formatVND(total)}
                  </span>
                </div>

                {user && (
                  <button
                    type="submit"
                    form="checkout-form"
                    disabled={submitting}
                    className="w-full py-3.5 rounded-2xl bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">lock</span>
                    <span>{submitting ? 'Đang xác nhận đơn...' : 'Xác nhận đặt hàng'}</span>
                  </button>
                )}

                <p className="text-[11px] text-center text-outline leading-relaxed">
                  Thanh toán trực tiếp khi nhận hàng (COD). Không phát sinh giao dịch thẻ trực tuyến.
                </p>
              </>
            )}
          </div>
        </div>

        {/* Order History */}
        {user && (
          <div className="bg-surface-container-lowest clean-card rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold">Đơn hàng gần đây của bạn</h2>
            {orders.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Bạn chưa có đơn hàng nào.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {orders.map((o) => (
                  <div
                    key={o.id}
                    className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/70 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="font-display">Đơn hàng #{o.id}</strong>
                      <span className="px-3 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-xs font-bold">
                        {statusLabel[o.status] || o.status}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {o.phone} • {o.shipping_address}
                    </p>
                    <ul className="text-sm space-y-1">
                      {o.items.map((it) => (
                        <li key={it.id} className="flex justify-between">
                          <span>
                            {it.product_name} × {it.quantity}
                          </span>
                          <span className="font-semibold">
                            {formatVND(it.unit_price_vnd * it.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="pt-2 border-t border-outline-variant/70 flex items-center justify-between font-bold text-primary">
                      <span>Tổng cộng</span>
                      <span>{formatVND(o.total_vnd)}</span>
                    </div>
                    {o.payment_method === 'vietqr' &&
                      o.payment_status !== 'paid' &&
                      o.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveQR({
                              id: o.id,
                              status: o.status,
                              payment_method: o.payment_method,
                              payment_status: o.payment_status,
                              payment_code: o.payment_code,
                              paid_at: o.paid_at,
                              total_vnd: o.total_vnd,
                              vietqr_url: o.vietqr_url,
                              bank_id: o.bank_id,
                              account_no: o.account_no,
                              account_name: o.account_name,
                            })
                          }
                          className="w-full mt-2 py-2 rounded-full bg-primary/15 text-primary text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors"
                        >
                          Mở mã VietQR ({o.payment_code})
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {activeQR && (
        <VietQRModal
          orderId={activeQR.id}
          initialData={activeQR}
          onClose={() => setActiveQR(null)}
          onPaid={() => {
            loadMyOrders();
          }}
        />
      )}
    </div>
  );
}
