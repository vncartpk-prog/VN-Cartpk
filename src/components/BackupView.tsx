import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  FolderOpen,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type { AppSettings, BackupFileInfo } from '../types';
import { api, formatDateTime, isElectronDesktop } from '../lib/bridge';

interface BackupViewProps {
  settings: AppSettings;
  onSettingsUpdated: (s: AppSettings) => void;
  onRestored: () => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  settings,
  onSettingsUpdated,
  onRestored,
}) => {
  const [folder, setFolder] = useState(settings.backupFolder);
  const [files, setFiles] = useState<BackupFileInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadBackups = async () => {
    try {
      const res = await api.listBackups();
      setFolder(res.folder);
      setFiles(res.files);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to list backups');
    }
  };

  useEffect(() => {
    loadBackups();
  }, []);

  const handleBackupNow = async () => {
    setBusy(true);
    setErrMsg('');
    setStatusMsg('');
    try {
      const info = await api.createBackup();
      setStatusMsg(`Backup created: ${info.filename} (${Math.round(info.sizeBytes / 1024)} KB)`);
      const updated = await api.getSettings();
      onSettingsUpdated(updated);
      await loadBackups();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Backup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleChooseFolder = async () => {
    if (window.electronAPI?.pickBackupFolder) {
      const picked = await window.electronAPI.pickBackupFolder();
      if (picked) {
        setFolder(picked);
        const updated = await api.updateSettings({ backupFolder: picked });
        onSettingsUpdated(updated);
        await loadBackups();
      }
    } else {
      const updated = await api.updateSettings({ backupFolder: folder });
      onSettingsUpdated(updated);
      setStatusMsg('Local backup folder updated.');
      await loadBackups();
    }
  };

  const handleRestoreFile = async (filename: string) => {
    setBusy(true);
    setErrMsg('');
    try {
      const res = await api.restoreBackup({ filename });
      setStatusMsg(res.message);
      onRestored();
      await loadBackups();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadZipRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrMsg('');
    try {
      const b64 = await new Promise<string>((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.readAsDataURL(file);
      });
      const res = await api.restoreBackup({ zipBase64: b64 });
      setStatusMsg(res.message);
      onRestored();
      await loadBackups();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Restore from archive failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Backup Action Card */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Local Backup & Disaster Recovery</h2>
            <p className="text-xs text-slate-500">
              Bundles your SQLite database and all product/customer/device images into one verified ZIP archive.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleBackupNow}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <DatabaseBackup className="w-4 h-4" />
            {busy ? 'Working...' : 'Back Up Now'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
            <div className="text-slate-500">Last Backup Date & Time</div>
            <div className="font-mono font-semibold mt-1">
              {settings.lastBackupAt ? formatDateTime(settings.lastBackupAt, settings.dateFormat) : 'Never'}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
            <div className="text-slate-500">Backup Status</div>
            <div className={`font-semibold mt-1 ${settings.lastBackupStatus === 'Failed' ? 'text-rose-600' : 'text-emerald-600'}`}>
              {settings.lastBackupStatus || 'Ready'}
            </div>
            {settings.lastBackupError && <div className="text-rose-500 mt-0.5">{settings.lastBackupError}</div>}
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 flex items-center justify-between">
            <div>
              <div className="text-slate-500">Automatic Local Backup</div>
              <div className="font-semibold mt-1">{settings.autoBackupEnabled ? 'Enabled (After Bills)' : 'Manual Only'}</div>
            </div>
            <input
              type="checkbox"
              checked={settings.autoBackupEnabled}
              onChange={async (e) => {
                const updated = await api.updateSettings({ autoBackupEnabled: e.target.checked });
                onSettingsUpdated(updated);
              }}
              className="w-4 h-4"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
          />
          <button
            type="button"
            onClick={handleChooseFolder}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FolderOpen className="w-4 h-4" />
            {isElectronDesktop() ? 'Choose Folder...' : 'Save Folder Path'}
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer hover:bg-blue-700">
            <Upload className="w-4 h-4" />
            Restore From ZIP File
            <input type="file" accept=".zip" onChange={handleUploadZipRestore} className="hidden" />
          </label>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 text-xs text-rose-700 dark:text-rose-200">
            {errMsg}
          </div>
        )}
      </div>

      {/* Export CSV / Excel */}
      {!isElectronDesktop() && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">Export Records to CSV or Excel</h3>
            <p className="text-xs text-slate-500">Download offline spreadsheets for accounting or stock audits.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="/api/export/products?format=xlsx" className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200">
              Products (.xlsx)
            </a>
            <a href="/api/export/products?format=csv" className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200">
              Products (.csv)
            </a>
            <a href="/api/export/customers?format=xlsx" className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200">
              Customers (.xlsx)
            </a>
            <a href="/api/export/bills?format=xlsx" className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold hover:bg-slate-200">
              Bills (.xlsx)
            </a>
          </div>
        </div>
      )}

      {/* Existing Backup Snapshots */}
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-semibold text-sm">Saved Local Backup Archives ({files.length})</h3>
          <button type="button" onClick={loadBackups} className="text-xs text-blue-600 inline-flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Archive Filename</th>
                <th className="px-4 py-2.5">Created</th>
                <th className="px-4 py-2.5 text-right">Size</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {files.length === 0 ? (
                <tr><td colSpan={4} className="p-6 text-center text-slate-500">No backups found in this folder yet.</td></tr>
              ) : (
                files.map((f) => (
                  <tr key={f.filename}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{f.filename}</td>
                    <td className="px-4 py-2.5 text-slate-500">{formatDateTime(f.createdAt, settings.dateFormat)}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{Math.round(f.sizeBytes / 1024)} KB</td>
                    <td className="px-4 py-2.5 text-right space-x-3">
                      {!isElectronDesktop() && (
                        <a
                          href={`/api/backups/download/${encodeURIComponent(f.filename)}`}
                          className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRestoreFile(f.filename)}
                        className="text-emerald-600 font-semibold hover:underline"
                      >
                        Restore This Backup
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
