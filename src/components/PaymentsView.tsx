import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Printer, RotateCcw, Search, X } from 'lucide-react';
import type { AppSettings, Bill, Customer, CustomerDevice, Payment } from '../types';
import { api, formatDateTime, formatMoney } from '../lib/bridge';
import { generatePaymentReceiptPdf, saveOrDownloadPdf } from '../lib/pdfGenerator';

interface PaymentsViewProps {
  settings: AppSettings;
  preselectedCustomerId?: number;
  onChanged: () => void;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  settings,
  preselectedCustomerId,
  onChanged,
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [custSearch, setCustSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number>(preselectedCustomerId || 0);
  const [profile, setProfile] = useState<{
    customer: Customer;
    devices: CustomerDevice[];
    bills: Bill[];
    payments: Payment[];
  } | null>(null);

  const [selectedBillIds, setSelectedBillIds] = useState<number[]>([]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [isAdvance, setIsAdvance] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [lastReceipt, setLastReceipt] = useState<{ payment: Payment; remaining: number } | null>(null);
  const [reversingPayment, setReversingPayment] = useState<Payment | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  const loadCustomers = async () => {
    const list = await api.listCustomers(custSearch);
    setCustomers(list);
  };

  const loadProfile = async (cid: number) => {
    if (!cid) return;
    const prof = await api.getCustomerProfile(cid);
    setProfile(prof);
    const unpaid = prof.bills.filter((b) => b.remaining_balance > 0).map((b) => b.id);
    setSelectedBillIds(unpaid);
  };

  useEffect(() => {
    loadCustomers();
  }, [custSearch]);

  useEffect(() => {
    if (preselectedCustomerId) setSelectedId(preselectedCustomerId);
  }, [preselectedCustomerId]);

  useEffect(() => {
    if (selectedId) loadProfile(selectedId);
  }, [selectedId]);

  const outstandingBills = (profile?.bills || []).filter((b) => b.remaining_balance > 0);

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrMsg('');
    setMsg('');
    setBusy(true);
    try {
      const res = await api.receivePayment({
        customer_id: profile.customer.id,
        bill_ids: isAdvance ? [] : selectedBillIds,
        amount: Number(amount),
        payment_method: method,
        is_advance: isAdvance,
        notes,
      });

      const firstPayment = res.payments[0];
      if (firstPayment) {
        setLastReceipt({
          payment: firstPayment,
          remaining: res.updatedCustomer.outstanding_balance,
        });
      }

      setAmount('');
      setNotes('');
      setMsg('Payment recorded and balances updated.');
      await loadCustomers();
      await loadProfile(profile.customer.id);
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingPayment || !profile) return;
    try {
      await api.reversePayment(reversingPayment.id, reversalReason);
      setReversingPayment(null);
      setReversalReason('');
      setMsg('Payment reversed with audit entry.');
      await loadCustomers();
      await loadProfile(profile.customer.id);
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Reversal failed');
    }
  };

  const handleReceiptAction = async (payment: Payment, remaining: number, mode: 'print' | 'download') => {
    const doc = await generatePaymentReceiptPdf(
      {
        ...payment,
        customer_name: profile?.customer.full_name || payment.customer_name,
        customer_code: profile?.customer.customer_code || payment.customer_code,
        customer_phone: profile?.customer.primary_phone || payment.customer_phone,
      },
      remaining,
      settings
    );
    await saveOrDownloadPdf(doc, `${payment.receipt_no}.pdf`, mode);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Customer Selection */}
      <div className="lg:col-span-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={custSearch}
            onChange={(e) => setCustSearch(e.target.value)}
            placeholder="Search customer or phone..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[70vh] overflow-y-auto">
          {customers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 ${
                selectedId === c.id ? 'bg-emerald-50 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{c.full_name}</div>
                <div className="text-xs font-mono text-slate-500">{c.customer_code} · {c.primary_phone}</div>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-xs font-mono font-bold ${c.outstanding_balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {formatMoney(c.outstanding_balance, settings.currencySymbol)}
                </div>
                <div className="text-[11px] text-slate-400">Due</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right Payment Form & Customer Ledger */}
      <div className="lg:col-span-8 space-y-5">
        {!profile ? (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500">
            Select a customer on the left to view their billed total, paid total, outstanding bills, and receive a payment.
          </div>
        ) : (
          <>
            {/* Financial Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Total Purchased</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">
                  {formatMoney(profile.customer.total_billed, settings.currencySymbol)}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-4">
                <div className="text-xs text-emerald-700 dark:text-emerald-300">Total Paid</div>
                <div className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
                  {formatMoney(profile.customer.total_paid, settings.currencySymbol)}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 p-4">
                <div className="text-xs text-rose-700 dark:text-rose-300">Remaining Outstanding</div>
                <div className="text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-1">
                  {formatMoney(profile.customer.outstanding_balance, settings.currencySymbol)}
                </div>
              </div>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-xs text-slate-500">Open Bills</div>
                <div className="text-lg font-bold font-mono tabular-nums mt-1">{outstandingBills.length}</div>
              </div>
            </div>

            {msg && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
                <span>{msg}</span>
                {lastReceipt && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleReceiptAction(lastReceipt.payment, lastReceipt.remaining, 'print')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReceiptAction(lastReceipt.payment, lastReceipt.remaining, 'download')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white text-emerald-700 border border-emerald-300 font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                )}
              </div>
            )}

            {errMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{errMsg}</div>
            )}

            {/* Receive Payment Form */}
            <form
              onSubmit={handleSubmitPayment}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Receive Payment · {profile.customer.full_name}
                </h3>
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAdvance}
                    onChange={(e) => setIsAdvance(e.target.checked)}
                  />
                  Record as Advance Payment (Account Credit)
                </label>
              </div>

              {!isAdvance && outstandingBills.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-500">Select Outstanding Bills to Settle:</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {outstandingBills.map((b) => {
                      const checked = selectedBillIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className={`flex items-center justify-between p-2.5 rounded-lg border text-xs cursor-pointer ${
                            checked
                              ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedBillIds((p) => [...p, b.id]);
                                else setSelectedBillIds((p) => p.filter((id) => id !== b.id));
                              }}
                            />
                            <div>
                              <div className="font-mono font-semibold">{b.invoice_no}</div>
                              <div className="text-[11px] text-slate-500 uppercase">{b.payment_status}</div>
                            </div>
                          </div>
                          <span className="font-mono font-bold text-rose-600">
                            {formatMoney(b.remaining_balance, settings.currencySymbol)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Amount ({settings.currencySymbol}) *</label>
                    {profile.customer.outstanding_balance > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmount(String(profile.customer.outstanding_balance))}
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Pay Full Due
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-sm font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="JazzCash / EasyPaisa">JazzCash / EasyPaisa</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Card">Card</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Reference / slip no."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" />
                {busy ? 'Recording...' : 'Confirm & Save Payment'}
              </button>
            </form>

            {/* Payment History Table */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 font-semibold text-sm">
                Payment History & Receipts
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Receipt</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Invoice</th>
                      <th className="px-4 py-2.5">Method</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {profile.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2.5 font-mono font-semibold">{p.receipt_no}</td>
                        <td className="px-4 py-2.5 text-slate-500">{formatDateTime(p.created_at, settings.dateFormat)}</td>
                        <td className="px-4 py-2.5 font-mono">{p.invoice_no || 'Advance'}</td>
                        <td className="px-4 py-2.5">{p.payment_method}</td>
                        <td className={`px-4 py-2.5 text-right font-mono font-bold ${p.amount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {formatMoney(p.amount, settings.currencySymbol)}
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-2 whitespace-nowrap">
                          {p.amount > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleReceiptAction(p, profile.customer.outstanding_balance, 'print')}
                                className="text-blue-600 hover:underline font-semibold"
                              >
                                Print
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReceiptAction(p, profile.customer.outstanding_balance, 'download')}
                                className="text-emerald-600 hover:underline font-semibold"
                              >
                                PDF
                              </button>
                              {p.payment_type !== 'reversal' && (
                                <button
                                  type="button"
                                  onClick={() => setReversingPayment(p)}
                                  className="inline-flex items-center gap-0.5 text-rose-600 hover:underline font-semibold"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  Reverse
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Controlled Payment Reversal Modal */}
      {reversingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleReversePayment}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">
                Reverse Payment · {reversingPayment.receipt_no}
              </h3>
              <button type="button" onClick={() => setReversingPayment(null)}><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Financial history is preserved via an offsetting reversal entry of{' '}
              <b>-{formatMoney(reversingPayment.amount, settings.currencySymbol)}</b> and recorded in the audit log.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Reason for Correction / Reversal *</label>
              <input
                type="text"
                required
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder="e.g. Entered wrong customer or amount"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReversingPayment(null)} className="px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold">
                Confirm Reversal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
