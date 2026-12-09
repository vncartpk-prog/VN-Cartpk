import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { AppSettings, ReportsPayload } from '../types';
import { api, formatDateTime, formatMoney, isElectronDesktop } from '../lib/bridge';

interface ReportsViewProps {
  settings: AppSettings;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ settings }) => {
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [tab, setTab] = useState<'overview' | 'daily' | 'monthly' | 'top' | 'balances' | 'lowstock'>('overview');

  const load = async () => {
    const res = await api.getReports(dateFrom || undefined, dateTo || undefined);
    setData(res);
  };

  useEffect(() => {
    load();
  }, [dateFrom, dateTo]);

  const cur = settings.currencySymbol;

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="text-xs text-blue-600 hover:underline"
            >
              Reset Dates
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isElectronDesktop() && (
            <>
              <a
                href="/api/export/bills?format=xlsx"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <Download className="w-3.5 h-3.5" />
                Export Sales Excel
              </a>
              <a
                href="/api/export/products?format=csv"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Export Stock CSV
              </a>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Report
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      {data && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          <div className="rounded-xl bg-blue-600 text-white p-4">
            <div className="text-xs text-blue-100">Total Sales ({data.summary.totalBills} bills)</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{formatMoney(data.summary.totalSales, cur)}</div>
          </div>
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-4">
            <div className="text-xs text-emerald-700 dark:text-emerald-300">Payments Received</div>
            <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              {formatMoney(data.summary.totalPaymentsReceived, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4">
            <div className="text-xs text-rose-700 dark:text-rose-300">Total Outstanding</div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-1">
              {formatMoney(data.summary.totalOutstanding, cur)}
            </div>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500">Total Discounts Given</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-1">{formatMoney(data.summary.totalDiscounts, cur)}</div>
          </div>
        </div>
      )}

      {/* Sub-Report Tabs */}
      <div className="flex flex-wrap gap-1.5 no-print">
        {(
          [
            ['overview', 'Stock & Summary'],
            ['daily', 'Daily Sales'],
            ['monthly', 'Monthly Sales'],
            ['top', 'Most Sold Products'],
            ['balances', 'Customer Balances'],
            ['lowstock', 'Low-Stock Items'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === key
                ? 'bg-slate-900 dark:bg-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          {tab === 'overview' && (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="font-bold text-slate-900 dark:text-white">Inventory Valuation</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Stock Cost Value (Purchase)</span>
                    <span className="font-mono font-semibold">{formatMoney(data.summary.stockCostValue, cur)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Stock Retail Value (Selling)</span>
                    <span className="font-mono font-bold text-blue-600">{formatMoney(data.summary.stockRetailValue, cur)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Estimated Margin Potential</span>
                    <span className="font-mono font-bold text-emerald-600">
                      {formatMoney(data.summary.stockRetailValue - data.summary.stockCostValue, cur)}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-slate-500">Tax Collected</span>
                    <span className="font-mono">{formatMoney(data.summary.totalTaxCollected, cur)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-bold text-slate-900 dark:text-white">Recent Payment Transactions</h3>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {data.recentPayments.map((p) => (
                    <div key={p.id} className="py-2 flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{p.customer_name} · <span className="font-mono">{p.receipt_no}</span></div>
                        <div className="text-slate-500">{formatDateTime(p.created_at, settings.dateFormat)} · {p.payment_method}</div>
                      </div>
                      <span className={`font-mono font-bold ${p.amount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {formatMoney(p.amount, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'daily' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Bills</th>
                  <th className="px-4 py-3 text-right">Sales Total</th>
                  <th className="px-4 py-3 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.dailySales.map((d) => (
                  <tr key={d.date}>
                    <td className="px-4 py-2.5 font-mono">{d.date}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{d.bill_count}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatMoney(d.sales_total, cur)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600">{formatMoney(d.received_total, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'monthly' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Month</th>
                  <th className="px-4 py-3 text-right">Bills</th>
                  <th className="px-4 py-3 text-right">Sales Total</th>
                  <th className="px-4 py-3 text-right">Received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.monthlySales.map((m) => (
                  <tr key={m.month}>
                    <td className="px-4 py-2.5 font-mono">{m.month}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{m.bill_count}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatMoney(m.sales_total, cur)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600">{formatMoney(m.received_total, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'top' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Product Name</th>
                  <th className="px-4 py-3 text-right">Units Sold</th>
                  <th className="px-4 py-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.topProducts.map((tp) => (
                  <tr key={tp.product_code}>
                    <td className="px-4 py-2.5 font-mono text-blue-600">{tp.product_code}</td>
                    <td className="px-4 py-2.5 font-medium">{tp.product_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">{tp.total_qty}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatMoney(tp.total_revenue, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'balances' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Billed</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.outstandingCustomers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{c.customer_code}</td>
                    <td className="px-4 py-2.5 font-medium">{c.full_name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{c.primary_phone}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatMoney(c.total_billed, cur)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-600">{formatMoney(c.total_paid, cur)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-600">{formatMoney(c.outstanding_balance, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'lowstock' && (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Min Alert</th>
                  <th className="px-4 py-3 text-right">Current Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.lowStockItems.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5 font-mono text-xs">{p.product_code}</td>
                    <td className="px-4 py-2.5 font-medium">{p.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{p.min_stock_alert}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-600">{p.stock_qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};
