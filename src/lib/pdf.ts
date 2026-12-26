import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { AnalyticsData, Business, Contact, Invoice } from '../shared/types.ts';
import { formatDate } from './format.ts';

function pdfINR(amount: number): string {
  const num = Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `INR ${num}`;
}

export async function fetchLogoDataUrl(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export function downloadInvoicePDF(
  invoice: Invoice,
  business: Business,
  contact: Contact | null,
  logoDataUrl?: string | null
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  // Header strip
  doc.setFillColor(15, 24, 42);
  doc.rect(0, 0, 595.28, 76, 'F');

  let titleX = 40;
  if (logoDataUrl) {
    try {
      const format = logoDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(40, 18, 40, 40, 4, 4, 'F');
      doc.addImage(logoDataUrl, format, 43, 21, 34, 34, undefined, 'FAST');
      titleX = 92;
    } catch {
      titleX = 40;
    }
  }

  doc.setTextColor(243, 246, 251);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text(business.name || 'Ordo Workspace', titleX, 43);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(52, 211, 153);
  doc.text(
    invoice.status === 'paid' ? 'PAYMENT RECEIPT' : invoice.gst_enabled ? 'TAX INVOICE' : 'INVOICE',
    555,
    43,
    { align: 'right' }
  );

  doc.setTextColor(15, 24, 42);
  doc.setFontSize(10);

  let y = 108;
  // Seller details
  doc.setFont('helvetica', 'bold');
  doc.text('From', 40, y);
  doc.setFont('helvetica', 'normal');
  doc.text(business.name, 40, y + 15);
  let sellerY = y + 29;
  if (business.address) {
    const addrLines = doc.splitTextToSize(business.address, 220);
    doc.text(addrLines, 40, sellerY);
    sellerY += addrLines.length * 13;
  }
  if (business.email) {
    doc.text(business.email, 40, sellerY);
    sellerY += 13;
  }
  if (invoice.seller_gstin || business.gstin) {
    doc.text(`GSTIN: ${invoice.seller_gstin || business.gstin}`, 40, sellerY);
  }

  // Invoice meta
  doc.setFont('helvetica', 'bold');
  doc.text('Invoice Details', 350, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Number: ${invoice.invoice_number}`, 350, y + 15);
  doc.text(`Issue Date: ${formatDate(invoice.issue_date)}`, 350, y + 29);
  doc.text(`Due Date: ${formatDate(invoice.due_date)}`, 350, y + 43);
  doc.text(`Status: ${invoice.status.toUpperCase()}`, 350, y + 57);
  if (invoice.razorpay_payment_id) {
    doc.text(`Payment Ref: ${invoice.razorpay_payment_id}`, 350, y + 71);
  }

  // Buyer details
  const buyerY = Math.max(sellerY + 26, 200);
  doc.setFont('helvetica', 'bold');
  doc.text('Bill To', 40, buyerY);
  doc.setFont('helvetica', 'normal');
  if (contact) {
    doc.text(contact.company ? `${contact.name} — ${contact.company}` : contact.name, 40, buyerY + 15);
    let nextY = buyerY + 29;
    if (contact.email) {
      doc.text(contact.email, 40, nextY);
      nextY += 13;
    }
    if (invoice.buyer_gstin || contact.gstin) {
      doc.text(`GSTIN: ${invoice.buyer_gstin || contact.gstin}`, 40, nextY);
    }
  } else {
    doc.text('Customer record', 40, buyerY + 15);
    if (invoice.buyer_gstin) {
      doc.text(`GSTIN: ${invoice.buyer_gstin}`, 40, buyerY + 29);
    }
  }

  const tableRows = (invoice.items || []).map((item, idx) => {
    const lineBase = Number(item.quantity) * Number(item.unit_price);
    return [
      String(idx + 1),
      item.description,
      item.hsn_sac || '-',
      String(item.quantity),
      pdfINR(item.unit_price),
      invoice.gst_enabled ? `${item.gst_rate}%` : '-',
      pdfINR(lineBase),
    ];
  });

  autoTable(doc, {
    startY: buyerY + 52,
    head: [['#', 'Description', 'HSN/SAC', 'Qty', 'Rate', 'GST', 'Amount']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: [20, 33, 61], textColor: [250, 249, 245], fontSize: 9 },
    bodyStyles: { textColor: [20, 33, 61], fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 26 },
      2: { cellWidth: 60 },
      3: { cellWidth: 38, halign: 'right' },
      4: { cellWidth: 85, halign: 'right' },
      5: { cellWidth: 42, halign: 'right' },
      6: { cellWidth: 92, halign: 'right' },
    },
    margin: { left: 40, right: 40 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 400;
  let sumY = finalY + 24;
  doc.setFontSize(10);
  doc.text('Subtotal:', 410, sumY, { align: 'right' });
  doc.text(pdfINR(invoice.subtotal), 555, sumY, { align: 'right' });
  sumY += 16;

  if (invoice.gst_enabled) {
    if (invoice.gst_type === 'intra_state') {
      doc.text('CGST:', 410, sumY, { align: 'right' });
      doc.text(pdfINR(invoice.cgst_amount), 555, sumY, { align: 'right' });
      sumY += 16;
      doc.text('SGST:', 410, sumY, { align: 'right' });
      doc.text(pdfINR(invoice.sgst_amount), 555, sumY, { align: 'right' });
      sumY += 16;
    } else {
      doc.text('IGST:', 410, sumY, { align: 'right' });
      doc.text(pdfINR(invoice.igst_amount), 555, sumY, { align: 'right' });
      sumY += 16;
    }
  }

  doc.setDrawColor(221, 217, 206);
  doc.line(350, sumY - 6, 555, sumY - 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Total:', 410, sumY + 12, { align: 'right' });
  doc.text(pdfINR(invoice.total_amount), 555, sumY + 12, { align: 'right' });

  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Notes', 40, sumY + 46);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(invoice.notes, 515), 40, sumY + 60);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(82, 96, 122);
  doc.text('Generated by Ordo — One Workspace. Complete Control.', 40, 800);

  doc.save(`${invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export function downloadAnalyticsPDF(business: Business, data: AnalyticsData): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(20, 33, 61);
  doc.rect(0, 0, 595.28, 70, 'F');
  doc.setTextColor(250, 249, 245);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(`${business.name} — Analytics Report`, 40, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Generated ${formatDate(new Date().toISOString())}`, 555, 40, { align: 'right' });

  doc.setTextColor(20, 33, 61);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(`Lead Conversion Rate: ${data.conversionRate}%   |   Avg Won Deal: ${pdfINR(data.avgDealValue)}`, 40, 102);

  autoTable(doc, {
    startY: 124,
    head: [['Month', 'Paid Revenue', 'Pending Invoices']],
    body: data.salesTrends.map((t) => [t.month, pdfINR(t.paid), pdfINR(t.pending)]),
    headStyles: { fillColor: [47, 102, 82], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    margin: { left: 40, right: 40 },
  });

  const afterTrends = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;

  autoTable(doc, {
    startY: afterTrends + 24,
    head: [['Pipeline Stage', 'Contacts', 'Pipeline Value']],
    body: data.stageFunnel.map((s) => [s.stage, String(s.count), pdfINR(s.value)]),
    headStyles: { fillColor: [20, 33, 61], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    margin: { left: 40, right: 40 },
  });

  const afterFunnel = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 440;

  autoTable(doc, {
    startY: afterFunnel + 24,
    head: [['Team Member', 'Leads Assigned', 'Won Deals', 'Tasks Completed']],
    body: data.teamPerformance.map((m) => [
      m.name,
      String(m.leadsCount),
      String(m.wonCount),
      `${m.tasksCompleted} / ${m.tasksTotal}`,
    ]),
    headStyles: { fillColor: [20, 33, 61], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    margin: { left: 40, right: 40 },
  });

  doc.save(`${business.name.replace(/[^a-zA-Z0-9_-]/g, '_')}-analytics.pdf`);
}
