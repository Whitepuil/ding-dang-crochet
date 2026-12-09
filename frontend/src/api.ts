import type { BlogPost, Order, Product, User } from './types';

const TOKEN_KEY = 'ddc_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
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
    request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { identifier?: string; email?: string; password: string }) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  googleAuth: (idToken: string) =>
    request<{ token: string; user: User }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ id_token: idToken }),
    }),
  forgotPassword: (identifier: string) =>
    request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),
  me: () => request<{ user: User }>('/api/auth/me'),
  listUsers: () => request<{ users: User[] }>('/api/admin/users'),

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
    items: { product_id: number; quantity: number }[];
  }) =>
    request<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listOrders: () => request<{ orders: Order[] }>('/api/orders'),
  updateOrderStatus: (id: number, status: string) =>
    request<{ message: string; id: number; status: string }>(`/api/admin/orders/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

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
    const headers = new Headers();
    const token = getToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers,
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Upload failed (${res.status})`);
    }
    return data as { url: string; filename: string };
  },
};
