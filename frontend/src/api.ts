import type { AuditLog, BlogPost, Order, OrderPaymentStatus, Product, User } from './types';

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'fetch');
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include', // Always send/receive HttpOnly cookie (ddc_auth)
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      data
    );
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; service: string; environment: string }>('/api/health'),

  register: (payload: {
    username: string;
    email: string;
    full_name: string;
    phone: string;
    password: string;
  }) =>
    request<{ message: string; username: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { identifier?: string; email?: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    request<{ message: string }>('/api/auth/logout', {
      method: 'POST',
    }),

  googleAuth: (idToken: string) =>
    request<{
      status: 'authenticated' | 'verification_required';
      user?: User;
      message?: string;
      email?: string;
    }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ id_token: idToken }),
    }),

  verifyGoogle: (token: string) =>
    request<{ message: string; user: User }>(
      `/api/auth/verify-google?token=${encodeURIComponent(token)}`
    ),

  forgotRequest: (identifier: string) =>
    request<{ masked_email: string; cooldown_seconds: number; message: string }>(
      '/api/auth/forgot/request',
      {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      }
    ),

  forgotVerify: (identifier: string, otp: string) =>
    request<{ verified: boolean; message: string }>('/api/auth/forgot/verify', {
      method: 'POST',
      body: JSON.stringify({ identifier, otp }),
    }),

  forgotReset: (identifier: string, otp: string, new_password: string) =>
    request<{ message: string }>('/api/auth/forgot/reset', {
      method: 'POST',
      body: JSON.stringify({ identifier, otp, new_password }),
    }),

  me: () => request<{ user: User }>('/api/auth/me'),
  updateProfile: (payload: {
    full_name: string;
    phone: string;
    default_address: string;
    default_province: string;
    default_ward: string;
  }) =>
    request<{ message: string; user: User }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ message: string }>('/api/auth/password', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  listUsers: () => request<{ users: User[] }>('/api/admin/users'),
  listAuditLogs: (params?: { status?: string; action?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.action) qs.set('action', params.action);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<{ logs: AuditLog[] }>(`/api/admin/audit-logs${q ? `?${q}` : ''}`);
  },

  listProducts: (category?: string) => {
    const query = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
    return request<{ products: Product[] }>(`/api/products${query}`);
  },
  getProduct: (id: number) => request<{ product: Product }>(`/api/products/${id}`),
  createProduct: (payload: {
    name: string;
    category: string;
    description: string;
    price_vnd: number;
    stock: number;
    image_url: string;
    images: string[];
  }) =>
    request<{ product: Product }>('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProduct: (
    id: number,
    payload: {
      name: string;
      category: string;
      description: string;
      price_vnd: number;
      stock: number;
      image_url: string;
      images: string[];
    }
  ) =>
    request<{ product: Product }>(`/api/admin/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProduct: (id: number) =>
    request<{ message: string }>(`/api/admin/products/${id}`, {
      method: 'DELETE',
    }),

  createOrder: (payload: {
    shipping_address: string;
    phone: string;
    payment_method?: 'cod' | 'vietqr';
    items: { product_id: number; quantity: number }[];
  }) =>
    request<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listOrders: () => request<{ orders: Order[] }>('/api/orders'),
  getOrderPaymentStatus: (id: number) =>
    request<OrderPaymentStatus>(`/api/orders/${id}/payment-status`),
  cancelOrder: (id: number) =>
    request<{ message: string; id: number; status: string }>(`/api/orders/${id}/cancel`, {
      method: 'POST',
    }),
  updateOrderStatus: (id: number, status: string, payment_status?: string) =>
    request<{ message: string; id: number; status: string; payment_status: string }>(
      `/api/admin/orders/${id}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(payment_status ? { status, payment_status } : { status }),
      }
    ),

  listPosts: (category?: string) => {
    const query = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
    return request<{ posts: BlogPost[] }>(`/api/posts${query}`);
  },
  createPost: (payload: {
    title: string;
    category: string;
    excerpt: string;
    content: string;
    image_url: string;
    read_minutes: number;
  }) =>
    request<{ post: BlogPost }>('/api/admin/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePost: (id: number) =>
    request<{ message: string }>(`/api/admin/posts/${id}`, {
      method: 'DELETE',
    }),

  uploadImage: async (file: File): Promise<{ url: string; filename: string }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'fetch',
      },
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Upload failed (${res.status})`);
    }
    return data as { url: string; filename: string };
  },
};
