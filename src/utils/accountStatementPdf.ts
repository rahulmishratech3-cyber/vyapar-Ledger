import { jsPDF } from 'jspdf';
import {
  round2,
  type BusinessProfile,
  type Customer,
  type Invoice,
  type PaymentRecord,
  type PurchaseBill,
} from '../types/ledger';
import {
  formatRecipientAddressLines,
  getProfileSignature,
} from './gstRule46Meta';

export type StatementPartyType = 'customer' | 'supplier';

export interface LedgerStatementEntry {
  date: string;
  voucherType: string;
  ref: string;
  particulars: string;
  debit: number;
  credit: number;
  runningBalance: number;
  balanceSide: 'Dr' | 'Cr' | '';
}

export interface AccountStatementData {
  partyType: StatementPartyType;
  partyId: string;
  partyName: string;
  partyGstin: string;
  partyStateName: string;
  partyStateCode: string;
  partyContactLine: string;
  partyAddressLines: string[];
  fromDate: string;
  toDate: string;
  openingBalance: number;
  openingBalanceSide: 'Dr' | 'Cr' | '';
  entries: LedgerStatementEntry[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
  closingBalanceSide: 'Dr' | 'Cr' | '';
  draftCountExcluded: number;
}

export interface SupplierSummary {
  key: string;
  supplierName: string;
  supplierGstin: string;
  supplierStateCode: string;
  supplierStateName: string;
  billCount: number;
  totalBilled: number;
  totalPaid: number;
  balancePayable: number;
}

export function normalizeSupplierKey(supplierName: string, supplierGstin?: string): string {
  const gstin = (supplierGstin || '').trim().toUpperCase();
  const name = (supplierName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return gstin ? `${name}__${gstin}` : name;
}

export function extractUniqueSuppliers(purchases: PurchaseBill[]): SupplierSummary[] {
  const map = new Map<string, SupplierSummary>();
  for (const bill of purchases) {
    const key = normalizeSupplierKey(bill.supplierName, bill.supplierGstin);
    if (!key) continue;
    const curr = map.get(key) ?? {
      key,
      supplierName: bill.supplierName.trim() || 'Supplier',
      supplierGstin: (bill.supplierGstin || '').trim().toUpperCase(),
      supplierStateCode: bill.supplierStateCode || '',
      supplierStateName: bill.supplierStateName || '',
      billCount: 0,
      totalBilled: 0,
      totalPaid: 0,
      balancePayable: 0,
    };
    if (bill.status !== 'Draft') {
      curr.billCount += 1;
      curr.totalBilled = round2(curr.totalBilled + bill.grandTotal);
      curr.totalPaid = round2(curr.totalPaid + bill.amountPaid);
      curr.balancePayable = round2(curr.balancePayable + Math.max(0, bill.grandTotal - bill.amountPaid));
    }
    if (!curr.supplierGstin && bill.supplierGstin) {
      curr.supplierGstin = bill.supplierGstin.trim().toUpperCase();
    }
    if (!curr.supplierStateCode && bill.supplierStateCode) {
      curr.supplierStateCode = bill.supplierStateCode;
      curr.supplierStateName = bill.supplierStateName;
    }
    map.set(key, curr);
  }
  return Array.from(map.values()).sort((a, b) => a.supplierName.localeCompare(b.supplierName));
}

function getCustomerBalanceSide(signedBalance: number): 'Dr' | 'Cr' | '' {
  const v = round2(signedBalance);
  if (v > 0) return 'Dr';
  if (v < 0) return 'Cr';
  return '';
}

function getSupplierBalanceSide(signedBalance: number): 'Dr' | 'Cr' | '' {
  const v = round2(signedBalance);
  // Positive supplier balance = payable (Cr); negative = advance paid (Dr)
  if (v > 0) return 'Cr';
  if (v < 0) return 'Dr';
  return '';
}

interface RawTxn {
  date: string;
  sortOrder: number;
  voucherType: string;
  ref: string;
  particulars: string;
  debit: number;
  credit: number;
}

export function buildCustomerStatement(params: {
  customer: Customer;
  invoices: Invoice[];
  payments: PaymentRecord[];
  fromDate?: string;
  toDate?: string;
}): AccountStatementData {
  const { customer, invoices, payments, fromDate = '', toDate = '' } = params;
  const custInvoices = invoices.filter((i) => i.customerId === customer.id);
  const draftCountExcluded = custInvoices.filter((i) => i.status === 'Draft').length;
  const activeInvoices = custInvoices.filter((i) => i.status !== 'Draft');
  const activeInvoiceIds = new Set(activeInvoices.map((i) => i.id));
  const custPayments = payments.filter(
    (p) => p.customerId === customer.id || activeInvoiceIds.has(p.invoiceId),
  );

  const txns: RawTxn[] = [];
  const recordedByInvoice = new Map<string, number>();

  for (const inv of activeInvoices) {
    const taxNote = inv.taxMode === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST';
    const poSuffix = inv.poNumber ? ` · PO ${inv.poNumber}` : '';
    txns.push({
      date: inv.invoiceDate,
      sortOrder: 1,
      voucherType: 'Invoice',
      ref: inv.invoiceNumber,
      particulars: `Tax Invoice (${taxNote}${inv.freightCharges > 0 ? ', incl. freight' : ''})${poSuffix}`,
      debit: round2(inv.grandTotal),
      credit: 0,
    });
  }

  for (const pay of custPayments) {
    const curr = recordedByInvoice.get(pay.invoiceId) ?? 0;
    recordedByInvoice.set(pay.invoiceId, round2(curr + pay.amount));
    const refText = (pay.referenceNumber || pay.invoiceNumber || 'REC').trim();
    const noteSuffix = pay.notes ? ` · ${pay.notes.trim()}` : '';
    txns.push({
      date: pay.paymentDate,
      sortOrder: 2,
      voucherType: 'Receipt',
      ref: refText,
      particulars: `Payment Received (${pay.mode}) agst ${pay.invoiceNumber || 'Account'}${noteSuffix}`,
      debit: 0,
      credit: round2(pay.amount),
    });
  }

  // Reconcile any invoice amountPaid that lacks a corresponding PaymentRecord row (e.g. imported data)
  for (const inv of activeInvoices) {
    const recorded = recordedByInvoice.get(inv.id) ?? 0;
    const unlogged = round2(inv.amountPaid - recorded);
    if (unlogged > 0.009) {
      txns.push({
        date: inv.invoiceDate,
        sortOrder: 2,
        voucherType: 'Receipt',
        ref: inv.invoiceNumber,
        particulars: `Payment Received agst ${inv.invoiceNumber}`,
        debit: 0,
        credit: unlogged,
      });
    }
  }

  txns.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.ref.localeCompare(b.ref);
  });

