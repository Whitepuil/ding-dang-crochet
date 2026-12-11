export interface User {
  id: number;
  username?: string;
  email: string;
  full_name: string;
  phone?: string;
  default_address?: string;
  default_province?: string;
  default_ward?: string;
  has_password?: boolean;
  auth_provider?: 'local' | 'google';
  role: 'customer' | 'admin';
  created_at: string;
}

export interface Product {
  id: number;
  name: string;
  category: string;
  description: string;
  price_vnd: number;
  stock: number;
  image_url: string;
  images?: string[];
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: number;
  order_id: number;
  product_id: number;
  product_name: string;
  quantity: number;
  unit_price_vnd: number;
}

export interface Order {
  id: number;
  user_id: number;
  customer_email?: string;
  shipping_address: string;
  phone: string;
  status: string;
  payment_method: 'cod' | 'vietqr' | string;
  payment_status: 'unpaid' | 'paid' | 'refunded' | string;
  payment_code: string;
  paid_at?: string | null;
  total_vnd: number;
  vietqr_url?: string;
  bank_id?: string;
  account_no?: string;
  account_name?: string;
  items: OrderItem[];
  created_at: string;
}

export interface OrderPaymentStatus {
  id: number;
  status: string;
  payment_method: string;
  payment_status: string;
  payment_code: string;
  paid_at?: string | null;
  total_vnd: number;
  vietqr_url?: string;
  bank_id?: string;
  account_no?: string;
  account_name?: string;
}

export interface AuditLog {
  id: number;
  actor_id?: number | null;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  ip_address: string;
  status: 'success' | 'warning' | 'blocked';
  details: string;
  created_at: string;
}

export interface BlogPost {
  id: number;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  image_url: string;
  read_minutes: number;
  created_at: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}
