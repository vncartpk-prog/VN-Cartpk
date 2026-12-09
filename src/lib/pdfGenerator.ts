import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { AppSettings, Bill, PaperSize, Payment } from '../types';
import { api, formatDateTime, formatMoney } from './bridge';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function generateInvoicePdf(
  bill: Bill,
  settings: AppSettings,
  paperSize: PaperSize = settings.paperSize
): Promise<jsPDF> {
  const isThermal = paperSize === '58mm' || paperSize === '80mm';
  const widthMm = paperSize === '58mm' ? 58 : paperSize === '80mm' ? 80 : 210;

  if (isThermal) {
    const itemCount = bill.items?.length || 1;
    const estHeight = Math.max(145, 95 + itemCount * 11 + 45);
    const doc = new jsPDF({ unit: 'mm', format: [widthMm, estHeight] });
    const margin = 3.5;
    const contentW = widthMm - margin * 2;
    let y = 6;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(paperSize === '58mm' ? 10 : 12);
    doc.text(settings.businessName || 'VN Cart', widthMm / 2, y, { align: 'center' });
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    if (settings.businessPhone) {
      doc.text(`Tel: ${settings.businessPhone}`, widthMm / 2, y, { align: 'center' });
      y += 3.5;
    }
    if (settings.businessAddress) {
      const addrLines = doc.splitTextToSize(settings.businessAddress, contentW);
      doc.text(addrLines, widthMm / 2, y, { align: 'center' });
      y += addrLines.length * 3.2;
    }

    doc.setDrawColor(150);
    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    doc.setFontSize(7.5);
    doc.text(`Inv: ${bill.invoice_no}`, margin, y);
    y += 3.5;
    doc.text(`Date: ${formatDateTime(bill.created_at, settings.dateFormat)}`, margin, y);
    y += 3.5;
    doc.text(`Customer: ${bill.customer_name}`, margin, y);
    y += 3.5;
    doc.text(`Phone: ${bill.customer_phone}`, margin, y);
    y += 3.5;

    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    doc.setFont('helvetica', 'bold');
    doc.text('Item', margin, y);
    doc.text('Total', widthMm - margin, y, { align: 'right' });
    y += 3.5;
    doc.setFont('helvetica', 'normal');

    for (const item of bill.items || []) {
      const titleLines = doc.splitTextToSize(`${item.product_name} (${item.product_code})`, contentW - 14);
      doc.text(titleLines, margin, y);
      doc.text(formatMoney(item.line_total, settings.currencySymbol), widthMm - margin, y, { align: 'right' });
      y += titleLines.length * 3.2;
      doc.setFontSize(6.5);
      doc.text(`  ${item.quantity} x ${formatMoney(item.unit_price, settings.currencySymbol)}`, margin, y);
      y += 3.5;
      doc.setFontSize(7.5);
    }

    doc.line(margin, y, widthMm - margin, y);
    y += 4;

    const addRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.text(label, margin, y);
      doc.text(val, widthMm - margin, y, { align: 'right' });
      y += 3.8;
    };

    addRow('Subtotal:', formatMoney(bill.subtotal, settings.currencySymbol));
    if (bill.discount_total > 0) addRow('Discount:', `-${formatMoney(bill.discount_total, settings.currencySymbol)}`);
    if (bill.tax_amount > 0) addRow(`Tax (${bill.tax_percent}%):`, formatMoney(bill.tax_amount, settings.currencySymbol));
    addRow('Final Total:', formatMoney(bill.final_total, settings.currencySymbol), true);
    if (bill.previous_balance_snapshot > 0) {
      addRow('Prev. Balance:', formatMoney(bill.previous_balance_snapshot, settings.currencySymbol));
    }
    addRow(`Paid (${bill.payment_method}):`, formatMoney(bill.amount_paid, settings.currencySymbol));
    addRow('Balance Due:', formatMoney(bill.remaining_balance, settings.currencySymbol), true);

    y += 2;
    try {
      const qrData = await QRCode.toDataURL(`${bill.invoice_no}|${bill.final_total}|${bill.customer_phone}`, { width: 120, margin: 1 });
      doc.addImage(qrData, 'PNG', widthMm / 2 - 9, y, 18, 18);
      y += 20;
    } catch {
      // ignore QR failure
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const footerLines = doc.splitTextToSize(settings.receiptFooter || 'Thank you for your business!', contentW);
    doc.text(footerLines, widthMm / 2, y, { align: 'center' });
    return doc;
  }

  // A4 Professional Invoice
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const logoData = await loadImageAsDataUrl(settings.businessLogo);
  if (logoData) {
    try {
      doc.addImage(logoData, 'JPEG', 14, 12, 18, 18);
    } catch {
      // ignore invalid image
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.businessName || 'VN Cart', logoData ? 36 : 14, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(settings.receiptHeader || settings.businessSubtitle || 'Smart Business Manager Pro', logoData ? 36 : 14, 24.5);
  doc.text(`${settings.businessAddress || ''}`, logoData ? 36 : 14, 29.5);
  doc.text(`Phone: ${settings.businessPhone}  |  WhatsApp: ${settings.businessWhatsapp}`, logoData ? 36 : 14, 34);

  // Right invoice box
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(140, 12, 56, 26, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(37, 99, 235);
  doc.text('SALES INVOICE', 144, 19);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(bill.invoice_no, 144, 25);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Date: ${formatDateTime(bill.created_at, settings.dateFormat)}`, 144, 30);
  doc.text(`Status: ${bill.payment_status.toUpperCase()}`, 144, 34.5);

  // Customer info strip
  doc.setDrawColor(226, 232, 240);
  doc.line(14, 42, 196, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Bill To:', 14, 49);
  doc.setFont('helvetica', 'normal');
  doc.text(`${bill.customer_name} (${bill.customer_code})`, 32, 49);
  doc.text(`Mobile: ${bill.customer_phone}`, 32, 54);
  doc.text(`Payment Method: ${bill.payment_method}`, 140, 49);

  autoTable(doc, {
    startY: 60,
    head: [['#', 'Code', 'Product Description', 'Qty', 'Unit Price', 'Discount', 'Line Total']],
    body: (bill.items || []).map((item, idx) => [
      String(idx + 1),
      item.product_code,
      item.product_name,
      String(item.quantity),
      formatMoney(item.unit_price, settings.currencySymbol),
      item.discount_amount > 0 ? formatMoney(item.discount_amount, settings.currencySymbol) : '—',
      formatMoney(item.line_total, settings.currencySymbol),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      3: { halign: 'right', cellWidth: 14 },
      4: { halign: 'right', cellWidth: 28 },
      5: { halign: 'right', cellWidth: 24 },
      6: { halign: 'right', cellWidth: 30 },
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120) + 8;

  // QR Code on left
  try {
    const qrData = await QRCode.toDataURL(`${bill.invoice_no}|${bill.final_total}|${bill.customer_phone}`, { width: 150, margin: 1 });
    doc.addImage(qrData, 'PNG', 14, finalY, 24, 24);
  } catch {
    // ignore
  }

  // Totals block on right
  const tx = 132;
  let ty = finalY + 4;
  const writeSummaryRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9);
    doc.text(label, tx, ty);
    doc.text(value, 196, ty, { align: 'right' });
    ty += 5.5;
  };

  writeSummaryRow('Subtotal:', formatMoney(bill.subtotal, settings.currencySymbol));
  writeSummaryRow('Discount:', `-${formatMoney(bill.discount_total, settings.currencySymbol)}`);
  if (bill.tax_amount > 0) writeSummaryRow(`Tax (${bill.tax_percent}%):`, formatMoney(bill.tax_amount, settings.currencySymbol));
  writeSummaryRow('Final Bill Total:', formatMoney(bill.final_total, settings.currencySymbol), true);
  if (bill.previous_balance_snapshot > 0) {
    writeSummaryRow('Previous Outstanding:', formatMoney(bill.previous_balance_snapshot, settings.currencySymbol));
  }
  writeSummaryRow('Amount Paid:', formatMoney(bill.amount_paid, settings.currencySymbol));
  writeSummaryRow('Remaining Balance Due:', formatMoney(bill.remaining_balance, settings.currencySymbol), true);

  if (bill.notes) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.text(`Notes: ${bill.notes}`, 14, Math.max(finalY + 32, ty + 6));
  }

  // Signature & Footer
  const sigY = 262;
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 64, sigY);
  doc.line(144, sigY, 196, sigY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Customer Signature', 14, sigY + 4.5);
  doc.text('Authorized Signature', 144, sigY + 4.5);

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const footLines = doc.splitTextToSize(settings.receiptFooter || 'Thank you for your business!', 182);
  doc.text(footLines, 105, 276, { align: 'center' });

  return doc;
}

export async function generatePaymentReceiptPdf(
  payment: Payment,
  remainingBalance: number,
  settings: AppSettings
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: 'a5' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(settings.businessName || 'VN Cart', 14, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Phone: ${settings.businessPhone}  |  ${settings.businessAddress}`, 14, 21.5);

  doc.setFillColor(236, 253, 245);
  doc.roundedRect(14, 27, 120, 12, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(5, 150, 105);
  doc.text(`PAYMENT RECEIPT  ·  ${payment.receipt_no}`, 18, 34.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  let y = 48;
  const rows: Array<[string, string]> = [
    ['Date & Time', formatDateTime(payment.created_at, settings.dateFormat)],
    ['Customer Name', `${payment.customer_name || ''} (${payment.customer_code || ''})`],
    ['Phone Number', payment.customer_phone || '—'],
    ['Bill / Invoice No.', payment.invoice_no || 'Advance / Account Credit'],
    ['Payment Method', payment.payment_method],
    ['Amount Received', formatMoney(payment.amount, settings.currencySymbol)],
    ['Remaining Balance', formatMoney(remainingBalance, settings.currencySymbol)],
    ['Notes', payment.notes || '—'],
  ];

  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(`${k}:`, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(v, 58, y);
    y += 8;
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Recorded locally in VN Cart offline ledger.', 14, y + 10);
  return doc;
}

export async function saveOrDownloadPdf(doc: jsPDF, filename: string, mode: 'download' | 'save' | 'print'): Promise<void> {
  if (mode === 'print') {
    if (window.electronAPI?.printCurrentWindow) {
      await window.electronAPI.printCurrentWindow();
      return;
    }
    const blobUrl = doc.output('bloburl');
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = String(blobUrl);
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => document.body.removeChild(iframe), 60000);
      }
    };
    return;
  }

  if (mode === 'save' && window.electronAPI?.savePdfBytes) {
    const dataUri = doc.output('datauristring');
    const base64 = dataUri.split(',')[1] || '';
    await window.electronAPI.savePdfBytes(filename, base64);
    return;
  }

  doc.save(filename);
}
