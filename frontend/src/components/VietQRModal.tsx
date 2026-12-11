import { useEffect, useState } from 'react';
import { api, formatVND } from '../api';
import type { OrderPaymentStatus } from '../types';

interface VietQRModalProps {
  orderId: number;
  initialData: OrderPaymentStatus;
  onClose: () => void;
  onPaid: () => void;
}

export default function VietQRModal({
  orderId,
  initialData,
  onClose,
  onPaid,
}: VietQRModalProps) {
  const [info, setInfo] = useState<OrderPaymentStatus>(initialData);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const isPaid = info.payment_status === 'paid';

  useEffect(() => {
    if (isPaid) return;
    let active = true;
    const poll = async () => {
      try {
        setChecking(true);
        const latest = await api.getOrderPaymentStatus(orderId);
        if (!active) return;
        setInfo(latest);
        if (latest.payment_status === 'paid') {
          onPaid();
        }
      } catch {
        // Ignore transient network errors while polling
      } finally {
        if (active) setChecking(false);
      }
    };

    const timer = window.setInterval(poll, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [orderId, isPaid, onPaid]);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest border border-outline-variant rounded-3xl max-w-lg w-full p-6 md:p-8 shadow-2xl relative max-h-[92vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="absolute top-4 right-4 p-2 rounded-full text-on-surface-variant hover:bg-surface-container transition-colors"
        >
          <span className="material-symbols-outlined text-[22px]">close</span>
        </button>

        {isPaid ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center shadow-inner">
              <span className="material-symbols-outlined text-[46px]">check_circle</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-emerald-800">
              Thanh toán thành công!
            </h2>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              Hệ thống đã tự động xác nhận khoản chuyển khoản{' '}
              <strong className="text-on-surface">{formatVND(info.total_vnd)}</strong> cho đơn hàng{' '}
              <strong className="text-primary">#{info.id} ({info.payment_code})</strong>.
              <br />
              Email xác nhận đã được gửi tới hộp thư của bạn.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-7 py-3 rounded-full bg-primary text-on-primary font-bold hover:opacity-95 transition-opacity"
            >
              Hoàn tất &amp; Xem đơn hàng
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold mb-2">
                <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                VietQR — Xác nhận tự động 24/7
              </span>
              <h2 className="font-display text-2xl font-bold text-on-surface">
                Quét mã thanh toán đơn #{info.id}
              </h2>
              <p className="text-xs text-on-surface-variant mt-1">
                Mở ứng dụng ngân hàng bất kỳ để quét mã. Giữ nguyên nội dung chuyển khoản để hệ thống tự động xác nhận.
              </p>
            </div>

            {info.vietqr_url ? (
              <div className="bg-white p-3 rounded-2xl border border-outline-variant/80 flex justify-center shadow-sm">
                <img
                  src={info.vietqr_url}
                  alt={`Mã VietQR cho đơn ${info.payment_code}`}
                  className="w-64 h-64 object-contain"
                />
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm text-center">
                Chưa có ảnh QR. Vui lòng chuyển khoản thủ công theo thông tin bên dưới.
              </div>
            )}

            <div className="rounded-2xl bg-surface-container-low border border-outline-variant/60 p-4 space-y-2.5 text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-on-surface-variant">Ngân hàng</span>
                <span className="font-bold text-on-surface">{info.bank_id || 'MB'}</span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-on-surface-variant">Số tài khoản</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-on-surface font-mono">{info.account_no}</span>
                  {info.account_no && (
                    <button
                      type="button"
                      onClick={() => copyText('acc', info.account_no || '')}
                      className="text-xs font-bold px-2.5 py-1 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary transition-colors"
                    >
                      {copiedField === 'acc' ? 'Đã chép' : 'Chép'}
                    </button>
                  )}
                </div>
              </div>
              {info.account_name && (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-on-surface-variant">Chủ tài khoản</span>
                  <span className="font-bold text-on-surface">{info.account_name}</span>
                </div>
              )}
              <div className="flex justify-between items-center gap-2">
                <span className="text-on-surface-variant">Số tiền</span>
                <span className="font-extrabold text-primary text-base">
                  {formatVND(info.total_vnd)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 pt-1 border-t border-outline-variant/50">
                <span className="text-on-surface-variant">Nội dung CK</span>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-primary font-mono text-base">
                    {info.payment_code}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('code', info.payment_code)}
                    className="text-xs font-bold px-2.5 py-1 rounded-full bg-primary/15 text-primary hover:bg-primary hover:text-on-primary transition-colors"
                  >
                    {copiedField === 'code' ? 'Đã chép' : 'Chép'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 py-2.5 px-4 rounded-2xl bg-primary-fixed/45 border border-primary/25 text-on-primary-fixed text-xs font-semibold">
              <span
                className={`inline-block w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin ${
                  checking ? 'opacity-100' : 'opacity-80'
                }`}
              />
              <span>Đang chờ thanh toán... Màn hình sẽ tự động cập nhật sau khi nhận tiền.</span>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="text-sm font-bold px-5 py-2.5 rounded-full border border-outline-variant text-on-surface-variant hover:text-on-surface transition-colors"
              >
                Thanh toán sau (xem trong Tài khoản)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
