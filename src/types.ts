export type ThemeMode = 'light' | 'dark';
export type AppLanguage = 'en' | 'ur' | 'hi';
export type PaperSize = 'A4' | '80mm' | '58mm';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface AppSettings {
  businessName: string;
  businessSubtitle: string;
  businessAddress: string;
  businessPhone: string;
  businessWhatsapp: string;
  businessLogo: string;
  currencySymbol: string;
  currencyCode: string;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  invoicePrefix: string;
  productPrefix: string;
  customerPrefix: string;
  paperSize: PaperSize;
  selectedPrinter: string;
  defaultDiscountPercent: number;
  defaultTaxPercent: number;
  allowPerItemDiscount: boolean;
  allowNegativeStock: boolean;
  lowStockThreshold: number;
  receiptHeader: string;
  receiptFooter: string;
  language: AppLanguage;
  theme: ThemeMode;
  backupFolder: string;
  autoBackupEnabled: boolean;
  lastBackupAt: string;
  lastBackupStatus: string;
  lastBackupError: string;
  pinEnabled: boolean;
  hasPinConfigured?: boolean;
}

export interface Product {
  id: number;
  product_code: string;
  barcode: string;
  name: string;
  brand: string;
  model: string;
  category: string;
  color: string;
  description: string;
  images: string[];
  purchase_price: number;
  selling_price: number;
  stock_qty: number;
  min_stock_alert: number;
  supplier_info: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_code: string;
  product_name: string;
  qty_change: number;
  previous_qty: number;
  new_qty: number;
  reason: string;
  reference_bill_no: string;
  notes: string;
  created_at: string;
}

export interface CustomerDevice {
  id: number;
  customer_id: number;
  device_name: string;
  brand: string;
  model: string;
  color: string;
  imei_or_serial: string;
  condition: string;
  purchase_or_service_date: string;
  warranty_info: string;
  reported_issue: string;
  service_notes: string;
  related_product_code: string;
  primary_image: string;
  attachments: string[];
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  customer_code: string;
  full_name: string;
  primary_phone: string;
  secondary_phone: string;
  whatsapp_number: string;
  address: string;
  city: string;
  profile_image: string;
  notes: string;
  created_at: string;
  updated_at: string;
  total_billed: number;
  total_paid: number;
  outstanding_balance: number;
  device_count?: number;
  devices?: CustomerDevice[];
}

export interface BillItem {
  id?: number;
  bill_id?: number;
  product_id: number;
  product_code: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  line_total: number;
}

export interface Bill {
  id: number;
  invoice_no: string;
  customer_id: number;
  customer_code: string;
  customer_name: string;
  customer_phone: string;
  subtotal: number;
  discount_total: number;
  tax_percent: number;
  tax_amount: number;
  previous_balance_snapshot: number;
  final_total: number;
  amount_paid: number;
  remaining_balance: number;
  payment_status: PaymentStatus;
  payment_method: string;
  notes: string;
  created_at: string;
  is_voided: number;
  items?: BillItem[];
  payments?: Payment[];
}

export interface Payment {
  id: number;
  receipt_no: string;
  customer_id: number;
  customer_name?: string;
  customer_code?: string;
  customer_phone?: string;
  bill_id: number | null;
  invoice_no: string;
  amount: number;
  payment_method: string;
  payment_type: 'sale' | 'receive' | 'advance' | 'reversal';
  notes: string;
  reversed_payment_id: number | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  action_type: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details_json: string;
  created_at: string;
}

export interface DashboardStats {
  totalProducts: number;
  totalCustomers: number;
  totalStockQty: number;
  totalStockValue: number;
  todaySales: number;
  totalAmountReceived: number;
  totalOutstandingBalance: number;
  todayBillsCount: number;
  partiallyPaidBillsCount: number;
  unpaidBillsCount: number;
  lowStockProducts: Product[];
  recentCustomers: Customer[];
  recentTransactions: Bill[];
  lastBill: Bill | null;
}

export interface BackupFileInfo {
  filename: string;
  fullPath: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ReportsPayload {
  summary: {
    totalSales: number;
    totalPaymentsReceived: number;
    totalOutstanding: number;
    totalDiscounts: number;
    totalTaxCollected: number;
    totalBills: number;
    stockCostValue: number;
    stockRetailValue: number;
  };
  dailySales: Array<{ date: string; bill_count: number; sales_total: number; received_total: number }>;
  monthlySales: Array<{ month: string; bill_count: number; sales_total: number; received_total: number }>;
  topProducts: Array<{
    product_code: string;
    product_name: string;
    total_qty: number;
    total_revenue: number;
  }>;
  lowStockItems: Product[];
  outstandingCustomers: Customer[];
  recentPayments: Payment[];
}

export type AppPage =
  | 'dashboard'
  | 'billing'
  | 'products'
  | 'customers'
  | 'payments'
  | 'history'
  | 'reports'
  | 'backup'
  | 'settings';
