// Tipos globais TypeScript para o projeto

export interface ApiResponse<T = any> {
  message?: string;
  data?: T;
  error?: string;
  errors?: any[];
  timestamp?: string;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ============================================================================
// AUTH TYPES
// ============================================================================

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'SUPER_ADMIN' | 'STORE_ADMIN' | 'EMPLOYEE' | 'DRIVER' | 'CUSTOMER';
  storeId?: string;
  tenantId?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  message: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    storeId?: string;
  };
  accessToken: string;
  refreshToken: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  phone?: string;
  role?: 'CUSTOMER' | 'STORE_ADMIN';
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface RefreshTokenResponse {
  message: string;
  accessToken: string;
}

// ============================================================================
// STORE TYPES
// ============================================================================

export interface StoreCreateRequest {
  name: string;
  fantasyName?: string;
  description?: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  address?: string;
  addressNumber?: string;
  addressCity?: string;
  addressState?: string;
  addressZipCode?: string;
  template?: 'MODERN_RESTAURANT' | 'PIZZERIA' | 'SNACK_BAR' | 'BAKERY' | 'BURGER_SHOP' | 'CANDY_STORE' | 'MODERN_DELIVERY';
}

export interface StoreResponse {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  logoUrl?: string;
  bannerUrl?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PRODUCT TYPES
// ============================================================================

export interface CategoryCreateRequest {
  name: string;
  description?: string;
  imageUrl?: string;
  order?: number;
}

export interface ProductCreateRequest {
  categoryId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  promoPrice?: number;
  isAvailable?: boolean;
}

export interface ProductResponse {
  id: string;
  storeId: string;
  categoryId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  promoPrice?: number;
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductAddonRequest {
  productId?: string;
  name: string;
  price: number;
  isRequired?: boolean;
}

// ============================================================================
// ORDER TYPES
// ============================================================================

export interface OrderItemRequest {
  productId: string;
  quantity: number;
  addonIds?: string[];
  notes?: string;
}

export interface CreateOrderRequest {
  items: OrderItemRequest[];
  customerName: string;
  customerPhone: string;
  deliveryType: 'DELIVERY' | 'PICKUP';
  paymentMethod: 'CASH' | 'PIX' | 'CARD' | 'MERCADO_PAGO';
  deliveryAddressId?: string;
  deliveryAddress?: {
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
    zipCode: string;
    reference?: string;
  };
  needsChange?: boolean;
  changeFor?: number;
  notes?: string;
}

export interface OrderResponse {
  id: string;
  storeId: string;
  orderNumber: string;
  status: 'NEW' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'AWAITING_DRIVER' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELED';
  subtotal: number;
  deliveryFee: number;
  discount: number;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  deliveryType: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItemResponse[];
  delivery?: DeliveryResponse;
}

export interface OrderItemResponse {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
  addons: OrderItemAddonResponse[];
}

export interface OrderItemAddonResponse {
  id: string;
  addonId: string;
  price: number;
}

// ============================================================================
// DELIVERY TYPES
// ============================================================================

export interface DriverCreateRequest {
  name: string;
  phone: string;
  cpf: string;
  photoUrl?: string;
  vehicle?: string;
  licensePlate?: string;
}

export interface DriverResponse {
  id: string;
  storeId: string;
  name: string;
  phone: string;
  cpf: string;
  photoUrl?: string;
  vehicle?: string;
  status: 'AVAILABLE' | 'ON_DELIVERY' | 'UNAVAILABLE' | 'OFFLINE';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryResponse {
  id: string;
  orderId: string;
  driverId?: string;
  driver?: DriverResponse;
  status: 'PENDING' | 'ACCEPTED' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELED';
  deliveryFeeEarned?: number;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PAYMENT TYPES
// ============================================================================

export interface PaymentResponse {
  id: string;
  orderId: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
  paymentMethod: string;
  createdAt: string;
  updatedAt: string;
}

export interface MercadoPagoConfigRequest {
  code: string; // Authorization code from OAuth
}

export interface MercadoPagoConfigResponse {
  message: string;
  isConnected: boolean;
}

// ============================================================================
// PAGINATION
// ============================================================================

export interface PaginationQuery {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  search?: string;
}

export interface PaginationOptions {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export const parsePaginationQuery = (query: any): PaginationOptions => {
  const page = Math.max(1, parseInt(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(query.pageSize) || 10));
  const skip = (page - 1) * pageSize;

  return {
    page,
    pageSize,
    skip,
    take: pageSize,
  };
};

// ============================================================================
// ERROR TYPES
// ============================================================================

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public errorCode: string,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const ErrorCodes = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  EXTERNAL_SERVICE_ERROR: 'EXTERNAL_SERVICE_ERROR',
} as const;

// ============================================================================
// FILTER TYPES
// ============================================================================

export interface OrderFilterParams {
  status?: string;
  paymentStatus?: string;
  deliveryType?: string;
  startDate?: string;
  endDate?: string;
  minAmount?: number;
  maxAmount?: number;
}

export interface DriverFilterParams {
  status?: string;
  isActive?: boolean;
}

// ============================================================================
// DASHBOARD TYPES
// ============================================================================

export interface DashboardStats {
  ordersToday: number;
  ordersThisMonth: number;
  revenueToday: number;
  revenueThisMonth: number;
  averageOrderValue: number;
  totalCustomers: number;
  pendingOrders: number;
  completedOrders: number;
  canceledOrders: number;
}

export interface SuperAdminDashboardStats {
  totalStores: number;
  activeStores: number;
  suspendedStores: number;
  newStoresThisMonth: number;
  activeSubscriptions: number;
  canceledSubscriptions: number;
  monthlyRecurringRevenue: number;
  estimatedRevenue: number;
  totalOrders: number;
  totalUsers: number;
}
