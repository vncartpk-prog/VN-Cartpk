const { app, BrowserWindow, dialog, ipcMain, protocol, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const backend = require('./backend-bundle.cjs');

let mainWindow = null;
let paths = null;
let db = null;
let service = null;

function initStorage() {
  const userDataDir = path.join(app.getPath('userData'), 'vncart-data');
  paths = backend.resolveDataPaths(userDataDir);
  db = backend.openDatabase(paths.dbPath);
  backend.seedDefaultsAndStarterCatalog(db, paths.backupsDir);
  service = new backend.BusinessService(db);
}

function getDb() {
  return db;
}

function setDb(nextDb) {
  db = nextDb;
  service = new backend.BusinessService(db);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    title: 'VN Cart — Smart Business Manager Pro',
    icon: path.join(__dirname, '../src/assets/images/vncart_app_logo_1796794221299.jpg'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

function registerIpcHandlers() {
  ipcMain.handle('db:dashboard', () => service.getDashboardStats());
  ipcMain.handle('db:settings:get', () => service.getSettings());
  ipcMain.handle('db:settings:update', (_e, patch) => service.updateSettings(patch));
  ipcMain.handle('db:security:verifyPin', (_e, { pin }) => ({ ok: service.verifyPin(pin) }));
  ipcMain.handle('db:security:setPin', (_e, { newPin, currentPin }) => service.setPin(newPin, currentPin));
  ipcMain.handle('db:maintenance:integrity', () => ({
    ...service.checkDatabaseIntegrity(),
    dbPath: paths.dbPath,
    dataDir: paths.dataDir,
  }));
  ipcMain.handle('db:maintenance:clearAll', () => {
    service.clearAllBusinessRecords();
    return { ok: true };
  });

  ipcMain.handle('media:upload', (_e, { dataUrl, folder = 'products', filename = 'img.jpg' }) => {
    const match = String(dataUrl || '').match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) throw new Error('Invalid image payload.');
    const safeFolder = ['products', 'customers', 'devices', 'branding'].includes(folder) ? folder : 'products';
    const ext = match[1].replace('jpeg', 'jpg').replace('+xml', '');
    const safeBase = path.basename(filename, path.extname(filename)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'img';
    const outName = `${safeBase}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
    const outPath = path.join(paths.mediaDir, safeFolder, outName);
    fs.writeFileSync(outPath, Buffer.from(match[2], 'base64'));
    return { url: `vncart-media://${safeFolder}/${outName}` };
  });

  ipcMain.handle('db:products:list', (_e, { search = '', category = '' }) => service.listProducts(search, category));
  ipcMain.handle('db:products:create', (_e, input) => service.createProduct(input));
  ipcMain.handle('db:products:update', (_e, { id, input }) => service.updateProduct(id, input));
  ipcMain.handle('db:products:delete', (_e, { id }) => {
    service.deleteProduct(id);
    return { ok: true };
  });
  ipcMain.handle('db:products:adjustStock', (_e, { id, qtyChange, reason, notes }) =>
    service.adjustStock(id, qtyChange, reason, notes)
  );
  ipcMain.handle('db:stock:movements', (_e, { productId }) => service.listStockMovements(productId));

  ipcMain.handle('db:customers:list', (_e, { search = '' }) => service.listCustomers(search));
  ipcMain.handle('db:customers:profile', (_e, { id }) => service.getCustomerProfile(id));
  ipcMain.handle('db:customers:create', (_e, input) => service.createCustomer(input));
  ipcMain.handle('db:customers:update', (_e, { id, input }) => service.updateCustomer(id, input));
  ipcMain.handle('db:customers:delete', (_e, { id }) => {
    service.deleteCustomer(id);
    return { ok: true };
  });

  ipcMain.handle('db:devices:add', (_e, { customerId, input }) => service.addCustomerDevice(customerId, input));
  ipcMain.handle('db:devices:update', (_e, { customerId, deviceId, input }) =>
    service.updateCustomerDevice(customerId, deviceId, input)
  );
  ipcMain.handle('db:devices:delete', (_e, { customerId, deviceId }) => {
    service.deleteCustomerDevice(customerId, deviceId);
    return { ok: true };
  });
  ipcMain.handle('db:devices:search', (_e, { q = '' }) => service.searchDevices(q));

  ipcMain.handle('db:bills:list', (_e, params) => service.listBills(params));
  ipcMain.handle('db:bills:detail', (_e, { id }) => service.getBillDetail(id));
  ipcMain.handle('db:bills:create', async (_e, input) => {
    const bill = service.createBill(input);
    const settings = service.getSettings();
    if (settings.autoBackupEnabled) {
      backend.createLocalBackup(db, paths, settings.backupFolder).catch(() => {});
    }
    return bill;
  });

  ipcMain.handle('db:payments:list', (_e, { limit = 100 }) => service.listPayments(limit));
  ipcMain.handle('db:payments:receive', (_e, input) => service.receivePayment(input));
  ipcMain.handle('db:payments:reverse', (_e, { id, reason }) => service.reversePayment(id, reason));
  ipcMain.handle('db:audit:list', (_e, { limit = 100 }) => service.listAuditLogs(limit));
  ipcMain.handle('db:reports', (_e, { dateFrom, dateTo }) => service.getReports(dateFrom, dateTo));

  ipcMain.handle('backup:list', () => {
    const settings = service.getSettings();
    return {
      folder: settings.backupFolder || paths.backupsDir,
      files: backend.listLocalBackups(paths, settings.backupFolder),
    };
  });
  ipcMain.handle('backup:create', () => {
    const settings = service.getSettings();
    return backend.createLocalBackup(db, paths, settings.backupFolder);
  });
  ipcMain.handle('backup:restore', (_e, { filename, zipBase64 }) => {
    if (zipBase64) {
      const clean = zipBase64.includes(',') ? zipBase64.split(',')[1] : zipBase64;
      return backend.restoreBackupFromZip(Buffer.from(clean, 'base64'), paths, getDb, setDb);
    }
    const settings = service.getSettings();
    const dir = settings.backupFolder && fs.existsSync(settings.backupFolder) ? settings.backupFolder : paths.backupsDir;
    return backend.restoreBackupFromZip(path.join(dir, path.basename(filename)), paths, getDb, setDb);
  });

  ipcMain.handle('dialog:pickBackupFolder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Local Backup Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('pdf:saveBytes', async (_e, { filename, base64Data }) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Invoice / Receipt PDF',
      defaultPath: filename,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    fs.writeFileSync(result.filePath, Buffer.from(base64Data, 'base64'));
    return { saved: true, filePath: result.filePath };
  });

  ipcMain.handle('window:print', () => {
    return new Promise((resolve) => {
      mainWindow.webContents.print({ silent: false, printBackground: true }, () => resolve());
    });
  });
}

app.whenReady().then(() => {
  initStorage();

  protocol.handle('vncart-media', (request) => {
    const rel = request.url.replace('vncart-media://', '');
    const resolved = path.normalize(path.join(paths.mediaDir, rel));
    if (!resolved.startsWith(paths.mediaDir)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(`file://${resolved}`);
  });

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (db) {
    try {
      db.close();
    } catch {
      // ignore
    }
  }
  if (process.platform !== 'darwin') app.quit();
});
