import {
  computeLineTax,
  getStateName,
  INDIAN_STATES,
  round2,
  type BusinessProfile,
  type Customer,
  type DispatchRecord,
  type InventoryItem,
  type Invoice,
  type InvoiceItem,
  type InvoiceStatus,
  type OrderStatus,
  type PaymentMode,
  type PaymentRecord,
  type PurchaseBill,
  type PurchaseItem,
  type PurchaseStatus,
  type SalesOrder,
  type SalesOrderItem,
  type StockMovement,
  type StockMovementType,
  type SyncEntityTable,
  type TaxMode,
} from '../types/ledger';

export type ImportEntityKey =
  | 'all'
  | 'customers'
  | 'items'
  | 'invoices'
  | 'sales_orders'
  | 'payments'
  | 'purchases'
  | 'dispatches'
  | 'stock_movements'
  | 'business_profiles';

export type ConcreteImportEntity = Exclude<ImportEntityKey, 'all'>;

export interface ImportEntityMeta {
  key: ConcreteImportEntity;
  label: string;
  sheetName: string;
  shortDesc: string;
  columns: Array<{ header: string; required?: boolean; example: string | number; width: number }>;
  sampleRows: Array<Array<string | number>>;
  sheetAliases: string[];
}

export const IMPORT_ENTITIES: ImportEntityMeta[] = [
  {
    key: 'customers',
    label: 'Customers',
    sheetName: 'Customers',
    shortDesc: 'Contacts, GSTIN, state code, phone, email, address & credit limit.',
    sheetAliases: ['customers', 'customer', 'parties', 'clients', 'buyers'],
    columns: [
      { header: 'Company Name', required: true, example: 'Apex Industrial Pvt Ltd', width: 26 },
      { header: 'Contact Name', example: 'Rohan Sharma', width: 20 },
      { header: 'GSTIN', example: '27AABCA1234F1Z5', width: 19 },
      { header: 'State Code', example: '27', width: 12 },
      { header: 'State Name', example: 'Maharashtra', width: 18 },
      { header: 'Phone', example: '9876543210', width: 15 },
      { header: 'Email', example: 'accounts@apex.in', width: 24 },
      { header: 'Billing Address', example: 'MIDC Phase 2, Pune', width: 28 },
      { header: 'Credit Limit', example: 250000, width: 14 },
    ],
    sampleRows: [
      ['Apex Industrial Pvt Ltd', 'Rohan Sharma', '27AABCA1234F1Z5', '27', 'Maharashtra', '9876543210', 'accounts@apex.in', 'MIDC Phase 2, Pune 411018', 250000],
      ['Kaveri Traders', 'Meena Nair', '29AABCK5678L1Z2', '29', 'Karnataka', '9988776655', 'billing@kaveritraders.in', 'Peenya Ind Area, Bengaluru 560058', 150000],
    ],
  },
  {
    key: 'items',
    label: 'Inventory Items',
    sheetName: 'Inventory',
    shortDesc: 'SKUs, HSN/SAC, purchase & selling price, GST slab, stock qty & reorder level.',
    sheetAliases: ['inventory', 'items', 'item', 'products', 'product', 'stock', 'sku', 'skus'],
    columns: [
      { header: 'SKU', required: true, example: 'STL-BRG-01', width: 15 },
      { header: 'Item Name', required: true, example: 'Industrial Ball Bearing 6205', width: 28 },
      { header: 'Category', example: 'Hardware', width: 16 },
      { header: 'HSN/SAC', example: '8482', width: 12 },
      { header: 'Unit', example: 'PCS', width: 10 },
      { header: 'Purchase Price', example: 180, width: 15 },
      { header: 'Selling Price', example: 260, width: 14 },
      { header: 'GST Rate', example: 18, width: 11 },
      { header: 'Stock Qty', example: 120, width: 12 },
      { header: 'Reorder Level', example: 25, width: 14 },
    ],
    sampleRows: [
      ['STL-BRG-01', 'Industrial Ball Bearing 6205', 'Hardware', '8482', 'PCS', 180, 260, 18, 120, 25],
      ['CAB-CU-15', 'Copper Cable 1.5mm (90m Coil)', 'Electrical', '8544', 'BOX', 950, 1250, 18, 40, 10],
    ],
  },
  {
    key: 'invoices',
    label: 'GST Invoices',
    sheetName: 'Invoices',
    shortDesc: 'Multi-row line items grouped by Invoice Number with automatic GST tax calculation.',
    sheetAliases: ['invoices', 'invoice', 'gst invoices', 'sales invoices', 'sales', 'bills'],
    columns: [
      { header: 'Invoice Number', required: true, example: 'INV-2026-0001', width: 17 },
      { header: 'Invoice Date', required: true, example: '2026-12-10', width: 14 },
      { header: 'Due Date', example: '2026-12-25', width: 14 },
      { header: 'Customer Name', required: true, example: 'Apex Industrial Pvt Ltd', width: 25 },
      { header: 'Customer GSTIN', example: '27AABCA1234F1Z5', width: 19 },
      { header: 'Place of Supply Code', example: '27', width: 16 },
      { header: 'Status', example: 'Sent', width: 11 },
      { header: 'Item Name', example: 'Industrial Ball Bearing 6205', width: 26 },
      { header: 'SKU', example: 'STL-BRG-01', width: 14 },
      { header: 'HSN/SAC', example: '8482', width: 11 },
      { header: 'Unit', example: 'PCS', width: 9 },
      { header: 'Qty', example: 10, width: 9 },
      { header: 'Rate', example: 260, width: 11 },
      { header: 'Discount %', example: 0, width: 12 },
      { header: 'GST Rate', example: 18, width: 10 },
      { header: 'Freight Charges', example: 0, width: 14 },
      { header: 'Amount Paid', example: 0, width: 13 },
      { header: 'PO Number', example: 'PO-445', width: 13 },
      { header: 'E-Way Bill Number', example: '', width: 17 },
      { header: 'Vehicle Number', example: 'MH12AB1234', width: 15 },
      { header: 'Notes', example: 'Repeat row with same Invoice # for more items', width: 26 },
    ],
    sampleRows: [
      ['INV-2026-0001', '2026-12-10', '2026-12-25', 'Apex Industrial Pvt Ltd', '27AABCA1234F1Z5', '27', 'Sent', 'Industrial Ball Bearing 6205', 'STL-BRG-01', '8482', 'PCS', 10, 260, 0, 18, 0, 0, 'PO-445', '', 'MH12AB1234', 'Line 1'],
      ['INV-2026-0001', '2026-12-10', '2026-12-25', 'Apex Industrial Pvt Ltd', '27AABCA1234F1Z5', '27', 'Sent', 'Copper Cable 1.5mm (90m Coil)', 'CAB-CU-15', '8544', 'BOX', 2, 1250, 5, 18, 0, 0, 'PO-445', '', 'MH12AB1234', 'Line 2'],
      ['INV-2026-0002', '2026-12-12', '2026-12-27', 'Kaveri Traders', '29AABCK5678L1Z2', '29', 'Paid', 'Copper Cable 1.5mm (90m Coil)', 'CAB-CU-15', '8544', 'BOX', 5, 1250, 0, 18, 250, 7670, '', '', '', 'Inter-state IGST'],
    ],
  },
  {
    key: 'sales_orders',
    label: 'Sales Orders',
    sheetName: 'Sales Orders',
    shortDesc: 'Grouped by Order Number with line items, PO reference, and status.',
    sheetAliases: ['sales orders', 'sales order', 'orders', 'order', 'so'],
    columns: [
      { header: 'Order Number', required: true, example: 'SO-2026-0001', width: 16 },
      { header: 'Order Date', required: true, example: '2026-12-08', width: 14 },
      { header: 'Expected Date', example: '2026-12-18', width: 14 },
      { header: 'Customer Name', required: true, example: 'Apex Industrial Pvt Ltd', width: 25 },
      { header: 'Customer GSTIN', example: '27AABCA1234F1Z5', width: 19 },
      { header: 'Place of Supply Code', example: '27', width: 16 },
      { header: 'Status', example: 'Confirmed', width: 12 },
      { header: 'Item Name', example: 'Industrial Ball Bearing 6205', width: 26 },
      { header: 'SKU', example: 'STL-BRG-01', width: 14 },
      { header: 'HSN/SAC', example: '8482', width: 11 },
      { header: 'Unit', example: 'PCS', width: 9 },
      { header: 'Qty', example: 20, width: 9 },
      { header: 'Rate', example: 260, width: 11 },
      { header: 'Discount %', example: 0, width: 12 },
      { header: 'GST Rate', example: 18, width: 10 },
      { header: 'PO Number', example: 'PO-445', width: 13 },
      { header: 'PO Date', example: '2026-12-07', width: 13 },
      { header: 'Notes', example: 'Urgent dispatch', width: 22 },
    ],
    sampleRows: [
      ['SO-2026-0001', '2026-12-08', '2026-12-18', 'Apex Industrial Pvt Ltd', '27AABCA1234F1Z5', '27', 'Confirmed', 'Industrial Ball Bearing 6205', 'STL-BRG-01', '8482', 'PCS', 20, 260, 0, 18, 'PO-445', '2026-12-07', 'Urgent dispatch'],
    ],
  },
  {
    key: 'payments',
    label: 'Customer Payments',
    sheetName: 'Payments',
    shortDesc: 'Receipts linked by Invoice Number; optionally updates invoice paid balance.',
    sheetAliases: ['payments', 'payment', 'receipts', 'collections', 'customer payments'],
    columns: [
      { header: 'Payment Date', required: true, example: '2026-12-15', width: 14 },
      { header: 'Invoice Number', required: true, example: 'INV-2026-0001', width: 17 },
      { header: 'Customer Name', required: true, example: 'Apex Industrial Pvt Ltd', width: 25 },
      { header: 'Amount', required: true, example: 2000, width: 13 },
      { header: 'Mode', example: 'UPI', width: 11 },
      { header: 'Reference Number', example: 'UTR435612987', width: 18 },
      { header: 'Notes', example: 'Part payment via UPI', width: 24 },
    ],
    sampleRows: [
      ['2026-12-15', 'INV-2026-0001', 'Apex Industrial Pvt Ltd', 2000, 'UPI', 'UTR435612987', 'Part payment'],
      ['2026-12-16', 'INV-2026-0002', 'Kaveri Traders', 7670, 'NEFT', 'NEFT99881122', 'Full settlement'],
    ],
  },
  {
    key: 'purchases',
    label: 'Purchase Bills',
    sheetName: 'Purchases',
    shortDesc: 'Supplier bills grouped by Bill Number for GST ITC and payables tracking.',
    sheetAliases: ['purchases', 'purchase', 'purchase bills', 'supplier bills', 'expenses', 'vendor bills'],
    columns: [
      { header: 'Bill Number', required: true, example: 'PB-2026-0001', width: 16 },
      { header: 'Bill Date', required: true, example: '2026-12-05', width: 14 },
      { header: 'Due Date', example: '2026-12-20', width: 14 },
      { header: 'Supplier Name', required: true, example: 'Bharat Bearings Co.', width: 24 },
      { header: 'Supplier GSTIN', example: '27AABCB9876C1Z3', width: 19 },
      { header: 'Supplier State Code', example: '27', width: 16 },
      { header: 'Status', example: 'Received', width: 11 },
      { header: 'Item Name', example: 'Industrial Ball Bearing 6205', width: 26 },
      { header: 'SKU', example: 'STL-BRG-01', width: 14 },
      { header: 'HSN/SAC', example: '8482', width: 11 },
      { header: 'Unit', example: 'PCS', width: 9 },
      { header: 'Qty', example: 100, width: 9 },
      { header: 'Rate', example: 180, width: 11 },
      { header: 'Discount %', example: 0, width: 12 },
      { header: 'GST Rate', example: 18, width: 10 },
      { header: 'Amount Paid', example: 0, width: 13 },
      { header: 'Notes', example: 'Stock replenishment', width: 22 },
    ],
    sampleRows: [
      ['PB-2026-0001', '2026-12-05', '2026-12-20', 'Bharat Bearings Co.', '27AABCB9876C1Z3', '27', 'Received', 'Industrial Ball Bearing 6205', 'STL-BRG-01', '8482', 'PCS', 100, 180, 0, 18, 0, 'Stock replenishment'],
    ],
  },
  {
    key: 'dispatches',
    label: 'Dispatch Records',
    sheetName: 'Dispatches',
    shortDesc: 'Challan & LR dispatch entries linked by customer, order #, and SKU.',
    sheetAliases: ['dispatches', 'dispatch', 'challans', 'deliveries', 'shipping', 'dispatch records'],
    columns: [
      { header: 'Dispatch Number', required: true, example: 'DC-2026-0001', width: 16 },
      { header: 'Dispatch Date', required: true, example: '2026-12-11', width: 14 },
      { header: 'Customer Name', required: true, example: 'Apex Industrial Pvt Ltd', width: 25 },
      { header: 'Order Number', example: 'SO-2026-0001', width: 16 },
      { header: 'SKU', example: 'STL-BRG-01', width: 14 },
      { header: 'Item Name', required: true, example: 'Industrial Ball Bearing 6205', width: 26 },
      { header: 'Unit', example: 'PCS', width: 9 },
      { header: 'Ordered Qty', example: 20, width: 12 },
      { header: 'Dispatched Qty', required: true, example: 15, width: 14 },
      { header: 'Transporter', example: 'VRL Logistics', width: 18 },
      { header: 'Vehicle Number', example: 'MH12AB1234', width: 15 },
      { header: 'LR Number', example: 'LR-88210', width: 14 },
      { header: 'Notes', example: 'Partial shipment', width: 22 },
    ],
    sampleRows: [
      ['DC-2026-0001', '2026-12-11', 'Apex Industrial Pvt Ltd', 'SO-2026-0001', 'STL-BRG-01', 'Industrial Ball Bearing 6205', 'PCS', 20, 15, 'VRL Logistics', 'MH12AB1234', 'LR-88210', 'Partial shipment'],
    ],
  },
  {
    key: 'stock_movements',
    label: 'Stock Movements',
    sheetName: 'Stock Movements',
    shortDesc: 'Opening stock, restock, and adjustment entries linked by SKU or item name.',
    sheetAliases: ['stock movements', 'stock movement', 'stock log', 'movements', 'inventory log'],
    columns: [
      { header: 'Date', required: true, example: '2026-12-01', width: 13 },
      { header: 'SKU', example: 'STL-BRG-01', width: 15 },
      { header: 'Item Name', required: true, example: 'Industrial Ball Bearing 6205', width: 26 },
      { header: 'Delta Qty', required: true, example: 50, width: 12 },
      { header: 'Movement Type', example: 'OPENING', width: 16 },
      { header: 'Reference ID', example: 'OP-2026', width: 15 },
      { header: 'Note', example: 'Opening balance', width: 24 },
    ],
    sampleRows: [
      ['2026-12-01', 'STL-BRG-01', 'Industrial Ball Bearing 6205', 50, 'OPENING', 'OP-2026', 'Opening balance'],
    ],
  },
  {
    key: 'business_profiles',
    label: 'Business Profile',
    sheetName: 'Business Profile',
    shortDesc: 'Legal name, GSTIN, state code, address, invoice prefixes & bank details.',
    sheetAliases: ['business profile', 'business profiles', 'profile', 'company', 'settings'],
    columns: [
      { header: 'Legal Name', required: true, example: 'Vyapar Traders LLP', width: 24 },
      { header: 'Trade Name', example: 'Vyapar Traders', width: 20 },
      { header: 'GSTIN', example: '27AABCV1234M1Z1', width: 19 },
      { header: 'State Code', example: '27', width: 12 },
      { header: 'Address', example: '12 Industrial Estate, Pune', width: 28 },
      { header: 'Phone', example: '9820012345', width: 15 },
      { header: 'Email', example: 'billing@vyapartraders.in', width: 24 },
      { header: 'Invoice Prefix', example: 'INV', width: 14 },
      { header: 'Order Prefix', example: 'SO', width: 13 },
      { header: 'Bank Account Holder', example: 'Vyapar Traders LLP', width: 22 },
      { header: 'Bank Name', example: 'HDFC Bank', width: 16 },
      { header: 'Bank Account Number', example: '50200012345678', width: 20 },
      { header: 'Bank IFSC', example: 'HDFC0001234', width: 15 },
      { header: 'Bank Branch', example: 'Pune Main', width: 16 },
      { header: 'UPI ID', example: 'vyapartraders@hdfcbank', width: 22 },
      { header: 'Terms Notes', example: 'Subject to Pune jurisdiction', width: 26 },
    ],
    sampleRows: [
      ['Vyapar Traders LLP', 'Vyapar Traders', '27AABCV1234M1Z1', '27', '12 Industrial Estate, Pune 411001', '9820012345', 'billing@vyapartraders.in', 'INV', 'SO', 'Vyapar Traders LLP', 'HDFC Bank', '50200012345678', 'HDFC0001234', 'Pune Main', 'vyapartraders@hdfcbank', 'Subject to Pune jurisdiction'],
    ],
  },
];

