import React, { useEffect, useState } from 'react';
import {
  Calculator,
  CreditCard,
  DatabaseBackup,
  FileBarChart2,
  FilePlus2,
  History,
  LayoutDashboard,
  Lock,
  Moon,
  Package,
  Search,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import type { AppLanguage, AppPage, AppSettings, Bill, DashboardStats } from './types';
import { api } from './lib/bridge';
import { t } from './lib/i18n';
import { DashboardView } from './components/DashboardView';
import { ProductsView } from './components/ProductsView';
import { CustomersView } from './components/CustomersView';
import { BillingView } from './components/BillingView';
import { PaymentsView } from './components/PaymentsView';
import { HistoryView } from './components/HistoryView';
import { ReportsView } from './components/ReportsView';
import { BackupView } from './components/BackupView';
import { SettingsView } from './components/SettingsView';
import { CalculatorModal } from './components/CalculatorModal';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';

const DEFAULT_SETTINGS: AppSettings = {
  businessName: 'VN Cart',
  businessSubtitle: 'Smart Business Manager Pro',
  businessAddress: '',
  businessPhone: '',
  businessWhatsapp: '',
  businessLogo: '/src/assets/images/vncart_app_logo_1796794221299.jpg',
  currencySymbol: 'Rs.',
  currencyCode: 'PKR',
  dateFormat: 'DD/MM/YYYY',
  invoicePrefix: 'INV',
  productPrefix: 'PRD',
  customerPrefix: 'CUS',
  paperSize: 'A4',
  selectedPrinter: 'System Default Printer',
  defaultDiscountPercent: 0,
  defaultTaxPercent: 0,
  allowPerItemDiscount: true,
  allowNegativeStock: false,
  lowStockThreshold: 5,
  receiptHeader: '',
  receiptFooter: '',
  language: 'en',
  theme: 'light',
  backupFolder: '',
  autoBackupEnabled: true,
  lastBackupAt: '',
  lastBackupStatus: 'Ready',
  lastBackupError: '',
  pinEnabled: false,
};

export default function App() {
  const [page, setPage] = useState<AppPage>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);

  const [locked, setLocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [calcOpen, setCalcOpen] = useState(false);
  const [reprintBill, setReprintBill] = useState<Bill | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [toast, setToast] = useState('');

  // Cross-page navigation signals
  const [prodAddTick, setProdAddTick] = useState(0);
  const [prodSearchTick, setProdSearchTick] = useState(0);
  const [custAddTick, setCustAddTick] = useState(0);
  const [custSearchTick, setCustSearchTick] = useState(0);
  const [targetCustomerId, setTargetCustomerId] = useState<number | undefined>(undefined);

  const syncTheme = (theme: AppSettings['theme']) => {
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  };

  const refreshAll = async () => {
    setLoadingDash(true);
    try {
      const [s, d] = await Promise.all([api.getSettings(), api.getDashboard()]);
      setSettings(s);
      syncTheme(s.theme);
      setStats(d);
      return s;
    } finally {
      setLoadingDash(false);
    }
  };

  useEffect(() => {
    refreshAll().then((s) => {
      if (s?.pinEnabled) setLocked(true);
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const handleNavigate = (
    nextPage: AppPage,
    options?: { openAdd?: boolean; focusSearch?: boolean; customerId?: number }
  ) => {
    setPage(nextPage);
    if (nextPage === 'products') {
      if (options?.openAdd) setProdAddTick((n) => n + 1);
      if (options?.focusSearch) setProdSearchTick((n) => n + 1);
    }
    if (nextPage === 'customers') {
      if (options?.openAdd) setCustAddTick((n) => n + 1);
      if (options?.focusSearch) setCustSearchTick((n) => n + 1);
      if (options?.customerId) setTargetCustomerId(options.customerId);
    }
    if (nextPage === 'payments' && options?.customerId) {
      setTargetCustomerId(options.customerId);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.verifyPin(pinInput);
    if (res.ok) {
      setLocked(false);
      setPinInput('');
      setPinError('');
    } else {
      setPinError('Incorrect PIN. Please try again.');
    }
  };

  const toggleTheme = async () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    syncTheme(nextTheme);
    const updated = await api.updateSettings({ theme: nextTheme });
    setSettings(updated);
  };

  const changeLang = async (lang: AppLanguage) => {
    const updated = await api.updateSettings({ language: lang });
    setSettings(updated);
  };

  const handleQuickBackup = async () => {
    try {
      const info = await api.createBackup();
      showToast(`Backup saved: ${info.filename}`);
      refreshAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed');
    }
  };

  const navItems: Array<{ key: AppPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'dashboard', label: t(settings.language, 'dashboard'), icon: LayoutDashboard },
    { key: 'billing', label: t(settings.language, 'newBill'), icon: FilePlus2 },
    { key: 'products', label: t(settings.language, 'products'), icon: Package },
    { key: 'customers', label: t(settings.language, 'customers'), icon: Users },
    { key: 'payments', label: t(settings.language, 'receivePayment'), icon: CreditCard },
    { key: 'history', label: t(settings.language, 'billingHistory'), icon: History },
    { key: 'reports', label: t(settings.language, 'reports'), icon: FileBarChart2 },
    { key: 'backup', label: t(settings.language, 'backup'), icon: DatabaseBackup },
    { key: 'settings', label: t(settings.language, 'settings'), icon: Settings },
  ];

  if (locked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5 text-center"
        >
          <img
            src={settings.businessLogo || '/src/assets/images/vncart_app_logo_1796794221299.jpg'}
            alt="VN Cart"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl mx-auto object-cover border border-slate-200"
          />
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">{settings.businessName}</h1>
            <p className="text-xs text-slate-500 mt-1">Enter your local security PIN to unlock</p>
          </div>
          <input
            type="password"
            autoFocus
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="••••"
            className="w-full text-center text-2xl tracking-[0.4em] font-mono px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          />
          {pinError && <p className="text-xs text-rose-600">{pinError}</p>}
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700"
          >
            Unlock Application
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between no-print">
        <div>
          {/* Brand Logo */}
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
            <img
              src={settings.businessLogo || '/src/assets/images/vncart_app_logo_1796794221299.jpg'}
              alt={settings.businessName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-bold text-base text-slate-900 dark:text-white truncate">{settings.businessName}</div>
              <div className="text-[11px] text-slate-500 truncate">Smart Business Manager</div>
            </div>
          </div>

          {/* Navigation */}
          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = page === item.key;
              const isBillingBtn = item.key === 'billing';
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleNavigate(item.key)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : isBillingBtn
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Utility Row */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {settings.theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {settings.theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          {settings.pinEnabled && (
            <button
              type="button"
              onClick={() => setLocked(true)}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Lock App"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-6 no-print">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            {navItems.find((n) => n.key === page)?.label}
          </h1>

          {/* Global Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!globalSearch.trim()) return;
              const q = globalSearch.trim().toUpperCase();
              if (q.startsWith(settings.customerPrefix) || /^\d{4,}$/.test(q.replace(/[-+]/g, ''))) {
                setPage('customers');
              } else {
                setPage('products');
              }
            }}
            className="flex-1 max-w-md relative hidden md:block"
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={t(settings.language, 'searchPlaceholder')}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </form>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={settings.language}
              onChange={(e) => changeLang(e.target.value as AppLanguage)}
              aria-label="Language"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              <option value="en">EN</option>
              <option value="ur">اردو</option>
              <option value="hi">हिन्दी</option>
            </select>
            <button
              type="button"
              onClick={() => setCalcOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600 whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5" />
              {t(settings.language, 'calculator')}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 overflow-y-auto">
          {toast && (
            <div className="mb-4 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-md no-print">
              {toast}
            </div>
          )}

          {page === 'dashboard' && (
            <DashboardView
              stats={stats}
              settings={settings}
              loading={loadingDash}
              onNavigate={handleNavigate}
              onOpenCalculator={() => setCalcOpen(true)}
              onReprintBill={async (b) => {
                const full = await api.getBillDetail(b.id);
                setReprintBill(full);
              }}
              onQuickBackup={handleQuickBackup}
            />
          )}

          {page === 'billing' && (
            <BillingView
              settings={settings}
              onOpenCalculator={() => setCalcOpen(true)}
              onBillCompleted={refreshAll}
            />
          )}

          {page === 'products' && (
            <ProductsView
              settings={settings}
              openAddSignal={prodAddTick > 0}
              focusSearchSignal={prodSearchTick > 0}
              initialSearch={globalSearch}
              onChanged={refreshAll}
            />
          )}

          {page === 'customers' && (
            <CustomersView
              settings={settings}
              openAddSignal={custAddTick > 0}
              focusSearchSignal={custSearchTick > 0}
              selectedCustomerIdSignal={targetCustomerId}
              initialSearch={globalSearch}
              onNavigate={handleNavigate}
              onChanged={refreshAll}
            />
          )}

          {page === 'payments' && (
            <PaymentsView
              settings={settings}
              preselectedCustomerId={targetCustomerId}
              onChanged={refreshAll}
            />
          )}

          {page === 'history' && <HistoryView settings={settings} />}

          {page === 'reports' && <ReportsView settings={settings} />}

          {page === 'backup' && (
            <BackupView
              settings={settings}
              onSettingsUpdated={(s) => {
                setSettings(s);
                syncTheme(s.theme);
              }}
              onRestored={refreshAll}
            />
          )}

          {page === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdated={(s) => {
                setSettings(s);
                syncTheme(s.theme);
              }}
              onDataReset={refreshAll}
            />
          )}
        </main>
      </div>

      <CalculatorModal open={calcOpen} onClose={() => setCalcOpen(false)} />

      {reprintBill && (
        <ReceiptPreviewModal
          bill={reprintBill}
          settings={settings}
          isReprint
          onClose={() => setReprintBill(null)}
        />
      )}
    </div>
  );
}
