import React, { useState } from 'react';
import { Download, Printer, Save, X } from 'lucide-react';
import type { AppSettings, Bill, PaperSize } from '../types';
import { formatDateTime, formatMoney } from '../lib/bridge';
import { generateInvoicePdf, saveOrDownloadPdf } from '../lib/pdfGenerator';

interface ReceiptPreviewModalProps {
  bill: Bill;
  settings: AppSettings;
  isReprint?: boolean;
  onClose: () => void;
}

export const ReceiptPreviewModal: React.FC<ReceiptPreviewModalProps> = ({
  bill,
  settings,
  isReprint = false,
  onClose,
}) => {
  const [paperSize, setPaperSize] = useState<PaperSize>(settings.paperSize || 'A4');
  const [busy, setBusy] = useState(false);

  const handleAction = async (mode: 'print' | 'download' | 'save') => {
    setBusy(true);
    try {
      const doc = await generateInvoicePdf(bill, settings, paperSize);
      await saveOrDownloadPdf(doc, `${bill.invoice_no}-${paperSize}.pdf`, mode);
    } finally {
      setBusy(false);
    }
  };

  const widthClass =
    paperSize === '58mm'
      ? 'max-w-[270px] text-[11px]'
      : paperSize === '80mm'
      ? 'max-w-[340px] text-xs'
      : 'max-w-[700px] text-sm';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <div>
            <h3 className="font-semibold text-slate-900 dark:text-white">
              {isReprint ? 'Reprint Saved Invoice' : 'Invoice Ready'} · {bill.invoice_no}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isReprint
                ? 'Reprinting creates no duplicate sale and makes no stock changes.'
                : 'Transaction saved to local SQLite database.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              {(['A4', '80mm', '58mm'] as PaperSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                    paperSize === sz
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Receipt Paper Preview */}
        <div className="p-6 bg-slate-100 dark:bg-slate-950 max-h-[64vh] overflow-y-auto flex justify-center">
          <div className={`w-full ${widthClass} bg-white text-slate-900 p-6 rounded-lg shadow-md border border-slate-200 space-y-4`}>
            <div className={`flex ${paperSize === 'A4' ? 'justify-between items-start' : 'flex-col items-center text-center'} gap-3 border-b border-slate-200 pb-4`}>
              <div className={`flex ${paperSize === 'A4' ? 'items-center gap-3' : 'flex-col items-center gap-2'}`}>
                {settings.businessLogo && (
                  <img
                    src={settings.businessLogo}
                    alt={settings.businessName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                  />
                )}
                <div>
                  <h2 className="font-bold text-lg text-slate-900">{settings.businessName}</h2>
                  {settings.receiptHeader && <p className="text-xs text-slate-600">{settings.receiptHeader}</p>}
                  <p className="text-xs text-slate-500">{settings.businessAddress}</p>
                  <p className="text-xs text-slate-500">
                    Tel: {settings.businessPhone} · WhatsApp: {settings.businessWhatsapp}
                  </p>
                </div>
              </div>

              <div className={paperSize === 'A4' ? 'text-right' : 'text-center'}>
                <div className="font-bold text-blue-600 font-mono">{bill.invoice_no}</div>
                <div className="text-xs text-slate-500">{formatDateTime(bill.created_at, settings.dateFormat)}</div>
                <div className="text-xs font-semibold uppercase text-slate-700 mt-0.5">
                  Status: {bill.payment_status}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 text-xs border-b border-slate-200 pb-3">
              <div>
                <span className="text-slate-500">Customer: </span>
                <span className="font-semibold">{bill.customer_name}</span> ({bill.customer_code})
              </div>
              <div>
                <span className="text-slate-500">Mobile: </span>
                <span className="font-mono">{bill.customer_phone}</span>
              </div>
            </div>

            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-300 text-xs text-slate-600">
                  <th className="py-1.5">Product</th>
                  <th className="py-1.5 text-right">Qty</th>
                  <th className="py-1.5 text-right">Price</th>
                  <th className="py-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(bill.items || []).map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-1.5 pr-2">
                      <div className="font-medium text-slate-900">{item.product_name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{item.product_code}</div>
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums">{item.quantity}</td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {formatMoney(item.unit_price, settings.currencySymbol)}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums font-medium">
                      {formatMoney(item.line_total, settings.currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-slate-300 pt-3 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(bill.subtotal, settings.currencySymbol)}</span>
              </div>
              {bill.discount_total > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatMoney(bill.discount_total, settings.currencySymbol)}</span>
                </div>
              )}
              {bill.tax_amount > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Tax ({bill.tax_percent}%)</span>
                  <span className="font-mono tabular-nums">{formatMoney(bill.tax_amount, settings.currencySymbol)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
                <span>Final Total</span>
                <span className="font-mono tabular-nums">{formatMoney(bill.final_total, settings.currencySymbol)}</span>
              </div>
              {bill.previous_balance_snapshot > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Previous Outstanding</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(bill.previous_balance_snapshot, settings.currencySymbol)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Amount Received ({bill.payment_method})</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700">
                  {formatMoney(bill.amount_paid, settings.currencySymbol)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-rose-600">
                <span>Remaining Balance Due</span>
                <span className="font-mono tabular-nums">{formatMoney(bill.remaining_balance, settings.currencySymbol)}</span>
              </div>
            </div>

            {settings.receiptFooter && (
              <p className="text-center text-[11px] text-slate-500 border-t border-slate-200 pt-3">
                {settings.receiptFooter}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('print')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              {isReprint ? 'Reprint Bill' : 'Print Bill'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('download')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Download PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction('save')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              Save PDF
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