export const ENTITY_META_MAP: Record<ConcreteImportEntity, ImportEntityMeta> = Object.fromEntries(
  IMPORT_ENTITIES.map((e) => [e.key, e]),
) as Record<ConcreteImportEntity, ImportEntityMeta>;

export interface RawSheetData {
  name: string;
  headers: string[];
  rows: Array<Record<string, unknown>>;
}

export interface ParsedWorkbook {
  fileName: string;
  sheets: RawSheetData[];
}

export interface ExistingLedgerContext {
  profile: BusinessProfile;
  customers: Customer[];
  items: InventoryItem[];
  orders: SalesOrder[];
  invoices: Invoice[];
  purchases: PurchaseBill[];
}

export interface ExcelImportPreview {
  fileName: string;
  sheetsMatched: Array<{
    sheetName: string;
    entity: ConcreteImportEntity;
    sourceRowCount: number;
    parsedCount: number;
  }>;
  unmatchedSheets: string[];
  tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>>;
  counts: Partial<Record<SyncEntityTable, number>>;
  totalRecords: number;
  warnings: string[];
  errors: string[];
  samplePreview: Array<{
    entity: ConcreteImportEntity;
    label: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  }>;
}

const MAX_ROWS_PER_SHEET = 10000;
const DEPENDENCY_ORDER: ConcreteImportEntity[] = [
  'business_profiles',
  'customers',
  'items',
  'sales_orders',
  'invoices',
  'payments',
  'purchases',
  'dispatches',
  'stock_movements',
];

function uuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeKey(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function unwrapExcelCell(val: unknown): unknown {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('result' in obj && obj['result'] !== undefined) {
      return unwrapExcelCell(obj['result']);
    }
    if (Array.isArray(obj['richText'])) {
      return obj['richText']
        .map((part) => (part && typeof part === 'object' ? String((part as { text?: unknown }).text ?? '') : ''))
        .join('');
    }
    if ('text' in obj && obj['text'] !== undefined) {
      return unwrapExcelCell(obj['text']);
    }
    if ('hyperlink' in obj && obj['hyperlink'] !== undefined) {
      return String(obj['hyperlink']);
    }
    return '';
  }
  return val;
}

function asStr(val: unknown, fallback = ''): string {
  const u = unwrapExcelCell(val);
  if (u === null || u === undefined) return fallback;
  const s = String(u).trim();
  return s || fallback;
}

function asNum(val: unknown, fallback = 0): number {
  const u = unwrapExcelCell(val);
  if (typeof u === 'number') return Number.isFinite(u) ? u : fallback;
  if (typeof u === 'string') {
    const cleaned = u.replace(/[₹,\s%]/g, '');
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function excelSerialToIsoDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  // Excel epoch: 1899-12-30 UTC (accounts for Lotus 1-2-3 1900 leap-year bug)
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function asDateStr(val: unknown, fallback?: string): string {
  const defaultDate = fallback ?? new Date().toISOString().slice(0, 10);
  const u = unwrapExcelCell(val);
  if (u instanceof Date && !Number.isNaN(u.getTime())) {
    return u.toISOString().slice(0, 10);
  }
  if (typeof u === 'number') {
    return excelSerialToIsoDate(u) ?? defaultDate;
  }
  const s = String(u ?? '').trim();
  if (!s) return defaultDate;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // Support DD/MM/YYYY or DD-MM-YYYY (common in India)
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return defaultDate;
}

function resolveStateCode(
  rawCode: unknown,
  rawName: unknown,
  gstin: string,
  fallback: string,
): string {
  const codeStr = asStr(rawCode).replace(/\D/g, '');
  if (codeStr) {
    const padded = codeStr.padStart(2, '0').slice(0, 2);
    if (INDIAN_STATES.some((s) => s.code === padded)) return padded;
  }
  const nameRaw = asStr(rawName || rawCode).toLowerCase();
  if (nameRaw) {
    const matched = INDIAN_STATES.find(
      (s) => s.name.toLowerCase() === nameRaw || s.name.toLowerCase().includes(nameRaw),
    );
    if (matched) return matched.code;
  }
  const g = gstin.trim().toUpperCase();
  if (/^\d{2}[A-Z0-9]{13}$/.test(g) || /^\d{2}[A-Z]{5}/.test(g)) {
    const prefix = g.slice(0, 2);
    if (INDIAN_STATES.some((s) => s.code === prefix)) return prefix;
  }
  return fallback;
}

function getByAliases(row: Record<string, unknown>, aliases: string[]): unknown {
  const normalizedRow = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    normalizedRow.set(normalizeKey(k), v);
  }
  for (const alias of aliases) {
    const key = normalizeKey(alias);
    if (normalizedRow.has(key)) {
      const val = normalizedRow.get(key);
      if (val !== undefined && val !== null && String(unwrapExcelCell(val)).trim() !== '') {
        return val;
      }
    }
  }
  return undefined;
}

function normalizeInvoiceStatus(raw: unknown, grandTotal: number, amountPaid: number): InvoiceStatus {
  const s = asStr(raw).toLowerCase();
  if (s === 'draft') return 'Draft';
  if (s === 'paid') return 'Paid';
  if (s === 'partial' || s === 'partially paid' || s === 'part paid') return 'Partial';
  if (s === 'overdue') return 'Overdue';
  if (s === 'sent' || s === 'unpaid' || s === 'issued' || s === 'pending') return 'Sent';
  if (amountPaid >= grandTotal && grandTotal > 0) return 'Paid';
  if (amountPaid > 0 && amountPaid < grandTotal) return 'Partial';
  return 'Sent';
}

function normalizeOrderStatus(raw: unknown): OrderStatus {
  const s = asStr(raw).toLowerCase();
  if (s === 'confirmed') return 'Confirmed';
  if (s === 'packed') return 'Packed';
  if (s === 'dispatched' || s === 'shipped') return 'Dispatched';
  if (s === 'invoiced' || s === 'billed') return 'Invoiced';
  if (s === 'cancelled' || s === 'canceled') return 'Cancelled';
  return 'Draft';
}

function normalizePurchaseStatus(raw: unknown, grandTotal: number, amountPaid: number): PurchaseStatus {
  const s = asStr(raw).toLowerCase();
  if (s === 'draft') return 'Draft';
  if (s === 'paid') return 'Paid';
  if (s === 'partial' || s === 'partially paid') return 'Partial';
  if (s === 'received' || s === 'unpaid' || s === 'pending') return 'Received';
  if (amountPaid >= grandTotal && grandTotal > 0) return 'Paid';
  if (amountPaid > 0 && amountPaid < grandTotal) return 'Partial';
  return 'Received';
}

function normalizePaymentMode(raw: unknown): PaymentMode {
  const s = asStr(raw).toUpperCase();
  if (s.includes('NEFT')) return 'NEFT';
  if (s.includes('RTGS')) return 'RTGS';
  if (s.includes('CARD') || s.includes('DEBIT') || s.includes('CREDIT')) return 'Card';
  if (s.includes('CASH')) return 'Cash';
  if (s.includes('CHEQUE') || s.includes('CHECK') || s.includes('CHQ')) return 'Cheque';
  return 'UPI';
}

function normalizeMovementType(raw: unknown, deltaQty: number): StockMovementType {
  const s = asStr(raw).toUpperCase();
  if (s.includes('OPEN')) return 'OPENING';
  if (s.includes('SALE') || s.includes('OUT')) return 'SALE';
  if (s.includes('REVERS')) return 'ORDER_REVERSAL';
  if (s.includes('RESTOCK') || s.includes('PURCHASE') || s.includes('IN')) return 'RESTOCK';
  if (s.includes('ADJUST')) return 'ADJUSTMENT';
  return deltaQty >= 0 ? 'RESTOCK' : 'ADJUSTMENT';
}

export function detectEntityFromSheetName(sheetName: string): ConcreteImportEntity | null {
  const clean = sheetName.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!clean) return null;

  // 1. Exact alias or sheetName match first
  for (const meta of IMPORT_ENTITIES) {
    if (
      clean === meta.sheetName.toLowerCase() ||
      clean === meta.label.toLowerCase() ||
      meta.sheetAliases.some((a) => clean === a)
    ) {
      return meta.key;
    }
  }

  // 2. Longest substring match so "customer payments" -> payments and "purchase bills" -> purchases
  let bestMatch: { key: ConcreteImportEntity; len: number } | null = null;
  for (const meta of IMPORT_ENTITIES) {
    for (const alias of meta.sheetAliases) {
      if (clean.includes(alias)) {
        if (!bestMatch || alias.length > bestMatch.len) {
          bestMatch = { key: meta.key, len: alias.length };
        }
      }
    }
  }
  return bestMatch?.key ?? null;
}

/** RFC-4180 compliant CSV parser supporting BOM, quoted commas/newlines, and CRLF. */
export function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function matrixToSheetData(name: string, matrix: unknown[][]): RawSheetData {
  if (matrix.length === 0) return { name, headers: [], rows: [] };
  const rawHeaders = matrix[0].map((cell, idx) => {
    const text = asStr(cell);
    return text || `Column ${idx + 1}`;
  });
  const rows: Array<Record<string, unknown>> = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line || line.every((c) => asStr(c) === '')) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < rawHeaders.length; c++) {
      obj[rawHeaders[c]] = unwrapExcelCell(line[c]);
    }
    rows.push(obj);
  }
  return { name, headers: rawHeaders, rows };
}