  let openingSigned = 0;
  const inRange: RawTxn[] = [];

  for (const t of txns) {
    if (fromDate && t.date < fromDate) {
      openingSigned = round2(openingSigned + t.debit - t.credit);
      continue;
    }
    if (toDate && t.date > toDate) {
      continue;
    }
    inRange.push(t);
  }

  let runningSigned = openingSigned;
  let totalDebit = 0;
  let totalCredit = 0;

  const entries: LedgerStatementEntry[] = inRange.map((t) => {
    totalDebit = round2(totalDebit + t.debit);
    totalCredit = round2(totalCredit + t.credit);
    runningSigned = round2(runningSigned + t.debit - t.credit);
    return {
      date: t.date,
      voucherType: t.voucherType,
      ref: t.ref,
      particulars: t.particulars,
      debit: t.debit,
      credit: t.credit,
      runningBalance: Math.abs(runningSigned),
      balanceSide: getCustomerBalanceSide(runningSigned),
    };
  });

  const addressLines = formatRecipientAddressLines(
    customer,
    customer.stateName,
    customer.stateCode,
  );
  const contactLine = [customer.phone, customer.email].filter(Boolean).join('  |  ');

  return {
    partyType: 'customer',
    partyId: customer.id,
    partyName: customer.companyName || customer.name,
    partyGstin: customer.gstin || '',
    partyStateName: customer.stateName || '',
    partyStateCode: customer.stateCode || '',
    partyContactLine: contactLine,
    partyAddressLines: addressLines,
    fromDate,
    toDate,
    openingBalance: Math.abs(openingSigned),
    openingBalanceSide: getCustomerBalanceSide(openingSigned),
    entries,
    totalDebit,
    totalCredit,
    closingBalance: Math.abs(runningSigned),
    closingBalanceSide: getCustomerBalanceSide(runningSigned),
    draftCountExcluded,
  };
}

