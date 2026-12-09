import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { api, setToken } from '../api';
import AuthBackground from '../components/AuthBackground';
import type { User } from '../types';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential?: string }) => void;
          }) => void;
          renderButton: (
            el: HTMLElement,
            options: {
              theme?: 'outline' | 'filled_blue' | 'filled_black';
              size?: 'large' | 'medium' | 'small';
              shape?: 'pill' | 'rectangular';
              text?: 'signin_with' | 'signup_with' | 'continue_with';
              width?: number;
              locale?: string;
            }
          ) => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

interface AuthPageProps {
  onAuthSuccess: (user: User) => void;
  onNavigate: (path: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';
type FieldName =
  | 'identifier'
  | 'loginPassword'
  | 'username'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'regPassword'
  | 'confirmPassword'
  | 'forgotIdentifier';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;
const PHONE_RE = /^(\+84|0)[0-9]{8,10}$/;

function evaluatePasswordStrength(pw: string) {
  const checks = {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    number: /[0-9]/.test(pw),
    special: /[^A-Za-z0-9]/.test(pw),
  };
  const score = Object.values(checks).filter(Boolean).length;
  if (!pw) {
    return { score: 0, label: '', color: 'bg-outline-variant', textColor: 'text-outline', checks };
  }
  if (score <= 1) {
    return { score: 1, label: 'Yếu', color: 'bg-error', textColor: 'text-error', checks };
  }
  if (score === 2) {
    return { score: 2, label: 'Trung bình', color: 'bg-amber-500', textColor: 'text-amber-700', checks };
  }
  if (score === 3) {
    return { score: 3, label: 'Khá mạnh', color: 'bg-lime-600', textColor: 'text-lime-700', checks };
  }
  return { score: 4, label: 'Rất mạnh', color: 'bg-secondary', textColor: 'text-secondary', checks };
}

export default function AuthPage({ onAuthSuccess, onNavigate }: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'register' ? 'register' : 'login';
  });
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Register fields
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // Forgot password field
  const [forgotIdentifier, setForgotIdentifier] = useState('');

