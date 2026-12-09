# VN Cart (Smart Business Manager Pro) — Windows 10 Desktop Setup & User Guide

## 1. Offline-First Architecture Overview
VN Cart is built to run **100% offline** on Windows 10 using:
- **Electron** (`electron/main.cjs` + `electron/preload.cjs`) with strict `contextIsolation: true` and `nodeIntegration: false`.
- **SQLite (`node:sqlite`)** with WAL mode, foreign-key constraints, atomic `BEGIN IMMEDIATE` transactions, and automatic versioned migrations stored in `%APPDATA%\VN Cart\vncart-data\vncart.db`.
- **Local Media Storage** (`%APPDATA%\VN Cart\vncart-data\media\`) for product photos, customer profile pictures, device condition photos, and business logo.
- **Offline PDF & Printing** via `jsPDF`, `jspdf-autotable`, `qrcode`, and Electron's native Windows printer dialog (`A4`, `80mm`, `58mm`).
- **Atomic ZIP Backups** (`%APPDATA%\VN Cart\vncart-data\backups\`) bundling `vncart.db` + `media/` + `manifest.json`.

---

## 2. Building the Windows 10 Installer (.exe)
Run these commands on a Windows 10 (64-bit) machine with **Node.js 22+** installed:

```bash
# 1. Install runtime dependencies
npm install

# 2. Install Electron and Electron Builder
npm install -D electron@^35.0.0 electron-builder@^26.0.0

# 3. Copy or convert the VN Cart logo into build/icon.png (or build/icon.ico, 256x256+)
#    (scripts\build-windows.bat performs steps 1-4 automatically)
npm run electron:build:win
```

The installer **`VN-Cart-Setup-x64.exe`** will be generated inside `dist-electron\`. Running it on Windows 10 creates:
- Program installation folder (user-selectable)
- **VN Cart** Desktop shortcut
- **VN Cart** Start Menu shortcut
- Clean Windows Add/Remove Programs uninstaller

---

## 3. Configuration & Daily Usage Guide
1. **First Launch & Security PIN**: Go to **Settings -> Application PIN Lock Security** to set a 4–8 digit local PIN.
2. **Business Details & Logo**: In **Settings**, set your shop name, phone, WhatsApp number, currency (`Rs.` / `PKR` default), receipt header/footer, and upload your logo.
3. **Adding Products**: Go to **Products & Stock -> Add Product**. Unique codes (`PRD-000001`) are generated automatically. Attach photos from your PC or Webcam, crop/rotate them, click **Detect Color (Offline)** to detect color and check for similar products, or click **AI Identify (Online)** when internet is available.
4. **Customers & Multiple Devices**: Go to **Customers & Devices**. Add customers (`CUS-000001`), then open **Customer Devices** to add colorful device cards (phone photo, brand, model, color, IMEI/serial, warranty, reported issue, service notes, and attachments).
5. **Voice Input (English / Urdu / Hindi)**: Click the microphone icon beside supported fields. Choose English, Urdu (`ur-PK`), or Hindi (`hi-IN`). For 100% offline voice recognition on Windows 10, install a local Windows Speech language pack or local Vosk speech server (`ws://127.0.0.1:2700`). Every recognized name or phone number requires confirmation before saving.
6. **Billing & Credit Sales**: Open **New Bill**, select or create a customer, add products, apply discounts/tax, enter amount received (partial or zero for credit), and click **Confirm Sale & Generate Receipt**. Print in A4, 80mm, or 58mm thermal format, or save as PDF.
7. **Receiving Payments & Reversals**: Open **Receive Payment**, choose a customer, select specific unpaid/partial bills (or mark Advance Payment), save, and print a Payment Receipt. Mistakes can be corrected via **Reverse** with an audit reason—financial history is never silently deleted.
8. **Backups & Disaster Recovery**: Open **Backup & Restore** -> **Back Up Now** to create a verified `.zip` archive in your chosen local folder or USB drive. To restore, choose an archive or upload any `.zip` backup; VN Cart automatically verifies SQLite integrity and takes a safety snapshot before restoring.

---

## 4. Mandatory Offline Verification Checklist
Disconnect from Wi-Fi / Ethernet and verify:
- [ ] Desktop shortcut launches **VN Cart** cleanly without a browser or internet.
- [ ] Creating a product generates `PRD-00000X` and saves local photos across app restarts.
- [ ] Searching products by name, code, barcode, brand, model, or color returns instant results.
- [ ] Customer profiles and multiple customer-device cards (with IMEI & photos) save independently.
- [ ] Confirming a bill deducts stock accurately; opening the bill screen or calculator does not deduct stock.
- [ ] Partial payments update remaining balances and persist after restarting Windows.
- [ ] Reprinting an invoice from **Billing History** does not duplicate the sale or reduce stock again.
- [ ] Calculator handles decimal arithmetic accurately without resetting active bills.
- [ ] A4 / 80mm / 58mm PDF receipts generate and print locally.
- [ ] Reports match real database totals and ZIP backup/restore recovers all records and photos.