export function buildSupplierStatement(params: {
  supplierKey: string;
  purchases: PurchaseBill[];
  fromDate?: string;
  toDate?: string;
}): AccountStatementData {
  const { supplierKey, purchases, fromDate = '', toDate = '' } = params;
  const matching = purchases.filter(
    (p) => normalizeSupplierKey(p.supplierName, p.supplierGstin) === supplierKey,
  );
  const draftCountExcluded = matching.filter((p) => p.status === 'Draft').length;
  const activeBills = matching.filter((p) => p.status !== 'Draft');
  const sample = activeBills[0] ?? matching[0];

  const txns: RawTxn[] = [];
  for (const bill of activeBills) {
    const taxNote = bill.taxMode === 'INTRA_STATE' ? 'CGST+SGST' : 'IGST';
    const noteSuffix = bill.notes ? ` · ${bill.notes.trim()}` : '';
    txns.push({
      date: bill.billDate,
      sortOrder: 1,
      voucherType: 'Purchase',
      ref: bill.billNumber,
      particulars: `Purchase Bill (${taxNote})${noteSuffix}`,
      debit: 0,
      credit: round2(bill.grandTotal),
    });
    if (bill.amountPaid > 0.009) {
      txns.push({
        date: bill.billDate,
        sortOrder: 2,
        voucherType: 'Payment',
        ref: bill.billNumber,
        particulars: `Payment Paid agst ${bill.billNumber}`,
        debit: round2(bill.amountPaid),
        credit: 0,
      });
    }
  }

  txns.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.ref.localeCompare(b.ref);
  });

  // Supplier account is Payable (Credit increases balance, Debit decreases balance)
  let openingSigned = 0;
  const inRange: RawTxn[] = [];

  for (const t of txns) {
    if (fromDate && t.date < fromDate) {
      openingSigned = round2(openingSigned + t.credit - t.debit);
      continue;
    }
    if (toDate && t.date > toDate) {
      continue;
    }
    inRange.push(t);
  }

  let runningSigned = openingSigned;
  let totalDebit = 0;
  let totalCredit = 0;

  const entries: LedgerStatementEntry[] = inRange.map((t) => {
    totalDebit = round2(totalDebit + t.debit);
    totalCredit = round2(totalCredit + t.credit);
    runningSigned = round2(runningSigned + t.credit - t.debit);
    return {
      date: t.date,
      voucherType: t.voucherType,
      ref: t.ref,
      particulars: t.particulars,
      debit: t.debit,
      credit: t.credit,
      runningBalance: Math.abs(runningSigned),
      balanceSide: getSupplierBalanceSide(runningSigned),
    };
  });

  const stateLine = sample?.supplierStateName
    ? `State: ${sample.supplierStateName}${sample.supplierStateCode ? ` (${sample.supplierStateCode})` : ''}`
    : '';

  return {
    partyType: 'supplier',
    partyId: supplierKey,
    partyName: sample?.supplierName || 'Supplier',
    partyGstin: sample?.supplierGstin || '',
    partyStateName: sample?.supplierStateName || '',
    partyStateCode: sample?.supplierStateCode || '',
    partyContactLine: '',
    partyAddressLines: stateLine ? [stateLine] : [],
    fromDate,
    toDate,
    openingBalance: Math.abs(openingSigned),
    openingBalanceSide: getSupplierBalanceSide(openingSigned),
    entries,
    totalDebit,
    totalCredit,
    closingBalance: Math.abs(runningSigned),
    closingBalanceSide: getSupplierBalanceSide(runningSigned),
    draftCountExcluded,
  };
}

