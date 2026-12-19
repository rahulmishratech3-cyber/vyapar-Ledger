import {
  round2,
  type BusinessProfile,
  type Invoice,
  type PurchaseBill,
} from '../types/ledger';

export type CsvCell = string | number | null | undefined;

/**
 * Escapes a single CSV cell for RFC-4180 compliance and prevents Excel formula injection
 * on user-supplied strings that start with =, +, -, @, tab, or CR.
 */
function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (text.includes(',') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Downloads an Excel-compatible UTF-8 CSV (BOM + CRLF line endings).
 */
export function downloadExcelCsv(filename: string, rows: CsvCell[][]): void {
  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface HsnSummaryRow {
  hsn: string;
  description: string;
  unit: string;
  qty: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalValue: number;
}

export function buildHsnSummary(invoices: Invoice[]): HsnSummaryRow[] {
  const map = new Map<string, HsnSummaryRow>();
  for (const inv of invoices) {
    for (const line of inv.items ?? []) {
      const key = line.hsnSac || 'UNSPEC';
      const curr = map.get(key) ?? {
        hsn: key,
        description: line.itemName,
        unit: line.unit || 'NOS',
        qty: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
        totalValue: 0,
      };
      curr.qty = round2(curr.qty + line.qty);
      curr.taxable = round2(curr.taxable + line.taxableValue);
      curr.cgst = round2(curr.cgst + line.cgstAmount);
      curr.sgst = round2(curr.sgst + line.sgstAmount);
      curr.igst = round2(curr.igst + line.igstAmount);
      curr.totalTax = round2(curr.cgst + curr.sgst + curr.igst);
      curr.totalValue = round2(curr.taxable + curr.totalTax);
      map.set(key, curr);
    }

    const freight = round2(inv.freightCharges || 0);
    if (freight > 0) {
      const rate = inv.freightGstRate ?? 18;
      const gst = round2((freight * rate) / 100);
      const fCgst = inv.taxMode === 'INTRA_STATE' ? round2(gst / 2) : 0;
      const fSgst = inv.taxMode === 'INTRA_STATE' ? round2(gst - fCgst) : 0;
      const fIgst = inv.taxMode === 'INTER_STATE' ? gst : 0;
      const curr = map.get('9965') ?? {
        hsn: '9965',
        description: 'Freight & Forwarding Charges',
        unit: 'SER',
        qty: 0,
        taxable: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalTax: 0,
        totalValue: 0,
      };
      curr.qty = round2(curr.qty + 1);
      curr.taxable = round2(curr.taxable + freight);
      curr.cgst = round2(curr.cgst + fCgst);
      curr.sgst = round2(curr.sgst + fSgst);
      curr.igst = round2(curr.igst + fIgst);
      curr.totalTax = round2(curr.cgst + curr.sgst + curr.igst);
      curr.totalValue = round2(curr.taxable + curr.totalTax);
      map.set('9965', curr);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.taxable - a.taxable);
}

function hasRegisteredGstin(gstin?: string): boolean {
  const cleaned = (gstin || '').trim();
  return cleaned.length >= 15 && cleaned.toUpperCase() !== 'URD';
}

export interface Gstr3bSummary {
  outwardTaxable: number;
  outwardIgst: number;
  outwardCgst: number;
  outwardSgst: number;
  outwardCess: number;
  interStateUnregTaxable: number;
  interStateUnregIgst: number;
  itcTaxable: number;
  itcIgst: number;
  itcCgst: number;
  itcSgst: number;
  itcCess: number;
  netPayableIgst: number;
  netPayableCgst: number;
  netPayableSgst: number;
  netPayableTotal: number;
  excessItcIgst: number;
  excessItcCgst: number;
  excessItcSgst: number;
  excessItcTotal: number;
  eligiblePurchaseCount: number;
}

export function buildGstr3bSummary(
  invoices: Invoice[],
  purchases: PurchaseBill[],
): Gstr3bSummary {
  const outwardTaxable = round2(
    invoices.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0),
  );
  const outwardIgst = round2(invoices.reduce((s, i) => s + i.igstTotal, 0));
  const outwardCgst = round2(invoices.reduce((s, i) => s + i.cgstTotal, 0));
  const outwardSgst = round2(invoices.reduce((s, i) => s + i.sgstTotal, 0));

  const unregInter = invoices.filter(
    (i) => i.taxMode === 'INTER_STATE' && !hasRegisteredGstin(i.customerGstin),
  );
  const interStateUnregTaxable = round2(
    unregInter.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0),
  );
  const interStateUnregIgst = round2(unregInter.reduce((s, i) => s + i.igstTotal, 0));

  // Eligible ITC excludes Draft purchase bills
  const eligiblePurchases = purchases.filter((p) => p.status !== 'Draft');
  const itcTaxable = round2(eligiblePurchases.reduce((s, p) => s + p.subtotal, 0));
  const itcIgst = round2(eligiblePurchases.reduce((s, p) => s + p.igstTotal, 0));
  const itcCgst = round2(eligiblePurchases.reduce((s, p) => s + p.cgstTotal, 0));
  const itcSgst = round2(eligiblePurchases.reduce((s, p) => s + p.sgstTotal, 0));

  const netPayableIgst = round2(Math.max(0, outwardIgst - itcIgst));
  const netPayableCgst = round2(Math.max(0, outwardCgst - itcCgst));
  const netPayableSgst = round2(Math.max(0, outwardSgst - itcSgst));
  const netPayableTotal = round2(netPayableIgst + netPayableCgst + netPayableSgst);

  const excessItcIgst = round2(Math.max(0, itcIgst - outwardIgst));
  const excessItcCgst = round2(Math.max(0, itcCgst - outwardCgst));
  const excessItcSgst = round2(Math.max(0, itcSgst - outwardSgst));
  const excessItcTotal = round2(excessItcIgst + excessItcCgst + excessItcSgst);

  return {
    outwardTaxable,
    outwardIgst,
    outwardCgst,
    outwardSgst,
    outwardCess: 0,
    interStateUnregTaxable,
    interStateUnregIgst,
    itcTaxable,
    itcIgst,
    itcCgst,
    itcSgst,
    itcCess: 0,
    netPayableIgst,
    netPayableCgst,
    netPayableSgst,
    netPayableTotal,
    excessItcIgst,
    excessItcCgst,
    excessItcSgst,
    excessItcTotal,
    eligiblePurchaseCount: eligiblePurchases.length,
  };
}

function formatPeriodLabel(fromDate: string, toDate: string): string {
  if (fromDate && toDate) return `${fromDate} to ${toDate}`;
  if (fromDate) return `From ${fromDate}`;
  if (toDate) return `Up to ${toDate}`;
  return 'All Recorded Dates';
}

export function exportGstr1SummaryCsv(params: {
  invoices: Invoice[];
  profile: BusinessProfile;
  fromDate: string;
  toDate: string;
}): string {
  const { invoices, profile, fromDate, toDate } = params;
  const periodLabel = formatPeriodLabel(fromDate, toDate);
  const b2b = invoices.filter((i) => hasRegisteredGstin(i.customerGstin));
  const b2cl = invoices.filter(
    (i) => !hasRegisteredGstin(i.customerGstin) && i.taxMode === 'INTER_STATE' && i.grandTotal > 250000,
  );
  const b2cs = invoices.filter(
    (i) =>
      !hasRegisteredGstin(i.customerGstin) &&
      !(i.taxMode === 'INTER_STATE' && i.grandTotal > 250000),
  );
  const hsnRows = buildHsnSummary(invoices);

  const totalTaxable = round2(
    invoices.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0),
  );
  const totalCgst = round2(invoices.reduce((s, i) => s + i.cgstTotal, 0));
  const totalSgst = round2(invoices.reduce((s, i) => s + i.sgstTotal, 0));
  const totalIgst = round2(invoices.reduce((s, i) => s + i.igstTotal, 0));
  const totalGrand = round2(invoices.reduce((s, i) => s + i.grandTotal, 0));

  const sortedInvNums = invoices.map((i) => i.invoiceNumber).sort();
  const rows: CsvCell[][] = [
    ['GSTR-1 SUMMARY REPORT (EXCEL-COMPATIBLE CSV)'],
    ['Legal Name', profile.legalName || 'N/A', 'GSTIN', profile.gstin || 'Not Configured'],
    ['Return Period', periodLabel, 'Generated On', new Date().toISOString().slice(0, 10)],
    [],
    ['EXECUTIVE SUMMARY'],
    ['Category', 'Invoice Count', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Invoice Total (INR)'],
    [
      'B2B Supplies (Registered)',
      b2b.length,
      round2(b2b.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0)),
      round2(b2b.reduce((s, i) => s + i.cgstTotal, 0)),
      round2(b2b.reduce((s, i) => s + i.sgstTotal, 0)),
      round2(b2b.reduce((s, i) => s + i.igstTotal, 0)),
      round2(b2b.reduce((s, i) => s + i.grandTotal, 0)),
    ],
    [
      'B2CL Supplies (Unreg Inter-State > 2.5L)',
      b2cl.length,
      round2(b2cl.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0)),
      round2(b2cl.reduce((s, i) => s + i.cgstTotal, 0)),
      round2(b2cl.reduce((s, i) => s + i.sgstTotal, 0)),
      round2(b2cl.reduce((s, i) => s + i.igstTotal, 0)),
      round2(b2cl.reduce((s, i) => s + i.grandTotal, 0)),
    ],
    [
      'B2CS Supplies (Other Unregistered)',
      b2cs.length,
      round2(b2cs.reduce((s, i) => s + i.subtotal + (i.freightCharges || 0), 0)),
      round2(b2cs.reduce((s, i) => s + i.cgstTotal, 0)),
      round2(b2cs.reduce((s, i) => s + i.sgstTotal, 0)),
      round2(b2cs.reduce((s, i) => s + i.igstTotal, 0)),
      round2(b2cs.reduce((s, i) => s + i.grandTotal, 0)),
    ],
    ['TOTAL OUTWARD SUPPLIES', invoices.length, totalTaxable, totalCgst, totalSgst, totalIgst, totalGrand],
    [],
    ['TABLE 4 - B2B INVOICES (REGISTERED RECIPIENTS)'],
    [
      'GSTIN/UIN of Recipient',
      'Receiver Name',
      'Invoice Number',
      'Invoice Date',
      'Invoice Value',
      'Place of Supply',
      'Reverse Charge',
      'Supply Type',
      'Taxable Value',
      'Freight Charges',
      'CGST',
      'SGST',
      'IGST',
      'Cess',
    ],
    ...b2b.map((i) => [
      i.customerGstin,
      i.customerName,
      i.invoiceNumber,
      i.invoiceDate,
      i.grandTotal,
      `${i.placeOfSupplyCode}-${i.placeOfSupplyName}`,
      'N',
      i.taxMode === 'INTRA_STATE' ? 'Intra-State' : 'Inter-State',
      round2(i.subtotal + (i.freightCharges || 0)),
      round2(i.freightCharges || 0),
      i.cgstTotal,
      i.sgstTotal,
      i.igstTotal,
      0,
    ]),
    [],
    ['TABLE 5 & 7 - B2CL / B2CS INVOICES (UNREGISTERED RECIPIENTS)'],
    [
      'Bucket',
      'Customer Name',
      'Invoice Number',
      'Invoice Date',
      'Invoice Value',
      'Place of Supply',
      'Supply Type',
      'Taxable Value',
      'CGST',
      'SGST',
      'IGST',
    ],
    ...[...b2cl.map((i) => ({ bucket: 'B2CL', inv: i })), ...b2cs.map((i) => ({ bucket: 'B2CS', inv: i }))].map(
      ({ bucket, inv }) => [
        bucket,
        inv.customerName,
        inv.invoiceNumber,
        inv.invoiceDate,
        inv.grandTotal,
        `${inv.placeOfSupplyCode}-${inv.placeOfSupplyName}`,
        inv.taxMode === 'INTRA_STATE' ? 'Intra-State' : 'Inter-State',
        round2(inv.subtotal + (inv.freightCharges || 0)),
        inv.cgstTotal,
        inv.sgstTotal,
        inv.igstTotal,
      ],
    ),
    [],
    ['TABLE 12 - HSN-WISE SUMMARY OF OUTWARD SUPPLIES'],
    ['HSN/SAC', 'Description', 'UQC', 'Total Quantity', 'Total Value', 'Taxable Value', 'IGST', 'CGST', 'SGST', 'Cess'],
    ...hsnRows.map((h) => [
      h.hsn,
      h.description,
      h.unit,
      h.qty,
      h.totalValue,
      h.taxable,
      h.igst,
      h.cgst,
      h.sgst,
      0,
    ]),
    [],
    ['TABLE 13 - DOCUMENTS ISSUED SUMMARY'],
    ['Nature of Document', 'Sr. No. From', 'Sr. No. To', 'Total Number', 'Cancelled'],
    [
      'Invoices for outward supply',
      sortedInvNums[0] ?? '-',
      sortedInvNums[sortedInvNums.length - 1] ?? '-',
      invoices.length,
      0,
    ],
  ];

  const fileSuffix = fromDate && toDate ? `${fromDate}_to_${toDate}` : new Date().toISOString().slice(0, 10);
  const filename = `GSTR-1-Summary-${fileSuffix}.csv`;
  downloadExcelCsv(filename, rows);
  return filename;
}

