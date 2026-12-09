import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import * as XLSX from 'xlsx';
import { openDatabase, resolveDataPaths, seedDefaultsAndStarterCatalog } from './backend/db.ts';
import { BusinessService } from './backend/service.ts';
import { createLocalBackup, listLocalBackups, restoreBackupFromZip } from './backend/backup.ts';

const PORT = Number(process.env.PORT || 3000);
const paths = resolveDataPaths();
let db = openDatabase(paths.dbPath);
seedDefaultsAndStarterCatalog(db, paths.backupsDir);
let service = new BusinessService(db);

function getDb() {
  return db;
}

function setDb(nextDb: ReturnType<typeof openDatabase>) {
  db = nextDb;
  service = new BusinessService(db);
}

const app = express();
app.use(express.json({ limit: '35mb' }));
app.use('/media', express.static(paths.mediaDir));

function wrap(fn: (req: express.Request, res: express.Response) => Promise<void> | void) {
  return async (req: express.Request, res: express.Response) => {
    try {
      await fn(req, res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server error';
      res.status(400).json({ error: message });
    }
  };
}

// ---------- DASHBOARD ----------
app.get('/api/dashboard', wrap((_req, res) => {
  res.json(service.getDashboardStats());
}));

// ---------- SETTINGS & SECURITY ----------
app.get('/api/settings', wrap((_req, res) => {
  res.json(service.getSettings());
}));

app.put('/api/settings', wrap((req, res) => {
  res.json(service.updateSettings(req.body));
}));

app.post('/api/security/verify-pin', wrap((req, res) => {
  const ok = service.verifyPin(String(req.body?.pin || ''));
  res.json({ ok });
}));

app.post('/api/security/set-pin', wrap((req, res) => {
  const result = service.setPin(req.body?.newPin ?? null, req.body?.currentPin);
  res.json(result);
}));

app.get('/api/maintenance/integrity', wrap((_req, res) => {
  res.json({ ...service.checkDatabaseIntegrity(), dbPath: paths.dbPath, dataDir: paths.dataDir });
}));

app.post('/api/maintenance/clear-all', wrap((_req, res) => {
  service.clearAllBusinessRecords();
  res.json({ ok: true });
}));

// ---------- LOCAL MEDIA UPLOAD ----------
app.post('/api/media/upload', wrap((req, res) => {
  const { dataUrl, folder = 'products', filename = 'image.jpg' } = req.body as {
    dataUrl: string;
    folder?: 'products' | 'customers' | 'devices' | 'branding';
    filename?: string;
  };
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    throw new Error('Invalid image payload.');
  }
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) throw new Error('Malformed base64 image data.');

  const safeFolder = ['products', 'customers', 'devices', 'branding'].includes(folder) ? folder : 'products';
  const ext = match[1].replace('jpeg', 'jpg').replace('+xml', '');
  const safeBase = path.basename(filename, path.extname(filename)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'img';
  const outName = `${safeBase}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
  const outPath = path.join(paths.mediaDir, safeFolder, outName);
  fs.writeFileSync(outPath, Buffer.from(match[2], 'base64'));
  res.json({ url: `/media/${safeFolder}/${outName}` });
}));

// ---------- PRODUCTS & INVENTORY ----------
app.get('/api/products', wrap((req, res) => {
  const search = String(req.query.search || '');
  const category = String(req.query.category || '');
  res.json(service.listProducts(search, category));
}));

app.post('/api/products', wrap((req, res) => {
  res.status(201).json(service.createProduct(req.body));
}));

app.put('/api/products/:id', wrap((req, res) => {
  res.json(service.updateProduct(Number(req.params.id), req.body));
}));

app.delete('/api/products/:id', wrap((req, res) => {
  service.deleteProduct(Number(req.params.id));
  res.json({ ok: true });
}));

app.post('/api/products/:id/stock', wrap((req, res) => {
  const updated = service.adjustStock(
    Number(req.params.id),
    Number(req.body.qtyChange),
    String(req.body.reason || 'Manual Adjustment'),
    String(req.body.notes || '')
  );
  res.json(updated);
}));

app.get('/api/stock-movements', wrap((req, res) => {
  const pid = req.query.productId ? Number(req.query.productId) : undefined;
  res.json(service.listStockMovements(pid));
}));

// ---------- CUSTOMERS & DEVICES ----------
app.get('/api/customers', wrap((req, res) => {
  res.json(service.listCustomers(String(req.query.search || '')));
}));

app.get('/api/customers/:id', wrap((req, res) => {
  const profile = service.getCustomerProfile(Number(req.params.id));
  if (!profile) {
    res.status(404).json({ error: 'Customer not found.' });
    return;
  }
  res.json(profile);
}));

app.post('/api/customers', wrap((req, res) => {
  res.status(201).json(service.createCustomer(req.body));
}));

app.put('/api/customers/:id', wrap((req, res) => {
  res.json(service.updateCustomer(Number(req.params.id), req.body));
}));

app.delete('/api/customers/:id', wrap((req, res) => {
  service.deleteCustomer(Number(req.params.id));
  res.json({ ok: true });
}));

app.post('/api/customers/:id/devices', wrap((req, res) => {
  res.status(201).json(service.addCustomerDevice(Number(req.params.id), req.body));
}));

app.put('/api/customers/:customerId/devices/:deviceId', wrap((req, res) => {
  res.json(service.updateCustomerDevice(Number(req.params.customerId), Number(req.params.deviceId), req.body));
}));

app.delete('/api/customers/:customerId/devices/:deviceId', wrap((req, res) => {
  service.deleteCustomerDevice(Number(req.params.customerId), Number(req.params.deviceId));
  res.json({ ok: true });
}));

app.get('/api/devices/search', wrap((req, res) => {
  res.json(service.searchDevices(String(req.query.q || '')));
}));

// ---------- BILLING & INVOICES ----------
app.get('/api/bills', wrap((req, res) => {
  res.json(
    service.listBills({
      page: Number(req.query.page || 1),
      pageSize: Number(req.query.pageSize || 12),
      search: String(req.query.search || ''),
      status: String(req.query.status || 'all'),
      customerId: req.query.customerId ? Number(req.query.customerId) : undefined,
      dateFrom: req.query.dateFrom ? String(req.query.dateFrom) : undefined,
      dateTo: req.query.dateTo ? String(req.query.dateTo) : undefined,
    })
  );
}));

app.get('/api/bills/:id', wrap((req, res) => {
  const bill = service.getBillDetail(Number(req.params.id));
  if (!bill) {
    res.status(404).json({ error: 'Invoice not found.' });
    return;
  }
  res.json(bill);
}));

app.post('/api/bills', wrap((req, res) => {
  const bill = service.createBill(req.body);
  // Trigger auto-backup in background if enabled
  const settings = service.getSettings();
  if (settings.autoBackupEnabled) {
    createLocalBackup(db, paths, settings.backupFolder).catch(() => {});
  }
  res.status(201).json(bill);
}));

// ---------- PAYMENTS & REVERSALS ----------
app.get('/api/payments', wrap((req, res) => {
  res.json(service.listPayments(Number(req.query.limit || 100)));
}));

app.post('/api/payments', wrap((req, res) => {
  res.status(201).json(service.receivePayment(req.body));
}));

app.post('/api/payments/:id/reverse', wrap((req, res) => {
  res.json(service.reversePayment(Number(req.params.id), String(req.body?.reason || '')));
}));

app.get('/api/audit-logs', wrap((req, res) => {
  res.json(service.listAuditLogs(Number(req.query.limit || 100)));
}));

// ---------- REPORTS & EXPORTS ----------
app.get('/api/reports', wrap((req, res) => {
  const from = req.query.dateFrom ? String(req.query.dateFrom) : undefined;
  const to = req.query.dateTo ? String(req.query.dateTo) : undefined;
  res.json(service.getReports(from, to));
}));

app.get('/api/export/:type', wrap((req, res) => {
  const type = req.params.type;
  const format = String(req.query.format || 'xlsx');
  let rows: Array<Record<string, unknown>> = [];
  let sheetName = 'Export';

  if (type === 'products') {
    sheetName = 'Products';
    rows = service.listProducts().map((p) => ({
      Code: p.product_code,
      Barcode: p.barcode,
      Name: p.name,
      Brand: p.brand,
      Model: p.model,
      Category: p.category,
      Color: p.color,
      PurchasePrice: p.purchase_price,
      SellingPrice: p.selling_price,
      StockQty: p.stock_qty,
      MinAlert: p.min_stock_alert,
      Supplier: p.supplier_info,
    }));
  } else if (type === 'customers') {
    sheetName = 'Customers';
    rows = service.listCustomers().map((c) => ({
      CustomerID: c.customer_code,
      Name: c.full_name,
      PrimaryPhone: c.primary_phone,
      SecondaryPhone: c.secondary_phone,
      WhatsApp: c.whatsapp_number,
      City: c.city,
      Address: c.address,
      TotalBilled: c.total_billed,
      TotalPaid: c.total_paid,
      OutstandingBalance: c.outstanding_balance,
    }));
  } else {
    sheetName = 'Bills';
    rows = service.listBills({ page: 1, pageSize: 5000 }).items.map((b) => ({
      InvoiceNo: b.invoice_no,
      Date: b.created_at,
      CustomerCode: b.customer_code,
      CustomerName: b.customer_name,
      Phone: b.customer_phone,
      Subtotal: b.subtotal,
      Discount: b.discount_total,
      Tax: b.tax_amount,
      FinalTotal: b.final_total,
      AmountPaid: b.amount_paid,
      Remaining: b.remaining_balance,
      Status: b.payment_status,
      Method: b.payment_method,
    }));
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  if (format === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(ws);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="vn-cart-${type}.csv"`);
    res.send(csv);
  } else {
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="vn-cart-${type}.xlsx"`);
    res.send(buf);
  }
}));

// ---------- LOCAL BACKUP & RESTORE ----------
app.get('/api/backups', wrap((_req, res) => {
  const settings = service.getSettings();
  res.json({
    folder: settings.backupFolder || paths.backupsDir,
    files: listLocalBackups(paths, settings.backupFolder),
  });
}));

app.post('/api/backups/create', wrap(async (_req, res) => {
  const settings = service.getSettings();
  const info = await createLocalBackup(db, paths, settings.backupFolder);
  res.json(info);
}));

app.get('/api/backups/download/:filename', wrap((req, res) => {
  const settings = service.getSettings();
  const dir = settings.backupFolder && fs.existsSync(settings.backupFolder) ? settings.backupFolder : paths.backupsDir;
  const safeName = path.basename(String(req.params.filename || ''));
  const target = path.join(dir, safeName);
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: 'Backup file not found.' });
    return;
  }
  res.download(target, safeName);
}));

app.post('/api/backups/restore', wrap(async (req, res) => {
  const { filename, zipBase64 } = req.body as { filename?: string; zipBase64?: string };
  if (zipBase64) {
    const cleanB64 = zipBase64.includes(',') ? zipBase64.split(',')[1] : zipBase64;
    const result = await restoreBackupFromZip(Buffer.from(cleanB64, 'base64'), paths, getDb, setDb);
    res.json(result);
    return;
  }
  if (!filename) throw new Error('Specify a backup file to restore.');
  const settings = service.getSettings();
  const dir = settings.backupFolder && fs.existsSync(settings.backupFolder) ? settings.backupFolder : paths.backupsDir;
  const safeName = path.basename(filename);
  const fullPath = path.join(dir, safeName);
  if (!fs.existsSync(fullPath)) throw new Error('Backup file not found.');
  const result = await restoreBackupFromZip(fullPath, paths, getDb, setDb);
  res.json(result);
}));

// ---------- OPTIONAL ONLINE AI PRODUCT RECOGNITION ----------
app.post('/api/ai/recognize-product', wrap(async (req, res) => {
  const { imageDataUrl } = req.body as { imageDataUrl: string };
  if (!imageDataUrl) throw new Error('Image is required.');

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error: 'Online AI service is unavailable (no API key configured). Offline color analysis and manual entry remain available.',
    });
    return;
  }

  const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) throw new Error('Please upload or capture a valid image first.');

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        { inlineData: { mimeType: match[1], data: match[2] } },
        {
          text:
            'Inspect this retail product image carefully. Suggest probable product name, category (e.g. Smartphones, Audio & Earbuds, Chargers & Cables, Wearables, Accessories, Spare Parts), visible brand ONLY if clearly printed/readable, visible model ONLY if clearly identifiable (otherwise return "Unknown"), primary visible color, and brief visible characteristics. Never invent or guess a specific model number or brand without clear visual evidence.',
        },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedName: { type: Type.STRING },
          suggestedCategory: { type: Type.STRING },
          suggestedBrand: { type: Type.STRING },
          suggestedModel: { type: Type.STRING },
          detectedColor: { type: Type.STRING },
          characteristics: { type: Type.STRING },
          confidenceNote: { type: Type.STRING },
        },
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  res.json({
    ...parsed,
    isAiSuggestion: true,
    source: 'Online AI Suggestion',
  });
}));

// ---------- VITE / STATIC SERVING ----------
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VN Cart server running at http://localhost:${PORT} (DB: ${paths.dbPath})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
