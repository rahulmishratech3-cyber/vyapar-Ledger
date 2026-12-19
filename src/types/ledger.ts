export const INDIAN_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: '01', name: 'Jammu & Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const GST_SLABS = [0, 5, 12, 18, 28] as const;

export type TaxMode = 'INTRA_STATE' | 'INTER_STATE';
export type OrderStatus = 'Draft' | 'Confirmed' | 'Packed' | 'Dispatched' | 'Invoiced' | 'Cancelled';
export type InvoiceStatus = 'Draft' | 'Sent' | 'Partial' | 'Paid' | 'Overdue';
export type PaymentMode = 'UPI' | 'NEFT' | 'RTGS' | 'Card' | 'Cash' | 'Cheque';
export type StockMovementType = 'OPENING' | 'SALE' | 'ORDER_REVERSAL' | 'ADJUSTMENT' | 'RESTOCK';

export interface SyncMeta {
  updatedAt: string;
  deletedAt: string | null;
  version: number;
}

export interface BusinessProfile extends SyncMeta {
  id: string;
  legalName: string;
  tradeName: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  address: string;
  phone: string;
  email: string;
  invoicePrefix: string;
  orderPrefix: string;
  termsNotes: string;
  bankAccountHolder: string;
  bankName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
  logoDataUrl: string;
  watermarkText: string;
  signatureDataUrl?: string;
  paymentQrDataUrl?: string;
}

export interface Customer extends SyncMeta {
  id: string;
  name: string;
  companyName: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  email: string;
  phone: string;
  billingAddress: string;
  addressLine?: string;
  city?: string;
  district?: string;
  pinCode?: string;
  creditLimit: number;
}

export interface InventoryItem extends SyncMeta {
  id: string;
  sku: string;
  name: string;
  category: string;
  hsnSac: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  stockQty: number;
  reorderLevel: number;
}

export interface LineItemDraft {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  hsnSac: string;
  unit: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstRate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface SalesOrderItem extends LineItemDraft, SyncMeta {
  orderId: string;
}

export interface SalesOrder extends SyncMeta {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  orderDate: string;
  expectedDate: string;
  placeOfSupplyCode: string;
  taxMode: TaxMode;
  status: OrderStatus;
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  grandTotal: number;
  notes: string;
  poNumber: string;
  poDate: string;
  convertedInvoiceId: string | null;
  items?: SalesOrderItem[];
}

export interface InvoiceItem extends LineItemDraft, SyncMeta {
  invoiceId: string;
}

export interface Invoice extends SyncMeta {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerGstin: string;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  taxMode: TaxMode;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  subtotal: number;
  freightCharges: number;
  freightGstRate: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  notes: string;
  poNumber: string;
  poDate: string;
  ewayBillNumber: string;
  vehicleNumber: string;
  sourceOrderId: string | null;
  isReverseCharge?: boolean;
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  einvoiceQrDataUrl?: string;
  items?: InvoiceItem[];
}

export interface PaymentRecord extends SyncMeta {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  paymentDate: string;
  amount: number;
  mode: PaymentMode;
  referenceNumber: string;
  notes: string;
}

export type PurchaseStatus = 'Draft' | 'Received' | 'Partial' | 'Paid';

export interface PurchaseItem extends LineItemDraft, SyncMeta {
  purchaseId: string;
}

export interface PurchaseBill extends SyncMeta {
  id: string;
  billNumber: string;
  supplierName: string;
  supplierGstin: string;
  supplierStateCode: string;
  supplierStateName: string;
  taxMode: TaxMode;
  billDate: string;
  dueDate: string;
  status: PurchaseStatus;
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  notes: string;
  items?: PurchaseItem[];
}

export interface StockMovement extends SyncMeta {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  deltaQty: number;
  movementType: StockMovementType;
  referenceId: string;
  note: string;
  movementDate: string;
}

export interface DispatchRecord extends SyncMeta {
  id: string;
  dispatchNumber: string;
  customerId: string;
  customerName: string;
  orderId: string | null;
  orderNumber: string;
  orderItemId: string | null;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  orderedQty: number;
  dispatchedQty: number;
  dispatchDate: string;
  transporterName: string;
  vehicleNumber: string;
  lrNumber: string;
  notes: string;
}

export type SyncEntityTable =
  | 'business_profiles'
  | 'customers'
  | 'items'
  | 'sales_orders'
  | 'sales_order_items'
  | 'invoices'
  | 'invoice_items'
  | 'payments'
  | 'stock_movements'
  | 'purchases'
  | 'purchase_items'
  | 'dispatches';

export interface SyncMutation {
  id: string;
  table: SyncEntityTable;
  recordId: string;
  payload: Record<string, unknown>;
  queuedAt: string;
}

export interface SyncWorkspaceInfo {
  id: string;
  name: string;
  inviteCode: string;
  role: string;
  memberCount: number;
}

export type AppUserRole = 'admin' | 'staff' | 'viewer';

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string;
  authSource: 'firebase' | 'managed';
  role?: AppUserRole;
  isAdmin?: boolean;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  displayName: string;
  role: AppUserRole;
  source: 'managed' | 'firebase';
  isActive: boolean;
  workspaceId: string | null;
  createdAt: string;
}

