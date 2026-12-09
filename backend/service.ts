import { DatabaseSync } from 'node:sqlite';
import Decimal from 'decimal.js';
import type {
  AppSettings,
  AuditLog,
  Bill,
  BillItem,
  Customer,
  CustomerDevice,
  DashboardStats,
  Payment,
  Product,
  ReportsPayload,
  StockMovement,
} from '../src/types.ts';
import { hashPin, runIntegrityCheck } from './db.ts';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

function money(val: number | string | Decimal): number {
  return new Decimal(val || 0).toDecimalPlaces(2).toNumber();
}

function nextSequence(db: DatabaseSync, seqName: string): number {
  db.prepare('INSERT OR IGNORE INTO sequences (name, current_value) VALUES (?, 0)').run(seqName);
  db.prepare('UPDATE sequences SET current_value = current_value + 1 WHERE name = ?').run(seqName);
  const row = db.prepare('SELECT current_value FROM sequences WHERE name = ?').get(seqName) as { current_value: number };
  return row.current_value;
}

function formatCode(prefix: string, seq: number, pad = 6): string {
  return `${prefix}-${String(seq).padStart(pad, '0')}`;
}

function addAudit(
  db: DatabaseSync,
  actionType: string,
  entityType: string,
  entityId: string,
  summary: string,
  details: unknown = {}
) {
  db.prepare(
    'INSERT INTO audit_logs (action_type, entity_type, entity_id, summary, details_json) VALUES (?, ?, ?, ?, ?)'
  ).run(actionType, entityType, entityId, summary, JSON.stringify(details));
}

