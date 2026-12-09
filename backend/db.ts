import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface DbPaths {
  dataDir: string;
  dbPath: string;
  mediaDir: string;
  backupsDir: string;
}

export function resolveDataPaths(baseDir?: string): DbPaths {
  const root = baseDir || process.env.VNCART_DATA_DIR || path.resolve(process.cwd(), 'data');
  const dbPath = path.join(root, 'vncart.db');
  const mediaDir = path.join(root, 'media');
  const backupsDir = path.join(root, 'backups');

  for (const dir of [
    root,
    mediaDir,
    path.join(mediaDir, 'products'),
    path.join(mediaDir, 'customers'),
    path.join(mediaDir, 'devices'),
    path.join(mediaDir, 'branding'),
    backupsDir,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return { dataDir: root, dbPath, mediaDir, backupsDir };
}

export function openDatabase(dbPath: string): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrateDatabase(db);
  return db;
}

export function hashPin(pin: string): string {
  return crypto.createHash('sha256').update(`vncart-pin:${pin}`).digest('hex');
}

export function runIntegrityCheck(db: DatabaseSync): { ok: boolean; details: string[] } {
  const rows = db.prepare('PRAGMA integrity_check;').all() as Array<{ integrity_check: string }>;
  const details = rows.map((r) => r.integrity_check);
  const ok = details.length === 1 && details[0].toLowerCase() === 'ok';
  return { ok, details };
}

export function migrateDatabase(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  const migrations: Array<{ version: number; name: string; up: (d: DatabaseSync) => void }> = [
    {
      version: 1,
      name: 'initial_core_schema',
      up: (d) => {
        d.exec(`
          CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS sequences (
            name TEXT PRIMARY KEY,
            current_value INTEGER NOT NULL DEFAULT 0
          );

          CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT NOT NULL UNIQUE,
            barcode TEXT NOT NULL DEFAULT '',
            name TEXT NOT NULL,
            brand TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'General',
            color TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            images_json TEXT NOT NULL DEFAULT '[]',
            purchase_price REAL NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
            selling_price REAL NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
            stock_qty INTEGER NOT NULL DEFAULT 0,
            min_stock_alert INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_alert >= 0),
            supplier_info TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            is_deleted INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );

          CREATE INDEX IF NOT EXISTS idx_products_code ON products(product_code);
          CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
          CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);
          CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);

          CREATE TABLE IF NOT EXISTS stock_movements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id INTEGER NOT NULL,
            product_code TEXT NOT NULL,
            product_name TEXT NOT NULL,
            qty_change INTEGER NOT NULL,
            previous_qty INTEGER NOT NULL,
            new_qty INTEGER NOT NULL,
            reason TEXT NOT NULL,
            reference_bill_no TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);

          CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_code TEXT NOT NULL UNIQUE,
            full_name TEXT NOT NULL,
            primary_phone TEXT NOT NULL,
            secondary_phone TEXT NOT NULL DEFAULT '',
            whatsapp_number TEXT NOT NULL DEFAULT '',
            address TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            profile_image TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            is_deleted INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
          CREATE INDEX IF NOT EXISTS idx_customers_code ON customers(customer_code);
          CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(primary_phone);
          CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(full_name);

          CREATE TABLE IF NOT EXISTS customer_devices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id INTEGER NOT NULL,
            device_name TEXT NOT NULL,
            brand TEXT NOT NULL DEFAULT '',
            model TEXT NOT NULL DEFAULT '',
            color TEXT NOT NULL DEFAULT '',
            imei_or_serial TEXT NOT NULL DEFAULT '',
            condition TEXT NOT NULL DEFAULT 'Good',
            purchase_or_service_date TEXT NOT NULL DEFAULT '',
            warranty_info TEXT NOT NULL DEFAULT '',
            reported_issue TEXT NOT NULL DEFAULT '',
            service_notes TEXT NOT NULL DEFAULT '',
            related_product_code TEXT NOT NULL DEFAULT '',
            primary_image TEXT NOT NULL DEFAULT '',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_devices_customer ON customer_devices(customer_id);
          CREATE INDEX IF NOT EXISTS idx_devices_imei ON customer_devices(imei_or_serial);
          CREATE INDEX IF NOT EXISTS idx_devices_model ON customer_devices(model);

          CREATE TABLE IF NOT EXISTS bills (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_no TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            customer_code TEXT NOT NULL,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL,
            subtotal REAL NOT NULL DEFAULT 0,
            discount_total REAL NOT NULL DEFAULT 0,
            tax_percent REAL NOT NULL DEFAULT 0,
            tax_amount REAL NOT NULL DEFAULT 0,
            previous_balance_snapshot REAL NOT NULL DEFAULT 0,
            final_total REAL NOT NULL DEFAULT 0,
            amount_paid REAL NOT NULL DEFAULT 0,
            remaining_balance REAL NOT NULL DEFAULT 0,
            payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            notes TEXT NOT NULL DEFAULT '',
            is_voided INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (customer_id) REFERENCES customers(id)
          );
          CREATE INDEX IF NOT EXISTS idx_bills_invoice ON bills(invoice_no);
          CREATE INDEX IF NOT EXISTS idx_bills_customer ON bills(customer_id);
          CREATE INDEX IF NOT EXISTS idx_bills_status ON bills(payment_status);
          CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at);

          CREATE TABLE IF NOT EXISTS bill_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            product_code TEXT NOT NULL,
            product_name TEXT NOT NULL,
            quantity INTEGER NOT NULL CHECK (quantity > 0),
            unit_price REAL NOT NULL CHECK (unit_price >= 0),
            discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
            line_total REAL NOT NULL CHECK (line_total >= 0),
            FOREIGN KEY (bill_id) REFERENCES bills(id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES products(id)
          );
          CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id);

          CREATE TABLE IF NOT EXISTS payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            receipt_no TEXT NOT NULL UNIQUE,
            customer_id INTEGER NOT NULL,
            bill_id INTEGER,
            invoice_no TEXT NOT NULL DEFAULT '',
            amount REAL NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payment_type TEXT NOT NULL DEFAULT 'receive' CHECK (payment_type IN ('sale', 'receive', 'advance', 'reversal')),
            notes TEXT NOT NULL DEFAULT '',
            reversed_payment_id INTEGER,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (customer_id) REFERENCES customers(id),
            FOREIGN KEY (bill_id) REFERENCES bills(id)
          );
          CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
          CREATE INDEX IF NOT EXISTS idx_payments_bill ON payments(bill_id);

          CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            action_type TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            summary TEXT NOT NULL,
            details_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          );
        `);
      },
    },
  ];

  for (const m of migrations) {
    if (!applied.has(m.version)) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        m.up(db);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}

export function seedDefaultsAndStarterCatalog(db: DatabaseSync, backupsDir: string): void {
  const defaultSettings: Record<string, string> = {
    businessName: 'VN Cart',
    businessSubtitle: 'Smart Business Manager Pro',
    businessAddress: 'Shop #14, Al-Hafeez Electronics Plaza, Main Boulevard, Lahore',
    businessPhone: '0300-1234567',
    businessWhatsapp: '+92-300-1234567',
    businessLogo: '/src/assets/images/vncart_app_logo_1796794221299.jpg',
    currencySymbol: 'Rs.',
    currencyCode: 'PKR',
    dateFormat: 'DD/MM/YYYY',
    invoicePrefix: 'INV',
    productPrefix: 'PRD',
    customerPrefix: 'CUS',
    paperSize: 'A4',
    selectedPrinter: 'System Default Printer',
    defaultDiscountPercent: '0',
    defaultTaxPercent: '0',
    allowPerItemDiscount: 'true',
    allowNegativeStock: 'false',
    lowStockThreshold: '5',
    receiptHeader: 'Original Electronics, Smartphones & Genuine Accessories',
    receiptFooter: 'Thank you for shopping at VN Cart! Goods once sold can be exchanged within 7 days with original packaging.',
    language: 'en',
    theme: 'light',
    backupFolder: backupsDir,
    autoBackupEnabled: 'true',
    lastBackupAt: '',
    lastBackupStatus: 'Ready',
    lastBackupError: '',
    pinEnabled: 'false',
    pinHash: '',
    starterSeeded: 'false',
  };

  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  const seededRow = db.prepare("SELECT value FROM settings WHERE key = 'starterSeeded'").get() as { value: string } | undefined;
  if (seededRow?.value === 'true') return;

  const existingProducts = db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number };
  const existingCustomers = db.prepare('SELECT COUNT(*) as c FROM customers').get() as { c: number };
  if (existingProducts.c > 0 || existingCustomers.c > 0) {
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('starterSeeded', 'true')").run();
    return;
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const prodStmt = db.prepare(`
      INSERT INTO products (
        product_code, barcode, name, brand, model, category, color, description,
        images_json, purchase_price, selling_price, stock_qty, min_stock_alert, supplier_info, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const starterProducts = [
      [
        'PRD-000001',
        '8964001000011',
        'AeroPhone Pro 5G (256GB)',
        'AeroMobile',
        'AP-15 Pro',
        'Smartphones',
        'Midnight Titanium',
        '6.7-inch AMOLED 120Hz flagship smartphone with 50MP triple camera and 5000mAh battery.',
        JSON.stringify(['/src/assets/images/product_smartphone_flagship_1796794221720.jpg']),
        142000,
        158000,
        9,
        3,
        'Lahore Mobile Distributors',
        '1 Year Official PTA Approved Warranty',
      ],
      [
        'PRD-000002',
        '8964001000028',
        'SoundFlight ANC Earbuds Pro',
        'SoundFlight',
        'SF-Buds 3',
        'Audio & Earbuds',
        'Pearl White',
        'Active noise cancellation wireless TWS earbuds with 36h charging case and low-latency mode.',
        JSON.stringify(['/src/assets/images/product_wireless_earbuds_1796794221884.jpg']),
        5200,
        7400,
        24,
        6,
        'Karachi Audio Hub',
        'Includes USB-C cable and 3 ear tip sizes',
      ],
      [
        'PRD-000003',
        '8964001000035',
        'Voltix 65W GaN Fast Charger + Cable',
        'Voltix',
        'VX-65G',
        'Chargers & Cables',
        'Charcoal Black',
        '65W Power Delivery GaN fast wall adapter bundled with 1.5m braided 100W USB-C cable.',
        JSON.stringify(['/src/assets/images/product_fast_charger_1796794222857.jpg']),
        2400,
        3650,
        4,
        6,
        'Voltix Official Pakistan',
        'Fast moving accessory — keep restocked',
      ],
      [
        'PRD-000004',
        '8964001000042',
        'PulseFit AMOLED Smartwatch',
        'PulseFit',
        'PF-Watch S4',
        'Wearables',
        'Ocean Blue',
        'Brushed aluminum smartwatch with Bluetooth calling, heart-rate tracking, and 10-day battery.',
        JSON.stringify(['/src/assets/images/product_smartwatch_pro_1796794223753.jpg']),
        8900,
        12500,
        14,
        4,
        'Smart Tech Imports',
        'Water resistant IP68',
      ],
    ];

    for (const p of starterProducts) {
      const res = prodStmt.run(...p);
      const pid = Number(res.lastInsertRowid);
      db.prepare(`
        INSERT INTO stock_movements (product_id, product_code, product_name, qty_change, previous_qty, new_qty, reason, notes)
        VALUES (?, ?, ?, ?, 0, ?, 'Opening Stock', 'Initial inventory catalog setup')
      `).run(pid, p[0], p[2], p[11], p[11]);
    }

    const custStmt = db.prepare(`
      INSERT INTO customers (
        customer_code, full_name, primary_phone, secondary_phone, whatsapp_number, address, city, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const c1 = custStmt.run(
      'CUS-000001',
      'Tariq Mehmood Khan',
      '0301-8451120',
      '042-35781920',
      '+923018451120',
      'House 48-B, Gulberg III',
      'Lahore',
      'Regular wholesale & smartphone repair client'
    );
    const c2 = custStmt.run(
      'CUS-000002',
      'Bilal Ahmed Qureshi',
      '0321-4490812',
      '',
      '+923214490812',
      'Street 7, Model Town',
      'Lahore',
      'Prefers WhatsApp invoice PDFs'
    );

    const cust1Id = Number(c1.lastInsertRowid);
    const cust2Id = Number(c2.lastInsertRowid);

    db.prepare(`
      INSERT INTO customer_devices (
        customer_id, device_name, brand, model, color, imei_or_serial, condition,
        purchase_or_service_date, warranty_info, reported_issue, service_notes, related_product_code, primary_image
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cust1Id,
      'AeroPhone Pro 5G',
      'AeroMobile',
      'AP-15 Pro',
      'Midnight Titanium',
      '358901120491823',
      'Excellent',
      '2026-12-01',
      '12 Months Official Warranty',
      'Tempered glass protector & camera ring check',
      'Installed matte UV screen guard and verified battery health 100%',
      'PRD-000001',
      '/src/assets/images/product_smartphone_flagship_1796794221720.jpg'
    );

    db.prepare(`
      INSERT INTO customer_devices (
        customer_id, device_name, brand, model, color, imei_or_serial, condition,
        purchase_or_service_date, warranty_info, reported_issue, service_notes, related_product_code, primary_image
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      cust2Id,
      'PulseFit Watch S4',
      'PulseFit',
      'PF-Watch S4',
      'Ocean Blue',
      'SN-PF90281442',
      'Good',
      '2026-11-22',
      '6 Months Store Warranty',
      'Firmware sync & strap replacement',
      'Updated firmware to v2.4 and paired with customer phone',
      'PRD-000004',
      '/src/assets/images/product_smartwatch_pro_1796794223753.jpg'
    );

    const year = new Date().getFullYear();
    const inv1 = `INV-${year}-000001`;
    const billRes = db.prepare(`
      INSERT INTO bills (
        invoice_no, customer_id, customer_code, customer_name, customer_phone,
        subtotal, discount_total, tax_percent, tax_amount, previous_balance_snapshot,
        final_total, amount_paid, remaining_balance, payment_status, payment_method, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      inv1,
      cust1Id,
      'CUS-000001',
      'Tariq Mehmood Khan',
      '0301-8451120',
      165400,
      400,
      0,
      0,
      0,
      165000,
      125000,
      40000,
      'partial',
      'Cash',
      'Remaining balance Rs. 40,000 scheduled for next week'
    );
    const bill1Id = Number(billRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO bill_items (bill_id, product_id, product_code, product_name, quantity, unit_price, discount_amount, line_total)
      VALUES (?, 1, 'PRD-000001', 'AeroPhone Pro 5G (256GB)', 1, 158000, 0, 158000)
    `).run(bill1Id);
    db.prepare(`
      INSERT INTO bill_items (bill_id, product_id, product_code, product_name, quantity, unit_price, discount_amount, line_total)
      VALUES (?, 2, 'PRD-000002', 'SoundFlight ANC Earbuds Pro', 1, 7400, 400, 7000)
    `).run(bill1Id);

    db.prepare(`
      INSERT INTO payments (receipt_no, customer_id, bill_id, invoice_no, amount, payment_method, payment_type, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'sale', ?)
    `).run(`PAY-${year}-000001`, cust1Id, bill1Id, inv1, 125000, 'Cash', 'Initial payment at counter');

    db.prepare('INSERT OR REPLACE INTO sequences (name, current_value) VALUES (?, ?)').run('product', 4);
    db.prepare('INSERT OR REPLACE INTO sequences (name, current_value) VALUES (?, ?)').run('customer', 2);
    db.prepare('INSERT OR REPLACE INTO sequences (name, current_value) VALUES (?, ?)').run(`invoice_${year}`, 1);
    db.prepare('INSERT OR REPLACE INTO sequences (name, current_value) VALUES (?, ?)').run(`payment_${year}`, 1);

    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('starterSeeded', 'true')").run();
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