export function exportGstr3bSummaryCsv(params: {
  invoices: Invoice[];
  purchases: PurchaseBill[];
  profile: BusinessProfile;
  fromDate: string;
  toDate: string;
}): string {
  const { invoices, purchases, profile, fromDate, toDate } = params;
  const periodLabel = formatPeriodLabel(fromDate, toDate);
  const summary = buildGstr3bSummary(invoices, purchases);
  const eligiblePurchases = purchases.filter((p) => p.status !== 'Draft');

  const rows: CsvCell[][] = [
    ['GSTR-3B SUMMARY REPORT (EXCEL-COMPATIBLE CSV)'],
    ['Legal Name', profile.legalName || 'N/A', 'GSTIN', profile.gstin || 'Not Configured'],
    ['Return Period', periodLabel, 'Generated On', new Date().toISOString().slice(0, 10)],
    [],
    ['TABLE 3.1 - DETAILS OF OUTWARD SUPPLIES AND INWARD SUPPLIES LIABLE TO REVERSE CHARGE'],
    ['Nature of Supplies', 'Total Taxable Value (INR)', 'Integrated Tax (IGST)', 'Central Tax (CGST)', 'State/UT Tax (SGST)', 'Cess'],
    [
      '(a) Outward taxable supplies (other than zero rated, nil rated and exempted)',
      summary.outwardTaxable,
      summary.outwardIgst,
      summary.outwardCgst,
      summary.outwardSgst,
      summary.outwardCess,
    ],
    ['(b) Outward taxable supplies (zero rated)', 0, 0, 0, 0, 0],
    ['(c) Other outward supplies (Nil rated, exempted)', 0, 0, 0, 0, 0],
    ['(d) Inward supplies (liable to reverse charge)', 0, 0, 0, 0, 0],
    ['(e) Non-GST outward supplies', 0, 0, 0, 0, 0],
    [],
    ['TABLE 3.2 - OF THE SUPPLIES SHOWN IN 3.1(a), INTER-STATE SUPPLIES MADE TO UNREGISTERED PERSONS'],
    ['Description', 'Total Taxable Value (INR)', 'Amount of Integrated Tax (IGST)'],
    ['Supplies made to Unregistered Persons', summary.interStateUnregTaxable, summary.interStateUnregIgst],
    [],
    ['TABLE 4 - ELIGIBLE INPUT TAX CREDIT (ITC) FROM PURCHASE BILLS'],
    ['Details', 'Taxable Purchase Value (INR)', 'Integrated Tax (IGST)', 'Central Tax (CGST)', 'State/UT Tax (SGST)', 'Cess'],
    [
      `(A)(5) All other ITC (${eligiblePurchases.length} received/paid purchase bills)`,
      summary.itcTaxable,
      summary.itcIgst,
      summary.itcCgst,
      summary.itcSgst,
      summary.itcCess,
    ],
    ['(B) ITC Reversed', 0, 0, 0, 0, 0],
    [
      '(C) Net ITC Available (A) - (B)',
      summary.itcTaxable,
      summary.itcIgst,
      summary.itcCgst,
      summary.itcSgst,
      summary.itcCess,
    ],
    [],
    ['TABLE 6.1 - NET TAX PAYABLE / EXCESS ITC SUMMARY'],
    ['Tax Head', 'Output Tax Liability (INR)', 'Eligible ITC (INR)', 'Net Tax Payable (INR)', 'Excess ITC Carried Forward (INR)'],
    ['Integrated Tax (IGST)', summary.outwardIgst, summary.itcIgst, summary.netPayableIgst, summary.excessItcIgst],
    ['Central Tax (CGST)', summary.outwardCgst, summary.itcCgst, summary.netPayableCgst, summary.excessItcCgst],
    ['State/UT Tax (SGST)', summary.outwardSgst, summary.itcSgst, summary.netPayableSgst, summary.excessItcSgst],
    [
      'TOTAL GST',
      round2(summary.outwardIgst + summary.outwardCgst + summary.outwardSgst),
      round2(summary.itcIgst + summary.itcCgst + summary.itcSgst),
      summary.netPayableTotal,
      summary.excessItcTotal,
    ],
    [],
    ['SUPPORTING PURCHASE BILLS (ITC REGISTER)'],
    ['Bill Number', 'Bill Date', 'Supplier Name', 'Supplier GSTIN', 'Status', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Bill Total'],
    ...eligiblePurchases.map((p) => [
      p.billNumber,
      p.billDate,
      p.supplierName,
      p.supplierGstin || 'URD',
      p.status,
      p.subtotal,
      p.cgstTotal,
      p.sgstTotal,
      p.igstTotal,
      p.grandTotal,
    ]),
  ];

  const fileSuffix = fromDate && toDate ? `${fromDate}_to_${toDate}` : new Date().toISOString().slice(0, 10);
  const filename = `GSTR-3B-Summary-${fileSuffix}.csv`;
  downloadExcelCsv(filename, rows);
  return filename;
}
