import type {
  AppSettings,
  AuditLog,
  BackupFileInfo,
  Bill,
  Customer,
  CustomerDevice,
  DashboardStats,
  Payment,
  Product,
  ReportsPayload,
  StockMovement,
} from '../types';

declare global {
  interface Window {
    electronAPI?: {
      isDesktop: boolean;
      invoke: <T = unknown>(channel: string, payload?: unknown) => Promise<T>;
      pickBackupFolder: () => Promise<string | null>;
      savePdfBytes: (filename: string, base64Data: string) => Promise<{ saved: boolean; filePath?: string }>;
      printCurrentWindow: () => Promise<void>;
    };
  }
}

export function isElectronDesktop(): boolean {
  return Boolean(window.electronAPI?.isDesktop);
}

async function req<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

async function call<T>(channel: string, payload: unknown, httpFallback: () => Promise<T>): Promise<T> {
  if (window.electronAPI?.invoke) {
    return window.electronAPI.invoke<T>(channel, payload);
  }
  return httpFallback();
}

export const api = {
  getDashboard: () =>
    call<DashboardStats>('db:dashboard', undefined, () => req('/api/dashboard')),

  getSettings: () =>
    call<AppSettings>('db:settings:get', undefined, () => req('/api/settings')),

  updateSettings: (patch: Partial<AppSettings>) =>
    call<AppSettings>('db:settings:update', patch, () =>
      req('/api/settings', { method: 'PUT', body: JSON.stringify(patch) })
    ),

  verifyPin: (pin: string) =>
    call<{ ok: boolean }>('db:security:verifyPin', { pin }, () =>
      req('/api/security/verify-pin', { method: 'POST', body: JSON.stringify({ pin }) })
    ),

  setPin: (newPin: string | null, currentPin?: string) =>
    call<{ ok: boolean; message: string }>('db:security:setPin', { newPin, currentPin }, () =>
      req('/api/security/set-pin', { method: 'POST', body: JSON.stringify({ newPin, currentPin }) })
    ),

  checkIntegrity: () =>
    call<{ ok: boolean; details: string[]; dbPath: string; dataDir: string; migrations: Array<{ version: number; name: string; applied_at: string }> }>(
      'db:maintenance:integrity',
      undefined,
      () => req('/api/maintenance/integrity')
    ),

  clearAllRecords: () =>
    call<{ ok: boolean }>('db:maintenance:clearAll', undefined, () =>
      req('/api/maintenance/clear-all', { method: 'POST' })
    ),

  uploadMedia: (dataUrl: string, folder: 'products' | 'customers' | 'devices' | 'branding', filename: string) =>
    call<{ url: string }>('media:upload', { dataUrl, folder, filename }, () =>
      req('/api/media/upload', { method: 'POST', body: JSON.stringify({ dataUrl, folder, filename }) })
    ),

  listProducts: (search = '', category = '') =>
    call<Product[]>('db:products:list', { search, category }, () =>
      req(`/api/products?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}`)
    ),

  createProduct: (input: Partial<Product>) =>
    call<Product>('db:products:create', input, () =>
      req('/api/products', { method: 'POST', body: JSON.stringify(input) })
    ),

  updateProduct: (id: number, input: Partial<Product>) =>
    call<Product>('db:products:update', { id, input }, () =>
      req(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(input) })
    ),

  deleteProduct: (id: number) =>
    call<{ ok: boolean }>('db:products:delete', { id }, () =>
      req(`/api/products/${id}`, { method: 'DELETE' })
    ),

  adjustStock: (id: number, qtyChange: number, reason: string, notes: string) =>
    call<Product>('db:products:adjustStock', { id, qtyChange, reason, notes }, () =>
      req(`/api/products/${id}/stock`, { method: 'POST', body: JSON.stringify({ qtyChange, reason, notes }) })
    ),

  listStockMovements: (productId?: number) =>
    call<StockMovement[]>('db:stock:movements', { productId }, () =>
      req(`/api/stock-movements${productId ? `?productId=${productId}` : ''}`)
    ),

  listCustomers: (search = '') =>
    call<Customer[]>('db:customers:list', { search }, () =>
      req(`/api/customers?search=${encodeURIComponent(search)}`)
    ),

  getCustomerProfile: (id: number) =>
    call<{ customer: Customer; devices: CustomerDevice[]; bills: Bill[]; payments: Payment[] }>(
      'db:customers:profile',
      { id },
      () => req(`/api/customers/${id}`)
    ),

  createCustomer: (input: Partial<Customer>) =>
    call<Customer>('db:customers:create', input, () =>
      req('/api/customers', { method: 'POST', body: JSON.stringify(input) })
    ),

  updateCustomer: (id: number, input: Partial<Customer>) =>
    call<Customer>('db:customers:update', { id, input }, () =>
      req(`/api/customers/${id}`, { method: 'PUT', body: JSON.stringify(input) })
    ),

  deleteCustomer: (id: number) =>
    call<{ ok: boolean }>('db:customers:delete', { id }, () =>
      req(`/api/customers/${id}`, { method: 'DELETE' })
    ),

  addDevice: (customerId: number, input: Partial<CustomerDevice>) =>
    call<CustomerDevice>('db:devices:add', { customerId, input }, () =>
      req(`/api/customers/${customerId}/devices`, { method: 'POST', body: JSON.stringify(input) })
    ),

  updateDevice: (customerId: number, deviceId: number, input: Partial<CustomerDevice>) =>
    call<CustomerDevice>('db:devices:update', { customerId, deviceId, input }, () =>
      req(`/api/customers/${customerId}/devices/${deviceId}`, { method: 'PUT', body: JSON.stringify(input) })
    ),

  deleteDevice: (customerId: number, deviceId: number) =>
    call<{ ok: boolean }>('db:devices:delete', { customerId, deviceId }, () =>
      req(`/api/customers/${customerId}/devices/${deviceId}`, { method: 'DELETE' })
    ),

  searchDevices: (q: string) =>
    call<Array<CustomerDevice & { customer_name: string; customer_code: string; customer_phone: string }>>(
      'db:devices:search',
      { q },
      () => req(`/api/devices/search?q=${encodeURIComponent(q)}`)
    ),

  listBills: (params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    customerId?: number;
    dateFrom?: string;
    dateTo?: string;
  }) =>
    call<{ items: Bill[]; total: number; page: number; pageSize: number; totalPages: number }>(
      'db:bills:list',
      params,
      () => {
        const sp = new URLSearchParams();
        Object.entries(params).forEach(([k, v]) => {
          if (v !== undefined && v !== '') sp.set(k, String(v));
        });
        return req(`/api/bills?${sp.toString()}`);
      }
    ),

  getBillDetail: (id: number) =>
    call<Bill>('db:bills:detail', { id }, () => req(`/api/bills/${id}`)),

  createBill: (input: {
    customer_id: number;
    items: Array<{ product_id: number; quantity: number; unit_price?: number; discount_amount?: number }>;
    bill_discount_amount?: number;
    bill_discount_percent?: number;
    tax_percent?: number;
    amount_paid: number;
    payment_method: string;
    notes?: string;
  }) =>
    call<Bill>('db:bills:create', input, () =>
      req('/api/bills', { method: 'POST', body: JSON.stringify(input) })
    ),

  listPayments: (limit = 100) =>
    call<Payment[]>('db:payments:list', { limit }, () => req(`/api/payments?limit=${limit}`)),

  receivePayment: (input: {
    customer_id: number;
    bill_ids?: number[];
    amount: number;
    payment_method: string;
    is_advance?: boolean;
    notes?: string;
  }) =>
    call<{ payments: Payment[]; updatedCustomer: Customer }>('db:payments:receive', input, () =>
      req('/api/payments', { method: 'POST', body: JSON.stringify(input) })
    ),

  reversePayment: (id: number, reason: string) =>
    call<Payment>('db:payments:reverse', { id, reason }, () =>
      req(`/api/payments/${id}/reverse`, { method: 'POST', body: JSON.stringify({ reason }) })
    ),

  listAuditLogs: (limit = 100) =>
    call<AuditLog[]>('db:audit:list', { limit }, () => req(`/api/audit-logs?limit=${limit}`)),

  getReports: (dateFrom?: string, dateTo?: string) =>
    call<ReportsPayload>('db:reports', { dateFrom, dateTo }, () => {
      const sp = new URLSearchParams();
      if (dateFrom) sp.set('dateFrom', dateFrom);
      if (dateTo) sp.set('dateTo', dateTo);
      return req(`/api/reports?${sp.toString()}`);
    }),

  listBackups: () =>
    call<{ folder: string; files: BackupFileInfo[] }>('backup:list', undefined, () => req('/api/backups')),

  createBackup: () =>
    call<BackupFileInfo>('backup:create', undefined, () => req('/api/backups/create', { method: 'POST' })),

  restoreBackup: (payload: { filename?: string; zipBase64?: string }) =>
    call<{ ok: boolean; message: string }>('backup:restore', payload, () =>
      req('/api/backups/restore', { method: 'POST', body: JSON.stringify(payload) })
    ),

  recognizeProductOnline: (imageDataUrl: string) =>
    req<{
      suggestedName?: string;
      suggestedCategory?: string;
      suggestedBrand?: string;
      suggestedModel?: string;
      detectedColor?: string;
      characteristics?: string;
      confidenceNote?: string;
      isAiSuggestion: boolean;
      source: string;
    }>('/api/ai/recognize-product', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl }),
    }),
};

export function formatMoney(amount: number, currencySymbol = 'Rs.'): string {
  const num = Number(amount || 0);
  const formatted = num.toLocaleString('en-PK', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${currencySymbol} ${formatted}`;
}

export function formatDate(isoOrSqlite: string, format: AppSettings['dateFormat'] = 'DD/MM/YYYY'): string {
  if (!isoOrSqlite) return '—';
  const normalized = isoOrSqlite.includes('T') ? isoOrSqlite : isoOrSqlite.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrSqlite;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  if (format === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (format === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateTime(isoOrSqlite: string, format: AppSettings['dateFormat'] = 'DD/MM/YYYY'): string {
  if (!isoOrSqlite) return '—';
  const normalized = isoOrSqlite.includes('T') ? isoOrSqlite : isoOrSqlite.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrSqlite;
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${formatDate(isoOrSqlite, format)} ${time}`;
}