function formatPdfNum(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

function formatBalanceText(amount: number, side: 'Dr' | 'Cr' | ''): string {
  if (!amount && !side) return '0.00';
  return `${formatPdfNum(amount)}${side ? ` ${side}` : ''}`;
}

function slugifyFilePart(value: string): string {
  return (value || 'account')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'account';
}

async function rasterizeImageToPng(dataUrl: string, maxSize = 200): Promise<string | null> {
  if (!dataUrl) return null;
  if (dataUrl.startsWith('data:image/png')) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const scale = Math.min(maxSize / (img.width || maxSize), maxSize / (img.height || maxSize));
        const w = Math.max(1, Math.round((img.width || maxSize) * scale));
        const h = Math.max(1, Math.round((img.height || maxSize) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function drawPageFrame(doc: jsPDF): void {
  const pageW = 210;
  const pageH = 297;
  const frameMargin = 10;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.rect(frameMargin, frameMargin, pageW - frameMargin * 2, pageH - frameMargin * 2, 'S');
  doc.setLineWidth(0.2);
}

export async function downloadAccountStatementPdf(
  statement: AccountStatementData,
  profile: BusinessProfile,
): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const [logoPng, signaturePng] = await Promise.all([
    rasterizeImageToPng(profile.logoDataUrl, 200),
    rasterizeImageToPng(getProfileSignature(profile), 240),
  ]);

  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2; // 182mm
  const colWidths = [20, 27, 57, 25, 25, 28]; // sums to 182mm
  const headers = ['Date', 'Voucher / Ref', 'Particulars', 'Debit (Rs.)', 'Credit (Rs.)', 'Balance'];

  const generatedOn = new Date().toISOString().slice(0, 10);
  const periodLabel =
    statement.fromDate || statement.toDate
      ? `${statement.fromDate || 'Beginning'} to ${statement.toDate || generatedOn}`
      : 'All Recorded Dates';

  const drawTableHeader = (topY: number): number => {
    const h = 7.5;
    doc.setFillColor(15, 23, 42);
    doc.setDrawColor(15, 23, 42);
    doc.rect(margin, topY, contentW, h, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    let cx = margin;
    headers.forEach((label, idx) => {
      const w = colWidths[idx];
      const isRight = idx >= 3;
      doc.text(label, isRight ? cx + w - 2 : cx + 2, topY + 5, {
        align: isRight ? 'right' : 'left',
      });
      cx += w;
    });
    return topY + h;
  };

  drawPageFrame(doc);
  let y = 15;

  // Business Header
  const headerStartY = y;
  let leftTextX = margin;
  if (logoPng) {
    try {
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y, 16, 16, 1.5, 1.5, 'S');
      doc.addImage(logoPng, 'PNG', margin + 1, y + 1, 14, 14);
      leftTextX = margin + 19;
    } catch {
      leftTextX = margin;
    }
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(profile.legalName || profile.tradeName || 'VyaparLedger Business', leftTextX, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  let leftY = y + 8.3;
  const bizAddrLines = doc.splitTextToSize(profile.address || '', 90) as string[];
  for (const ln of bizAddrLines.slice(0, 2)) {
    doc.text(ln, leftTextX, leftY);
    leftY += 3.4;
  }
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text(
    `GSTIN: ${profile.gstin || 'Unregistered'}  |  ${profile.stateName} (${profile.stateCode})`,
    leftTextX,
    leftY + 0.4,
  );
  const bizContact = [profile.phone, profile.email].filter(Boolean).join('  |  ');
  if (bizContact) {
    leftY += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(bizContact, leftTextX, leftY + 0.3);
  }

  // Right Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text('ACCOUNT STATEMENT', pageW - margin, headerStartY + 4.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(29, 78, 216);
  doc.text(
    statement.partyType === 'customer'
      ? 'Customer Ledger (Accounts Receivable)'
      : 'Supplier Ledger (Accounts Payable)',
    pageW - margin,
    headerStartY + 8.7,
    { align: 'right' },
  );

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(7.5);
  doc.text(`Period: ${periodLabel}`, pageW - margin, headerStartY + 13, { align: 'right' });
  doc.text(`Generated: ${generatedOn}`, pageW - margin, headerStartY + 16.8, { align: 'right' });

  y = Math.max(leftY + 4.5, headerStartY + 21);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageW - margin, y);
  y += 3.5;

  // Party Info Card
  const partyAddrWrapped: string[] = [];
  for (const line of statement.partyAddressLines) {
    const split = doc.splitTextToSize(line, 105) as string[];
    split.forEach((s) => partyAddrWrapped.push(s));
  }
  const displayAddr = partyAddrWrapped.slice(0, 4);
  const partyBoxH = Math.max(19, 13 + displayAddr.length * 3.5 + (statement.partyContactLine ? 3.5 : 0));

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentW, partyBoxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    statement.partyType === 'customer' ? 'ACCOUNT HOLDER (CUSTOMER)' : 'ACCOUNT HOLDER (SUPPLIER)',
    margin + 3.5,
    y + 4.2,
  );
  doc.text('GSTIN', pageW - margin - 3.5, y + 4.2, { align: 'right' });

  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(statement.partyName, margin + 3.5, y + 9);
  doc.setFontSize(8);
  doc.text(statement.partyGstin || 'Unregistered', pageW - margin - 3.5, y + 9, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  let py = y + 12.8;
  for (const ln of displayAddr) {
    doc.text(ln, margin + 3.5, py);
    py += 3.5;
  }
  if (statement.partyContactLine) {
    doc.text(statement.partyContactLine, margin + 3.5, py);
  }
  if (statement.partyStateName) {
    doc.text(
      `State: ${statement.partyStateName}${statement.partyStateCode ? ` (${statement.partyStateCode})` : ''}`,
      pageW - margin - 3.5,
      y + 13.2,
      { align: 'right' },
    );
  }

  y += partyBoxH + 3.5;

  // 4-Metric Summary Strip
  const kpiH = 14;
  const kpiW = contentW / 4;
  const kpis: Array<{ label: string; value: string; accent?: boolean }> = [
    {
      label: 'OPENING BALANCE',
      value: `Rs. ${formatBalanceText(statement.openingBalance, statement.openingBalanceSide)}`,
    },
    {
      label: 'TOTAL DEBIT (PERIOD)',
      value: `Rs. ${formatPdfNum(statement.totalDebit)}`,
    },
    {
      label: 'TOTAL CREDIT (PERIOD)',
      value: `Rs. ${formatPdfNum(statement.totalCredit)}`,
    },
    {
      label: 'CLOSING BALANCE',
      value: `Rs. ${formatBalanceText(statement.closingBalance, statement.closingBalanceSide)}`,
      accent: true,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const kx = margin + idx * kpiW;
    doc.setFillColor(kpi.accent ? 239 : 255, kpi.accent ? 246 : 255, kpi.accent ? 255 : 255);
    doc.setDrawColor(kpi.accent ? 191 : 203, kpi.accent ? 219 : 213, kpi.accent ? 254 : 225);
    doc.rect(kx, y, kpiW, kpiH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, kx + 3, y + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(kpi.accent ? 29 : 15, kpi.accent ? 78 : 23, kpi.accent ? 216 : 42);
    doc.text(kpi.value, kx + 3, y + 10.5);
  });

  y += kpiH + 4;

  // Statement Table
  y = drawTableHeader(y);
  const bottomLimit = pageH - 22;

  const drawRow = (
    row: {
      date: string;
      ref: string;
      particulars: string;
      debit: string;
      credit: string;
      balance: string;
      muted?: boolean;
      highlight?: boolean;
      bold?: boolean;
    },
    rowIndex: number,
  ) => {
    const partLines = doc.splitTextToSize(row.particulars || '', colWidths[2] - 4) as string[];
    const refLines = doc.splitTextToSize(row.ref || '', colWidths[1] - 4) as string[];
    const lineCount = Math.max(1, partLines.length, refLines.length);
    const rowH = Math.max(6.8, lineCount * 3.5 + 3.2);

    if (y + rowH > bottomLimit) {
      doc.addPage('a4', 'portrait');
      drawPageFrame(doc);
      y = drawTableHeader(15);
    }

    if (row.highlight) {
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentW, rowH, 'F');
    } else if (rowIndex % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, rowH, 'F');
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentW, rowH, 'S');
    let cx = margin;
    colWidths.forEach((w, i) => {
      if (i > 0) doc.line(cx, y, cx, y + rowH);
      cx += w;
    });

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(row.muted ? 100 : 15, row.muted ? 116 : 23, row.muted ? 139 : 42);

    let xPos = margin;
    doc.text(row.date, xPos + 2, y + 4.4);
    xPos += colWidths[0];

    refLines.forEach((ln, li) => {
      doc.text(ln, xPos + 2, y + 4.4 + li * 3.4);
    });
    xPos += colWidths[1];

    partLines.forEach((ln, li) => {
      doc.text(ln, xPos + 2, y + 4.4 + li * 3.4);
    });
    xPos += colWidths[2];

    doc.text(row.debit, xPos + colWidths[3] - 2, y + 4.4, { align: 'right' });
    xPos += colWidths[3];

    doc.text(row.credit, xPos + colWidths[4] - 2, y + 4.4, { align: 'right' });
    xPos += colWidths[4];

    doc.setFont('helvetica', 'bold');
    doc.text(row.balance, xPos + colWidths[5] - 2, y + 4.4, { align: 'right' });

    y += rowH;
  };

  // Opening balance row
  drawRow(
    {
      date: statement.fromDate || '—',
      ref: 'Opening',
      particulars: 'Opening Balance brought forward',
      debit: statement.openingBalanceSide === 'Dr' ? formatPdfNum(statement.openingBalance) : '—',
      credit: statement.openingBalanceSide === 'Cr' ? formatPdfNum(statement.openingBalance) : '—',
      balance: formatBalanceText(statement.openingBalance, statement.openingBalanceSide),
      highlight: true,
      bold: true,
    },
    0,
  );

  if (statement.entries.length === 0) {
    drawRow(
      {
        date: '—',
        ref: '—',
        particulars: 'No transactions recorded during the selected period.',
        debit: '—',
        credit: '—',
        balance: formatBalanceText(statement.closingBalance, statement.closingBalanceSide),
        muted: true,
      },
      1,
    );
  } else {
    statement.entries.forEach((entry, idx) => {
      drawRow(
        {
          date: entry.date,
          ref: entry.ref,
          particulars: entry.particulars,
          debit: entry.debit > 0 ? formatPdfNum(entry.debit) : '—',
          credit: entry.credit > 0 ? formatPdfNum(entry.credit) : '—',
          balance: formatBalanceText(entry.runningBalance, entry.balanceSide),
        },
        idx + 1,
      );
    });
  }

  // Closing Totals Row
  drawRow(
    {
      date: statement.toDate || generatedOn,
      ref: 'Closing',
      particulars: 'Period Totals & Closing Balance',
      debit: formatPdfNum(statement.totalDebit),
      credit: formatPdfNum(statement.totalCredit),
      balance: formatBalanceText(statement.closingBalance, statement.closingBalanceSide),
      highlight: true,
      bold: true,
    },
    0,
  );

  // Notes & Authorized Signatory block
  const footerBlockH = 26;
  if (y + footerBlockH > pageH - 14) {
    doc.addPage('a4', 'portrait');
    drawPageFrame(doc);
    y = 18;
  } else {
    y += 7;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(100, 116, 139);
  const noteLines = [
    statement.partyType === 'customer'
      ? 'Dr = Receivable from Customer  |  Cr = Advance / Excess Payment received.'
      : 'Cr = Payable to Supplier  |  Dr = Advance / Excess Payment made.',
    statement.draftCountExcluded > 0
      ? `Note: ${statement.draftCountExcluded} draft ${statement.draftCountExcluded === 1 ? 'entry' : 'entries'} excluded from this statement.`
      : 'Please report any discrepancy within 7 days of receiving this statement.',
  ];
  noteLines.forEach((ln, idx) => {
    doc.text(ln, margin, y + 4 + idx * 3.8);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(100, 116, 139);
  doc.text(`For ${profile.legalName || profile.tradeName || 'Authorized Issuer'}`, pageW - margin, y + 3, {
    align: 'right',
  });
  if (signaturePng) {
    try {
      doc.addImage(signaturePng, 'PNG', pageW - margin - 38, y + 4.5, 34, 10);
    } catch {
      // Keep blank signing space if image fails
    }
  }
  doc.setDrawColor(148, 163, 184);
  doc.line(pageW - margin - 44, y + 16, pageW - margin, y + 16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('Authorized Signatory', pageW - margin, y + 20, { align: 'right' });

  // Add Page X of Y caption on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `VyaparLedger Account Statement  |  ${statement.partyName}  |  Page ${p} of ${pageCount}`,
      pageW / 2,
      pageH - 5.5,
      { align: 'center' },
    );
  }

  const partySlug = slugifyFilePart(statement.partyName);
  const typeSlug = statement.partyType === 'customer' ? 'Customer' : 'Supplier';
  const fileName = `Statement-${typeSlug}-${partySlug}-${generatedOn}.pdf`;
  doc.save(fileName);
  return fileName;
}
