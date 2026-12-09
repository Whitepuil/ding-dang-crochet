import { useEffect, useState } from 'react';
import { api } from '../api';
import AuthBackground from '../components/AuthBackground';
import type { User } from '../types';

interface VerifyGooglePageProps {
  onVerified: (user: User) => void;
  onNavigate: (path: string) => void;
}

export default function VerifyGooglePage({ onVerified, onNavigate }: VerifyGooglePageProps) {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Đang xác nhận tài khoản Google của bạn...');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    if (!token) {
      setStatus('error');
      setMessage('Thiếu mã xác nhận trong đường dẫn.');
      return;
    }

    api
      .verifyGoogle(token)
      .then((res) => {
        setStatus('success');
        setMessage(res.message);
        onVerified(res.user);
        window.setTimeout(() => {
          onNavigate('/shop');
        }, 1800);
      })
      .catch((err) => {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Xác nhận liên kết thất bại.');
      });
  }, []);

  return (
    <div className="relative min-h-screen overflow-hidden kraft-paper flex items-center justify-center px-4 py-12">
      <AuthBackground />
      <div className="relative z-10 max-w-md w-full bg-[#fffdf9] border border-[#d6be9c] rounded-3xl p-8 text-center space-y-5 shadow-[0_24px_60px_-12px_rgba(68,37,12,0.36)]">
        <img
          src="/logo.jpg"
          alt="Ding Dang Crochet Logo"
          className="w-20 h-20 mx-auto rounded-full object-cover border border-outline-variant shadow-sm"
        />

        {status === 'loading' && (
          <>
            <h1 className="font-display text-2xl font-bold text-on-surface">
              Đang kích hoạt tài khoản...
            </h1>
            <p className="text-sm text-on-surface-variant">{message}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <span className="w-12 h-12 mx-auto rounded-full bg-secondary-container text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px]">check_circle</span>
            </span>
            <h1 className="font-display text-2xl font-bold text-secondary">Xác nhận thành công!</h1>
            <p className="text-sm text-on-surface-variant">{message}</p>
            <p className="text-xs text-outline">Đang tự động chuyển bạn vào cửa hàng...</p>
          </>
        )}

        {status === 'error' && (
          <>
            <span className="w-12 h-12 mx-auto rounded-full bg-error-container text-error flex items-center justify-center">
              <span className="material-symbols-outlined text-[28px]">error</span>
            </span>
            <h1 className="font-display text-2xl font-bold text-error">Không thể xác nhận</h1>
            <p className="text-sm text-on-surface-variant">{message}</p>
            <button
              type="button"
              onClick={() => onNavigate('/auth')}
              className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-bold text-sm"
            >
              Quay lại trang Đăng nhập
            </button>
          </>
        )}
      </div>
    </div>
  );
}