/** Parse an uploaded .xlsx or .csv file into normalized sheet objects (browser). */
export async function parseExcelOrCsvFile(file: File): Promise<ParsedWorkbook> {
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('File is too large (max 12 MB). Split it into smaller sheets or CSV files.');
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    const matrix = parseCsvMatrix(text);
    const sheetName = file.name.replace(/\.csv$/i, '');
    return {
      fileName: file.name,
      sheets: [matrixToSheetData(sheetName, matrix)],
    };
  }

  if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
    throw new Error('Legacy .xls format is not supported. Please save the file as .xlsx or .csv in Excel.');
  }

  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const buffer = await file.arrayBuffer();
  await workbook.xlsx.load(buffer);

  const sheets: RawSheetData[] = [];
  workbook.eachSheet((ws) => {
    const matrix: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = Array.isArray(row.values) ? row.values.slice(1) : [];
      matrix.push(vals);
    });
    const parsed = matrixToSheetData(ws.name, matrix);
    if (parsed.headers.length > 0 && parsed.rows.length > 0) {
      sheets.push(parsed);
    }
  });

  if (sheets.length === 0) {
    throw new Error('No data rows found in the uploaded spreadsheet.');
  }

  return { fileName: file.name, sheets };
}

/** Convert parsed sheets into validated VyaparLedger table payloads ready for applyBackupTablesLocal. */
export function buildExcelImportPreview(
  workbook: ParsedWorkbook,
  targetEntity: ImportEntityKey,
  existing: ExistingLedgerContext,
  opts?: { autoCreateCustomers?: boolean; updateInvoicePaid?: boolean },
): ExcelImportPreview {
  const autoCreateCustomers = opts?.autoCreateCustomers !== false;
  const updateInvoicePaid = opts?.updateInvoicePaid !== false;
  const ts = new Date().toISOString();
  const warnings: string[] = [];
  const errors: string[] = [];
  const unmatchedSheets: string[] = [];
  const sheetsMatched: ExcelImportPreview['sheetsMatched'] = [];
  const samplePreview: ExcelImportPreview['samplePreview'] = [];

  // Map sheets to entity keys
  const sheetByEntity = new Map<ConcreteImportEntity, RawSheetData[]>();
  if (targetEntity === 'all') {
    for (const s of workbook.sheets) {
      const detected = detectEntityFromSheetName(s.name);
      if (!detected) {
        unmatchedSheets.push(s.name);
        continue;
      }
      const list = sheetByEntity.get(detected) ?? [];
      list.push(s);
      sheetByEntity.set(detected, list);
    }
    if (sheetByEntity.size === 0) {
      errors.push(
        `No sheet names matched VyaparLedger tables. Name your sheets like "Customers", "Inventory", "Invoices", "Sales Orders", "Payments", "Purchases", "Dispatches", or select a specific data type above.`,
      );
    }
  } else {
    const firstSheet = workbook.sheets[0];
    if (firstSheet) {
      sheetByEntity.set(targetEntity, [firstSheet]);
    }
  }

  // Mutable working lookup maps (seeded with existing data, extended as we parse)
  let profile: BusinessProfile = { ...existing.profile };
  const profileOut: BusinessProfile[] = [];

  const customerById = new Map<string, Customer>(existing.customers.map((c) => [c.id, c]));
  const customerByKey = new Map<string, Customer>();
  const registerCustomer = (c: Customer) => {
    customerById.set(c.id, c);
    if (c.gstin.trim()) customerByKey.set(`gstin:${c.gstin.trim().toUpperCase()}`, c);
    if (c.companyName.trim()) customerByKey.set(`name:${c.companyName.trim().toLowerCase()}`, c);
    if (c.name.trim()) customerByKey.set(`name:${c.name.trim().toLowerCase()}`, c);
  };
  existing.customers.forEach(registerCustomer);
  const customersOut: Customer[] = [];
  const newCustomerIds = new Set<string>();

  const findOrCreateCustomer = (
    rawName: string,
    rawGstin: string,
    stateCode: string,
    allowCreate: boolean,
  ): Customer => {
    const gstin = rawGstin.trim().toUpperCase();
    const name = rawName.trim() || 'Walk-in Customer';
    const byGstin = gstin ? customerByKey.get(`gstin:${gstin}`) : undefined;
    if (byGstin) return byGstin;
    const byName = customerByKey.get(`name:${name.toLowerCase()}`);
    if (byName) return byName;

    const cust: Customer = {
      id: uuid(),
      name,
      companyName: name,
      gstin,
      stateCode,
      stateName: getStateName(stateCode),
      email: '',
      phone: '',
      billingAddress: '',
      creditLimit: 0,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
    };
    if (allowCreate) {
      registerCustomer(cust);
      customersOut.push(cust);
      newCustomerIds.add(cust.id);
    }
    return cust;
  };

  const itemById = new Map<string, InventoryItem>(existing.items.map((i) => [i.id, i]));
  const itemBySku = new Map<string, InventoryItem>();
  const itemByName = new Map<string, InventoryItem>();
  const registerItem = (it: InventoryItem) => {
    itemById.set(it.id, it);
    if (it.sku.trim()) itemBySku.set(it.sku.trim().toLowerCase(), it);
    if (it.name.trim()) itemByName.set(it.name.trim().toLowerCase(), it);
  };
  existing.items.forEach(registerItem);
  const itemsOut: InventoryItem[] = [];

  const ordersOut: SalesOrder[] = [];
  const orderItemsOut: SalesOrderItem[] = [];
  const orderByNumber = new Map<string, SalesOrder>(
    existing.orders.map((o) => [o.orderNumber.trim().toLowerCase(), o]),
  );

  const invoicesOut: Invoice[] = [];
  const invoiceItemsOut: InvoiceItem[] = [];
  const invoiceByNumber = new Map<string, Invoice>(
    existing.invoices.map((i) => [i.invoiceNumber.trim().toLowerCase(), { ...i }]),
  );
  const touchedInvoices = new Map<string, Invoice>();

  const paymentsOut: PaymentRecord[] = [];
  const purchasesOut: PurchaseBill[] = [];
  const purchaseItemsOut: PurchaseItem[] = [];
  const purchaseByNumber = new Map<string, PurchaseBill>(
    existing.purchases.map((p) => [p.billNumber.trim().toLowerCase(), p]),
  );
  const dispatchesOut: DispatchRecord[] = [];
  const movementsOut: StockMovement[] = [];

  const pushSample = (
    entity: ConcreteImportEntity,
    headers: string[],
    rows: Array<Array<string | number>>,
  ) => {
    if (rows.length === 0) return;
    samplePreview.push({
      entity,
      label: ENTITY_META_MAP[entity].label,
      headers,
      rows: rows.slice(0, 5),
    });
  };

  for (const entity of DEPENDENCY_ORDER) {
    const sheets = sheetByEntity.get(entity);
    if (!sheets || sheets.length === 0) continue;
    const rows = sheets.flatMap((s) => s.rows);
    const sheetName = sheets.map((s) => s.name).join(', ');

    if (rows.length > MAX_ROWS_PER_SHEET) {
      errors.push(`Sheet "${sheetName}" exceeds ${MAX_ROWS_PER_SHEET.toLocaleString('en-IN')} rows.`);
      continue;
    }

    if (entity === 'business_profiles') {
      const row = rows[0];
      const legalName = asStr(getByAliases(row, ['Legal Name', 'Company Name', 'Business Name', 'Name']));
      if (!legalName) {
        warnings.push(`Skipped Business Profile sheet "${sheetName}": missing Legal Name.`);
        continue;
      }
      const gstin = asStr(getByAliases(row, ['GSTIN', 'GST Number', 'GST'])).toUpperCase();
      const stateCode = resolveStateCode(
        getByAliases(row, ['State Code', 'State']),
        getByAliases(row, ['State Name', 'State']),
        gstin,
        profile.stateCode || '27',
      );
      profile = {
        ...profile,
        id: asStr(getByAliases(row, ['ID']), profile.id || uuid()),
        legalName,
        tradeName: asStr(getByAliases(row, ['Trade Name', 'Brand Name']), legalName),
        gstin,
        stateCode,
        stateName: getStateName(stateCode),
        address: asStr(getByAliases(row, ['Address', 'Registered Address']), profile.address),
        phone: asStr(getByAliases(row, ['Phone', 'Mobile', 'Contact']), profile.phone),
        email: asStr(getByAliases(row, ['Email', 'Email ID']), profile.email),
        invoicePrefix: asStr(getByAliases(row, ['Invoice Prefix']), profile.invoicePrefix || 'INV'),
        orderPrefix: asStr(getByAliases(row, ['Order Prefix']), profile.orderPrefix || 'SO'),
        termsNotes: asStr(getByAliases(row, ['Terms Notes', 'Terms', 'Notes']), profile.termsNotes),
        bankAccountHolder: asStr(getByAliases(row, ['Bank Account Holder', 'Account Holder']), profile.bankAccountHolder),
        bankName: asStr(getByAliases(row, ['Bank Name', 'Bank']), profile.bankName),
        bankAccountNumber: asStr(getByAliases(row, ['Bank Account Number', 'Account Number', 'A/C No']), profile.bankAccountNumber),
        bankIfsc: asStr(getByAliases(row, ['Bank IFSC', 'IFSC', 'IFSC Code']), profile.bankIfsc).toUpperCase(),
        bankBranch: asStr(getByAliases(row, ['Bank Branch', 'Branch']), profile.bankBranch),
        upiId: asStr(getByAliases(row, ['UPI ID', 'UPI']), profile.upiId),
        updatedAt: ts,
        deletedAt: null,
        version: (profile.version || 0) + 1,
      };
      profileOut.push(profile);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: 1 });
      pushSample(entity, ['Legal Name', 'GSTIN', 'State', 'Bank', 'UPI'], [
        [profile.legalName, profile.gstin || '—', `${profile.stateCode} ${profile.stateName}`, profile.bankName || '—', profile.upiId || '—'],
      ]);
      continue;
    }

    if (entity === 'customers') {
      let skipped = 0;
      const sample: Array<Array<string | number>> = [];
      for (const row of rows) {
        const companyName = asStr(getByAliases(row, ['Company Name', 'Party Name', 'Business Name', 'Customer Name', 'Customer', 'Company']));
        const contactName = asStr(getByAliases(row, ['Contact Name', 'Name', 'Person Name', 'Contact']));
        const finalName = contactName || companyName;
        const finalCompany = companyName || contactName;
        if (!finalName && !finalCompany) {
          skipped++;
          continue;
        }
        const gstin = asStr(getByAliases(row, ['GSTIN', 'GST Number', 'GST', 'Tax ID'])).toUpperCase();
        const stateCode = resolveStateCode(
          getByAliases(row, ['State Code', 'Place of Supply Code', 'POS Code', 'State']),
          getByAliases(row, ['State Name', 'Place of Supply', 'POS', 'State']),
          gstin,
          profile.stateCode || '27',
        );
        const rawId = asStr(getByAliases(row, ['ID', 'Customer ID']));
        const matchedExisting =
          (rawId ? customerById.get(rawId) : undefined) ??
          (gstin ? customerByKey.get(`gstin:${gstin}`) : undefined) ??
          customerByKey.get(`name:${finalCompany.toLowerCase()}`);

        const cust: Customer = {
          id: matchedExisting?.id ?? (rawId || uuid()),
          name: finalName,
          companyName: finalCompany,
          gstin: gstin || matchedExisting?.gstin || '',
          stateCode,
          stateName: getStateName(stateCode),
          email: asStr(getByAliases(row, ['Email', 'Email ID', 'Mail']), matchedExisting?.email ?? ''),
          phone: asStr(getByAliases(row, ['Phone', 'Mobile', 'Contact No', 'Telephone', 'WhatsApp']), matchedExisting?.phone ?? ''),
          billingAddress: asStr(getByAliases(row, ['Billing Address', 'Address', 'Street Address', 'City']), matchedExisting?.billingAddress ?? ''),
          creditLimit: Math.max(0, asNum(getByAliases(row, ['Credit Limit', 'Credit']), matchedExisting?.creditLimit ?? 0)),
          updatedAt: ts,
          deletedAt: null,
          version: (matchedExisting?.version ?? 0) + 1,
        };
        registerCustomer(cust);
        customersOut.push(cust);
        sample.push([cust.companyName, cust.gstin || '—', `${cust.stateCode} ${cust.stateName}`, cust.phone || '—', cust.creditLimit]);
      }
      if (skipped > 0) warnings.push(`Skipped ${skipped} blank customer row(s) missing a name.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: customersOut.length });
      pushSample(entity, ['Company', 'GSTIN', 'State', 'Phone', 'Credit Limit'], sample);
      continue;
    }

    if (entity === 'items') {
      let skipped = 0;
      const sample: Array<Array<string | number>> = [];
      for (const row of rows) {
        const sku = asStr(getByAliases(row, ['SKU', 'Item Code', 'Product Code', 'Code', 'Part No']));
        const name = asStr(getByAliases(row, ['Item Name', 'Product Name', 'Name', 'Product', 'Description', 'Item']));
        if (!sku && !name) {
          skipped++;
          continue;
        }
        const finalName = name || sku;
        const finalSku = sku || `SKU-${String(itemsOut.length + existing.items.length + 1).padStart(3, '0')}`;
        const rawId = asStr(getByAliases(row, ['ID', 'Item ID']));
        const matchedExisting =
          (rawId ? itemById.get(rawId) : undefined) ??
          itemBySku.get(finalSku.toLowerCase()) ??
          itemByName.get(finalName.toLowerCase());

        const item: InventoryItem = {
          id: matchedExisting?.id ?? (rawId || uuid()),
          sku: finalSku,
          name: finalName,
          category: asStr(getByAliases(row, ['Category', 'Group', 'Type']), matchedExisting?.category ?? 'General'),
          hsnSac: asStr(getByAliases(row, ['HSN/SAC', 'HSN', 'SAC', 'HSN Code', 'SAC Code']), matchedExisting?.hsnSac ?? ''),
          unit: asStr(getByAliases(row, ['Unit', 'UOM', 'Units']), matchedExisting?.unit ?? 'PCS').toUpperCase(),
          purchasePrice: Math.max(0, asNum(getByAliases(row, ['Purchase Price', 'Cost Price', 'Cost', 'Buy Price', 'Purchase Rate']), matchedExisting?.purchasePrice ?? 0)),
          sellingPrice: Math.max(0, asNum(getByAliases(row, ['Selling Price', 'Sale Price', 'MRP', 'Rate', 'Unit Price', 'Price']), matchedExisting?.sellingPrice ?? 0)),
          gstRate: Math.max(0, asNum(getByAliases(row, ['GST Rate', 'GST %', 'Tax Rate', 'GST', 'Tax %']), matchedExisting?.gstRate ?? 18)),
          stockQty: asNum(getByAliases(row, ['Stock Qty', 'Stock', 'Qty', 'Quantity', 'Opening Stock', 'Current Stock', 'Available Qty']), matchedExisting?.stockQty ?? 0),
          reorderLevel: Math.max(0, asNum(getByAliases(row, ['Reorder Level', 'Min Stock', 'Low Stock Limit', 'Reorder Qty']), matchedExisting?.reorderLevel ?? 10)),
          updatedAt: ts,
          deletedAt: null,
          version: (matchedExisting?.version ?? 0) + 1,
        };
        registerItem(item);
        itemsOut.push(item);
        sample.push([item.sku, item.name, item.hsnSac || '—', item.sellingPrice, `${item.gstRate}%`, item.stockQty]);
      }
      if (skipped > 0) warnings.push(`Skipped ${skipped} blank inventory row(s) missing SKU and name.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: itemsOut.length });
      pushSample(entity, ['SKU', 'Item Name', 'HSN', 'Price', 'GST', 'Stock'], sample);
      continue;
    }

    if (entity === 'invoices') {
      const grouped = new Map<string, Array<Record<string, unknown>>>();
      let skipped = 0;
      for (const row of rows) {
        const invNo = asStr(getByAliases(row, ['Invoice Number', 'Invoice No', 'Inv No', 'Invoice #', 'Bill No', 'Voucher No']));
        if (!invNo) {
          skipped++;
          continue;
        }
        const list = grouped.get(invNo) ?? [];
        list.push(row);
        grouped.set(invNo, list);
      }

      const sample: Array<Array<string | number>> = [];
      for (const [invoiceNumber, groupRows] of grouped.entries()) {
        const head = groupRows[0];
        const invDate = asDateStr(getByAliases(head, ['Invoice Date', 'Date', 'Bill Date', 'Inv Date']));
        const defaultDue = new Date(Date.parse(invDate) + 15 * 86400000 || Date.now()).toISOString().slice(0, 10);
        const dueDate = asDateStr(getByAliases(head, ['Due Date', 'Payment Due Date']), defaultDue);
        const rawCustName = asStr(getByAliases(head, ['Customer Name', 'Party Name', 'Buyer Name', 'Customer', 'Party', 'Company Name']), 'Walk-in Customer');
        const rawCustGstin = asStr(getByAliases(head, ['Customer GSTIN', 'Party GSTIN', 'GSTIN', 'GST Number'])).toUpperCase();
        const posCode = resolveStateCode(
          getByAliases(head, ['Place of Supply Code', 'POS Code', 'State Code']),
          getByAliases(head, ['Place of Supply', 'Place of Supply Name', 'POS', 'State Name', 'State']),
          rawCustGstin,
          profile.stateCode || '27',
        );
        const customer = findOrCreateCustomer(rawCustName, rawCustGstin, posCode, autoCreateCustomers);
        const finalPosCode = posCode || customer.stateCode || profile.stateCode || '27';
        const taxMode: TaxMode = finalPosCode === (profile.stateCode || '27') ? 'INTRA_STATE' : 'INTER_STATE';
        const existingInv = invoiceByNumber.get(invoiceNumber.toLowerCase());
        const invoiceId = existingInv?.id ?? uuid();

        const lines: InvoiceItem[] = groupRows.map((r) => {
          const sku = asStr(getByAliases(r, ['SKU', 'Item Code', 'Product Code']));
          const rawItemName = asStr(getByAliases(r, ['Item Name', 'Product Name', 'Description', 'Product', 'Item', 'Particulars']));
          const matchedItem =
            (sku ? itemBySku.get(sku.toLowerCase()) : undefined) ??
            (rawItemName ? itemByName.get(rawItemName.toLowerCase()) : undefined);
          const qty = Math.max(0, asNum(getByAliases(r, ['Qty', 'Quantity', 'Units Sold']), 1)) || 1;
          const explicitTaxable = getByAliases(r, ['Taxable Value', 'Taxable Amount', 'Subtotal', 'Sub Total']);
          const rawRate = getByAliases(r, ['Rate', 'Unit Price', 'Price', 'Selling Price']);
          const rate =
            rawRate !== undefined
              ? Math.max(0, asNum(rawRate, 0))
              : explicitTaxable !== undefined
                ? round2(Math.max(0, asNum(explicitTaxable, 0)) / qty)
                : matchedItem?.sellingPrice ?? 0;
          const discountPct = Math.min(100, Math.max(0, asNum(getByAliases(r, ['Discount %', 'Discount', 'Disc %']), 0)));
          const gstRate = Math.max(0, asNum(getByAliases(r, ['GST Rate', 'GST %', 'Tax Rate', 'GST', 'Tax %']), matchedItem?.gstRate ?? 18));
          const calc = computeLineTax(qty, rate, discountPct, gstRate, taxMode);
          return {
            id: uuid(),
            invoiceId,
            itemId: matchedItem?.id ?? sku ?? uuid(),
            itemName: rawItemName || matchedItem?.name || 'Imported Line Item',
            sku: sku || matchedItem?.sku || '',
            hsnSac: asStr(getByAliases(r, ['HSN/SAC', 'HSN', 'SAC', 'HSN Code']), matchedItem?.hsnSac ?? ''),
            unit: asStr(getByAliases(r, ['Unit', 'UOM']), matchedItem?.unit ?? 'PCS').toUpperCase(),
            qty,
            rate,
            discountPct,
            gstRate,
            ...calc,
            updatedAt: ts,
            deletedAt: null,
            version: 1,
          };
        });

        const subtotal = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
        const freightCharges = Math.max(0, asNum(getByAliases(head, ['Freight Charges', 'Freight', 'Shipping Charges', 'Shipping']), 0));
        const freightGstRate = Math.max(0, asNum(getByAliases(head, ['Freight GST Rate', 'Freight GST %']), 18));
        const freightTax = round2((freightCharges * freightGstRate) / 100);
        const fCgst = taxMode === 'INTRA_STATE' ? round2(freightTax / 2) : 0;
        const fSgst = taxMode === 'INTRA_STATE' ? round2(freightTax - fCgst) : 0;
        const fIgst = taxMode === 'INTER_STATE' ? freightTax : 0;

        const cgstTotal = round2(lines.reduce((s, l) => s + l.cgstAmount, 0) + fCgst);
        const sgstTotal = round2(lines.reduce((s, l) => s + l.sgstAmount, 0) + fSgst);
        const igstTotal = round2(lines.reduce((s, l) => s + l.igstAmount, 0) + fIgst);
        const rawGrand = subtotal + freightCharges + cgstTotal + sgstTotal + igstTotal;
        const grandTotal = Math.round(rawGrand);
        const roundOff = round2(grandTotal - rawGrand);
        const amountPaid = round2(
          Math.min(grandTotal, Math.max(0, asNum(getByAliases(head, ['Amount Paid', 'Paid Amount', 'Received', 'Paid']), existingInv?.amountPaid ?? 0))),
        );
        const status = normalizeInvoiceStatus(getByAliases(head, ['Status', 'Payment Status']), grandTotal, amountPaid);

        const inv: Invoice = {
          id: invoiceId,
          invoiceNumber,
          customerId: customer.id,
          customerName: customer.companyName || customer.name,
          customerGstin: rawCustGstin || customer.gstin,
          placeOfSupplyCode: finalPosCode,
          placeOfSupplyName: getStateName(finalPosCode),
          taxMode,
          invoiceDate: invDate,
          dueDate,
          status,
          subtotal,
          freightCharges,
          freightGstRate,
          cgstTotal,
          sgstTotal,
          igstTotal,
          roundOff,
          grandTotal,
          amountPaid,
          notes: asStr(getByAliases(head, ['Notes', 'Remarks'])),
          poNumber: asStr(getByAliases(head, ['PO Number', 'PO No', 'PO #'])),
          poDate: asStr(getByAliases(head, ['PO Date'])) ? asDateStr(getByAliases(head, ['PO Date'])) : '',
          ewayBillNumber: asStr(getByAliases(head, ['E-Way Bill Number', 'EWay Bill', 'EWB No', 'EWB'])).toUpperCase(),
          vehicleNumber: asStr(getByAliases(head, ['Vehicle Number', 'Vehicle No', 'Vehicle'])).toUpperCase(),
          sourceOrderId: existingInv?.sourceOrderId ?? null,
          updatedAt: ts,
          deletedAt: null,
          version: (existingInv?.version ?? 0) + 1,
        };
        invoicesOut.push(inv);
        invoiceItemsOut.push(...lines);
        invoiceByNumber.set(invoiceNumber.toLowerCase(), inv);
        sample.push([inv.invoiceNumber, inv.invoiceDate, inv.customerName, lines.length, inv.grandTotal, inv.status]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} invoice row(s) missing Invoice Number.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: invoicesOut.length });
      pushSample(entity, ['Invoice #', 'Date', 'Customer', 'Lines', 'Grand Total', 'Status'], sample);
      continue;
    }

    if (entity === 'sales_orders') {
      const grouped = new Map<string, Array<Record<string, unknown>>>();
      let skipped = 0;
      for (const row of rows) {
        const orderNo = asStr(getByAliases(row, ['Order Number', 'Order No', 'SO Number', 'SO No', 'Order #']));
        if (!orderNo) {
          skipped++;
          continue;
        }
        const list = grouped.get(orderNo) ?? [];
        list.push(row);
        grouped.set(orderNo, list);
      }

      const sample: Array<Array<string | number>> = [];
      for (const [orderNumber, groupRows] of grouped.entries()) {
        const head = groupRows[0];
        const orderDate = asDateStr(getByAliases(head, ['Order Date', 'Date', 'SO Date']));
        const expectedRaw = getByAliases(head, ['Expected Date', 'Delivery Date', 'Due Date']);
        const expectedDate = expectedRaw ? asDateStr(expectedRaw) : '';
        const rawCustName = asStr(getByAliases(head, ['Customer Name', 'Party Name', 'Customer', 'Company Name']), 'Walk-in Customer');
        const rawCustGstin = asStr(getByAliases(head, ['Customer GSTIN', 'Party GSTIN', 'GSTIN'])).toUpperCase();
        const posCode = resolveStateCode(
          getByAliases(head, ['Place of Supply Code', 'POS Code', 'State Code']),
          getByAliases(head, ['Place of Supply', 'POS', 'State Name', 'State']),
          rawCustGstin,
          profile.stateCode || '27',
        );
        const customer = findOrCreateCustomer(rawCustName, rawCustGstin, posCode, autoCreateCustomers);
        const finalPosCode = posCode || customer.stateCode || profile.stateCode || '27';
        const taxMode: TaxMode = finalPosCode === (profile.stateCode || '27') ? 'INTRA_STATE' : 'INTER_STATE';
        const existingOrd = orderByNumber.get(orderNumber.toLowerCase());
        const orderId = existingOrd?.id ?? uuid();

        const lines: SalesOrderItem[] = groupRows.map((r) => {
          const sku = asStr(getByAliases(r, ['SKU', 'Item Code', 'Product Code']));
          const rawItemName = asStr(getByAliases(r, ['Item Name', 'Product Name', 'Description', 'Product', 'Item']));
          const matchedItem =
            (sku ? itemBySku.get(sku.toLowerCase()) : undefined) ??
            (rawItemName ? itemByName.get(rawItemName.toLowerCase()) : undefined);
          const qty = Math.max(0, asNum(getByAliases(r, ['Qty', 'Quantity']), 1)) || 1;
          const rate = Math.max(0, asNum(getByAliases(r, ['Rate', 'Unit Price', 'Price', 'Selling Price']), matchedItem?.sellingPrice ?? 0));
          const discountPct = Math.min(100, Math.max(0, asNum(getByAliases(r, ['Discount %', 'Discount', 'Disc %']), 0)));
          const gstRate = Math.max(0, asNum(getByAliases(r, ['GST Rate', 'GST %', 'Tax Rate', 'GST']), matchedItem?.gstRate ?? 18));
          const calc = computeLineTax(qty, rate, discountPct, gstRate, taxMode);
          return {
            id: uuid(),
            orderId,
            itemId: matchedItem?.id ?? sku ?? uuid(),
            itemName: rawItemName || matchedItem?.name || 'Imported Order Item',
            sku: sku || matchedItem?.sku || '',
            hsnSac: asStr(getByAliases(r, ['HSN/SAC', 'HSN', 'SAC']), matchedItem?.hsnSac ?? ''),
            unit: asStr(getByAliases(r, ['Unit', 'UOM']), matchedItem?.unit ?? 'PCS').toUpperCase(),
            qty,
            rate,
            discountPct,
            gstRate,
            ...calc,
            updatedAt: ts,
            deletedAt: null,
            version: 1,
          };
        });

        const subtotal = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
        const cgstTotal = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
        const sgstTotal = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
        const igstTotal = round2(lines.reduce((s, l) => s + l.igstAmount, 0));
        const grandTotal = Math.round(subtotal + cgstTotal + sgstTotal + igstTotal);

        const ord: SalesOrder = {
          id: orderId,
          orderNumber,
          customerId: customer.id,
          customerName: customer.companyName || customer.name,
          orderDate,
          expectedDate,
          placeOfSupplyCode: finalPosCode,
          taxMode,
          status: normalizeOrderStatus(getByAliases(head, ['Status'])),
          subtotal,
          cgstTotal,
          sgstTotal,
          igstTotal,
          grandTotal,
          notes: asStr(getByAliases(head, ['Notes', 'Remarks'])),
          poNumber: asStr(getByAliases(head, ['PO Number', 'PO No', 'PO #'])),
          poDate: asStr(getByAliases(head, ['PO Date'])) ? asDateStr(getByAliases(head, ['PO Date'])) : '',
          convertedInvoiceId: existingOrd?.convertedInvoiceId ?? null,
          updatedAt: ts,
          deletedAt: null,
          version: (existingOrd?.version ?? 0) + 1,
        };
        ordersOut.push(ord);
        orderItemsOut.push(...lines);
        orderByNumber.set(orderNumber.toLowerCase(), ord);
        sample.push([ord.orderNumber, ord.orderDate, ord.customerName, lines.length, ord.grandTotal, ord.status]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} sales order row(s) missing Order Number.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: ordersOut.length });
      pushSample(entity, ['Order #', 'Date', 'Customer', 'Lines', 'Grand Total', 'Status'], sample);
      continue;
    }

    if (entity === 'payments') {
      let skipped = 0;
      const sample: Array<Array<string | number>> = [];
      for (const row of rows) {
        const amount = round2(Math.max(0, asNum(getByAliases(row, ['Amount', 'Paid Amount', 'Payment Amount', 'Receipt Amount']), 0)));
        if (amount <= 0) {
          skipped++;
          continue;
        }
        const invoiceNumber = asStr(getByAliases(row, ['Invoice Number', 'Invoice No', 'Inv No', 'Invoice #', 'Bill No']), 'MANUAL');
        const matchedInv = invoiceByNumber.get(invoiceNumber.toLowerCase());
        const rawCustName = asStr(getByAliases(row, ['Customer Name', 'Party Name', 'Customer', 'Company Name']), matchedInv?.customerName ?? 'Customer');
        const matchedCust = matchedInv
          ? customerById.get(matchedInv.customerId)
          : customerByKey.get(`name:${rawCustName.toLowerCase()}`);

        const payment: PaymentRecord = {
          id: asStr(getByAliases(row, ['ID', 'Payment ID']), uuid()),
          invoiceId: matchedInv?.id ?? '',
          invoiceNumber: matchedInv?.invoiceNumber ?? invoiceNumber,
          customerId: matchedCust?.id ?? matchedInv?.customerId ?? '',
          customerName: matchedCust?.companyName || matchedCust?.name || rawCustName,
          paymentDate: asDateStr(getByAliases(row, ['Payment Date', 'Date', 'Receipt Date'])),
          amount,
          mode: normalizePaymentMode(getByAliases(row, ['Mode', 'Payment Mode', 'Method'])),
          referenceNumber: asStr(getByAliases(row, ['Reference Number', 'UTR', 'UTR Number', 'Reference', 'Ref No', 'Transaction ID'])),
          notes: asStr(getByAliases(row, ['Notes', 'Remarks'])),
          updatedAt: ts,
          deletedAt: null,
          version: 1,
        };
        paymentsOut.push(payment);

        if (updateInvoicePaid && matchedInv) {
          const newPaid = round2(Math.min(matchedInv.grandTotal, matchedInv.amountPaid + amount));
          const updatedInv: Invoice = {
            ...matchedInv,
            amountPaid: newPaid,
            status: newPaid >= matchedInv.grandTotal ? 'Paid' : newPaid > 0 ? 'Partial' : matchedInv.status,
            updatedAt: ts,
            version: matchedInv.version + 1,
          };
          invoiceByNumber.set(invoiceNumber.toLowerCase(), updatedInv);
          touchedInvoices.set(updatedInv.id, updatedInv);
        }

        sample.push([payment.paymentDate, payment.invoiceNumber, payment.customerName, payment.mode, payment.amount]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} payment row(s) with zero or invalid amount.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: paymentsOut.length });
      pushSample(entity, ['Date', 'Invoice #', 'Customer', 'Mode', 'Amount'], sample);
      continue;
    }

    if (entity === 'purchases') {
      const grouped = new Map<string, Array<Record<string, unknown>>>();
      let skipped = 0;
      for (const row of rows) {
        const billNo = asStr(getByAliases(row, ['Bill Number', 'Bill No', 'Purchase Number', 'PO No', 'Invoice No', 'Bill #']));
        if (!billNo) {
          skipped++;
          continue;
        }
        const list = grouped.get(billNo) ?? [];
        list.push(row);
        grouped.set(billNo, list);
      }

      const sample: Array<Array<string | number>> = [];
      for (const [billNumber, groupRows] of grouped.entries()) {
        const head = groupRows[0];
        const billDate = asDateStr(getByAliases(head, ['Bill Date', 'Date', 'Purchase Date']));
        const defaultDue = new Date(Date.parse(billDate) + 15 * 86400000 || Date.now()).toISOString().slice(0, 10);
        const dueDate = asDateStr(getByAliases(head, ['Due Date']), defaultDue);
        const supplierName = asStr(getByAliases(head, ['Supplier Name', 'Vendor Name', 'Party Name', 'Supplier', 'Vendor']), 'Supplier');
        const supplierGstin = asStr(getByAliases(head, ['Supplier GSTIN', 'Vendor GSTIN', 'GSTIN'])).toUpperCase();
        const supplierStateCode = resolveStateCode(
          getByAliases(head, ['Supplier State Code', 'State Code']),
          getByAliases(head, ['Supplier State Name', 'State Name', 'State']),
          supplierGstin,
          profile.stateCode || '27',
        );
        const taxMode: TaxMode = supplierStateCode === (profile.stateCode || '27') ? 'INTRA_STATE' : 'INTER_STATE';
        const existingBill = purchaseByNumber.get(billNumber.toLowerCase());
        const purchaseId = existingBill?.id ?? uuid();

        const lines: PurchaseItem[] = groupRows.map((r) => {
          const sku = asStr(getByAliases(r, ['SKU', 'Item Code', 'Product Code']));
          const rawItemName = asStr(getByAliases(r, ['Item Name', 'Product Name', 'Description', 'Item', 'Particulars']));
          const matchedItem =
            (sku ? itemBySku.get(sku.toLowerCase()) : undefined) ??
            (rawItemName ? itemByName.get(rawItemName.toLowerCase()) : undefined);
          const qty = Math.max(0, asNum(getByAliases(r, ['Qty', 'Quantity']), 1)) || 1;
          const rate = Math.max(0, asNum(getByAliases(r, ['Rate', 'Unit Price', 'Cost', 'Purchase Price', 'Price']), matchedItem?.purchasePrice ?? 0));
          const discountPct = Math.min(100, Math.max(0, asNum(getByAliases(r, ['Discount %', 'Discount', 'Disc %']), 0)));
          const gstRate = Math.max(0, asNum(getByAliases(r, ['GST Rate', 'GST %', 'Tax Rate', 'GST']), matchedItem?.gstRate ?? 18));
          const calc = computeLineTax(qty, rate, discountPct, gstRate, taxMode);
          return {
            id: uuid(),
            purchaseId,
            itemId: matchedItem?.id ?? sku ?? uuid(),
            itemName: rawItemName || matchedItem?.name || 'Imported Purchase Item',
            sku: sku || matchedItem?.sku || '',
            hsnSac: asStr(getByAliases(r, ['HSN/SAC', 'HSN', 'SAC']), matchedItem?.hsnSac ?? ''),
            unit: asStr(getByAliases(r, ['Unit', 'UOM']), matchedItem?.unit ?? 'PCS').toUpperCase(),
            qty,
            rate,
            discountPct,
            gstRate,
            ...calc,
            updatedAt: ts,
            deletedAt: null,
            version: 1,
          };
        });

        const subtotal = round2(lines.reduce((s, l) => s + l.taxableValue, 0));
        const cgstTotal = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
        const sgstTotal = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
        const igstTotal = round2(lines.reduce((s, l) => s + l.igstAmount, 0));
        const rawGrand = subtotal + cgstTotal + sgstTotal + igstTotal;
        const grandTotal = Math.round(rawGrand);
        const roundOff = round2(grandTotal - rawGrand);
        const amountPaid = round2(Math.min(grandTotal, Math.max(0, asNum(getByAliases(head, ['Amount Paid', 'Paid Amount', 'Paid']), existingBill?.amountPaid ?? 0))));
        const status = normalizePurchaseStatus(getByAliases(head, ['Status']), grandTotal, amountPaid);

        const bill: PurchaseBill = {
          id: purchaseId,
          billNumber,
          supplierName,
          supplierGstin,
          supplierStateCode,
          supplierStateName: getStateName(supplierStateCode),
          taxMode,
          billDate,
          dueDate,
          status,
          subtotal,
          cgstTotal,
          sgstTotal,
          igstTotal,
          roundOff,
          grandTotal,
          amountPaid,
          notes: asStr(getByAliases(head, ['Notes', 'Remarks'])),
          updatedAt: ts,
          deletedAt: null,
          version: (existingBill?.version ?? 0) + 1,
        };
        purchasesOut.push(bill);
        purchaseItemsOut.push(...lines);
        purchaseByNumber.set(billNumber.toLowerCase(), bill);
        sample.push([bill.billNumber, bill.billDate, bill.supplierName, lines.length, bill.grandTotal, bill.status]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} purchase row(s) missing Bill Number.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: purchasesOut.length });
      pushSample(entity, ['Bill #', 'Date', 'Supplier', 'Lines', 'Grand Total', 'Status'], sample);
      continue;
    }

    if (entity === 'dispatches') {
      let skipped = 0;
      const sample: Array<Array<string | number>> = [];
      for (const row of rows) {
        const dispatchNumber = asStr(getByAliases(row, ['Dispatch Number', 'Dispatch No', 'Challan No', 'DC No', 'DC #']));
        const dispatchedQty = Math.max(0, asNum(getByAliases(row, ['Dispatched Qty', 'Dispatch Qty', 'Qty', 'Quantity']), 0));
        if (!dispatchNumber || dispatchedQty <= 0) {
          skipped++;
          continue;
        }
        const rawCustName = asStr(getByAliases(row, ['Customer Name', 'Party Name', 'Customer']), 'Customer');
        const customer = findOrCreateCustomer(rawCustName, '', profile.stateCode || '27', autoCreateCustomers);
        const orderNumber = asStr(getByAliases(row, ['Order Number', 'Order No', 'SO No']));
        const matchedOrder = orderNumber ? orderByNumber.get(orderNumber.toLowerCase()) : undefined;
        const sku = asStr(getByAliases(row, ['SKU', 'Item Code']));
        const rawItemName = asStr(getByAliases(row, ['Item Name', 'Product Name', 'Item', 'Product']));
        const matchedItem =
          (sku ? itemBySku.get(sku.toLowerCase()) : undefined) ??
          (rawItemName ? itemByName.get(rawItemName.toLowerCase()) : undefined);

        const rec: DispatchRecord = {
          id: uuid(),
          dispatchNumber,
          customerId: customer.id,
          customerName: customer.companyName || customer.name,
          orderId: matchedOrder?.id ?? null,
          orderNumber,
          orderItemId: null,
          itemId: matchedItem?.id ?? sku ?? uuid(),
          itemName: rawItemName || matchedItem?.name || 'Dispatched Item',
          sku: sku || matchedItem?.sku || '',
          unit: asStr(getByAliases(row, ['Unit', 'UOM']), matchedItem?.unit ?? 'PCS').toUpperCase(),
          orderedQty: Math.max(0, asNum(getByAliases(row, ['Ordered Qty', 'Order Qty']), dispatchedQty)),
          dispatchedQty,
          dispatchDate: asDateStr(getByAliases(row, ['Dispatch Date', 'Challan Date', 'Date'])),
          transporterName: asStr(getByAliases(row, ['Transporter', 'Transporter Name', 'Carrier'])),
          vehicleNumber: asStr(getByAliases(row, ['Vehicle Number', 'Vehicle No', 'Vehicle'])).toUpperCase(),
          lrNumber: asStr(getByAliases(row, ['LR Number', 'LR No', 'GR No', 'Docket'])),
          notes: asStr(getByAliases(row, ['Notes', 'Remarks'])),
          updatedAt: ts,
          deletedAt: null,
          version: 1,
        };
        dispatchesOut.push(rec);
        sample.push([rec.dispatchNumber, rec.dispatchDate, rec.customerName, rec.itemName, rec.dispatchedQty]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} dispatch row(s) missing Dispatch Number or Qty.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: dispatchesOut.length });
      pushSample(entity, ['Dispatch #', 'Date', 'Customer', 'Item', 'Qty'], sample);
      continue;
    }

    if (entity === 'stock_movements') {
      let skipped = 0;
      const sample: Array<Array<string | number>> = [];
      for (const row of rows) {
        const sku = asStr(getByAliases(row, ['SKU', 'Item Code']));
        const rawItemName = asStr(getByAliases(row, ['Item Name', 'Product Name', 'Item', 'Product']));
        const deltaQty = asNum(getByAliases(row, ['Delta Qty', 'Qty', 'Quantity', 'Change', 'Adjustment']), 0);
        if ((!sku && !rawItemName) || deltaQty === 0) {
          skipped++;
          continue;
        }
        const matchedItem =
          (sku ? itemBySku.get(sku.toLowerCase()) : undefined) ??
          (rawItemName ? itemByName.get(rawItemName.toLowerCase()) : undefined);
        const mv: StockMovement = {
          id: uuid(),
          itemId: matchedItem?.id ?? sku ?? uuid(),
          itemName: rawItemName || matchedItem?.name || sku,
          sku: sku || matchedItem?.sku || '',
          deltaQty,
          movementType: normalizeMovementType(getByAliases(row, ['Movement Type', 'Type']), deltaQty),
          referenceId: asStr(getByAliases(row, ['Reference ID', 'Reference', 'Ref No'])),
          note: asStr(getByAliases(row, ['Note', 'Notes', 'Remarks'])),
          movementDate: asDateStr(getByAliases(row, ['Date', 'Movement Date'])),
          updatedAt: ts,
          deletedAt: null,
          version: 1,
        };
        movementsOut.push(mv);
        sample.push([mv.movementDate, mv.sku || '—', mv.itemName, mv.movementType, mv.deltaQty]);
      }

      if (skipped > 0) warnings.push(`Skipped ${skipped} stock movement row(s) missing SKU/name or non-zero qty.`);
      sheetsMatched.push({ sheetName, entity, sourceRowCount: rows.length, parsedCount: movementsOut.length });
      pushSample(entity, ['Date', 'SKU', 'Item', 'Type', 'Delta Qty'], sample);
    }
  }

  // Merge any invoices updated by imported payments that weren't already in invoicesOut
  for (const updatedInv of touchedInvoices.values()) {
    const idx = invoicesOut.findIndex((i) => i.id === updatedInv.id);
    if (idx >= 0) {
      invoicesOut[idx] = updatedInv;
    } else {
      invoicesOut.push(updatedInv);
    }
  }

  if (newCustomerIds.size > 0 && targetEntity !== 'customers') {
    warnings.push(`Auto-created ${newCustomerIds.size} new customer record(s) referenced by imported sheets.`);
  }

  const tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>> = {};
  const counts: Partial<Record<SyncEntityTable, number>> = {};

  const assign = (table: SyncEntityTable, arr: unknown[]) => {
    if (arr.length === 0) return;
    tables[table] = arr as Array<Record<string, unknown>>;
    counts[table] = arr.length;
  };

  assign('business_profiles', profileOut);
  assign('customers', customersOut);
  assign('items', itemsOut);
  assign('sales_orders', ordersOut);
  assign('sales_order_items', orderItemsOut);
  assign('invoices', invoicesOut);
  assign('invoice_items', invoiceItemsOut);
  assign('payments', paymentsOut);
  assign('purchases', purchasesOut);
  assign('purchase_items', purchaseItemsOut);
  assign('dispatches', dispatchesOut);
  assign('stock_movements', movementsOut);

  const totalRecords = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);

  return {
    fileName: workbook.fileName,
    sheetsMatched,
    unmatchedSheets,
    tables,
    counts,
    totalRecords,
    warnings,
    errors,
    samplePreview,
  };
}

/** Generate & download a styled .xlsx import template for one entity or all entities (multi-sheet). */
export async function downloadExcelTemplate(target: ImportEntityKey): Promise<string> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'VyaparLedger';
  wb.created = new Date();

  const metas = target === 'all' ? IMPORT_ENTITIES : [ENTITY_META_MAP[target]];
  for (const meta of metas) {
    const ws = wb.addWorksheet(meta.sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    ws.columns = meta.columns.map((c) => ({
      header: c.header,
      key: c.header,
      width: c.width,
    }));

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
    headerRow.height = 24;

    for (const sampleRow of meta.sampleRows) {
      ws.addRow(sampleRow);
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  const fileName =
    target === 'all'
      ? 'vyaparledger-full-import-template.xlsx'
      : `vyaparledger-${target}-template.xlsx`;

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return fileName;
}