function parseProductRow(row: Record<string, unknown>): Product {
  let images: string[] = [];
  try {
    images = JSON.parse(String(row.images_json || '[]'));
  } catch {
    images = [];
  }
  return {
    id: Number(row.id),
    product_code: String(row.product_code),
    barcode: String(row.barcode || ''),
    name: String(row.name),
    brand: String(row.brand || ''),
    model: String(row.model || ''),
    category: String(row.category || 'General'),
    color: String(row.color || ''),
    description: String(row.description || ''),
    images,
    purchase_price: Number(row.purchase_price || 0),
    selling_price: Number(row.selling_price || 0),
    stock_qty: Number(row.stock_qty || 0),
    min_stock_alert: Number(row.min_stock_alert || 5),
    supplier_info: String(row.supplier_info || ''),
    notes: String(row.notes || ''),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function parseDeviceRow(row: Record<string, unknown>): CustomerDevice {
  let attachments: string[] = [];
  try {
    attachments = JSON.parse(String(row.attachments_json || '[]'));
  } catch {
    attachments = [];
  }
  return {
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    device_name: String(row.device_name),
    brand: String(row.brand || ''),
    model: String(row.model || ''),
    color: String(row.color || ''),
    imei_or_serial: String(row.imei_or_serial || ''),
    condition: String(row.condition || 'Good'),
    purchase_or_service_date: String(row.purchase_or_service_date || ''),
    warranty_info: String(row.warranty_info || ''),
    reported_issue: String(row.reported_issue || ''),
    service_notes: String(row.service_notes || ''),
    related_product_code: String(row.related_product_code || ''),
    primary_image: String(row.primary_image || ''),
    attachments,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export class BusinessService {
  constructor(private db: DatabaseSync) {}

  getSettings(): AppSettings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
    const map: Record<string, string> = {};
    for (const r of rows) map[r.key] = r.value;

    return {
      businessName: map.businessName || 'VN Cart',
      businessSubtitle: map.businessSubtitle || 'Smart Business Manager Pro',
      businessAddress: map.businessAddress || '',
      businessPhone: map.businessPhone || '',
      businessWhatsapp: map.businessWhatsapp || '',
      businessLogo: map.businessLogo || '',
      currencySymbol: map.currencySymbol || 'Rs.',
      currencyCode: map.currencyCode || 'PKR',
      dateFormat: (map.dateFormat as AppSettings['dateFormat']) || 'DD/MM/YYYY',
      invoicePrefix: map.invoicePrefix || 'INV',
      productPrefix: map.productPrefix || 'PRD',
      customerPrefix: map.customerPrefix || 'CUS',
      paperSize: (map.paperSize as AppSettings['paperSize']) || 'A4',
      selectedPrinter: map.selectedPrinter || 'System Default Printer',
      defaultDiscountPercent: Number(map.defaultDiscountPercent || 0),
      defaultTaxPercent: Number(map.defaultTaxPercent || 0),
      allowPerItemDiscount: map.allowPerItemDiscount !== 'false',
      allowNegativeStock: map.allowNegativeStock === 'true',
      lowStockThreshold: Number(map.lowStockThreshold || 5),
      receiptHeader: map.receiptHeader || '',
      receiptFooter: map.receiptFooter || '',
      language: (map.language as AppSettings['language']) || 'en',
      theme: (map.theme as AppSettings['theme']) || 'light',
      backupFolder: map.backupFolder || '',
      autoBackupEnabled: map.autoBackupEnabled !== 'false',
      lastBackupAt: map.lastBackupAt || '',
      lastBackupStatus: map.lastBackupStatus || 'Ready',
      lastBackupError: map.lastBackupError || '',
      pinEnabled: map.pinEnabled === 'true',
      hasPinConfigured: Boolean(map.pinHash),
    };
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    const stmt = this.db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    const forbidden = new Set(['hasPinConfigured', 'pinHash', 'starterSeeded']);
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const [k, v] of Object.entries(patch)) {
        if (forbidden.has(k) || v === undefined) continue;
        stmt.run(k, String(v));
      }
      addAudit(this.db, 'UPDATE_SETTINGS', 'settings', 'app', 'Application settings updated', Object.keys(patch));
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
    return this.getSettings();
  }

  verifyPin(pin: string): boolean {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'pinHash'").get() as { value: string } | undefined;
    if (!row?.value) return true;
    return hashPin(pin) === row.value;
  }

  setPin(newPin: string | null, currentPin?: string): { ok: boolean; message: string } {
    const enabledRow = this.db.prepare("SELECT value FROM settings WHERE key = 'pinEnabled'").get() as { value: string } | undefined;
    const hashRow = this.db.prepare("SELECT value FROM settings WHERE key = 'pinHash'").get() as { value: string } | undefined;

    if (enabledRow?.value === 'true' && hashRow?.value) {
      if (!currentPin || hashPin(currentPin) !== hashRow.value) {
        return { ok: false, message: 'Current PIN is incorrect.' };
      }
    }

    if (!newPin) {
      this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinEnabled', 'false')").run();
      this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', '')").run();
      addAudit(this.db, 'SECURITY', 'settings', 'pin', 'App PIN protection disabled');
      return { ok: true, message: 'PIN protection disabled.' };
    }

    if (!/^\d{4,8}$/.test(newPin)) {
      return { ok: false, message: 'PIN must be 4 to 8 digits.' };
    }

    this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', ?)").run(hashPin(newPin));
    this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinEnabled', 'true')").run();
    addAudit(this.db, 'SECURITY', 'settings', 'pin', 'App PIN protection enabled/updated');
    return { ok: true, message: 'PIN updated successfully.' };
  }

  checkDatabaseIntegrity() {
    const integrity = runIntegrityCheck(this.db);
    const migrations = this.db.prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version').all();
    return { ...integrity, migrations };
  }

  // -------------------- PRODUCTS --------------------
  listProducts(search = '', category = ''): Product[] {
    let sql = 'SELECT * FROM products WHERE is_deleted = 0';
    const params: string[] = [];
    if (search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ' AND (name LIKE ? OR product_code LIKE ? OR barcode LIKE ? OR brand LIKE ? OR model LIKE ? OR category LIKE ? OR color LIKE ?)';
      params.push(q, q, q, q, q, q, q);
    }
    if (category && category !== 'All') {
      sql += ' AND category = ?';
      params.push(category);
    }
    sql += ' ORDER BY id DESC';
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map(parseProductRow);
  }

  getProduct(id: number): Product | null {
    const row = this.db.prepare('SELECT * FROM products WHERE id = ? AND is_deleted = 0').get(id) as Record<string, unknown> | undefined;
    return row ? parseProductRow(row) : null;
  }

  createProduct(input: Partial<Product>): Product {
    const name = String(input.name || '').trim();
    if (!name) throw new Error('Product name is required.');
    const purchasePrice = money(input.purchase_price ?? 0);
    const sellingPrice = money(input.selling_price ?? 0);
    const stockQty = Math.trunc(Number(input.stock_qty ?? 0));
    const minAlert = Math.max(0, Math.trunc(Number(input.min_stock_alert ?? 5)));
    if (purchasePrice < 0 || sellingPrice < 0) throw new Error('Prices cannot be negative.');

    const settings = this.getSettings();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      let code = String(input.product_code || '').trim();
      if (!code) {
        let seq = nextSequence(this.db, 'product');
        code = formatCode(settings.productPrefix || 'PRD', seq);
        while (this.db.prepare('SELECT 1 FROM products WHERE product_code = ?').get(code)) {
          seq = nextSequence(this.db, 'product');
          code = formatCode(settings.productPrefix || 'PRD', seq);
        }
      }

      const res = this.db
        .prepare(
          `INSERT INTO products (
            product_code, barcode, name, brand, model, category, color, description,
            images_json, purchase_price, selling_price, stock_qty, min_stock_alert, supplier_info, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          String(input.barcode || '').trim(),
          name,
          String(input.brand || '').trim(),
          String(input.model || '').trim(),
          String(input.category || 'General').trim() || 'General',
          String(input.color || '').trim(),
          String(input.description || '').trim(),
          JSON.stringify(Array.isArray(input.images) ? input.images : []),
          purchasePrice,
          sellingPrice,
          stockQty,
          minAlert,
          String(input.supplier_info || '').trim(),
          String(input.notes || '').trim()
        );

      const newId = Number(res.lastInsertRowid);
      if (stockQty !== 0) {
        this.db
          .prepare(
            `INSERT INTO stock_movements (product_id, product_code, product_name, qty_change, previous_qty, new_qty, reason, notes)
             VALUES (?, ?, ?, ?, 0, ?, 'Initial Stock', 'Product created')`
          )
          .run(newId, code, name, stockQty, stockQty);
      }

      addAudit(this.db, 'CREATE_PRODUCT', 'product', code, `Created product ${name} (${code})`);
      this.db.exec('COMMIT;');
      return this.getProduct(newId)!;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  updateProduct(id: number, input: Partial<Product>): Product {
    const existing = this.getProduct(id);
    if (!existing) throw new Error('Product not found.');

    const name = String(input.name ?? existing.name).trim();
    if (!name) throw new Error('Product name is required.');
    const purchasePrice = money(input.purchase_price ?? existing.purchase_price);
    const sellingPrice = money(input.selling_price ?? existing.selling_price);
    const minAlert = Math.max(0, Math.trunc(Number(input.min_stock_alert ?? existing.min_stock_alert)));
    if (purchasePrice < 0 || sellingPrice < 0) throw new Error('Prices cannot be negative.');

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE products SET
            barcode = ?, name = ?, brand = ?, model = ?, category = ?, color = ?, description = ?,
            images_json = ?, purchase_price = ?, selling_price = ?, min_stock_alert = ?,
            supplier_info = ?, notes = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          String(input.barcode ?? existing.barcode).trim(),
          name,
          String(input.brand ?? existing.brand).trim(),
          String(input.model ?? existing.model).trim(),
          String(input.category ?? existing.category).trim() || 'General',
          String(input.color ?? existing.color).trim(),
          String(input.description ?? existing.description).trim(),
          JSON.stringify(Array.isArray(input.images) ? input.images : existing.images),
          purchasePrice,
          sellingPrice,
          minAlert,
          String(input.supplier_info ?? existing.supplier_info).trim(),
          String(input.notes ?? existing.notes).trim(),
          id
        );

      addAudit(this.db, 'UPDATE_PRODUCT', 'product', existing.product_code, `Updated product ${name}`);
      this.db.exec('COMMIT;');
      return this.getProduct(id)!;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  deleteProduct(id: number): void {
    const existing = this.getProduct(id);
    if (!existing) throw new Error('Product not found.');
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare("UPDATE products SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?").run(id);
      addAudit(this.db, 'ARCHIVE_PRODUCT', 'product', existing.product_code, `Archived product ${existing.name}`);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  adjustStock(productId: number, qtyChange: number, reason: string, notes = ''): Product {
    const delta = Math.trunc(Number(qtyChange));
    if (!delta) throw new Error('Quantity change must be non-zero.');
    const settings = this.getSettings();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const existing = this.getProduct(productId);
      if (!existing) throw new Error('Product not found.');
      const nextQty = existing.stock_qty + delta;
      if (nextQty < 0 && !settings.allowNegativeStock) {
        throw new Error(`Insufficient stock. Current stock is ${existing.stock_qty}.`);
      }

      this.db.prepare("UPDATE products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ?").run(nextQty, productId);
      this.db
        .prepare(
          `INSERT INTO stock_movements (product_id, product_code, product_name, qty_change, previous_qty, new_qty, reason, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(productId, existing.product_code, existing.name, delta, existing.stock_qty, nextQty, reason || 'Manual Adjustment', notes);

      addAudit(this.db, 'STOCK_ADJUST', 'product', existing.product_code, `Stock ${delta > 0 ? '+' : ''}${delta} (${reason})`);
      this.db.exec('COMMIT;');
      return this.getProduct(productId)!;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  listStockMovements(productId?: number): StockMovement[] {
    if (productId) {
      return this.db
        .prepare('SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 200')
        .all(productId) as unknown as StockMovement[];
    }
    return this.db.prepare('SELECT * FROM stock_movements ORDER BY id DESC LIMIT 200').all() as unknown as StockMovement[];
  }

  // -------------------- CUSTOMERS & DEVICES --------------------
  private computeCustomerBalances(customerId: number): { total_billed: number; total_paid: number; outstanding_balance: number } {
    const billAgg = this.db
      .prepare(
        `SELECT COALESCE(SUM(final_total), 0) as billed, COALESCE(SUM(remaining_balance), 0) as remaining
         FROM bills WHERE customer_id = ? AND is_voided = 0`
      )
      .get(customerId) as { billed: number; remaining: number };

    const payAgg = this.db
      .prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE customer_id = ?')
      .get(customerId) as { paid: number };

    // Advance credits paid directly without attaching to a bill reduce net customer balance if applicable
    const advanceAgg = this.db
      .prepare("SELECT COALESCE(SUM(amount), 0) as adv FROM payments WHERE customer_id = ? AND payment_type = 'advance'")
      .get(customerId) as { adv: number };

    const outstanding = new Decimal(billAgg.remaining || 0).minus(advanceAgg.adv || 0);
    return {
      total_billed: money(billAgg.billed || 0),
      total_paid: money(payAgg.paid || 0),
      outstanding_balance: money(Decimal.max(0, outstanding)),
    };
  }

  listCustomers(search = ''): Customer[] {
    let sql = `
      SELECT DISTINCT c.*,
        (SELECT COUNT(*) FROM customer_devices d WHERE d.customer_id = c.id) as device_count
      FROM customers c
      LEFT JOIN customer_devices cd ON cd.customer_id = c.id
      WHERE c.is_deleted = 0
    `;
    const params: string[] = [];
    if (search.trim()) {
      const q = `%${search.trim()}%`;
      sql += ` AND (
        c.full_name LIKE ? OR c.primary_phone LIKE ? OR c.secondary_phone LIKE ? OR
        c.whatsapp_number LIKE ? OR c.customer_code LIKE ? OR c.city LIKE ? OR
        cd.device_name LIKE ? OR cd.brand LIKE ? OR cd.model LIKE ? OR
        cd.color LIKE ? OR cd.imei_or_serial LIKE ?
      )`;
      params.push(q, q, q, q, q, q, q, q, q, q, q);
    }
    sql += ' ORDER BY c.id DESC';

    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const id = Number(r.id);
      const balances = this.computeCustomerBalances(id);
      return {
        id,
        customer_code: String(r.customer_code),
        full_name: String(r.full_name),
        primary_phone: String(r.primary_phone),
        secondary_phone: String(r.secondary_phone || ''),
        whatsapp_number: String(r.whatsapp_number || ''),
        address: String(r.address || ''),
        city: String(r.city || ''),
        profile_image: String(r.profile_image || ''),
        notes: String(r.notes || ''),
        created_at: String(r.created_at),
        updated_at: String(r.updated_at),
        device_count: Number(r.device_count || 0),
        ...balances,
      };
    });
  }

  getCustomerProfile(id: number): {
    customer: Customer;
    devices: CustomerDevice[];
    bills: Bill[];
    payments: Payment[];
  } | null {
    const row = this.db.prepare('SELECT * FROM customers WHERE id = ? AND is_deleted = 0').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;

    const balances = this.computeCustomerBalances(id);
    const devicesRows = this.db
      .prepare('SELECT * FROM customer_devices WHERE customer_id = ? ORDER BY id DESC')
      .all(id) as Array<Record<string, unknown>>;
    const devices = devicesRows.map(parseDeviceRow);

    const bills = this.db
      .prepare('SELECT * FROM bills WHERE customer_id = ? AND is_voided = 0 ORDER BY id DESC')
      .all(id) as unknown as Bill[];
    const payments = this.db
      .prepare('SELECT * FROM payments WHERE customer_id = ? ORDER BY id DESC')
      .all(id) as unknown as Payment[];

    const customer: Customer = {
      id,
      customer_code: String(row.customer_code),
      full_name: String(row.full_name),
      primary_phone: String(row.primary_phone),
      secondary_phone: String(row.secondary_phone || ''),
      whatsapp_number: String(row.whatsapp_number || ''),
      address: String(row.address || ''),
      city: String(row.city || ''),
      profile_image: String(row.profile_image || ''),
      notes: String(row.notes || ''),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
      device_count: devices.length,
      devices,
      ...balances,
    };

    return { customer, devices, bills, payments };
  }

  createCustomer(input: Partial<Customer>): Customer {
    const fullName = String(input.full_name || '').trim();
    const primaryPhone = String(input.primary_phone || '').trim();
    if (!fullName) throw new Error('Customer name is required.');
    if (!primaryPhone) throw new Error('Primary mobile number is required.');

    const settings = this.getSettings();
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      let seq = nextSequence(this.db, 'customer');
      let code = formatCode(settings.customerPrefix || 'CUS', seq);
      while (this.db.prepare('SELECT 1 FROM customers WHERE customer_code = ?').get(code)) {
        seq = nextSequence(this.db, 'customer');
        code = formatCode(settings.customerPrefix || 'CUS', seq);
      }

      const res = this.db
        .prepare(
          `INSERT INTO customers (
            customer_code, full_name, primary_phone, secondary_phone, whatsapp_number, address, city, profile_image, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          fullName,
          primaryPhone,
          String(input.secondary_phone || '').trim(),
          String(input.whatsapp_number || '').trim(),
          String(input.address || '').trim(),
          String(input.city || '').trim(),
          String(input.profile_image || '').trim(),
          String(input.notes || '').trim()
        );

      const newId = Number(res.lastInsertRowid);
      addAudit(this.db, 'CREATE_CUSTOMER', 'customer', code, `Created customer ${fullName} (${code})`);
      this.db.exec('COMMIT;');
      return this.getCustomerProfile(newId)!.customer;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  updateCustomer(id: number, input: Partial<Customer>): Customer {
    const profile = this.getCustomerProfile(id);
    if (!profile) throw new Error('Customer not found.');
    const existing = profile.customer;

    const fullName = String(input.full_name ?? existing.full_name).trim();
    const primaryPhone = String(input.primary_phone ?? existing.primary_phone).trim();
    if (!fullName || !primaryPhone) throw new Error('Customer name and primary phone are required.');

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE customers SET
            full_name = ?, primary_phone = ?, secondary_phone = ?, whatsapp_number = ?,
            address = ?, city = ?, profile_image = ?, notes = ?, updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          fullName,
          primaryPhone,
          String(input.secondary_phone ?? existing.secondary_phone).trim(),
          String(input.whatsapp_number ?? existing.whatsapp_number).trim(),
          String(input.address ?? existing.address).trim(),
          String(input.city ?? existing.city).trim(),
          String(input.profile_image ?? existing.profile_image).trim(),
          String(input.notes ?? existing.notes).trim(),
          id
        );

      addAudit(this.db, 'UPDATE_CUSTOMER', 'customer', existing.customer_code, `Updated customer ${fullName}`);
      this.db.exec('COMMIT;');
      return this.getCustomerProfile(id)!.customer;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  deleteCustomer(id: number): void {
    const profile = this.getCustomerProfile(id);
    if (!profile) throw new Error('Customer not found.');
    if (profile.customer.outstanding_balance > 0) {
      throw new Error('Cannot archive customer with an active outstanding balance.');
    }
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare("UPDATE customers SET is_deleted = 1, updated_at = datetime('now') WHERE id = ?").run(id);
      addAudit(this.db, 'ARCHIVE_CUSTOMER', 'customer', profile.customer.customer_code, `Archived customer ${profile.customer.full_name}`);
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  addCustomerDevice(customerId: number, input: Partial<CustomerDevice>): CustomerDevice {
    const profile = this.getCustomerProfile(customerId);
    if (!profile) throw new Error('Customer not found.');
    const deviceName = String(input.device_name || '').trim();
    if (!deviceName) throw new Error('Device name is required.');

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const res = this.db
        .prepare(
          `INSERT INTO customer_devices (
            customer_id, device_name, brand, model, color, imei_or_serial, condition,
            purchase_or_service_date, warranty_info, reported_issue, service_notes,
            related_product_code, primary_image, attachments_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          customerId,
          deviceName,
          String(input.brand || '').trim(),
          String(input.model || '').trim(),
          String(input.color || '').trim(),
          String(input.imei_or_serial || '').trim(),
          String(input.condition || 'Good').trim(),
          String(input.purchase_or_service_date || new Date().toISOString().slice(0, 10)),
          String(input.warranty_info || '').trim(),
          String(input.reported_issue || '').trim(),
          String(input.service_notes || '').trim(),
          String(input.related_product_code || '').trim(),
          String(input.primary_image || '').trim(),
          JSON.stringify(Array.isArray(input.attachments) ? input.attachments : [])
        );

      const deviceId = Number(res.lastInsertRowid);
      addAudit(this.db, 'ADD_DEVICE', 'customer_device', String(deviceId), `Added device ${deviceName} to ${profile.customer.customer_code}`);
      this.db.exec('COMMIT;');
      const row = this.db.prepare('SELECT * FROM customer_devices WHERE id = ?').get(deviceId) as Record<string, unknown>;
      return parseDeviceRow(row);
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  updateCustomerDevice(customerId: number, deviceId: number, input: Partial<CustomerDevice>): CustomerDevice {
    const existingRow = this.db
      .prepare('SELECT * FROM customer_devices WHERE id = ? AND customer_id = ?')
      .get(deviceId, customerId) as Record<string, unknown> | undefined;
    if (!existingRow) throw new Error('Device record not found for this customer.');
    const existing = parseDeviceRow(existingRow);

    const deviceName = String(input.device_name ?? existing.device_name).trim();
    if (!deviceName) throw new Error('Device name is required.');

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `UPDATE customer_devices SET
            device_name = ?, brand = ?, model = ?, color = ?, imei_or_serial = ?, condition = ?,
            purchase_or_service_date = ?, warranty_info = ?, reported_issue = ?, service_notes = ?,
            related_product_code = ?, primary_image = ?, attachments_json = ?, updated_at = datetime('now')
           WHERE id = ? AND customer_id = ?`
        )
        .run(
          deviceName,
          String(input.brand ?? existing.brand).trim(),
          String(input.model ?? existing.model).trim(),
          String(input.color ?? existing.color).trim(),
          String(input.imei_or_serial ?? existing.imei_or_serial).trim(),
          String(input.condition ?? existing.condition).trim(),
          String(input.purchase_or_service_date ?? existing.purchase_or_service_date).trim(),
          String(input.warranty_info ?? existing.warranty_info).trim(),
          String(input.reported_issue ?? existing.reported_issue).trim(),
          String(input.service_notes ?? existing.service_notes).trim(),
          String(input.related_product_code ?? existing.related_product_code).trim(),
          String(input.primary_image ?? existing.primary_image).trim(),
          JSON.stringify(Array.isArray(input.attachments) ? input.attachments : existing.attachments),
          deviceId,
          customerId
        );

      addAudit(this.db, 'UPDATE_DEVICE', 'customer_device', String(deviceId), `Updated device ${deviceName}`);
      this.db.exec('COMMIT;');
      const row = this.db.prepare('SELECT * FROM customer_devices WHERE id = ?').get(deviceId) as Record<string, unknown>;
      return parseDeviceRow(row);
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  deleteCustomerDevice(customerId: number, deviceId: number): void {
    const res = this.db.prepare('DELETE FROM customer_devices WHERE id = ? AND customer_id = ?').run(deviceId, customerId);
    if (res.changes === 0) throw new Error('Device record not found.');
    addAudit(this.db, 'DELETE_DEVICE', 'customer_device', String(deviceId), `Deleted device #${deviceId} from customer #${customerId}`);
  }

  searchDevices(query: string): Array<CustomerDevice & { customer_name: string; customer_code: string; customer_phone: string }> {
    const q = `%${query.trim()}%`;
    const rows = this.db
      .prepare(
        `SELECT d.*, c.full_name as customer_name, c.customer_code, c.primary_phone as customer_phone
         FROM customer_devices d
         JOIN customers c ON c.id = d.customer_id
         WHERE c.is_deleted = 0
           AND (d.device_name LIKE ? OR d.brand LIKE ? OR d.model LIKE ? OR d.color LIKE ? OR d.imei_or_serial LIKE ? OR d.related_product_code LIKE ?)
         ORDER BY d.id DESC LIMIT 100`
      )
      .all(q, q, q, q, q, q) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      ...parseDeviceRow(r),
      customer_name: String(r.customer_name),
      customer_code: String(r.customer_code),
      customer_phone: String(r.customer_phone),
    }));
  }

  // -------------------- BILLING & INVOICES --------------------
  createBill(input: {
    customer_id: number;
    items: Array<{ product_id: number; quantity: number; unit_price?: number; discount_amount?: number }>;
    bill_discount_amount?: number;
    bill_discount_percent?: number;
    tax_percent?: number;
    amount_paid: number;
    payment_method: string;
    notes?: string;
  }): Bill {
    if (!input.customer_id) throw new Error('Please select a customer.');
    if (!Array.isArray(input.items) || input.items.length === 0) throw new Error('Add at least one product to the bill.');

    const settings = this.getSettings();
    const year = new Date().getFullYear();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const custRow = this.db.prepare('SELECT * FROM customers WHERE id = ? AND is_deleted = 0').get(input.customer_id) as
        | Record<string, unknown>
        | undefined;
      if (!custRow) throw new Error('Customer not found.');

      const prevBalance = this.computeCustomerBalances(input.customer_id).outstanding_balance;

      let subtotalDec = new Decimal(0);
      let itemDiscountsDec = new Decimal(0);
      const preparedItems: Array<{
        product: Product;
        qty: number;
        unitPrice: number;
        itemDiscount: number;
        lineTotal: number;
      }> = [];

      for (const rawItem of input.items) {
        const qty = Math.trunc(Number(rawItem.quantity));
        if (qty <= 0) throw new Error('Quantity must be at least 1.');

        const prod = this.getProduct(rawItem.product_id);
        if (!prod) throw new Error(`Product #${rawItem.product_id} not found.`);
        if (prod.stock_qty < qty && !settings.allowNegativeStock) {
          throw new Error(`Insufficient stock for "${prod.name}". Available: ${prod.stock_qty}, requested: ${qty}.`);
        }

        const unitPriceDec = new Decimal(rawItem.unit_price ?? prod.selling_price);
        if (unitPriceDec.isNegative()) throw new Error('Unit price cannot be negative.');

        const grossLine = unitPriceDec.times(qty);
        const itemDiscDec = settings.allowPerItemDiscount
          ? Decimal.max(0, Decimal.min(grossLine, new Decimal(rawItem.discount_amount || 0)))
          : new Decimal(0);
        const lineTotalDec = grossLine.minus(itemDiscDec);

        subtotalDec = subtotalDec.plus(grossLine);
        itemDiscountsDec = itemDiscountsDec.plus(itemDiscDec);

        preparedItems.push({
          product: prod,
          qty,
          unitPrice: money(unitPriceDec),
          itemDiscount: money(itemDiscDec),
          lineTotal: money(lineTotalDec),
        });
      }

      const netAfterItemDisc = subtotalDec.minus(itemDiscountsDec);
      let billDiscDec = new Decimal(input.bill_discount_amount || 0);
      if (input.bill_discount_percent && input.bill_discount_percent > 0) {
        billDiscDec = netAfterItemDisc.times(input.bill_discount_percent).div(100);
      }
      billDiscDec = Decimal.max(0, Decimal.min(netAfterItemDisc, billDiscDec));

      const totalDiscountDec = itemDiscountsDec.plus(billDiscDec);
      const taxableAmountDec = Decimal.max(0, netAfterItemDisc.minus(billDiscDec));
      const taxPercentDec = Decimal.max(0, new Decimal(input.tax_percent ?? settings.defaultTaxPercent ?? 0));
      const taxAmountDec = taxableAmountDec.times(taxPercentDec).div(100);
      const finalTotalDec = taxableAmountDec.plus(taxAmountDec);

      const rawPaidDec = Decimal.max(0, new Decimal(input.amount_paid || 0));
      const appliedPaidDec = Decimal.min(finalTotalDec, rawPaidDec);
      const excessAdvanceDec = rawPaidDec.minus(appliedPaidDec);
      const remainingDec = Decimal.max(0, finalTotalDec.minus(appliedPaidDec));

      let paymentStatus: 'paid' | 'partial' | 'unpaid' = 'unpaid';
      if (remainingDec.lte(0)) paymentStatus = 'paid';
      else if (appliedPaidDec.gt(0)) paymentStatus = 'partial';

      const invSeq = nextSequence(this.db, `invoice_${year}`);
      const invoiceNo = `${settings.invoicePrefix || 'INV'}-${year}-${String(invSeq).padStart(6, '0')}`;

      const billRes = this.db
        .prepare(
          `INSERT INTO bills (
            invoice_no, customer_id, customer_code, customer_name, customer_phone,
            subtotal, discount_total, tax_percent, tax_amount, previous_balance_snapshot,
            final_total, amount_paid, remaining_balance, payment_status, payment_method, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          invoiceNo,
          input.customer_id,
          String(custRow.customer_code),
          String(custRow.full_name),
          String(custRow.primary_phone),
          money(subtotalDec),
          money(totalDiscountDec),
          money(taxPercentDec),
          money(taxAmountDec),
          money(prevBalance),
          money(finalTotalDec),
          money(appliedPaidDec),
          money(remainingDec),
          paymentStatus,
          String(input.payment_method || 'Cash'),
          String(input.notes || '').trim()
        );

      const billId = Number(billRes.lastInsertRowid);

      const itemStmt = this.db.prepare(
        `INSERT INTO bill_items (bill_id, product_id, product_code, product_name, quantity, unit_price, discount_amount, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const stockUpdateStmt = this.db.prepare("UPDATE products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ?");
      const moveStmt = this.db.prepare(
        `INSERT INTO stock_movements (product_id, product_code, product_name, qty_change, previous_qty, new_qty, reason, reference_bill_no, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'Sale Confirmed', ?, ?)`
      );

      // Aggregate stock deductions per product_id in case same product appears twice
      const latestQtyMap = new Map<number, number>();
      for (const item of preparedItems) {
        itemStmt.run(
          billId,
          item.product.id,
          item.product.product_code,
          item.product.name,
          item.qty,
          item.unitPrice,
          item.itemDiscount,
          item.lineTotal
        );

        const prevQty = latestQtyMap.has(item.product.id) ? latestQtyMap.get(item.product.id)! : item.product.stock_qty;
        const nextQty = prevQty - item.qty;
        if (nextQty < 0 && !settings.allowNegativeStock) {
          throw new Error(`Insufficient combined stock for "${item.product.name}".`);
        }
        latestQtyMap.set(item.product.id, nextQty);
        stockUpdateStmt.run(nextQty, item.product.id);
        moveStmt.run(
          item.product.id,
          item.product.product_code,
          item.product.name,
          -item.qty,
          prevQty,
          nextQty,
          invoiceNo,
          `Sold on invoice ${invoiceNo}`
        );
      }

      if (appliedPaidDec.gt(0)) {
        const paySeq = nextSequence(this.db, `payment_${year}`);
        const receiptNo = `PAY-${year}-${String(paySeq).padStart(6, '0')}`;
        this.db
          .prepare(
            `INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes)
             VALUES (?, ?, ?, ?, ?, ?, 'sale', ?)`
          )
          .run(receiptNo, input.customer_id, billId, invoiceNo, money(appliedPaidDec), input.payment_method || 'Cash', `Payment for ${invoiceNo}`);
      }

      if (excessAdvanceDec.gt(0)) {
        const paySeq = nextSequence(this.db, `payment_${year}`);
        const receiptNo = `PAY-${year}-${String(paySeq).padStart(6, '0')}`;
        this.db
          .prepare(
            `INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes)
             VALUES (?, ?, NULL, ?, ?, ?, 'advance', ?)`
          )
          .run(receiptNo, input.customer_id, invoiceNo, money(excessAdvanceDec), input.payment_method || 'Cash', `Advance credit from ${invoiceNo}`);
      }

      addAudit(this.db, 'CREATE_BILL', 'bill', invoiceNo, `Confirmed bill ${invoiceNo} for ${custRow.full_name} (Total: ${money(finalTotalDec)})`);
      this.db.exec('COMMIT;');
      return this.getBillDetail(billId)!;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  listBills(params: {
    page?: number;
    pageSize?: number;
    search?: string;
    status?: string;
    customerId?: number;
    dateFrom?: string;
    dateTo?: string;
  }): { items: Bill[]; total: number; page: number; pageSize: number; totalPages: number } {
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = Math.min(100, Math.max(5, Number(params.pageSize || 12)));

    let where = 'WHERE is_voided = 0';
    const args: Array<string | number> = [];

    if (params.search?.trim()) {
      const q = `%${params.search.trim()}%`;
      where += ' AND (invoice_no LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR customer_code LIKE ?)';
      args.push(q, q, q, q);
    }
    if (params.status && params.status !== 'all') {
      where += ' AND payment_status = ?';
      args.push(params.status);
    }
    if (params.customerId) {
      where += ' AND customer_id = ?';
      args.push(params.customerId);
    }
    if (params.dateFrom) {
      where += ' AND date(created_at) >= date(?)';
      args.push(params.dateFrom);
    }
    if (params.dateTo) {
      where += ' AND date(created_at) <= date(?)';
      args.push(params.dateTo);
    }

    const countRow = this.db.prepare(`SELECT COUNT(*) as c FROM bills ${where}`).get(...args) as { c: number };
    const total = Number(countRow.c || 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;

    const items = this.db
      .prepare(`SELECT * FROM bills ${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...args, pageSize, offset) as unknown as Bill[];

    return { items, total, page, pageSize, totalPages };
  }

  getBillDetail(id: number): Bill | null {
    const bill = this.db.prepare('SELECT * FROM bills WHERE id = ?').get(id) as unknown as Bill | undefined;
    if (!bill) return null;
    const items = this.db.prepare('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC').all(id) as unknown as BillItem[];
    const payments = this.db.prepare('SELECT * FROM payments WHERE bill_id = ? ORDER BY id DESC').all(id) as unknown as Payment[];
    return { ...bill, items, payments };
  }

  // -------------------- PAYMENTS & LEDGER --------------------
  receivePayment(input: {
    customer_id: number;
    bill_ids?: number[];
    amount: number;
    payment_method: string;
    is_advance?: boolean;
    notes?: string;
  }): { payments: Payment[]; updatedCustomer: Customer } {
    const amountDec = new Decimal(input.amount || 0);
    if (amountDec.lte(0)) throw new Error('Payment amount must be greater than zero.');

    const year = new Date().getFullYear();
    const createdPayments: Payment[] = [];

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const cust = this.db.prepare('SELECT * FROM customers WHERE id = ? AND is_deleted = 0').get(input.customer_id) as
        | Record<string, unknown>
        | undefined;
      if (!cust) throw new Error('Customer not found.');

      let remainingToAllocate = amountDec;

      if (!input.is_advance) {
        let targetBills: Bill[] = [];
        if (Array.isArray(input.bill_ids) && input.bill_ids.length > 0) {
          const placeholders = input.bill_ids.map(() => '?').join(',');
          targetBills = this.db
            .prepare(
              `SELECT * FROM bills WHERE customer_id = ? AND is_voided = 0 AND remaining_balance > 0 AND id IN (${placeholders}) ORDER BY id ASC`
            )
            .all(input.customer_id, ...input.bill_ids) as unknown as Bill[];
        } else {
          targetBills = this.db
            .prepare(
              'SELECT * FROM bills WHERE customer_id = ? AND is_voided = 0 AND remaining_balance > 0 ORDER BY id ASC'
            )
            .all(input.customer_id) as unknown as Bill[];
        }

        for (const bill of targetBills) {
          if (remainingToAllocate.lte(0)) break;
          const billRemDec = new Decimal(bill.remaining_balance);
          const applyDec = Decimal.min(remainingToAllocate, billRemDec);
          if (applyDec.lte(0)) continue;

          const newPaidDec = new Decimal(bill.amount_paid).plus(applyDec);
          const newRemDec = Decimal.max(0, new Decimal(bill.final_total).minus(newPaidDec));
          const newStatus = newRemDec.lte(0) ? 'paid' : 'partial';

          this.db
            .prepare('UPDATE bills SET amount_paid = ?, remaining_balance = ?, payment_status = ? WHERE id = ?')
            .run(money(newPaidDec), money(newRemDec), newStatus, bill.id);

          const paySeq = nextSequence(this.db, `payment_${year}`);
          const receiptNo = `PAY-${year}-${String(paySeq).padStart(6, '0')}`;
          const res = this.db
            .prepare(
              `INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes)
               VALUES (?, ?, ?, ?, ?, ?, 'receive', ?)`
            )
            .run(
              receiptNo,
              input.customer_id,
              bill.id,
              bill.invoice_no,
              money(applyDec),
              input.payment_method || 'Cash',
              String(input.notes || `Payment against ${bill.invoice_no}`).trim()
            );

          const pRow = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as Payment;
          createdPayments.push({
            ...pRow,
            customer_name: String(cust.full_name),
            customer_code: String(cust.customer_code),
            customer_phone: String(cust.primary_phone),
          });

          remainingToAllocate = remainingToAllocate.minus(applyDec);
        }
      }

      if (remainingToAllocate.gt(0)) {
        const paySeq = nextSequence(this.db, `payment_${year}`);
        const receiptNo = `PAY-${year}-${String(paySeq).padStart(6, '0')}`;
        const res = this.db
          .prepare(
            `INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes)
             VALUES (?, ?, NULL, '', ?, ?, 'advance', ?)`
          )
          .run(
            receiptNo,
            input.customer_id,
            money(remainingToAllocate),
            input.payment_method || 'Cash',
            String(input.notes || 'Advance payment').trim()
          );

        const pRow = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as Payment;
        createdPayments.push({
          ...pRow,
          customer_name: String(cust.full_name),
          customer_code: String(cust.customer_code),
          customer_phone: String(cust.primary_phone),
        });
      }

      addAudit(
        this.db,
        'RECEIVE_PAYMENT',
        'customer',
        String(cust.customer_code),
        `Received ${money(amountDec)} from ${cust.full_name} via ${input.payment_method || 'Cash'}`
      );
      this.db.exec('COMMIT;');
      return {
        payments: createdPayments,
        updatedCustomer: this.getCustomerProfile(input.customer_id)!.customer,
      };
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  reversePayment(paymentId: number, reason: string): Payment {
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw new Error('Reversal reason is required for the audit trail.');
    const year = new Date().getFullYear();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const orig = this.db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as unknown as Payment | undefined;
      if (!orig) throw new Error('Payment record not found.');
      if (orig.payment_type === 'reversal' || orig.amount <= 0) {
        throw new Error('Cannot reverse a reversal entry.');
      }

      const alreadyReversed = this.db
        .prepare('SELECT 1 FROM payments WHERE reversed_payment_id = ?')
        .get(paymentId);
      if (alreadyReversed) {
        throw new Error('This payment has already been reversed.');
      }

      if (orig.bill_id) {
        const bill = this.db.prepare('SELECT * FROM bills WHERE id = ?').get(orig.bill_id) as unknown as Bill | undefined;
        if (bill) {
          const newPaidDec = Decimal.max(0, new Decimal(bill.amount_paid).minus(orig.amount));
          const newRemDec = Decimal.max(0, new Decimal(bill.final_total).minus(newPaidDec));
          const newStatus = newRemDec.lte(0) ? 'paid' : newPaidDec.gt(0) ? 'partial' : 'unpaid';
          this.db
            .prepare('UPDATE bills SET amount_paid = ?, remaining_balance = ?, payment_status = ? WHERE id = ?')
            .run(money(newPaidDec), money(newRemDec), newStatus, bill.id);
        }
      }

      const paySeq = nextSequence(this.db, `payment_${year}`);
      const receiptNo = `REV-${year}-${String(paySeq).padStart(6, '0')}`;
      const res = this.db
        .prepare(
          `INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes, reversed_payment_id)
           VALUES (?, ?, ?, ?, ?, ?, 'reversal', ?, ?)`
        )
        .run(
          receiptNo,
          orig.customer_id,
          orig.bill_id,
          orig.invoice_no,
          -Math.abs(orig.amount),
          orig.payment_method,
          `Reversal of ${orig.receipt_no}: ${cleanReason}`,
          orig.id
        );

      addAudit(this.db, 'REVERSE_PAYMENT', 'payment', orig.receipt_no, `Reversed payment ${orig.receipt_no}: ${cleanReason}`);
      this.db.exec('COMMIT;');
      return this.db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as Payment;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  listPayments(limit = 100): Payment[] {
    return this.db
      .prepare(
        `SELECT p.*, c.full_name as customer_name, c.customer_code, c.primary_phone as customer_phone
         FROM payments p
         JOIN customers c ON c.id = p.customer_id
         ORDER BY p.id DESC LIMIT ?`
      )
      .all(limit) as unknown as Payment[];
  }

  listAuditLogs(limit = 100): AuditLog[] {
    return this.db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?').all(limit) as unknown as AuditLog[];
  }

  // -------------------- DASHBOARD & REPORTS --------------------
  getDashboardStats(): DashboardStats {
    const prodAgg = this.db
      .prepare(
        `SELECT COUNT(*) as totalProducts,
                COALESCE(SUM(stock_qty), 0) as totalStockQty,
                COALESCE(SUM(stock_qty * selling_price), 0) as totalStockValue
         FROM products WHERE is_deleted = 0`
      )
      .get() as { totalProducts: number; totalStockQty: number; totalStockValue: number };

    const custAgg = this.db
      .prepare('SELECT COUNT(*) as totalCustomers FROM customers WHERE is_deleted = 0')
      .get() as { totalCustomers: number };

    const todayAgg = this.db
      .prepare(
        `SELECT COALESCE(SUM(final_total), 0) as todaySales, COUNT(*) as todayBillsCount
         FROM bills WHERE is_voided = 0 AND date(created_at, 'localtime') = date('now', 'localtime')`
      )
      .get() as { todaySales: number; todayBillsCount: number };

    const billStatusAgg = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN payment_status = 'partial' THEN 1 ELSE 0 END) as partialCount,
           SUM(CASE WHEN payment_status = 'unpaid' THEN 1 ELSE 0 END) as unpaidCount,
           COALESCE(SUM(remaining_balance), 0) as totalOutstanding
         FROM bills WHERE is_voided = 0`
      )
      .get() as { partialCount: number; unpaidCount: number; totalOutstanding: number };

    const payAgg = this.db
      .prepare('SELECT COALESCE(SUM(amount), 0) as totalReceived FROM payments')
      .get() as { totalReceived: number };

    const lowStockRows = this.db
      .prepare('SELECT * FROM products WHERE is_deleted = 0 AND stock_qty <= min_stock_alert ORDER BY stock_qty ASC LIMIT 12')
      .all() as Array<Record<string, unknown>>;

    const recentCustomers = this.listCustomers('').slice(0, 6);
    const recentTransactions = this.db
      .prepare('SELECT * FROM bills WHERE is_voided = 0 ORDER BY id DESC LIMIT 8')
      .all() as unknown as Bill[];

    const lastBillRow = this.db.prepare('SELECT id FROM bills WHERE is_voided = 0 ORDER BY id DESC LIMIT 1').get() as
      | { id: number }
      | undefined;

    return {
      totalProducts: Number(prodAgg.totalProducts || 0),
      totalCustomers: Number(custAgg.totalCustomers || 0),
      totalStockQty: Number(prodAgg.totalStockQty || 0),
      totalStockValue: money(prodAgg.totalStockValue || 0),
      todaySales: money(todayAgg.todaySales || 0),
      totalAmountReceived: money(payAgg.totalReceived || 0),
      totalOutstandingBalance: money(billStatusAgg.totalOutstanding || 0),
      todayBillsCount: Number(todayAgg.todayBillsCount || 0),
      partiallyPaidBillsCount: Number(billStatusAgg.partialCount || 0),
      unpaidBillsCount: Number(billStatusAgg.unpaidCount || 0),
      lowStockProducts: lowStockRows.map(parseProductRow),
      recentCustomers,
      recentTransactions,
      lastBill: lastBillRow ? this.getBillDetail(lastBillRow.id) : null,
    };
  }

  getReports(dateFrom?: string, dateTo?: string): ReportsPayload {
    let billFilter = 'WHERE is_voided = 0';
    const args: string[] = [];
    if (dateFrom) {
      billFilter += ' AND date(created_at) >= date(?)';
      args.push(dateFrom);
    }
    if (dateTo) {
      billFilter += ' AND date(created_at) <= date(?)';
      args.push(dateTo);
    }

    const summaryRow = this.db
      .prepare(
        `SELECT
           COALESCE(SUM(final_total), 0) as totalSales,
           COALESCE(SUM(discount_total), 0) as totalDiscounts,
           COALESCE(SUM(tax_amount), 0) as totalTaxCollected,
           COALESCE(SUM(remaining_balance), 0) as totalOutstanding,
           COUNT(*) as totalBills
         FROM bills ${billFilter}`
      )
      .get(...args) as Record<string, number>;

    let payFilter = 'WHERE 1=1';
    const payArgs: string[] = [];
    if (dateFrom) {
      payFilter += ' AND date(created_at) >= date(?)';
      payArgs.push(dateFrom);
    }
    if (dateTo) {
      payFilter += ' AND date(created_at) <= date(?)';
      payArgs.push(dateTo);
    }
    const payRow = this.db
      .prepare(`SELECT COALESCE(SUM(amount), 0) as totalReceived FROM payments ${payFilter}`)
      .get(...payArgs) as { totalReceived: number };

    const stockVal = this.db
      .prepare(
        `SELECT COALESCE(SUM(stock_qty * purchase_price), 0) as costVal,
                COALESCE(SUM(stock_qty * selling_price), 0) as retailVal
         FROM products WHERE is_deleted = 0`
      )
      .get() as { costVal: number; retailVal: number };

    const dailySales = this.db
      .prepare(
        `SELECT date(created_at) as date, COUNT(*) as bill_count,
                COALESCE(SUM(final_total), 0) as sales_total,
                COALESCE(SUM(amount_paid), 0) as received_total
         FROM bills ${billFilter}
         GROUP BY date(created_at)
         ORDER BY date DESC LIMIT 31`
      )
      .all(...args) as ReportsPayload['dailySales'];

    const monthlySales = this.db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) as month, COUNT(*) as bill_count,
                COALESCE(SUM(final_total), 0) as sales_total,
                COALESCE(SUM(amount_paid), 0) as received_total
         FROM bills ${billFilter}
         GROUP BY strftime('%Y-%m', created_at)
         ORDER BY month DESC LIMIT 12`
      )
      .all(...args) as ReportsPayload['monthlySales'];

    const topProducts = this.db
      .prepare(
        `SELECT bi.product_code, bi.product_name,
                SUM(bi.quantity) as total_qty,
                SUM(bi.line_total) as total_revenue
         FROM bill_items bi
         JOIN bills b ON b.id = bi.bill_id
         ${billFilter.replace(/created_at/g, 'b.created_at').replace(/is_voided/g, 'b.is_voided')}
         GROUP BY bi.product_code, bi.product_name
         ORDER BY total_qty DESC LIMIT 15`
      )
      .all(...args) as ReportsPayload['topProducts'];

    const lowStockItems = (
      this.db
        .prepare('SELECT * FROM products WHERE is_deleted = 0 AND stock_qty <= min_stock_alert ORDER BY stock_qty ASC')
        .all() as Array<Record<string, unknown>>
    ).map(parseProductRow);

    const outstandingCustomers = this.listCustomers('').filter((c) => c.outstanding_balance > 0);
    const recentPayments = this.listPayments(50);

    return {
      summary: {
        totalSales: money(summaryRow.totalSales || 0),
        totalPaymentsReceived: money(payRow.totalReceived || 0),
        totalOutstanding: money(summaryRow.totalOutstanding || 0),
        totalDiscounts: money(summaryRow.totalDiscounts || 0),
        totalTaxCollected: money(summaryRow.totalTaxCollected || 0),
        totalBills: Number(summaryRow.totalBills || 0),
        stockCostValue: money(stockVal.costVal || 0),
        stockRetailValue: money(stockVal.retailVal || 0),
      },
      dailySales,
      monthlySales,
      topProducts,
      lowStockItems,
      outstandingCustomers,
      recentPayments,
    };
  }

  clearAllBusinessRecords(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec(`
        DELETE FROM payments;
        DELETE FROM bill_items;
        DELETE FROM bills;
        DELETE FROM stock_movements;
        DELETE FROM customer_devices;
        DELETE FROM customers;
        DELETE FROM products;
        DELETE FROM sequences;
        DELETE FROM audit_logs;
      `);
      this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('starterSeeded', 'true')").run();
      addAudit(this.db, 'RESET_DATABASE', 'system', 'all', 'All business records cleared by user');
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }
}
