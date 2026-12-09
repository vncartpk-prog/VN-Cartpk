import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Eye, Printer, Search } from 'lucide-react';
import type { AppSettings, Bill, Customer } from '../types';
import { api, formatDateTime, formatMoney } from '../lib/bridge';
import { generateInvoicePdf, saveOrDownloadPdf } from '../lib/pdfGenerator';
import { ReceiptPreviewModal } from './ReceiptPreviewModal';

interface HistoryViewProps {
  settings: AppSettings;
}

export const HistoryView: React.FC<HistoryViewProps> = ({ settings }) => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [customerId, setCustomerId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [detailBill, setDetailBill] = useState<Bill | null>(null);
  const [loading, setLoading] = useState(true);

  const loadBills = async (targetPage = page) => {
    setLoading(true);
    try {
      const res = await api.listBills({
        page: targetPage,
        pageSize: 10,
        search,
        status,
        customerId: customerId ? Number(customerId) : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setBills(res.items);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api.listCustomers('').then(setCustomers).catch(() => {});
  }, []);

  useEffect(() => {
    loadBills(1);
  }, [search, status, customerId, dateFrom, dateTo]);

  const openBill = async (id: number) => {
    const full = await api.getBillDetail(id);
    setDetailBill(full);
  };

  const quickDownloadPdf = async (id: number) => {
    const full = await api.getBillDetail(id);
    const doc = await generateInvoicePdf(full, settings);
    await saveOrDownloadPdf(doc, `${full.invoice_no}.pdf`, 'download');
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, customer, phone..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
          />
        </div>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="paid">Paid Bills</option>
          <option value="partial">Partially Paid</option>
          <option value="unpaid">Unpaid Bills</option>
        </select>

        <select
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
        >
          <option value="">All Customers</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>{c.full_name}</option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3">Invoice No.</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Bill Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">Loading billing records...</td></tr>
              ) : bills.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-slate-500">No invoices match the selected filters.</td></tr>
              ) : (
                bills.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2.5 font-mono font-semibold text-blue-600">{b.invoice_no}</td>
                    <td className="px-4 py-2.5 font-medium">{b.customer_name}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{b.customer_phone}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(b.created_at, settings.dateFormat)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatMoney(b.final_total, settings.currencySymbol)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-600">
                      {formatMoney(b.amount_paid, settings.currencySymbol)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600 font-semibold">
                      {formatMoney(b.remaining_balance, settings.currencySymbol)}
                    </td>
                    <td className="px-4 py-2.5 text-xs font-bold uppercase">
                      <span
                        className={
                          b.payment_status === 'paid'
                            ? 'text-emerald-600'
                            : b.payment_status === 'partial'
                            ? 'text-amber-600'
                            : 'text-rose-600'
                        }
                      >
                        {b.payment_status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openBill(b.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => openBill(b.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Reprint
                      </button>
                      <button
                        type="button"
                        onClick={() => quickDownloadPdf(b.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="text-slate-500">
            Showing page <b>{page}</b> of <b>{totalPages}</b> ({total} total bills)
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => loadBills(page - 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </button>
            {Array.from({ length: totalPages }).slice(0, 7).map((_, i) => {
              const pNum = i + 1;
              return (
                <button
                  key={pNum}
                  type="button"
                  onClick={() => loadBills(pNum)}
                  className={`w-8 h-8 rounded-lg font-mono font-semibold ${
                    pNum === page
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {pNum}
                </button>
              );
            })}
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => loadBills(page + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {detailBill && (
        <ReceiptPreviewModal
          bill={detailBill}
          settings={settings}
          isReprint
          onClose={() => setDetailBill(null)}
        />
      )}
    </div>
  );
};
