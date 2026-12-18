import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, ApiError, formatVND } from '../api';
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
type PasswordMethod = 'current' | 'otp';
type ProfileField = 'fullName' | 'phone';
type PwField = 'currentPassword' | 'newPassword' | 'confirmPassword' | 'otpCode';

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
  pending: { label: 'Chờ xác nhận', cls: 'bg-primary-fixed text-on-primary-fixed' },
  confirmed: { label: 'Đã xác nhận', cls: 'bg-secondary-container text-on-secondary-fixed' },
  shipped: { label: 'Đang giao hàng', cls: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: 'Đã hủy', cls: 'bg-error-container text-on-error-container' },
};

function evaluatePasswordStrength(pw: string): {
  score: number;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!pw) {
    return { score: 0, label: '', barColor: 'bg-outline-variant', textColor: 'text-on-surface-variant' };
  }
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length < 6) score = Math.min(score, 1);

  if (score <= 1) return { score: 1, label: 'Yếu', barColor: 'bg-error', textColor: 'text-error' };
  if (score === 2) return { score: 2, label: 'Trung bình', barColor: 'bg-amber-600', textColor: 'text-amber-700' };
  if (score === 3) return { score: 3, label: 'Khá mạnh', barColor: 'bg-secondary', textColor: 'text-secondary' };
  return { score: 4, label: 'Rất mạnh', barColor: 'bg-emerald-700', textColor: 'text-emerald-700' };
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ProfilePage({
  user,
  onUserUpdated,
  onOrdersChanged,
  onNavigate,
}: ProfilePageProps) {
  const isGoogleOnly = Boolean(
    user && (user.auth_provider === 'google' || user.has_password === false)
  );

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
  const [profileTouched, setProfileTouched] = useState<Partial<Record<ProfileField, boolean>>>({});
  const [savingProfile, setSavingProfile] = useState(false);

  // Orders state + custom cancel modal
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [cancelModalOrder, setCancelModalOrder] = useState<Order | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [qrOrder, setQrOrder] = useState<OrderPaymentStatus | null>(null);

  // Password change state (Method 1: current password | Method 2: Email OTP)
  const [pwMethod, setPwMethod] = useState<PasswordMethod>('current');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [pwTouched, setPwTouched] = useState<Partial<Record<PwField, boolean>>>({});
  const [savingPassword, setSavingPassword] = useState(false);

  // Method 2: Email OTP state
  const [otpStep, setOtpStep] = useState<1 | 2 | 3>(1);
  const [otpCode, setOtpCode] = useState('');
  const [otpMaskedEmail, setOtpMaskedEmail] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpLoading, setOtpLoading] = useState(false);

  // Feedback
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (isGoogleOnly && tab === 'password') {
      setTab('info');
    }
  }, [isGoogleOnly, tab]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setInterval(() => {
      setOtpCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [otpCooldown]);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    setPhone((user.phone || '').replace(/\D/g, '').slice(0, 10));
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
      <div className="paper-grain min-h-[75vh] flex items-center justify-center px-4">
        <div className="bg-surface-container-lowest clean-card rounded-2xl max-w-md w-full p-8 text-center space-y-4">
          <h1 className="font-display text-3xl font-bold text-on-surface">Tài khoản của tôi</h1>
          <p className="text-sm text-on-surface-variant">
            Vui lòng đăng nhập để quản lý hồ sơ, địa chỉ giao hàng và theo dõi đơn hàng của bạn.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/auth')}
            className="px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold"
          >
            Đăng nhập ngay
          </button>
        </div>
      </div>
    );
  }

  // Profile field validations (synced with CheckoutPage)
  const phoneStartsWrong = phone.length > 0 && !phone.startsWith('0');
  const phoneRemaining = phone.startsWith('0') ? Math.max(0, 10 - phone.length) : 0;
  const phoneValid = phone.length === 0 || /^0[0-9]{9}$/.test(phone);

  const getPhoneError = (): string | null => {
    if (phoneStartsWrong) {
      return 'Số điện thoại phải bắt đầu bằng số 0, vui lòng nhập lại';
    }
    if (profileTouched.phone && phone.startsWith('0') && phone.length < 10) {
      return `Chưa đủ 10 số — còn thiếu ${phoneRemaining} chữ số nữa`;
    }
    return null;
  };

  const fullNameError =
    profileTouched.fullName && !fullName.trim()
      ? 'Vui lòng nhập họ và tên của bạn'
      : profileTouched.fullName && fullName.trim().length < 2
        ? 'Họ và tên cần tối thiểu 2 ký tự'
        : null;
  const phoneError = getPhoneError();

  // Password field validations (synced with AuthPage)
  const pwStrength = evaluatePasswordStrength(newPassword);
  const currentPwError =
    pwTouched.currentPassword && !currentPassword ? 'Vui lòng nhập mật khẩu hiện tại' : null;
  const newPwError =
    pwTouched.newPassword && !newPassword
      ? 'Vui lòng nhập mật khẩu mới'
      : pwTouched.newPassword && newPassword.length < 8
        ? 'Mật khẩu mới cần tối thiểu 8 ký tự'
        : null;
  const confirmPwError =
    pwTouched.confirmPassword && !confirmPassword
      ? 'Vui lòng xác nhận mật khẩu mới'
      : pwTouched.confirmPassword && confirmPassword !== newPassword
        ? 'Mật khẩu xác nhận chưa khớp'
        : null;
  const otpError =
    pwTouched.otpCode && !otpCode.trim()
      ? 'Vui lòng nhập mã OTP 6 chữ số'
      : pwTouched.otpCode && !/^\d{6}$/.test(otpCode.trim())
        ? 'Mã OTP phải gồm đúng 6 chữ số'
        : null;

  const inputStyle = (hasErr: boolean, extra = '') =>
    `w-full px-4 py-2.5 rounded-xl text-sm transition-all focus:outline-none ${
      hasErr
        ? 'bg-error-container/25 border-2 border-error ring-2 ring-error/15 text-on-surface'
        : 'bg-surface border border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15 text-on-surface'
    } ${extra}`;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setProfileTouched({ fullName: true, phone: true });

    if (fullName.trim().length < 2 || !phoneValid) {
      setError('Vui lòng kiểm tra lại các thông tin được đánh dấu đỏ.');
      return;
    }

    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        full_name: fullName.trim(),
        phone,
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

  const handleChangePasswordCurrent = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setPwTouched({ currentPassword: true, newPassword: true, confirmPassword: true });

    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      setError('Vui lòng điền đầy đủ và chính xác các ô mật khẩu được đánh dấu đỏ.');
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
      setPwTouched({});
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đổi mật khẩu thất bại');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    setSuccess(null);
    setOtpLoading(true);
    try {
      const res = await api.forgotRequest(user.email);
      setOtpMaskedEmail(res.masked_email);
      setOtpCooldown(res.cooldown_seconds || 180);
      setOtpStep(2);
      setSuccess(res.message);
    } catch (err) {
      if (err instanceof ApiError && typeof err.data.retry_after_seconds === 'number') {
        setOtpCooldown(err.data.retry_after_seconds);
      }
      setError(err instanceof Error ? err.message : 'Không thể gửi mã OTP');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setPwTouched((prev) => ({ ...prev, otpCode: true }));
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Mã OTP phải gồm đúng 6 chữ số.');
      return;
    }
    setOtpLoading(true);
    try {
      const res = await api.forgotVerify(user.email, otpCode.trim());
      setOtpStep(3);
      setNewPassword('');
      setConfirmPassword('');
      setPwTouched({});
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mã OTP không chính xác');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResetPasswordWithOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setPwTouched({ newPassword: true, confirmPassword: true });
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      setError('Vui lòng kiểm tra lại mật khẩu mới và xác nhận mật khẩu.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await api.forgotReset(user.email, otpCode.trim(), newPassword);
      setOtpStep(1);
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setPwTouched({});
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật mật khẩu mới');
    } finally {
      setSavingPassword(false);
    }
  };

  const confirmCancelOrder = async () => {
    if (!cancelModalOrder) return;
    const target = cancelModalOrder;
    setError(null);
    setSuccess(null);
    setCancellingId(target.id);
    try {
      const res = await api.cancelOrder(target.id);
      setCancelModalOrder(null);
      setSuccess(res.message);
      await Promise.all([loadOrders(), onOrdersChanged()]);
    } catch (err) {
      setCancelModalOrder(null);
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

  const availableTabs: { id: ProfileTab; label: string; icon: string }[] = [
    { id: 'info', label: 'Hồ sơ & Địa chỉ', icon: 'badge' },
    { id: 'orders', label: `Đơn hàng của tôi (${orders.length})`, icon: 'receipt_long' },
    ...(!isGoogleOnly ? [{ id: 'password' as const, label: 'Đổi mật khẩu', icon: 'lock' }] : []),
  ];

  const renderStrengthBar = () =>
    newPassword ? (
      <div className="mt-2 space-y-1">
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((lvl) => (
            <div
              key={lvl}
              className={`h-1.5 rounded-full transition-colors ${
                pwStrength.score >= lvl ? pwStrength.barColor : 'bg-outline-variant/50'
              }`}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="text-on-surface-variant">Độ mạnh mật khẩu:</span>
          <span className={`font-bold ${pwStrength.textColor}`}>{pwStrength.label}</span>
        </div>
      </div>
    ) : null;

  return (
    <div className="paper-grain min-h-[75vh]">
      <main className="max-w-5xl mx-auto px-4 md:px-8 py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-secondary">
              Tài khoản khách hàng
            </span>
            <h1 className="font-display text-3xl md:text-4xl font-bold text-on-surface mt-1">
              Xin chào, {user.full_name}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-sm text-on-surface-variant">
              <span>
                {user.email} {user.username ? `• @${user.username}` : ''}
              </span>
              {isGoogleOnly && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container text-xs font-bold text-on-surface">
                  <span className="material-symbols-outlined text-[14px] text-primary">
                    verified_user
                  </span>
                  Đăng nhập bằng Google
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/shop')}
            className="px-5 py-2.5 rounded-full border border-outline-variant bg-surface-container-lowest text-sm font-bold text-on-surface hover:border-primary hover:text-primary transition-colors"
          >
            Tiếp tục mua sắm
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-outline-variant/60 pb-3">
          {availableTabs.map((item) => (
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
          <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-error-container text-on-error-container text-sm font-semibold">
            <span className="material-symbols-outlined text-[20px] shrink-0">error</span>
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-secondary-container text-on-secondary-fixed text-sm font-semibold">
            <span className="material-symbols-outlined text-[20px] shrink-0">check_circle</span>
            <span>{success}</span>
          </div>
        )}

        {/* TAB 1: Profile & Default Shipping Address */}
        {tab === 'info' && (
          <form
            noValidate
            onSubmit={handleSaveProfile}
            className="bg-surface-container-lowest clean-card rounded-2xl p-6 md:p-8 space-y-5 max-w-2xl"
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
                <label className="block text-sm font-bold text-on-surface mb-1.5">
                  Họ và tên <span className="text-error">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  onBlur={() => setProfileTouched((prev) => ({ ...prev, fullName: true }))}
                  placeholder="Nguyễn Thị Lan"
                  className={inputStyle(Boolean(fullNameError))}
                />
                {fullNameError && (
                  <p className="mt-1 text-xs font-semibold text-error">{fullNameError}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-on-surface mb-1.5">
                  Số điện thoại (bắt đầu 0, đủ 10 số)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  onBlur={() => setProfileTouched((prev) => ({ ...prev, phone: true }))}
                  placeholder="0912345678"
                  className={inputStyle(Boolean(phoneError))}
                />
                {phoneError ? (
                  <p className="mt-1 text-xs font-semibold text-error">{phoneError}</p>
                ) : phone.startsWith('0') && phone.length < 10 ? (
                  <p className="mt-1 text-xs font-semibold text-primary">
                    Còn thiếu <strong>{phoneRemaining}</strong> chữ số nữa ({phone.length}/10)
                  </p>
                ) : phone.length === 10 && phoneValid ? (
                  <p className="mt-1 text-xs font-semibold text-secondary">
                    Số điện thoại hợp lệ (10/10 số)
                  </p>
                ) : null}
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
                    className={inputStyle(false)}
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
                className={inputStyle(false)}
              />
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="btn-lift px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold hover:bg-primary-container disabled:opacity-60"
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
              <div className="bg-surface-container-lowest clean-card rounded-2xl p-10 text-center space-y-3">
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
                  <div
                    key={order.id}
                    className="bg-surface-container-lowest clean-card clean-card-hover rounded-2xl p-5 md:p-6 space-y-4"
                  >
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
                                ? 'bg-secondary-container text-on-secondary-fixed'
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
                        <span className="price-num font-display font-bold text-xl text-primary">
                          {formatVND(order.total_vnd)}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-sm">
                      {order.items.map((it) => (
                        <div key={it.id} className="flex justify-between gap-2">
                          <span className="text-on-surface">
                            {it.product_name}{' '}
                            <strong className="text-on-surface-variant">x{it.quantity}</strong>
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
                            onClick={() => setCancelModalOrder(order)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-error-container text-on-error-container text-xs font-bold hover:opacity-90 disabled:opacity-60"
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

        {/* TAB 3: Change Password (Only for local accounts; hidden for Google-only accounts) */}
        {tab === 'password' && !isGoogleOnly && (
          <div className="bg-surface-container-lowest clean-card rounded-2xl p-6 md:p-8 space-y-5 max-w-xl">
            <div>
              <h2 className="font-display text-xl font-bold text-on-surface">Đổi mật khẩu</h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Chọn 1 trong 2 cách xác thực bên dưới để cập nhật mật khẩu cho tài khoản của bạn.
              </p>
            </div>

            {/* Segmented Method Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-surface-container-low border border-outline-variant/60">
              <button
                type="button"
                onClick={() => {
                  setPwMethod('current');
                  setError(null);
                  setSuccess(null);
                  setPwTouched({});
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  pwMethod === 'current'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">password</span>
                <span>Cách 1: Mật khẩu cũ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPwMethod('otp');
                  setError(null);
                  setSuccess(null);
                  setPwTouched({});
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  pwMethod === 'otp'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">mark_email_read</span>
                <span>Cách 2: OTP qua Email</span>
              </button>
            </div>

            {pwMethod === 'current' ? (
              <form noValidate onSubmit={handleChangePasswordCurrent} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1.5">
                    Mật khẩu hiện tại <span className="text-error">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      onBlur={() => setPwTouched((p) => ({ ...p, currentPassword: true }))}
                      placeholder="Nhập mật khẩu đang sử dụng"
                      className={inputStyle(Boolean(currentPwError), 'pr-11')}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label={showCurrentPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {showCurrentPw ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  {currentPwError && (
                    <p className="mt-1 text-xs font-semibold text-error">{currentPwError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1.5">
                    Mật khẩu mới <span className="text-error">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      onBlur={() => setPwTouched((p) => ({ ...p, newPassword: true }))}
                      placeholder="Tối thiểu 8 ký tự"
                      className={inputStyle(Boolean(newPwError), 'pr-11')}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowNewPw((v) => !v)}
                      aria-label={showNewPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {showNewPw ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  {renderStrengthBar()}
                  {newPwError && (
                    <p className="mt-1 text-xs font-semibold text-error">{newPwError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1.5">
                    Xác nhận mật khẩu mới <span className="text-error">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPw ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      onBlur={() => setPwTouched((p) => ({ ...p, confirmPassword: true }))}
                      placeholder="Nhập lại mật khẩu mới"
                      className={inputStyle(Boolean(confirmPwError), 'pr-11')}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowConfirmPw((v) => !v)}
                      aria-label={showConfirmPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary"
                    >
                      <span className="material-symbols-outlined text-[20px]">
                        {showConfirmPw ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  {confirmPwError && (
                    <p className="mt-1 text-xs font-semibold text-error">{confirmPwError}</p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingPassword}
                  className="px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60"
                >
                  {savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                {otpStep === 1 && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm text-on-surface-variant">
                      Hệ thống sẽ gửi mã OTP 6 chữ số (hiệu lực 5 phút) tới Gmail đã đăng ký của bạn:{' '}
                      <strong className="text-on-surface">{user.email}</strong>.
                    </div>
                    <button
                      type="button"
                      disabled={otpLoading || otpCooldown > 0}
                      onClick={handleSendOtp}
                      className="px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60"
                    >
                      {otpLoading
                        ? 'Đang gửi mã OTP...'
                        : otpCooldown > 0
                          ? `Gửi lại sau ${formatCountdown(otpCooldown)}`
                          : 'Gửi mã OTP tới Gmail'}
                    </button>
                  </div>
                )}

                {otpStep === 2 && (
                  <form noValidate onSubmit={handleVerifyOtp} className="space-y-4">
                    <p className="text-sm text-on-surface-variant">
                      Mã OTP 6 số đã được gửi tới{' '}
                      <strong className="text-on-surface">{otpMaskedEmail || user.email}</strong>.
                    </p>
                    <div>
                      <label className="block text-sm font-bold text-on-surface mb-1.5">
                        Nhập mã OTP 6 chữ số <span className="text-error">*</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        onBlur={() => setPwTouched((p) => ({ ...p, otpCode: true }))}
                        placeholder="000000"
                        className={inputStyle(
                          Boolean(otpError),
                          'text-center tracking-[0.5em] font-mono font-bold text-lg'
                        )}
                      />
                      {otpError && (
                        <p className="mt-1 text-xs font-semibold text-error">{otpError}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={otpLoading}
                        className="px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60"
                      >
                        {otpLoading ? 'Đang xác thực...' : 'Xác thực OTP'}
                      </button>
                      <button
                        type="button"
                        disabled={otpLoading || otpCooldown > 0}
                        onClick={handleSendOtp}
                        className="px-5 py-3 rounded-full border border-outline-variant text-xs font-bold text-on-surface-variant hover:text-primary disabled:opacity-50"
                      >
                        {otpCooldown > 0
                          ? `Gửi lại mã (${formatCountdown(otpCooldown)})`
                          : 'Gửi lại mã OTP'}
                      </button>
                    </div>
                  </form>
                )}

                {otpStep === 3 && (
                  <form noValidate onSubmit={handleResetPasswordWithOtp} className="space-y-4">
                    <div>
                      <label className="block text-sm font-bold text-on-surface mb-1.5">
                        Mật khẩu mới <span className="text-error">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showNewPw ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          onBlur={() => setPwTouched((p) => ({ ...p, newPassword: true }))}
                          placeholder="Tối thiểu 8 ký tự"
                          className={inputStyle(Boolean(newPwError), 'pr-11')}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => setShowNewPw((v) => !v)}
                          aria-label={showNewPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary"
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            {showNewPw ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                      {renderStrengthBar()}
                      {newPwError && (
                        <p className="mt-1 text-xs font-semibold text-error">{newPwError}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-on-surface mb-1.5">
                        Xác nhận mật khẩu mới <span className="text-error">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showConfirmPw ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          onBlur={() => setPwTouched((p) => ({ ...p, confirmPassword: true }))}
                          placeholder="Nhập lại mật khẩu mới"
                          className={inputStyle(Boolean(confirmPwError), 'pr-11')}
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => setShowConfirmPw((v) => !v)}
                          aria-label={showConfirmPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-primary"
                        >
                          <span className="material-symbols-outlined text-[20px]">
                            {showConfirmPw ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                      {confirmPwError && (
                        <p className="mt-1 text-xs font-semibold text-error">{confirmPwError}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={savingPassword}
                      className="px-7 py-3 rounded-full bg-primary text-on-primary text-sm font-bold hover:opacity-95 disabled:opacity-60"
                    >
                      {savingPassword ? 'Đang lưu mật khẩu...' : 'Hoàn tất đổi mật khẩu'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}

        {/* Custom Branded Cancel Order Modal (replaces browser window.confirm) */}
        {cancelModalOrder && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-surface-container-lowest border border-outline-variant rounded-3xl max-w-md w-full p-6 md:p-7 shadow-2xl space-y-5">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[26px]">warning</span>
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-on-surface">
                    Xác nhận hủy đơn #{cancelModalOrder.id}
                  </h3>
                  <p className="text-xs font-mono text-on-surface-variant mt-0.5">
                    Mã đơn: {cancelModalOrder.payment_code} • {formatVND(cancelModalOrder.total_vnd)}
                  </p>
                </div>
              </div>

              <p className="text-sm text-on-surface-variant leading-relaxed">
                Bạn có chắc chắn muốn hủy đơn hàng này không? Số lượng sản phẩm trong đơn sẽ được
                tự động hoàn lại vào kho của tiệm.
              </p>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  disabled={cancellingId === cancelModalOrder.id}
                  onClick={() => setCancelModalOrder(null)}
                  className="px-5 py-2.5 rounded-full border border-outline-variant text-sm font-bold text-on-surface-variant hover:text-on-surface transition-colors"
                >
                  Giữ lại đơn
                </button>
                <button
                  type="button"
                  disabled={cancellingId === cancelModalOrder.id}
                  onClick={confirmCancelOrder}
                  className="px-5 py-2.5 rounded-full bg-error text-white text-sm font-bold hover:opacity-95 disabled:opacity-60 transition-opacity"
                >
                  {cancellingId === cancelModalOrder.id ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
                </button>
              </div>
            </div>
          </div>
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
    </div>
  );
}
