import type { AppLanguage } from '../types';

export const TRANSLATIONS: Record<
  AppLanguage,
  {
    dashboard: string;
    newBill: string;
    products: string;
    customers: string;
    receivePayment: string;
    billingHistory: string;
    reports: string;
    backup: string;
    settings: string;
    calculator: string;
    addProduct: string;
    addCustomer: string;
    searchPlaceholder: string;
    totalProducts: string;
    totalCustomers: string;
    totalStockQty: string;
    totalStockValue: string;
    todaysSales: string;
    totalReceived: string;
    totalOutstanding: string;
    todaysBills: string;
    partiallyPaid: string;
    unpaidBills: string;
  }
> = {
  en: {
    dashboard: 'Dashboard',
    newBill: 'New Bill',
    products: 'Products & Stock',
    customers: 'Customers & Devices',
    receivePayment: 'Receive Payment',
    billingHistory: 'Billing History',
    reports: 'Reports',
    backup: 'Backup & Restore',
    settings: 'Settings',
    calculator: 'Calculator',
    addProduct: 'Add Product',
    addCustomer: 'Add Customer',
    searchPlaceholder: 'Search products, codes, customers, phones, or IMEI...',
    totalProducts: 'Total Products',
    totalCustomers: 'Total Customers',
    totalStockQty: 'Total Stock Qty',
    totalStockValue: 'Total Stock Value',
    todaysSales: "Today's Sales",
    totalReceived: 'Amount Received',
    totalOutstanding: 'Customer Outstanding',
    todaysBills: "Today's Bills",
    partiallyPaid: 'Partially Paid Bills',
    unpaidBills: 'Unpaid Bills',
  },
  ur: {
    dashboard: 'ڈیش بورڈ',
    newBill: 'نیا بل',
    products: 'پروڈکٹس اور اسٹاک',
    customers: 'کسٹمرز اور ڈیوائسز',
    receivePayment: 'ادائیگی وصول کریں',
    billingHistory: 'بل ہسٹری',
    reports: 'رپورٹس',
    backup: 'بیک اپ اور بحالی',
    settings: 'سیٹنگز',
    calculator: 'کیلکولیٹر',
    addProduct: 'پروڈکٹ شامل کریں',
    addCustomer: 'کسٹمر شامل کریں',
    searchPlaceholder: 'پروڈکٹ، کوڈ، کسٹمر، فون یا آئی ایم ای آئی تلاش کریں...',
    totalProducts: 'کل پروڈکٹس',
    totalCustomers: 'کل کسٹمرز',
    totalStockQty: 'کل اسٹاک مقدار',
    totalStockValue: 'کل اسٹاک مالیت',
    todaysSales: 'آج کی فروخت',
    totalReceived: 'وصول شدہ رقم',
    totalOutstanding: 'بقایا واجبات',
    todaysBills: 'آج کے بل',
    partiallyPaid: 'جزوی ادا شدہ بل',
    unpaidBills: 'بغیر ادائیگی بل',
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    newBill: 'नया बिल',
    products: 'प्रोडक्ट और स्टॉक',
    customers: 'ग्राहक और डिवाइस',
    receivePayment: 'भुगतान प्राप्त करें',
    billingHistory: 'बिल इतिहास',
    reports: 'रिपोर्ट्स',
    backup: 'बैकअप और रीस्टोर',
    settings: 'सेटिंग्स',
    calculator: 'कैलकुलेटर',
    addProduct: 'प्रोडक्ट जोड़ें',
    addCustomer: 'ग्राहक जोड़ें',
    searchPlaceholder: 'प्रोडक्ट, कोड, ग्राहक, फोन या IMEI खोजें...',
    totalProducts: 'कुल प्रोडक्ट',
    totalCustomers: 'कुल ग्राहक',
    totalStockQty: 'कुल स्टॉक मात्रा',
    totalStockValue: 'कुल स्टॉक मूल्य',
    todaysSales: 'आज की बिक्री',
    totalReceived: 'प्राप्त राशि',
    totalOutstanding: 'बकाया राशि',
    todaysBills: 'आज के बिल',
    partiallyPaid: 'आंशिक भुगतान बिल',
    unpaidBills: 'बकाया बिल',
  },
};

export function t(lang: AppLanguage, key: keyof typeof TRANSLATIONS.en): string {
  return TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key];
}