  // Touched map for blur/live validation
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});

  const markTouched = (field: FieldName) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setServerError(null);
    setInfoMessage(null);
    setTouched({});
  };

  const strength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword]);

  const fieldErrors: Record<FieldName, string | null> = {
    identifier: !identifier.trim() ? 'Vui lòng nhập tên tài khoản hoặc email' : null,
    loginPassword: !loginPassword ? 'Vui lòng nhập mật khẩu' : null,
    username: !username.trim()
      ? 'Vui lòng nhập tên tài khoản'
      : !USERNAME_RE.test(username.trim())
        ? 'Tên tài khoản từ 3–40 ký tự, không dấu cách'
        : null,
    fullName: !fullName.trim()
      ? 'Vui lòng nhập họ và tên'
      : fullName.trim().length < 2
        ? 'Họ và tên cần tối thiểu 2 ký tự'
        : null,
    email: !email.trim()
      ? 'Vui lòng nhập địa chỉ email'
      : !EMAIL_RE.test(email.trim())
        ? 'Email chưa đúng định dạng'
        : null,
    phone: !phone.trim()
      ? 'Vui lòng nhập số điện thoại'
      : !PHONE_RE.test(phone.replace(/\s+/g, ''))
        ? 'Số điện thoại không hợp lệ (VD: 0901234567)'
        : null,
    regPassword: !regPassword
      ? 'Vui lòng nhập mật khẩu'
      : regPassword.length < 8
        ? 'Mật khẩu cần tối thiểu 8 ký tự'
        : null,
    confirmPassword: !confirmPassword
      ? 'Vui lòng xác nhận lại mật khẩu'
      : confirmPassword !== regPassword
        ? 'Mật khẩu xác nhận chưa khớp'
        : null,
    forgotIdentifier: !forgotIdentifier.trim()
      ? 'Vui lòng nhập email hoặc tên tài khoản đã đăng ký'
      : null,
  };

  const getError = (field: FieldName) => (touched[field] ? fieldErrors[field] : null);

  const inputClass = (field: FieldName, extra = '') => {
    const hasErr = Boolean(getError(field));
    return `w-full px-4 py-2.5 rounded-xl text-sm transition-all focus:outline-none ${
      hasErr
        ? 'bg-error-container/25 border-2 border-error ring-2 ring-error/15 text-on-surface'
        : 'bg-surface border border-outline-variant focus:border-primary focus:ring-2 focus:ring-primary/15'
    } ${extra}`;
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setInfoMessage(null);
    setTouched({ identifier: true, loginPassword: true });

    if (fieldErrors.identifier || fieldErrors.loginPassword) return;

    setLoading(true);
    try {
      const res = await api.login({ identifier: identifier.trim(), password: loginPassword });
      setToken(res.token);
      onAuthSuccess(res.user);
      onNavigate(res.user.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setInfoMessage(null);
    setTouched({
      username: true,
      fullName: true,
      email: true,
      phone: true,
      regPassword: true,
      confirmPassword: true,
    });

    if (
      fieldErrors.username ||
      fieldErrors.fullName ||
      fieldErrors.email ||
      fieldErrors.phone ||
      fieldErrors.regPassword ||
      fieldErrors.confirmPassword
    ) {
      return;
    }

    setLoading(true);
    try {
      const res = await api.register({
        username: username.trim(),
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.replace(/\s+/g, ''),
        password: regPassword,
      });
      setToken(res.token);
      onAuthSuccess(res.user);
      onNavigate('/');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Đăng ký thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setInfoMessage(null);
    setTouched({ forgotIdentifier: true });

    if (fieldErrors.forgotIdentifier) return;

    setLoading(true);
    try {
      const res = await api.forgotPassword(forgotIdentifier.trim());
      setInfoMessage(res.message);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu khôi phục');
    } finally {
      setLoading(false);
    }
  };

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const handleGoogleCredential = async (idToken: string) => {
    setServerError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const res = await api.googleAuth(idToken);
      setToken(res.token);
      onAuthSuccess(res.user);
      onNavigate(res.user.role === 'admin' ? '/admin' : '/');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Xác thực Google thất bại');
    } finally {
      setLoading(false);
    }
  };

  // Render official Google Identity Services button whenever client ID is configured
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || mode === 'forgot') return;
    let cancelled = false;

    const tryRender = () => {
      if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return false;
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response.credential) {
            handleGoogleCredential(response.credential);
          } else {
            setServerError('Không nhận được mã xác thực từ Google.');
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: mode === 'register' ? 'signup_with' : 'signin_with',
        width: 360,
        locale: 'vi',
      });
      return true;
    };

    if (!tryRender()) {
      const timer = window.setInterval(() => {
        if (tryRender()) window.clearInterval(timer);
      }, 250);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [mode]);

  const handleGoogleFallbackClick = () => {
    setServerError(null);
    setInfoMessage(
      'Chưa cấu hình VITE_GOOGLE_CLIENT_ID — hãy thêm Google Client ID vào Netlify & EC2 .env để bật Đăng nhập / Đăng ký bằng Google.'
    );
  };

  return (
    <div className="relative min-h-screen overflow-hidden kraft-paper flex items-center justify-center px-4 py-12">
      <AuthBackground />

      <div className="relative z-10 max-w-md w-full bg-[#fffdf9] border border-[#d6be9c] rounded-3xl p-7 md:p-8 space-y-5 shadow-[0_24px_60px_-12px_rgba(68,37,12,0.36),0_10px_24px_-8px_rgba(68,37,12,0.22)] ring-1 ring-white/80">
        {/* Brand Header inside Card */}
        <div className="text-center space-y-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mx-auto block group"
            title="Về trang chủ"
          >
            <img
              src="/logo.jpg"
              alt="Ding Dang Crochet Logo"
              className="w-24 h-24 mx-auto rounded-full object-cover border-2 border-dashed border-primary/40 shadow-md group-hover:scale-105 transition-transform"
            />
          </button>
          <h1 className="font-display text-2xl font-bold text-on-surface">
            {mode === 'login'
              ? 'Đăng nhập tài khoản'
              : mode === 'register'
                ? 'Đăng ký thành viên'
                : 'Khôi phục mật khẩu'}
          </h1>
          <p className="text-xs text-on-surface-variant">
            {mode === 'login'
              ? 'Ding Dang Crochet — Chào mừng bạn quay lại'
              : mode === 'register'
                ? 'Tạo tài khoản để đặt hàng và lưu lịch sử mua sắm'
                : 'Nhập tài khoản hoặc email bạn đã đăng ký'}
          </p>
        </div>

        {/* Mode Switcher */}
        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-surface-container-low">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 rounded-full text-sm font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-primary'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 rounded-full text-sm font-bold transition-colors ${
                mode === 'register'
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'text-on-surface-variant hover:text-primary'
              }`}
            >
              Đăng ký
            </button>
          </div>
        )}

        {serverError && (
          <div className="p-3.5 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
            {serverError}
          </div>
        )}

        {infoMessage && (
          <div className="p-3.5 rounded-xl bg-secondary-container text-on-secondary-fixed text-xs font-semibold">
            {infoMessage}
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">
                Tên tài khoản hoặc Email
              </label>
              <input
                type="text"
                placeholder="VD: minhanh hoặc minhanh@gmail.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                onBlur={() => markTouched('identifier')}
                className={inputClass('identifier')}
              />
              {getError('identifier') && (
                <p className="mt-1 text-xs font-semibold text-error">{getError('identifier')}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-on-surface-variant">Mật khẩu</label>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="text-xs font-bold text-primary hover:underline"
                >
                  Quên mật khẩu?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showLoginPw ? 'text' : 'password'}
                  placeholder="Nhập mật khẩu của bạn"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  onBlur={() => markTouched('loginPassword')}
                  className={inputClass('loginPassword', 'pr-11')}
                />
                <button
                  type="button"
                  aria-label={showLoginPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowLoginPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-primary"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {showLoginPw ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              {getError('loginPassword') && (
                <p className="mt-1 text-xs font-semibold text-error">{getError('loginPassword')}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors disabled:opacity-50"
            >
              {loading ? 'Đang đăng nhập...' : 'Đăng nhập'}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-dashed border-outline-variant" />
              <span className="px-3 text-xs font-semibold text-outline">hoặc</span>
              <div className="flex-grow border-t border-dashed border-outline-variant" />
            </div>

            {GOOGLE_CLIENT_ID ? (
              <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
            ) : (
              <button
                type="button"
                onClick={handleGoogleFallbackClick}
                className="w-full py-2.5 px-4 rounded-full bg-surface-container-lowest border border-outline-variant hover:bg-surface-container-low transition-colors flex items-center justify-center gap-2.5 text-sm font-bold text-on-surface"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                  />
                </svg>
                <span>Đăng nhập bằng Google</span>
              </button>
            )}
          </form>
        )}

        {/* REGISTER FORM */}
        {mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">
                Tên tài khoản
              </label>
              <input
                type="text"
                placeholder="VD: minhanh_crochet"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onBlur={() => markTouched('username')}
                className={inputClass('username')}
              />
              {getError('username') && (
                <p className="mt-1 text-xs font-semibold text-error">{getError('username')}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">
                Họ và tên
              </label>
              <input
                type="text"
                placeholder="Nguyễn Minh Anh"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                onBlur={() => markTouched('fullName')}
                className={inputClass('fullName')}
              />
              {getError('fullName') && (
                <p className="mt-1 text-xs font-semibold text-error">{getError('fullName')}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Email</label>
                <input
                  type="email"
                  placeholder="ban@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => markTouched('email')}
                  className={inputClass('email')}
                />
                {getError('email') && (
                  <p className="mt-1 text-xs font-semibold text-error">{getError('email')}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">
                  Số điện thoại
                </label>
                <input
                  type="tel"
                  placeholder="0901234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => markTouched('phone')}
                  className={inputClass('phone')}
                />
                {getError('phone') && (
                  <p className="mt-1 text-xs font-semibold text-error">{getError('phone')}</p>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">Mật khẩu</label>
              <div className="relative">
                <input
                  type={showRegPw ? 'text' : 'password'}
                  placeholder="Tối thiểu 8 ký tự"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  onBlur={() => markTouched('regPassword')}
                  className={inputClass('regPassword', 'pr-11')}
                />
                <button
                  type="button"
                  aria-label={showRegPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowRegPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-primary"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {showRegPw ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              {getError('regPassword') && (
                <p className="mt-1 text-xs font-semibold text-error">{getError('regPassword')}</p>
              )}

              {/* Password Strength Meter */}
              {regPassword.length > 0 && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant font-semibold">Độ mạnh mật khẩu:</span>
                    <span className={`font-bold ${strength.textColor}`}>{strength.label}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((level) => (
                      <div
                        key={level}
                        className={`h-1.5 rounded-full transition-all duration-300 ${
                          strength.score >= level ? strength.color : 'bg-surface-container-high'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] pt-0.5">
                    <span className={strength.checks.length ? 'text-secondary font-bold' : 'text-outline'}>
                      {strength.checks.length ? '✓' : '○'} Ít nhất 8 ký tự
                    </span>
                    <span className={strength.checks.upper ? 'text-secondary font-bold' : 'text-outline'}>
                      {strength.checks.upper ? '✓' : '○'} Có chữ in hoa (A-Z)
                    </span>
                    <span className={strength.checks.number ? 'text-secondary font-bold' : 'text-outline'}>
                      {strength.checks.number ? '✓' : '○'} Có chữ số (0-9)
                    </span>
                    <span className={strength.checks.special ? 'text-secondary font-bold' : 'text-outline'}>
                      {strength.checks.special ? '✓' : '○'} Ký tự đặc biệt (!@#)
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">
                Xác nhận mật khẩu
              </label>
              <div className="relative">
                <input
                  type={showConfirmPw ? 'text' : 'password'}
                  placeholder="Nhập lại mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onBlur={() => markTouched('confirmPassword')}
                  className={inputClass('confirmPassword', 'pr-11')}
                />
                <button
                  type="button"
                  aria-label={showConfirmPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onClick={() => setShowConfirmPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-primary"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {showConfirmPw ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              {getError('confirmPassword') && (
                <p className="mt-1 text-xs font-semibold text-error">
                  {getError('confirmPassword')}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors disabled:opacity-50"
            >
              {loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-dashed border-outline-variant" />
              <span className="px-3 text-xs font-semibold text-outline">hoặc</span>
              <div className="flex-grow border-t border-dashed border-outline-variant" />
            </div>

            {GOOGLE_CLIENT_ID ? (
              <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
            ) : (
              <button
                type="button"
                onClick={handleGoogleFallbackClick}
                className="w-full py-2.5 px-4 rounded-full bg-surface-container-lowest border border-outline-variant hover:bg-surface-container-low transition-colors flex items-center justify-center gap-2.5 text-sm font-bold text-on-surface"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.1z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
                  />
                </svg>
                <span>Đăng ký nhanh bằng Google</span>
              </button>
            )}
          </form>
        )}

        {/* FORGOT PASSWORD FORM */}
        {mode === 'forgot' && (
          <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-on-surface-variant mb-1">
                Email hoặc Tên tài khoản
              </label>
              <input
                type="text"
                placeholder="Nhập email hoặc tên tài khoản của bạn"
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
                onBlur={() => markTouched('forgotIdentifier')}
                className={inputClass('forgotIdentifier')}
              />
              {getError('forgotIdentifier') && (
                <p className="mt-1 text-xs font-semibold text-error">
                  {getError('forgotIdentifier')}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-full bg-primary text-on-primary font-bold text-sm hover:bg-primary-container transition-colors disabled:opacity-50"
            >
              {loading ? 'Đang gửi yêu cầu...' : 'Gửi hướng dẫn đặt lại mật khẩu'}
            </button>

            <button
              type="button"
              onClick={() => switchMode('login')}
              className="w-full py-2 text-xs font-bold text-on-surface-variant hover:text-primary"
            >
              ← Quay lại đăng nhập
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
