import React, { useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, Upload } from 'lucide-react';
import type { AppLanguage, AppSettings, PaperSize, ThemeMode } from '../types';
import { api } from '../lib/bridge';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdated: (next: AppSettings) => void;
  onDataReset: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ settings, onUpdated, onDataReset }) => {
  const [form, setForm] = useState<AppSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const [newPin, setNewPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [integrityReport, setIntegrityReport] = useState<{
    ok: boolean;
    details: string[];
    dbPath: string;
    migrations: Array<{ version: number; name: string; applied_at: string }>;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrMsg('');
    try {
      const updated = await api.updateSettings(form);
      onUpdated(updated);
      setMsg('Settings saved to local SQLite database.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.readAsDataURL(file);
    });
    const uploaded = await api.uploadMedia(dataUrl, 'branding', 'logo.jpg');
    setForm((prev) => ({ ...prev, businessLogo: uploaded.url }));
  };

  const handleSetPin = async (enable: boolean) => {
    setErrMsg('');
    setMsg('');
    const res = await api.setPin(enable ? newPin : null, currentPin);
    if (!res.ok) {
      setErrMsg(res.message);
      return;
    }
    setNewPin('');
    setCurrentPin('');
    const updated = await api.getSettings();
    onUpdated(updated);
    setForm(updated);
    setMsg(res.message);
  };

  const runMaintenanceCheck = async () => {
    const res = await api.checkIntegrity();
    setIntegrityReport(res);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {msg && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-xs text-rose-700 dark:text-rose-200">
          {errMsg}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {/* Business Profile */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-white">Business Profile & Branding</h3>
          <div className="flex flex-wrap items-center gap-4">
            {form.businessLogo && (
              <img
                src={form.businessLogo}
                alt="Logo"
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-xl object-cover border border-slate-200"
              />
            )}
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer hover:bg-blue-700">
              <Upload className="w-4 h-4" />
              Upload Business Logo
              <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Business Name</label>
              <input
                type="text"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Phone Number</label>
              <input
                type="text"
                value={form.businessPhone}
                onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">WhatsApp Number</label>
              <input
                type="text"
                value={form.businessWhatsapp}
                onChange={(e) => setForm({ ...form, businessWhatsapp: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Business Address</label>
              <input
                type="text"
                value={form.businessAddress}
                onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
        </section>

        {/* Currency, Numbering, Tax & Inventory Rules */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-white">Billing, Currency & Inventory Rules</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Currency Symbol</label>
              <input
                type="text"
                value={form.currencySymbol}
                onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Currency Code</label>
              <input
                type="text"
                value={form.currencyCode}
                onChange={(e) => setForm({ ...form, currencyCode: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Date Format</label>
              <select
                value={form.dateFormat}
                onChange={(e) => setForm({ ...form, dateFormat: e.target.value as AppSettings['dateFormat'] })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Invoice Prefix</label>
              <input
                type="text"
                value={form.invoicePrefix}
                onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Default Discount (%)</label>
              <input
                type="number"
                min={0}
                value={form.defaultDiscountPercent}
                onChange={(e) => setForm({ ...form, defaultDiscountPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Default Tax (%)</label>
              <input
                type="number"
                min={0}
                value={form.defaultTaxPercent}
                onChange={(e) => setForm({ ...form, defaultTaxPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Low-Stock Alert Threshold</label>
              <input
                type="number"
                min={0}
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Language</label>
              <select
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value as AppLanguage })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="en">English</option>
                <option value="ur">اردو (Urdu)</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowPerItemDiscount}
                onChange={(e) => setForm({ ...form, allowPerItemDiscount: e.target.checked })}
              />
              Allow per-item discount on bills
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowNegativeStock}
                onChange={(e) => setForm({ ...form, allowNegativeStock: e.target.checked })}
              />
              Allow selling out-of-stock items (negative stock)
            </label>
          </div>
        </section>

        {/* Printing & Theme */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-white">Receipt Printing & Appearance</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Default Paper Size</label>
              <select
                value={form.paperSize}
                onChange={(e) => setForm({ ...form, paperSize: e.target.value as PaperSize })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="A4">A4 Standard Invoice</option>
                <option value="80mm">80mm Thermal Receipt</option>
                <option value="58mm">58mm Thermal Receipt</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Preferred Printer</label>
              <input
                type="text"
                value={form.selectedPrinter}
                onChange={(e) => setForm({ ...form, selectedPrinter: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">App Theme</label>
              <select
                value={form.theme}
                onChange={(e) => setForm({ ...form, theme: e.target.value as ThemeMode })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-500 mb-1">Receipt Header Tagline</label>
              <input
                type="text"
                value={form.receiptHeader}
                onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-500 mb-1">Receipt Footer Message</label>
              <textarea
                rows={2}
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
            >
              {saving ? 'Saving...' : 'Save All Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* PIN Security */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-600" />
          <h3 className="font-bold text-slate-900 dark:text-white">Application PIN Lock Security</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
          {settings.pinEnabled && (
            <input
              type="password"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              placeholder="Current PIN"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
          )}
          <input
            type="password"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value)}
            placeholder="New 4-8 digit PIN"
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleSetPin(true)}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold"
            >
              {settings.pinEnabled ? 'Update PIN' : 'Enable PIN Lock'}
            </button>
            {settings.pinEnabled && (
              <button
                type="button"
                onClick={() => handleSetPin(false)}
                className="px-4 py-2 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold"
              >
                Disable PIN
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Database Maintenance */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-slate-900 dark:text-white">SQLite Database Maintenance</h3>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={runMaintenanceCheck}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Run Integrity Check
            </button>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-3.5 py-2 rounded-lg border border-rose-300 text-rose-600 text-xs font-semibold"
              >
                Clear Business Data
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await api.clearAllRecords();
                  setConfirmReset(false);
                  onDataReset();
                  setMsg('All products, customers, bills, and payments have been cleared.');
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
              >
                Confirm Clear Everything
              </button>
            )}
          </div>
        </div>

        {integrityReport && (
          <div className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono space-y-1">
            <div>Status: <b className={integrityReport.ok ? 'text-emerald-600' : 'text-rose-600'}>{integrityReport.details.join(', ')}</b></div>
            <div>SQLite Path: {integrityReport.dbPath}</div>
            <div>Migrations Applied: {integrityReport.migrations.map((m) => `v${m.version} (${m.name})`).join(', ')}</div>
          </div>
        )}
      </section>
    </div>
  );
};
