import React, { useEffect, useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Calculator,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { AppSettings, Bill, Customer, Product } from '../types';
import { api, formatMoney } from '../lib/bridge';
import { ReceiptPreviewModal } from './ReceiptPreviewModal';
import { VoiceInputButton } from './VoiceInputButton';

interface BillingViewProps {
  settings: AppSettings;
  onOpenCalculator: () => void;
  onBillCompleted: () => void;
}

interface CartLine {
  product: Product;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
}

export const BillingView: React.FC<BillingViewProps> = ({
  settings,
  onOpenCalculator,
  onBillCompleted,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [prodSearch, setProdSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number>(0);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [billDiscountMode, setBillDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [billDiscountValue, setBillDiscountValue] = useState<string>(String(settings.defaultDiscountPercent || 0));
  const [taxPercent, setTaxPercent] = useState<string>(String(settings.defaultTaxPercent || 0));
  const [amountPaid, setAmountPaid] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedBill, setCompletedBill] = useState<Bill | null>(null);

  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustCity, setNewCustCity] = useState('');

  const loadData = async () => {
    const [pList, cList] = await Promise.all([api.listProducts(''), api.listCustomers('')]);
    setProducts(pList);
    setCustomers(cList);
    if (!selectedCustomerId && cList[0]) {
      setSelectedCustomerId(cList[0].id);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.product_code.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q)
    );
  }, [products, prodSearch]);

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId) || null;

  const addToCart = (p: Product) => {
    setErrorMsg('');
    if (p.stock_qty <= 0 && !settings.allowNegativeStock) {
      setErrorMsg(`"${p.name}" is out of stock.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((line) => line.product.id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        const nextQty = next[idx].quantity + 1;
        if (nextQty > p.stock_qty && !settings.allowNegativeStock) {
          setErrorMsg(`Only ${p.stock_qty} units of "${p.name}" available.`);
          return prev;
        }
        next[idx] = { ...next[idx], quantity: nextQty };
        return next;
      }
      return [...prev, { product: p, quantity: 1, unitPrice: p.selling_price, discountAmount: 0 }];
    });
  };

  const totals = useMemo(() => {
    let subtotal = new Decimal(0);
    let itemDiscounts = new Decimal(0);

    for (const line of cart) {
      const gross = new Decimal(line.unitPrice || 0).times(line.quantity || 0);
      const itemDisc = settings.allowPerItemDiscount
        ? Decimal.max(0, Decimal.min(gross, new Decimal(line.discountAmount || 0)))
        : new Decimal(0);
      subtotal = subtotal.plus(gross);
      itemDiscounts = itemDiscounts.plus(itemDisc);
    }

    const netAfterItems = subtotal.minus(itemDiscounts);
    const rawBillDisc = new Decimal(billDiscountValue || 0);
    const billDisc =
      billDiscountMode === 'percent'
        ? netAfterItems.times(Decimal.max(0, rawBillDisc)).div(100)
        : Decimal.max(0, rawBillDisc);
    const clampedBillDisc = Decimal.min(netAfterItems, billDisc);

    const totalDiscount = itemDiscounts.plus(clampedBillDisc);
    const taxable = Decimal.max(0, netAfterItems.minus(clampedBillDisc));
    const taxPct = Decimal.max(0, new Decimal(taxPercent || 0));
    const taxAmt = taxable.times(taxPct).div(100);
    const finalTotal = taxable.plus(taxAmt);

    const paid = Decimal.max(0, new Decimal(amountPaid === '' ? 0 : amountPaid));
    const remaining = Decimal.max(0, finalTotal.minus(paid));
    const changeOrAdvance = Decimal.max(0, paid.minus(finalTotal));

    return {
      subtotal: subtotal.toDecimalPlaces(2).toNumber(),
      totalDiscount: totalDiscount.toDecimalPlaces(2).toNumber(),
      billDisc: clampedBillDisc.toDecimalPlaces(2).toNumber(),
      taxAmt: taxAmt.toDecimalPlaces(2).toNumber(),
      finalTotal: finalTotal.toDecimalPlaces(2).toNumber(),
      paid: paid.toDecimalPlaces(2).toNumber(),
      remaining: remaining.toDecimalPlaces(2).toNumber(),
      changeOrAdvance: changeOrAdvance.toDecimalPlaces(2).toNumber(),
    };
  }, [cart, billDiscountMode, billDiscountValue, taxPercent, amountPaid, settings.allowPerItemDiscount]);

  const handleConfirmSale = async () => {
    setErrorMsg('');
    if (!selectedCustomerId) {
      setErrorMsg('Please select or create a customer first.');
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Add at least one product to the bill.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createBill({
        customer_id: selectedCustomerId,
        items: cart.map((line) => ({
          product_id: line.product.id,
          quantity: line.quantity,
          unit_price: line.unitPrice,
          discount_amount: line.discountAmount,
        })),
        bill_discount_amount: billDiscountMode === 'amount' ? Number(billDiscountValue || 0) : 0,
        bill_discount_percent: billDiscountMode === 'percent' ? Number(billDiscountValue || 0) : 0,
        tax_percent: Number(taxPercent || 0),
        amount_paid: Number(amountPaid === '' ? 0 : amountPaid),
        payment_method: paymentMethod,
        notes,
      });

      setCompletedBill(created);
      setCart([]);
      setAmountPaid('');
      setNotes('');
      await loadData();
      onBillCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to confirm bill.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createCustomer({
        full_name: newCustName,
        primary_phone: newCustPhone,
        city: newCustCity,
      });
      await loadData();
      setSelectedCustomerId(created.id);
      setQuickCustOpen(false);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustCity('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create customer');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Customer + Product Catalog Picker */}
      <div className="lg:col-span-7 space-y-4">
        {/* Customer Selector Bar */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Select Customer for This Bill
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCalculator}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
              >
                <Calculator className="w-3.5 h-3.5" />
                Calculator
              </button>
              <button
                type="button"
                onClick={() => setQuickCustOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
              >
                <UserPlus className="w-3.5 h-3.5" />
                New Customer
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(Number(e.target.value))}
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            >
              <option value={0}>-- Choose Customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.customer_code} · {c.primary_phone})
                </option>
              ))}
            </select>
            {selectedCustomer && (
              <div className="text-xs font-mono px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-800">
                Prev. Balance:{' '}
                <span className={selectedCustomer.outstanding_balance > 0 ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'}>
                  {formatMoney(selectedCustomer.outstanding_balance, settings.currencySymbol)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Product Search & Quick Pick */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredProducts.length === 1) {
                    e.preventDefault();
                    addToCart(filteredProducts[0]);
                  }
                }}
                placeholder="Scan barcode or search product name / PRD code..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <VoiceInputButton fieldLabel="Product Name" defaultLang={settings.language} onConfirm={(v) => setProdSearch(v)} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[54vh] overflow-y-auto pr-1">
            {filteredProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => addToCart(p)}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-left transition-colors"
              >
                <div className="w-14 h-14 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                  {p.images[0] ? (
                    <img src={p.images[0]} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.name}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    {p.product_code} · Stock: {p.stock_qty}
                  </div>
                  <div className="text-sm font-bold font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                    {formatMoney(p.selling_price, settings.currencySymbol)}
                  </div>
                </div>
                <Plus className="w-4 h-4 text-blue-600 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Current Bill Cart & Checkout */}
      <div className="lg:col-span-5">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h3 className="font-bold text-slate-900 dark:text-white">Current Bill Items ({cart.length})</h3>
            {cart.length > 0 && (
              <button type="button" onClick={() => setCart([])} className="text-xs text-rose-600 hover:underline">
                Clear Cart
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Click any product on the left to add it to this bill.
              </p>
            ) : (
              cart.map((line, idx) => {
                const lineGross = new Decimal(line.unitPrice).times(line.quantity);
                const lineNet = Decimal.max(0, lineGross.minus(line.discountAmount || 0)).toNumber();
                return (
                  <div
                    key={line.product.id}
                    className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {line.product.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {line.product.product_code} · Avail: {line.product.stock_qty}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCart((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-500 p-1 hover:bg-rose-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 items-center text-xs">
                      <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: Math.max(1, l.quantity - 1) } : l))
                            )
                          }
                          className="p-1.5"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) => {
                            const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                            setCart((prev) => prev.map((l, i) => (i === idx ? { ...l, quantity: val } : l)));
                          }}
                          className="w-full text-center font-mono bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setCart((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, quantity: l.quantity + 1 } : l))
                            )
                          }
                          className="p-1.5"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unitPrice}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCart((prev) => prev.map((l, i) => (i === idx ? { ...l, unitPrice: val } : l)));
                          }}
                          title="Unit Price"
                          className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-right"
                        />
                      </div>

                      <div className="text-right font-mono font-bold text-slate-900 dark:text-white">
                        {formatMoney(lineNet, settings.currencySymbol)}
                      </div>
                    </div>

                    {settings.allowPerItemDiscount && (
                      <div className="flex items-center justify-end gap-2 text-[11px]">
                        <span className="text-slate-500">Item Discount ({settings.currencySymbol}):</span>
                        <input
                          type="number"
                          min={0}
                          value={line.discountAmount}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCart((prev) => prev.map((l, i) => (i === idx ? { ...l, discountAmount: val } : l)));
                          }}
                          className="w-24 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-right"
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Discount, Tax & Payment Controls */}
          <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-500 mb-1">Bill Discount</label>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={billDiscountValue}
                    onChange={(e) => setBillDiscountValue(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setBillDiscountMode((m) => (m === 'amount' ? 'percent' : 'amount'))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-mono font-semibold"
                  >
                    {billDiscountMode === 'amount' ? settings.currencySymbol : '%'}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tax (%)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 p-3 space-y-1.5">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(totals.subtotal, settings.currencySymbol)}</span>
              </div>
              {totals.totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Total Discount</span>
                  <span className="font-mono tabular-nums">-{formatMoney(totals.totalDiscount, settings.currencySymbol)}</span>
                </div>
              )}
              {totals.taxAmt > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Tax</span>
                  <span className="font-mono tabular-nums">{formatMoney(totals.taxAmt, settings.currencySymbol)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 dark:text-white pt-1.5 border-t border-slate-200 dark:border-slate-800">
                <span>Final Total</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {formatMoney(totals.finalTotal, settings.currencySymbol)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-500">Amount Received</label>
                  <button
                    type="button"
                    onClick={() => setAmountPaid(String(totals.finalTotal))}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    Full Pay
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="JazzCash / EasyPaisa">JazzCash / EasyPaisa</option>
                  <option value="Card">Card</option>
                  <option value="Credit / Udhaar">Credit / Udhaar</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-xs font-semibold">
              <span className="text-rose-700 dark:text-rose-300">Remaining Balance Due</span>
              <span className="font-mono text-sm text-rose-700 dark:text-rose-300">
                {formatMoney(totals.remaining, settings.currencySymbol)}
              </span>
            </div>

            {totals.changeOrAdvance > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-700">
                <span>Recorded as Advance Credit</span>
                <span className="font-mono">{formatMoney(totals.changeOrAdvance, settings.currencySymbol)}</span>
              </div>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional invoice notes / warranty remark..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
            />

            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handleConfirmSale}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              <CheckCircle2 className="w-5 h-5" />
              {submitting ? 'Saving Bill...' : 'Confirm Sale & Generate Receipt'}
            </button>
          </div>
        </div>
      </div>

      {/* Quick Create Customer Modal */}
      {quickCustOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleQuickCreateCustomer}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 dark:text-white">Quick Add Customer</h3>
              <button type="button" onClick={() => setQuickCustOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Full Name *</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
                <VoiceInputButton fieldLabel="Customer Name" defaultLang={settings.language} onConfirm={setNewCustName} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mobile Number *</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                />
                <VoiceInputButton fieldLabel="Phone Number" mode="phone" defaultLang={settings.language} onConfirm={setNewCustPhone} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">City</label>
              <input
                type="text"
                value={newCustCity}
                onChange={(e) => setNewCustCity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setQuickCustOpen(false)} className="px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold">
                Create & Select
              </button>
            </div>
          </form>
        </div>
      )}

      {completedBill && (
        <ReceiptPreviewModal
          bill={completedBill}
          settings={settings}
          onClose={() => setCompletedBill(null)}
        />
      )}
    </div>
  );
};
