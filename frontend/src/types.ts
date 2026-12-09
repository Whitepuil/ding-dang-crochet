export interface User {
  id: number;
  username?: string;
  email: string;
  full_name: string;
  phone?: string;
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
  total_vnd: number;
  items: OrderItem[];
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