export interface SyncPayloadRequest {
  workspaceId?: string;
  lastSyncedAt: string | null;
  mutations: Array<{
    table: SyncEntityTable;
    payload: Record<string, unknown>;
  }>;
}

export interface SyncPayloadResponse {
  workspace: SyncWorkspaceInfo;
  serverTime: string;
  pushedCount: number;
  pulledCount: number;
  changes: Record<SyncEntityTable, Array<Record<string, unknown>>>;
}

export type BackupRestoreMode = 'merge' | 'replace';

export type BackupTableCounts = Record<SyncEntityTable, number>;

export interface BackupFilePayload {
  format: 'vyaparledger-backup';
  version: 1;
  source: 'postgresql' | 'supabase' | 'local';
  exportedAt: string;
  workspaceName?: string;
  counts: BackupTableCounts;
  tables: Record<SyncEntityTable, Array<Record<string, unknown>>>;
}

export interface ExternalBackupPreviewResponse {
  sourceType: 'supabase' | 'postgresql';
  hostLabel: string;
  databaseName: string;
  foundTables: SyncEntityTable[];
  missingTables: SyncEntityTable[];
  counts: BackupTableCounts;
  totalRecords: number;
}

export interface BackupRestoreResponse extends SyncPayloadResponse {
  mode: BackupRestoreMode;
  restoredCount: number;
  skippedCount: number;
  counts: BackupTableCounts;
}

export interface ExternalBackupPushResponse {
  sourceType: 'supabase' | 'postgresql';
  hostLabel: string;
  databaseName: string;
  mode: BackupRestoreMode;
  createdTables: SyncEntityTable[];
  pushedCount: number;
  counts: BackupTableCounts;
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function computeLineTax(
  qty: number,
  rate: number,
  discountPct: number,
  gstRate: number,
  taxMode: TaxMode,
): {
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
} {
  const safeQty = Math.max(0, qty);
  const safeRate = Math.max(0, rate);
  const safeDisc = Math.min(100, Math.max(0, discountPct));
  const gross = safeQty * safeRate;
  const discount = gross * (safeDisc / 100);
  const taxableValue = round2(gross - discount);
  const totalTax = round2(taxableValue * (gstRate / 100));

  if (taxMode === 'INTRA_STATE') {
    const cgstAmount = round2(totalTax / 2);
    const sgstAmount = round2(totalTax - cgstAmount);
    return {
      taxableValue,
      cgstAmount,
      sgstAmount,
      igstAmount: 0,
      lineTotal: round2(taxableValue + cgstAmount + sgstAmount),
    };
  }

  return {
    taxableValue,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: totalTax,
    lineTotal: round2(taxableValue + totalTax),
  };
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function getStateName(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? 'Uttar Pradesh';
}

export const UP_STATE_CODE = '09';

export function resolveSupplierStateCode(
  rawStateCode?: string,
  supplierGstin?: string,
  fallback: string = UP_STATE_CODE,
): string {
  const gstin = (supplierGstin ?? '').trim().toUpperCase();
  if (gstin.length >= 2) {
    const prefix = gstin.slice(0, 2);
    if (INDIAN_STATES.some((s) => s.code === prefix)) {
      return prefix;
    }
  }
  const digits = (rawStateCode ?? '').replace(/\D/g, '');
  if (digits) {
    const padded = digits.padStart(2, '0').slice(0, 2);
    if (INDIAN_STATES.some((s) => s.code === padded)) {
      return padded;
    }
  }
  return INDIAN_STATES.some((s) => s.code === fallback) ? fallback : UP_STATE_CODE;
}

/**
 * Supplier GST rule:
 * - Uttar Pradesh (state code 09) suppliers -> INTRA_STATE (CGST + SGST)
 * - Other state suppliers -> INTER_STATE (IGST)
 */
export function getPurchaseTaxMode(
  supplierStateCode?: string,
  supplierGstin?: string,
): TaxMode {
  const code = resolveSupplierStateCode(supplierStateCode, supplierGstin, UP_STATE_CODE);
  return code === UP_STATE_CODE ? 'INTRA_STATE' : 'INTER_STATE';
}

export function splitGstAmount(
  totalTax: number,
  taxMode: TaxMode,
): { cgst: number; sgst: number; igst: number } {
  const safeTax = round2(Math.max(0, totalTax));
  if (taxMode === 'INTRA_STATE') {
    const cgst = round2(safeTax / 2);
    return { cgst, sgst: round2(safeTax - cgst), igst: 0 };
  }
  return { cgst: 0, sgst: 0, igst: safeTax };
}
