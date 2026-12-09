import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CreditCard,
  Edit3,
  Eye,
  Plus,
  Search,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppPage, AppSettings, Bill, Customer, CustomerDevice, Payment } from '../types';
import { api, formatDateTime, formatMoney } from '../lib/bridge';
import { ImageEditorModal } from './ImageEditorModal';
import { VoiceInputButton } from './VoiceInputButton';

interface CustomersViewProps {
  settings: AppSettings;
  openAddSignal?: boolean;
  focusSearchSignal?: boolean;
  selectedCustomerIdSignal?: number;
  initialSearch?: string;
  onNavigate: (page: AppPage, options?: { customerId?: number }) => void;
  onChanged: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  settings,
  openAddSignal,
  focusSearchSignal,
  selectedCustomerIdSignal,
  initialSearch = '',
  onNavigate,
  onChanged,
}) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState(initialSearch);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedProfile, setSelectedProfile] = useState<{
    customer: Customer;
    devices: CustomerDevice[];
    bills: Bill[];
    payments: Payment[];
  } | null>(null);
  const [profileTab, setProfileTab] = useState<'devices' | 'purchases' | 'payments'>('devices');

  const [editingCustomer, setEditingCustomer] = useState<Partial<Customer> | null>(null);
  const [editingDevice, setEditingDevice] = useState<Partial<CustomerDevice> | null>(null);
  const [imageEditorTarget, setImageEditorTarget] = useState<'customer' | 'devicePrimary' | 'deviceAttachment' | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  const [viewingDevice, setViewingDevice] = useState<CustomerDevice | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const list = await api.listCustomers(search);
      setCustomers(list);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  const openProfile = async (customerId: number) => {
    try {
      const prof = await api.getCustomerProfile(customerId);
      setSelectedProfile(prof);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open customer profile');
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [search]);

  useEffect(() => {
    if (openAddSignal) {
      setEditingCustomer({
        full_name: '',
        primary_phone: '',
        secondary_phone: '',
        whatsapp_number: '',
        address: '',
        city: '',
        notes: '',
      });
    }
  }, [openAddSignal]);

  useEffect(() => {
    if (focusSearchSignal) searchRef.current?.focus();
  }, [focusSearchSignal]);

  useEffect(() => {
    if (selectedCustomerIdSignal) openProfile(selectedCustomerIdSignal);
  }, [selectedCustomerIdSignal]);

  useEffect(() => {
    if (initialSearch) setSearch(initialSearch);
  }, [initialSearch]);

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    try {
      let saved: Customer;
      if (editingCustomer.id) {
        saved = await api.updateCustomer(editingCustomer.id, editingCustomer);
      } else {
        saved = await api.createCustomer(editingCustomer);
      }
      setEditingCustomer(null);
      await loadCustomers();
      await openProfile(saved.id);
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save customer');
    }
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDevice || !selectedProfile) return;
    try {
      const custId = selectedProfile.customer.id;
      if (editingDevice.id) {
        await api.updateDevice(custId, editingDevice.id, editingDevice);
      } else {
        await api.addDevice(custId, editingDevice);
      }
      setEditingDevice(null);
      await openProfile(custId);
      await loadCustomers();
      onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save device');
    }
  };

  const handleSavePhoto = async (dataUrl: string) => {
    const target = imageEditorTarget;
    setImageEditorTarget(null);
    if (!target) return;
    const folder = target === 'customer' ? 'customers' : 'devices';
    const uploaded = await api.uploadMedia(dataUrl, folder, `${target}.jpg`);
    if (target === 'customer') {
      setEditingCustomer((prev) => (prev ? { ...prev, profile_image: uploaded.url } : prev));
    } else if (target === 'devicePrimary') {
      setEditingDevice((prev) => (prev ? { ...prev, primary_image: uploaded.url } : prev));
    } else if (target === 'deviceAttachment') {
      setEditingDevice((prev) =>
        prev ? { ...prev, attachments: [...(prev.attachments || []), uploaded.url] } : prev
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left List */}
      <div className="lg:col-span-5 space-y-4">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, CUS ID, or device model/IMEI..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <VoiceInputButton fieldLabel="Customer Search" defaultLang={settings.language} onConfirm={(v) => setSearch(v)} />
          <button
            type="button"
            onClick={() =>
              setEditingCustomer({
                full_name: '',
                primary_phone: '',
                secondary_phone: '',
                whatsapp_number: '',
                address: '',
                city: '',
                notes: '',
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            New
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-xs text-rose-700 flex justify-between">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')}><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[72vh] overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-500">Loading customers...</div>
          ) : customers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-500">No customers match your search.</p>
            </div>
          ) : (
            customers.map((c) => {
              const active = selectedProfile?.customer.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openProfile(c.id)}
                  className={`w-full p-4 text-left flex items-center justify-between gap-3 transition-colors ${
                    active ? 'bg-blue-50 dark:bg-blue-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {c.profile_image ? (
                      <img
                        src={c.profile_image}
                        alt={c.full_name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-teal-600 text-white font-bold flex items-center justify-center shrink-0">
                        {c.full_name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">{c.full_name}</div>
                      <div className="text-xs font-mono text-slate-500 truncate">
                        {c.customer_code} · {c.primary_phone}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {c.city || 'Local'} · {c.device_count || 0} device(s)
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-mono font-bold ${
                        c.outstanding_balance > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {c.outstanding_balance > 0 ? formatMoney(c.outstanding_balance, settings.currencySymbol) : 'No Due'}
                    </div>
                    <div className="text-[11px] text-slate-400">Balance</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Customer Profile & Devices */}
      <div className="lg:col-span-7">
        {!selectedProfile ? (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-2 h-full flex flex-col items-center justify-center">
            <Users className="w-10 h-10 text-slate-400" />
            <h3 className="font-semibold text-slate-900 dark:text-white">Select a Customer Profile</h3>
            <p className="text-sm text-slate-500 max-w-sm">
              View customer contact details, outstanding balances, purchase history, and registered mobile phones & devices.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden space-y-5 p-5">
            {/* Customer Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3.5">
                {selectedProfile.customer.profile_image ? (
                  <img
                    src={selectedProfile.customer.profile_image}
                    alt={selectedProfile.customer.full_name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-xl object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-500 to-blue-600 text-white font-bold text-lg flex items-center justify-center">
                    {selectedProfile.customer.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-xs font-mono text-blue-600">{selectedProfile.customer.customer_code}</div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">{selectedProfile.customer.full_name}</h2>
                  <div className="text-xs text-slate-500 space-x-2">
                    <span className="font-mono">Mobile: {selectedProfile.customer.primary_phone}</span>
                    {selectedProfile.customer.whatsapp_number && (
                      <span className="font-mono">· WA: {selectedProfile.customer.whatsapp_number}</span>
                    )}
                    {selectedProfile.customer.city && <span>· {selectedProfile.customer.city}</span>}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('payments', { customerId: selectedProfile.customer.id })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Receive Payment
                </button>
                <button
                  type="button"
                  onClick={() => setEditingCustomer(selectedProfile.customer)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>
            </div>

            {/* Balance Cards */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
                <div className="text-xs text-slate-500">Total Billed</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {formatMoney(selectedProfile.customer.total_billed, settings.currencySymbol)}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3">
                <div className="text-xs text-emerald-700 dark:text-emerald-300">Total Paid</div>
                <div className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatMoney(selectedProfile.customer.total_paid, settings.currencySymbol)}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3">
                <div className="text-xs text-rose-700 dark:text-rose-300">Outstanding</div>
                <div className="text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-0.5">
                  {formatMoney(selectedProfile.customer.outstanding_balance, settings.currencySymbol)}
                </div>
              </div>
            </div>

            {selectedProfile.customer.address && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <b>Address:</b> {selectedProfile.customer.address} {selectedProfile.customer.notes ? `· Notes: ${selectedProfile.customer.notes}` : ''}
              </p>
            )}

            {/* Tabs */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['devices', `Customer Devices (${selectedProfile.devices.length})`],
                    ['purchases', `Purchase History (${selectedProfile.bills.length})`],
                    ['payments', `Payment History (${selectedProfile.payments.length})`],
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setProfileTab(tabKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      profileTab === tabKey
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {profileTab === 'devices' && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingDevice({
                      customer_id: selectedProfile.customer.id,
                      device_name: '',
                      brand: '',
                      model: '',
                      color: '',
                      imei_or_serial: '',
                      condition: 'Good',
                      purchase_or_service_date: new Date().toISOString().slice(0, 10),
                      warranty_info: '',
                      reported_issue: '',
                      service_notes: '',
                      related_product_code: '',
                      primary_image: '',
                      attachments: [],
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Device Card
                </button>
              )}
            </div>

            {/* Customer Devices Section */}
            {profileTab === 'devices' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {selectedProfile.devices.length === 0 ? (
                  <div className="md:col-span-2 p-8 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500">
                    No customer devices recorded yet. Click "Add Device Card" to attach mobile phones, IMEIs, and photos.
                  </div>
                ) : (
                  selectedProfile.devices.map((dev) => (
                    <div
                      key={dev.id}
                      className="rounded-xl bg-gradient-to-br from-slate-50 to-blue-50/40 dark:from-slate-800/80 dark:to-slate-900 border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col"
                    >
                      <div className="flex gap-3 p-3.5">
                        <div className="w-20 h-20 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                          {dev.primary_image ? (
                            <img
                              src={dev.primary_image}
                              alt={dev.device_name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Smartphone className="w-7 h-7 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-bold text-sm text-slate-900 dark:text-white truncate">{dev.device_name}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                            {[dev.brand, dev.model, dev.color].filter(Boolean).join(' · ') || 'Device'}
                          </div>
                          {dev.imei_or_serial && (
                            <div className="text-[11px] font-mono text-blue-700 dark:text-blue-400 truncate">
                              IMEI/SN: {dev.imei_or_serial}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500">
                            Condition: {dev.condition} · {dev.purchase_or_service_date || '—'}
                          </div>
                        </div>
                      </div>
                      {(dev.reported_issue || dev.warranty_info) && (
                        <div className="px-3.5 pb-2.5 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                          {dev.reported_issue && <p className="line-clamp-2"><b>Issue:</b> {dev.reported_issue}</p>}
                          {dev.warranty_info && <p className="text-[11px] text-emerald-700 dark:text-emerald-400"><b>Warranty:</b> {dev.warranty_info}</p>}
                        </div>
                      )}
                      <div className="mt-auto px-3.5 py-2 border-t border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2 bg-white/60 dark:bg-slate-900/60">
                        <button
                          type="button"
                          onClick={() => setViewingDevice(dev)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View
                        </button>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setEditingDevice({ ...dev })}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:underline"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteDevice(selectedProfile.customer.id, dev.id);
                              await openProfile(selectedProfile.customer.id);
                              await loadCustomers();
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {profileTab === 'purchases' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2 text-right">Total</th>
                      <th className="px-3 py-2 text-right">Paid</th>
                      <th className="px-3 py-2 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedProfile.bills.map((b) => (
                      <tr key={b.id}>
                        <td className="px-3 py-2 font-mono text-blue-600">{b.invoice_no}</td>
                        <td className="px-3 py-2">{formatDateTime(b.created_at, settings.dateFormat)}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatMoney(b.final_total, settings.currencySymbol)}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-600">{formatMoney(b.amount_paid, settings.currencySymbol)}</td>
                        <td className="px-3 py-2 text-right font-mono text-rose-600">{formatMoney(b.remaining_balance, settings.currencySymbol)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {profileTab === 'payments' && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Receipt</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {selectedProfile.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 font-mono">{p.receipt_no}</td>
                        <td className="px-3 py-2">{formatDateTime(p.created_at, settings.dateFormat)}</td>
                        <td className="px-3 py-2 font-mono">{p.invoice_no || 'Advance'}</td>
                        <td className="px-3 py-2">{p.payment_method}</td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${p.amount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {formatMoney(p.amount, settings.currencySymbol)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Customer Modal */}
      {editingCustomer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveCustomer}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {editingCustomer.id ? `Edit Customer · ${editingCustomer.customer_code}` : 'Add New Customer'}
              </h3>
              <button type="button" onClick={() => setEditingCustomer(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center gap-4">
                {editingCustomer.profile_image ? (
                  <img
                    src={editingCustomer.profile_image}
                    alt="Customer"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-xl object-cover border"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                    <Users className="w-7 h-7" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setImageEditorTarget('customer')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Upload / Capture Photo
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Full Customer Name *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={editingCustomer.full_name || ''}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, full_name: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton
                      fieldLabel="Customer Name"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingCustomer({ ...editingCustomer, full_name: v })}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Primary Mobile Number *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={editingCustomer.primary_phone || ''}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, primary_phone: e.target.value })}
                      placeholder="0300-1234567"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                    />
                    <VoiceInputButton
                      fieldLabel="Phone Number"
                      mode="phone"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingCustomer({ ...editingCustomer, primary_phone: v })}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Secondary Phone</label>
                  <input
                    type="text"
                    value={editingCustomer.secondary_phone || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, secondary_phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">WhatsApp Number</label>
                  <input
                    type="text"
                    value={editingCustomer.whatsapp_number || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, whatsapp_number: e.target.value })}
                    placeholder="+92..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">City</label>
                  <input
                    type="text"
                    value={editingCustomer.city || ''}
                    onChange={(e) => setEditingCustomer({ ...editingCustomer, city: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Customer Address</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingCustomer.address || ''}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, address: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton
                      fieldLabel="Address"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingCustomer({ ...editingCustomer, address: v })}
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Customer Notes</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingCustomer.notes || ''}
                      onChange={(e) => setEditingCustomer({ ...editingCustomer, notes: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton
                      fieldLabel="Customer Notes"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingCustomer({ ...editingCustomer, notes: v })}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <button type="button" onClick={() => setEditingCustomer(null)} className="px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700">
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Customer Device Modal */}
      {editingDevice && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveDevice}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white">
                {editingDevice.id ? `Edit Device #${editingDevice.id}` : 'Add Customer Device'}
              </h3>
              <button type="button" onClick={() => setEditingDevice(null)}><X className="w-5 h-5" /></button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex flex-wrap items-center gap-3">
                {editingDevice.primary_image ? (
                  <img src={editingDevice.primary_image} alt="Device" referrerPolicy="no-referrer" className="w-20 h-20 rounded-lg object-cover border" />
                ) : (
                  <div className="w-20 h-20 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                    <Smartphone className="w-8 h-8" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setImageEditorTarget('devicePrimary')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Device Picture
                </button>
                <button
                  type="button"
                  onClick={() => setImageEditorTarget('deviceAttachment')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  + Attachment Photo ({(editingDevice.attachments || []).length})
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">Device Name *</label>
                  <input
                    type="text"
                    required
                    value={editingDevice.device_name || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, device_name: e.target.value })}
                    placeholder="e.g. Samsung Galaxy S24"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Brand</label>
                  <input
                    type="text"
                    value={editingDevice.brand || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, brand: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Model</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingDevice.model || ''}
                      onChange={(e) => setEditingDevice({ ...editingDevice, model: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton
                      fieldLabel="Device Model"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingDevice({ ...editingDevice, model: v })}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Color</label>
                  <input
                    type="text"
                    value={editingDevice.color || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, color: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">IMEI / Serial Number</label>
                  <input
                    type="text"
                    value={editingDevice.imei_or_serial || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, imei_or_serial: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Condition</label>
                  <select
                    value={editingDevice.condition || 'Good'}
                    onChange={(e) => setEditingDevice({ ...editingDevice, condition: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  >
                    <option value="Brand New">Brand New</option>
                    <option value="Excellent">Excellent</option>
                    <option value="Good">Good</option>
                    <option value="Fair / Scratched">Fair / Scratched</option>
                    <option value="Needs Repair">Needs Repair</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Purchase / Service Date</label>
                  <input
                    type="date"
                    value={editingDevice.purchase_or_service_date || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, purchase_or_service_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Related Product Code</label>
                  <input
                    type="text"
                    value={editingDevice.related_product_code || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, related_product_code: e.target.value })}
                    placeholder="PRD-000001"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Warranty Information</label>
                  <input
                    type="text"
                    value={editingDevice.warranty_info || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, warranty_info: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Customer Reported Issue</label>
                  <textarea
                    rows={2}
                    value={editingDevice.reported_issue || ''}
                    onChange={(e) => setEditingDevice({ ...editingDevice, reported_issue: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Service Notes</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={editingDevice.service_notes || ''}
                      onChange={(e) => setEditingDevice({ ...editingDevice, service_notes: e.target.value })}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                    />
                    <VoiceInputButton
                      fieldLabel="Service Notes"
                      defaultLang={settings.language}
                      onConfirm={(v) => setEditingDevice({ ...editingDevice, service_notes: v })}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
              <button type="button" onClick={() => setEditingDevice(null)} className="px-4 py-2 rounded-lg text-sm">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700">
                Save Device
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Device Details Modal */}
      {viewingDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">{viewingDevice.device_name}</h3>
              <button type="button" onClick={() => setViewingDevice(null)}><X className="w-5 h-5" /></button>
            </div>
            {viewingDevice.primary_image && (
              <img
                src={viewingDevice.primary_image}
                alt={viewingDevice.device_name}
                referrerPolicy="no-referrer"
                onClick={() => setPreviewPhoto(viewingDevice.primary_image)}
                className="w-full max-h-56 object-cover rounded-xl cursor-pointer border"
              />
            )}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><b>Brand:</b> {viewingDevice.brand || '—'}</div>
              <div><b>Model:</b> {viewingDevice.model || '—'}</div>
              <div><b>Color:</b> {viewingDevice.color || '—'}</div>
              <div><b>Condition:</b> {viewingDevice.condition}</div>
              <div><b>IMEI / Serial:</b> <span className="font-mono">{viewingDevice.imei_or_serial || '—'}</span></div>
              <div><b>Related Code:</b> <span className="font-mono">{viewingDevice.related_product_code || '—'}</span></div>
              <div className="col-span-2"><b>Warranty:</b> {viewingDevice.warranty_info || '—'}</div>
              <div className="col-span-2"><b>Reported Issue:</b> {viewingDevice.reported_issue || '—'}</div>
              <div className="col-span-2"><b>Service Notes:</b> {viewingDevice.service_notes || '—'}</div>
            </div>
            {viewingDevice.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {viewingDevice.attachments.map((att, idx) => (
                  <img
                    key={idx}
                    src={att}
                    alt="Attachment"
                    referrerPolicy="no-referrer"
                    onClick={() => setPreviewPhoto(att)}
                    className="w-16 h-16 rounded-lg object-cover border cursor-pointer"
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {imageEditorTarget && (
        <ImageEditorModal
          title="Capture or Edit Picture"
          onSaveDataUrl={handleSavePhoto}
          onClose={() => setImageEditorTarget(null)}
        />
      )}

      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6 cursor-pointer"
        >
          <img src={previewPhoto} alt="Preview" referrerPolicy="no-referrer" className="max-h-[85vh] rounded-xl" />
        </div>
      )}
    </div>
  );
};
