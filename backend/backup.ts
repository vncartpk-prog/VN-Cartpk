import AdmZip from 'adm-zip';
import fs from 'node:fs';
import path from 'node:path';
import { backup as sqliteBackup, DatabaseSync } from 'node:sqlite';
import type { BackupFileInfo } from '../src/types.ts';
import { DbPaths, openDatabase, runIntegrityCheck } from './db.ts';

export async function createLocalBackup(
  db: DatabaseSync,
  paths: DbPaths,
  targetFolder?: string
): Promise<BackupFileInfo> {
  const destDir = targetFolder && fs.existsSync(targetFolder) ? targetFolder : paths.backupsDir;
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `VN-Cart-Backup-${stamp}.zip`;
  const tempDbCopy = path.join(paths.dataDir, `snapshot-${Date.now()}.db`);
  const tempZipPath = path.join(destDir, `.tmp-${filename}`);
  const finalZipPath = path.join(destDir, filename);

  try {
    // Use SQLite online backup API so WAL state is safely flushed into a self-contained snapshot
    await sqliteBackup(db, tempDbCopy);

    const zip = new AdmZip();
    zip.addLocalFile(tempDbCopy, '', 'vncart.db');

    if (fs.existsSync(paths.mediaDir)) {
      zip.addLocalFolder(paths.mediaDir, 'media');
    }

    const manifest = {
      app: 'VN Cart — Smart Business Manager Pro',
      version: 1,
      createdAt: new Date().toISOString(),
    };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));

    // Write atomically to temp file then rename so an existing backup is never corrupted
    zip.writeZip(tempZipPath);
    fs.renameSync(tempZipPath, finalZipPath);

    const stats = fs.statSync(finalZipPath);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastBackupAt', ?)").run(manifest.createdAt);
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastBackupStatus', 'Success')").run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastBackupError', '')").run();

    return {
      filename,
      fullPath: finalZipPath,
      sizeBytes: stats.size,
      createdAt: stats.birthtime.toISOString(),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Backup failed';
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastBackupStatus', 'Failed')").run();
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastBackupError', ?)").run(msg);
    if (fs.existsSync(tempZipPath)) fs.unlinkSync(tempZipPath);
    throw err;
  } finally {
    if (fs.existsSync(tempDbCopy)) fs.unlinkSync(tempDbCopy);
  }
}

export function listLocalBackups(paths: DbPaths, customFolder?: string): BackupFileInfo[] {
  const dir = customFolder && fs.existsSync(customFolder) ? customFolder : paths.backupsDir;
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.zip') && !f.startsWith('.tmp-'))
    .map((filename) => {
      const fullPath = path.join(dir, filename);
      const st = fs.statSync(fullPath);
      return {
        filename,
        fullPath,
        sizeBytes: st.size,
        createdAt: st.mtime.toISOString(),
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

  return files;
}

export async function restoreBackupFromZip(
  zipBufferOrPath: Buffer | string,
  paths: DbPaths,
  getDb: () => DatabaseSync,
  setDb: (nextDb: DatabaseSync) => void
): Promise<{ ok: boolean; message: string }> {
  const stageDir = path.join(paths.dataDir, `restore-stage-${Date.now()}`);
  fs.mkdirSync(stageDir, { recursive: true });

  try {
    const zip = typeof zipBufferOrPath === 'string' ? new AdmZip(zipBufferOrPath) : new AdmZip(zipBufferOrPath);
    zip.extractAllTo(stageDir, true);

    const stagedDbPath = path.join(stageDir, 'vncart.db');
    if (!fs.existsSync(stagedDbPath)) {
      throw new Error('Invalid backup archive: vncart.db is missing.');
    }

    // Verify staged database integrity before touching live data
    const testDb = openDatabase(stagedDbPath);
    const check = runIntegrityCheck(testDb);
    testDb.close();
    if (!check.ok) {
      throw new Error(`Backup database failed integrity check: ${check.details.join(', ')}`);
    }

    // Create a pre-restore safety backup first
    const currentDb = getDb();
    await createLocalBackup(currentDb, paths, paths.backupsDir);
    currentDb.close();

    // Remove WAL/SHM remnants and replace main DB
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${paths.dbPath}${suffix}`;
      if (fs.existsSync(target)) fs.unlinkSync(target);
    }
    fs.copyFileSync(stagedDbPath, paths.dbPath);

    // Restore media folder if included
    const stagedMedia = path.join(stageDir, 'media');
    if (fs.existsSync(stagedMedia)) {
      fs.cpSync(stagedMedia, paths.mediaDir, { recursive: true, force: true });
    }

    const reopened = openDatabase(paths.dbPath);
    setDb(reopened);

    return { ok: true, message: 'Backup restored safely with pre-restore safety snapshot.' };
  } finally {
    if (fs.existsSync(stageDir)) {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }
}
