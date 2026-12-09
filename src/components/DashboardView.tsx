import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calculator,
  CreditCard,
  DatabaseBackup,
  FileBarChart2,
  FilePlus2,
  Package,
  PackagePlus,
  Printer,
  Receipt,
  Search,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { AppPage, AppSettings, Bill, DashboardStats } from '../types';
import { formatDateTime, formatMoney } from '../lib/bridge';
import { t } from '../lib/i18n';

interface DashboardViewProps {
  stats: DashboardStats | null;
  settings: AppSettings;
  loading: boolean;
  onNavigate: (page: AppPage, options?: { openAdd?: boolean; focusSearch?: boolean; customerId?: number }) => void;
  onOpenCalculator: () => void;
  onReprintBill: (bill: Bill) => void;
  onQuickBackup: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  stats,
  settings,
  loading,
  onNavigate,
  onOpenCalculator,
  onReprintBill,
  onQuickBackup,
}) => {
  const cur = settings.currencySymbol;
  const lang = settings.language;

  if (loading && !stats) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
      </div>
    );
  }

  const kpis = [
    {
      label: t(lang, 'todaysSales'),
      value: formatMoney(stats?.todaySales || 0, cur),
      accent: 'bg-blue-600 text-white',
      iconBg: 'bg-blue-500/20 text-white',
      icon: Receipt,
      featured: true,
    },
    {
      label: t(lang, 'totalReceived'),
      value: formatMoney(stats?.totalAmountReceived || 0, cur),
      accent: 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-slate-900 dark:text-white',
      iconBg: 'bg-emerald-600 text-white',
      icon: Wallet,
    },
    {
      label: t(lang, 'totalOutstanding'),
      value: formatMoney(stats?.totalOutstandingBalance || 0, cur),
      accent: 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-slate-900 dark:text-white',
      iconBg: 'bg-rose-600 text-white',
      icon: CreditCard,
    },
    {
      label: t(lang, 'totalStockValue'),
      value: formatMoney(stats?.totalStockValue || 0, cur),
      accent: 'bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-900 text-slate-900 dark:text-white',
      iconBg: 'bg-violet-600 text-white',
      icon: Package,
    },
    {
      label: t(lang, 'totalProducts'),
      value: String(stats?.totalProducts || 0),
      accent: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
      iconBg: 'bg-indigo-600 text-white',
      icon: Package,
    },
    {
      label: t(lang, 'totalCustomers'),
      value: String(stats?.totalCustomers || 0),
      accent: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
      iconBg: 'bg-teal-600 text-white',
      icon: Users,
    },
    {
      label: t(lang, 'totalStockQty'),
      value: String(stats?.totalStockQty || 0),
      accent: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
      iconBg: 'bg-sky-600 text-white',
      icon: Package,
    },
    {
      label: t(lang, 'todaysBills'),
      value: String(stats?.todayBillsCount || 0),
      accent: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
      iconBg: 'bg-blue-600 text-white',
      icon: Receipt,
    },
    {
      label: t(lang, 'partiallyPaid'),
      value: String(stats?.partiallyPaidBillsCount || 0),
      accent: 'bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-slate-900 dark:text-white',
      iconBg: 'bg-amber-600 text-white',
      icon: AlertTriangle,
    },
    {
      label: t(lang, 'unpaidBills'),
      value: String(stats?.unpaidBillsCount || 0),
      accent: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white',
      iconBg: 'bg-rose-600 text-white',
      icon: Receipt,
    },
  ];

  const quickActions = [
    {
      label: t(lang, 'newBill'),
      icon: FilePlus2,
      color: 'bg-blue-600 hover:bg-blue-700 text-white',
      onClick: () => onNavigate('billing'),
    },
    {
      label: t(lang, 'receivePayment'),
      icon: CreditCard,
      color: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      onClick: () => onNavigate('payments'),
    },
    {
      label: t(lang, 'addProduct'),
      icon: PackagePlus,
      color: 'bg-violet-600 hover:bg-violet-700 text-white',
      onClick: () => onNavigate('products', { openAdd: true }),
    },
    {
      label: t(lang, 'addCustomer'),
      icon: UserPlus,
      color: 'bg-teal-600 hover:bg-teal-700 text-white',
      onClick: () => onNavigate('customers', { openAdd: true }),
    },
    {
      label: 'Search Product',
      icon: Search,
      color: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-blue-400',
      onClick: () => onNavigate('products', { focusSearch: true }),
    },
    {
      label: 'Search Customer',
      icon: Users,
      color: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-teal-400',
      onClick: () => onNavigate('customers', { focusSearch: true }),
    },
    {
      label: 'View Reports',
      icon: FileBarChart2,
      color: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-indigo-400',
      onClick: () => onNavigate('reports'),
    },
    {
      label: 'Print Last Bill',
      icon: Printer,
      color: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-amber-400',
      onClick: () => {
        if (stats?.lastBill) onReprintBill(stats.lastBill);
        else onNavigate('history');
      },
    },
    {
      label: 'Backup Data',
      icon: DatabaseBackup,
      color: 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-emerald-400',
      onClick: onQuickBackup,
    },
    {
      label: t(lang, 'calculator'),
      icon: Calculator,
      color: 'bg-amber-500 hover:bg-amber-600 text-white',
      onClick: onOpenCalculator,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <section aria-label="Quick Actions">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Quick Actions</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Local SQLite Ledger · {settings.currencyCode} ({settings.currencySymbol})
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={qa.onClick}
                className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl font-semibold text-sm transition-transform active:scale-[0.99] whitespace-nowrap ${qa.color}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Colorful KPI Metrics Grid */}
      <section aria-label="Business Overview">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className={`rounded-xl p-4 ${kpi.accent}`}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`text-xs font-medium ${kpi.featured ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    {kpi.label}
                  </span>
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${kpi.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className={`text-xl font-bold font-mono tabular-nums truncate ${kpi.featured ? 'text-white' : ''}`}>
                  {kpi.value}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Lower Workspace Grid: Low Stock, Recent Transactions, Recent Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Transactions */}
        <section className="lg:col-span-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-semibold text-slate-900 dark:text-white">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View All <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Invoice</th>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="px-4 py-2.5 font-medium text-right">Total</th>
                  <th className="px-4 py-2.5 font-medium text-right">Due</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(stats?.recentTransactions || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">
                      No bills recorded yet. Click New Bill to start selling.
                    </td>
                  </tr>
                ) : (
                  (stats?.recentTransactions || []).map((bill) => (
                    <tr
                      key={bill.id}
                      onClick={() => onReprintBill(bill)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">{bill.invoice_no}</div>
                        <div className="text-[11px] text-slate-500">{formatDateTime(bill.created_at, settings.dateFormat)}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-white">{bill.customer_name}</div>
                        <div className="text-xs font-mono text-slate-500">{bill.customer_phone}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                        {formatMoney(bill.final_total, cur)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                        {formatMoney(bill.remaining_balance, cur)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold">
                        <span
                          className={
                            bill.payment_status === 'paid'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : bill.payment_status === 'partial'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }
                        >
                          {bill.payment_status === 'paid' ? 'Paid' : bill.payment_status === 'partial' ? 'Partial' : 'Unpaid'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Low Stock & Recent Customers */}
        <div className="space-y-5">
          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white">Low-Stock Alerts</h3>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Manage Stock
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {(stats?.lowStockProducts || []).length === 0 ? (
                <p className="p-4 text-xs text-slate-500">All products are adequately stocked.</p>
              ) : (
                (stats?.lowStockProducts || []).map((p) => (
                  <div key={p.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {p.product_code} · Min {p.min_stock_alert}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-sm text-rose-600 dark:text-rose-400 shrink-0">
                      {p.stock_qty} left
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white">Recent Customers</h3>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                All Customers
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(stats?.recentCustomers || []).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onNavigate('customers', { customerId: c.id })}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{c.full_name}</div>
                    <div className="text-xs font-mono text-slate-500">
                      {c.customer_code} · {c.primary_phone}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-xs font-mono font-semibold ${c.outstanding_balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {c.outstanding_balance > 0 ? formatMoney(c.outstanding_balance, cur) : 'Settled'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
