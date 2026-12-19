import dns from 'dns/promises';
import net from 'net';
import { eq, inArray, sql } from 'drizzle-orm';
import { Client } from 'pg';
import { db } from './index.ts';
import {
  buildVerifiedTlsOptions as buildTlsOptions,
  loadConfiguredCaCert,
  stripConflictingSslParams,
} from './tls.ts';
import {
  businessProfiles,
  customers,
  dispatches,
  invoiceItems,
  invoices,
  items,
  payments,
  purchaseItems,
  purchases,
  salesOrderItems,
  salesOrders,
  stockMovements,
} from './schema.ts';
import { upsertUserAndEnsureWorkspace } from './sync.ts';
import type {
  BackupFilePayload,
  BackupRestoreMode,
  BackupRestoreResponse,
  BackupTableCounts,
  ExternalBackupPreviewResponse,
  ExternalBackupPushResponse,
  SyncEntityTable,
  SyncWorkspaceInfo,
} from '../types/ledger.ts';

export const BACKUP_TABLES: readonly SyncEntityTable[] = [
  'business_profiles',
  'customers',
  'items',
  'sales_orders',
  'sales_order_items',
  'invoices',
  'invoice_items',
  'payments',
  'stock_movements',
  'purchases',
  'purchase_items',
  'dispatches',
] as const;

const TABLE_MAP = {
  business_profiles: businessProfiles,
  customers,
  items,
  sales_orders: salesOrders,
  sales_order_items: salesOrderItems,
  invoices,
  invoice_items: invoiceItems,
  payments,
  stock_movements: stockMovements,
  purchases,
  purchase_items: purchaseItems,
  dispatches,
} as const;

const MAX_ROWS_PER_TABLE = 25000;

// Maps camelCase JSON keys to snake_case PostgreSQL column names for SQL export
const SQL_COLUMNS: Record<SyncEntityTable, readonly string[]> = {
  business_profiles: [
    'id',
    'workspace_id',
    'legal_name',
    'trade_name',
    'gstin',
    'state_code',
    'state_name',
    'address',
    'phone',
    'email',
    'invoice_prefix',
    'order_prefix',
    'terms_notes',
    'bank_account_holder',
    'bank_name',
    'bank_account_number',
    'bank_ifsc',
    'bank_branch',
    'upi_id',
    'logo_data_url',
    'watermark_text',
    'updated_at',
    'deleted_at',
    'version',
  ],
  customers: [
    'id',
    'workspace_id',
    'name',
    'company_name',
    'gstin',
    'state_code',
    'state_name',
    'email',
    'phone',
    'billing_address',
    'credit_limit',
    'updated_at',
    'deleted_at',
    'version',
  ],
  items: [
    'id',
    'workspace_id',
    'sku',
    'name',
    'category',
    'hsn_sac',
    'unit',
    'purchase_price',
    'selling_price',
    'gst_rate',
    'stock_qty',
    'reorder_level',
    'updated_at',
    'deleted_at',
    'version',
  ],
  sales_orders: [
    'id',
    'workspace_id',
    'order_number',
    'customer_id',
    'customer_name',
    'order_date',
    'expected_date',
    'place_of_supply_code',
    'tax_mode',
    'status',
    'subtotal',
    'cgst_total',
    'sgst_total',
    'igst_total',
    'grand_total',
    'notes',
    'po_number',
    'po_date',
    'converted_invoice_id',
    'updated_at',
    'deleted_at',
    'version',
  ],
  sales_order_items: [
    'id',
    'workspace_id',
    'order_id',
    'item_id',
    'item_name',
    'sku',
    'hsn_sac',
    'unit',
    'qty',
    'rate',
    'discount_pct',
    'gst_rate',
    'taxable_value',
    'cgst_amount',
    'sgst_amount',
    'igst_amount',
    'line_total',
    'updated_at',
    'deleted_at',
    'version',
  ],
  invoices: [
    'id',
    'workspace_id',
    'invoice_number',
    'customer_id',
    'customer_name',
    'customer_gstin',
    'place_of_supply_code',
    'place_of_supply_name',
    'tax_mode',
    'invoice_date',
    'due_date',
    'status',
    'subtotal',
    'freight_charges',
    'freight_gst_rate',
    'cgst_total',
    'sgst_total',
    'igst_total',
    'round_off',
    'grand_total',
    'amount_paid',
    'notes',
    'po_number',
    'po_date',
    'eway_bill_number',
    'vehicle_number',
    'source_order_id',
    'updated_at',
    'deleted_at',
    'version',
  ],
  invoice_items: [
    'id',
    'workspace_id',
    'invoice_id',
    'item_id',
    'item_name',
    'sku',
    'hsn_sac',
    'unit',
    'qty',
    'rate',
    'discount_pct',
    'gst_rate',
    'taxable_value',
    'cgst_amount',
    'sgst_amount',
    'igst_amount',
    'line_total',
    'updated_at',
    'deleted_at',
    'version',
  ],
  payments: [
    'id',
    'workspace_id',
    'invoice_id',
    'invoice_number',
    'customer_id',
    'customer_name',
    'payment_date',
    'amount',
    'mode',
    'reference_number',
    'notes',
    'updated_at',
    'deleted_at',
    'version',
  ],
  stock_movements: [
    'id',
    'workspace_id',
    'item_id',
    'item_name',
    'sku',
    'delta_qty',
    'movement_type',
    'reference_id',
    'note',
    'movement_date',
    'updated_at',
    'deleted_at',
    'version',
  ],
  purchases: [
    'id',
    'workspace_id',
    'bill_number',
    'supplier_name',
    'supplier_gstin',
    'supplier_state_code',
    'supplier_state_name',
    'tax_mode',
    'bill_date',
    'due_date',
    'status',
    'subtotal',
    'cgst_total',
    'sgst_total',
    'igst_total',
    'round_off',
    'grand_total',
    'amount_paid',
    'notes',
    'updated_at',
    'deleted_at',
    'version',
  ],
  purchase_items: [
    'id',
    'workspace_id',
    'purchase_id',
    'item_id',
    'item_name',
    'sku',
    'hsn_sac',
    'unit',
    'qty',
    'rate',
    'discount_pct',
    'gst_rate',
    'taxable_value',
    'cgst_amount',
    'sgst_amount',
    'igst_amount',
    'line_total',
    'updated_at',
    'deleted_at',
    'version',
  ],
  dispatches: [
    'id',
    'workspace_id',
    'dispatch_number',
    'customer_id',
    'customer_name',
    'order_id',
    'order_number',
    'order_item_id',
    'item_id',
    'item_name',
    'sku',
    'unit',
    'ordered_qty',
    'dispatched_qty',
    'dispatch_date',
    'transporter_name',
    'vehicle_number',
    'lr_number',
    'notes',
    'updated_at',
    'deleted_at',
    'version',
  ],
};

function snakeToCamel(key: string): string {
  return key.replace(/_([a-z])/g, (_m, ch: string) => ch.toUpperCase());
}

function emptyCounts(): BackupTableCounts {
  return {
    business_profiles: 0,
    customers: 0,
    items: 0,
    sales_orders: 0,
    sales_order_items: 0,
    invoices: 0,
    invoice_items: 0,
    payments: 0,
    stock_movements: 0,
    purchases: 0,
    purchase_items: 0,
    dispatches: 0,
  };
}

function toStr(value: unknown, fallback = ''): string {
  const raw =
    typeof value === 'string'
      ? value
      : value === null || value === undefined
        ? fallback
        : String(value);
  return raw.replace(/\u0000/g, '');
}

function toNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const PG_INT4_MAX = 2_147_483_647;

function toSafeVersion(value: unknown): number {
  const n = Math.trunc(toNum(value, 1));
  if (n < 1) return 1;
  return n > PG_INT4_MAX ? PG_INT4_MAX : n;
}

export function formatRestoreDbError(err: unknown): string {
  const code =
    err && typeof err === 'object'
      ? String(
          (err as { code?: unknown }).code ??
            ((err as { cause?: { code?: unknown } }).cause?.code ?? ''),
        )
      : '';
  const raw =
    err instanceof Error
      ? `${err.message} ${err.cause instanceof Error ? err.cause.message : ''}`
      : '';

  if (code === '22003' || /out of range/i.test(raw)) {
    return 'A numeric value in the backup file is out of range for PostgreSQL.';
  }
  if (code === '22021' || /invalid byte sequence|0x00/i.test(raw)) {
    return 'The backup contains invalid text characters that PostgreSQL rejected.';
  }
  if (code === '23502' || /null value in column/i.test(raw)) {
    return 'A required field was missing in the backup data.';
  }
  if (code === '23505' || /duplicate key/i.test(raw)) {
    return 'A record ID conflict occurred while restoring into PostgreSQL. Try Merge mode or check duplicate rows.';
  }
  if (code === '42P01' || /relation .* does not exist/i.test(raw)) {
    return 'Required PostgreSQL tables are missing on the server database. Push the database schema first.';
  }
  if (code === '42703' || /column .* does not exist/i.test(raw)) {
    return 'The PostgreSQL table schema is outdated. Push the latest database schema first.';
  }
  if (/self-signed certificate|unable to verify/i.test(raw)) {
    return 'PostgreSQL TLS certificate verification failed. Configure DATABASE_SSL_CA with prod-ca-2021.crt.';
  }
  if (/password authentication failed/i.test(raw)) {
    return 'PostgreSQL authentication failed. Check server database credentials.';
  }
  if (/timeout|timed out|ECONNREFUSED|ENOTFOUND|ENETUNREACH/i.test(raw)) {
    return 'Could not reach the PostgreSQL database server. Check connectivity and try again.';
  }
  if (/Database TLS certificate verification failed/i.test(raw)) {
    return raw.trim();
  }
  return 'Failed to restore backup into PostgreSQL.';
}

function toDate(value: unknown, fallback = new Date()): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}

function toNullableDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Pick a field supporting both camelCase (JSON export) and snake_case (PG / Supabase export). */
function pick(row: Record<string, unknown>, camel: string, snake: string): unknown {
  if (Object.prototype.hasOwnProperty.call(row, camel)) return row[camel];
  if (Object.prototype.hasOwnProperty.call(row, snake)) return row[snake];
  return undefined;
}

function serializeRows(rows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return rows.map((r) => {
    const out: Record<string, unknown> = { ...r };
    if (out['updatedAt'] instanceof Date) {
      out['updatedAt'] = out['updatedAt'].toISOString();
    }
    if (out['deletedAt'] instanceof Date) {
      out['deletedAt'] = out['deletedAt'].toISOString();
    } else if (out['deletedAt'] === undefined) {
      out['deletedAt'] = null;
    }
    return out;
  });
}

async function resolveWorkspace(
  uid: string,
  email: string,
  displayName: string,
  requestedWorkspaceId?: string,
): Promise<SyncWorkspaceInfo> {
  const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
  if (requestedWorkspaceId) {
    const matched = userWorkspaces.find((w) => w.id === requestedWorkspaceId);
    if (!matched) {
      throw new Error('UNAUTHORIZED_WORKSPACE');
    }
    return matched;
  }
  const fallback = userWorkspaces[0];
  if (!fallback) {
    throw new Error('UNAUTHORIZED_WORKSPACE');
  }
  return fallback;
}

async function readWorkspaceTables(
  workspaceId: string,
): Promise<Record<SyncEntityTable, Array<Record<string, unknown>>>> {
  const out = {} as Record<SyncEntityTable, Array<Record<string, unknown>>>;
  for (const tableName of BACKUP_TABLES) {
    const table = TABLE_MAP[tableName];
    const rows = await db.select().from(table).where(eq(table.workspaceId, workspaceId));
    out[tableName] = serializeRows(rows as Array<Record<string, unknown>>);
  }
  return out;
}

export async function exportWorkspaceBackup(
  uid: string,
  email: string,
  displayName: string,
  workspaceId?: string,
): Promise<BackupFilePayload> {
  const workspace = await resolveWorkspace(uid, email, displayName, workspaceId);
  const tables = await readWorkspaceTables(workspace.id);
  const counts = emptyCounts();
  for (const t of BACKUP_TABLES) {
    counts[t] = tables[t].length;
  }
  return {
    format: 'vyaparledger-backup',
    version: 1,
    source: 'postgresql',
    exportedAt: new Date().toISOString(),
    workspaceName: workspace.name,
    counts,
    tables,
  };
}

function escapeSqlLiteral(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '0';
  }
  if (typeof val === 'boolean') {
    return val ? 'TRUE' : 'FALSE';
  }
  const raw = val instanceof Date ? val.toISOString() : String(val);
  const cleaned = raw.replace(/\0/g, '').replace(/'/g, "''");
  return `'${cleaned}'`;
}

export async function exportWorkspaceSqlDump(
  uid: string,
  email: string,
  displayName: string,
  workspaceId?: string,
): Promise<{ fileName: string; sqlText: string }> {
  const backup = await exportWorkspaceBackup(uid, email, displayName, workspaceId);
  const lines: string[] = [
    '-- N3Rah Ledger PostgreSQL / Supabase Backup Export',
    `-- Exported At: ${backup.exportedAt}`,
    `-- Workspace: ${(backup.workspaceName ?? 'Primary').replace(/[\r\n]+/g, ' ')}`,
    'BEGIN;',
    '',
  ];

  for (const tableName of BACKUP_TABLES) {
    const rows = backup.tables[tableName];
    if (rows.length === 0) continue;
    const cols = SQL_COLUMNS[tableName];
    const colList = cols.map((c) => `"${c}"`).join(', ');
    const updateSet = cols
      .filter((c) => c !== 'id')
      .map((c) => `"${c}" = EXCLUDED."${c}"`)
      .join(', ');

    lines.push(`-- Table: public.${tableName} (${rows.length} rows)`);
    for (const row of rows) {
      const vals = cols.map((col) => {
        const camel = snakeToCamel(col);
        return escapeSqlLiteral(row[camel] ?? row[col] ?? null);
      });
      lines.push(
        `INSERT INTO "public"."${tableName}" (${colList}) VALUES (${vals.join(', ')}) ON CONFLICT ("id") DO UPDATE SET ${updateSet};`,
      );
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  lines.push('');

  const dateStr = backup.exportedAt.slice(0, 10);
  return {
    fileName: `n3rah-ledger-postgres-backup-${dateStr}.sql`,
    sqlText: lines.join('\n'),
  };
}

function normalizeRowForTable(
  tableName: SyncEntityTable,
  p: Record<string, unknown>,
  workspaceId: string,
  now: Date,
): Record<string, unknown> | null {
  const id = toStr(pick(p, 'id', 'id')).trim();
  if (!id) return null;

  const updatedAt = toDate(pick(p, 'updatedAt', 'updated_at'), now);
  const deletedAt = toNullableDate(pick(p, 'deletedAt', 'deleted_at'));
  const version = toSafeVersion(pick(p, 'version', 'version'));

  switch (tableName) {
    case 'business_profiles':
      return {
        id,
        workspaceId,
        legalName: toStr(pick(p, 'legalName', 'legal_name'), 'My Business'),
        tradeName: toStr(pick(p, 'tradeName', 'trade_name')),
        gstin: toStr(pick(p, 'gstin', 'gstin')),
        stateCode: toStr(pick(p, 'stateCode', 'state_code'), '27'),
        stateName: toStr(pick(p, 'stateName', 'state_name'), 'Maharashtra'),
        address: toStr(pick(p, 'address', 'address')),
        phone: toStr(pick(p, 'phone', 'phone')),
        email: toStr(pick(p, 'email', 'email')),
        invoicePrefix: toStr(pick(p, 'invoicePrefix', 'invoice_prefix'), 'INV'),
        orderPrefix: toStr(pick(p, 'orderPrefix', 'order_prefix'), 'SO'),
        termsNotes: toStr(pick(p, 'termsNotes', 'terms_notes')),
        bankAccountHolder: toStr(pick(p, 'bankAccountHolder', 'bank_account_holder')),
        bankName: toStr(pick(p, 'bankName', 'bank_name')),
        bankAccountNumber: toStr(pick(p, 'bankAccountNumber', 'bank_account_number')),
        bankIfsc: toStr(pick(p, 'bankIfsc', 'bank_ifsc')),
        bankBranch: toStr(pick(p, 'bankBranch', 'bank_branch')),
        upiId: toStr(pick(p, 'upiId', 'upi_id')),
        logoDataUrl: toStr(pick(p, 'logoDataUrl', 'logo_data_url')),
        watermarkText: toStr(pick(p, 'watermarkText', 'watermark_text')),
        updatedAt,
        deletedAt,
        version,
      };
    case 'customers':
      return {
        id,
        workspaceId,
        name: toStr(pick(p, 'name', 'name'), 'Unnamed Customer'),
        companyName: toStr(pick(p, 'companyName', 'company_name')),
        gstin: toStr(pick(p, 'gstin', 'gstin')),
        stateCode: toStr(pick(p, 'stateCode', 'state_code'), '27'),
        stateName: toStr(pick(p, 'stateName', 'state_name'), 'Maharashtra'),
        email: toStr(pick(p, 'email', 'email')),
        phone: toStr(pick(p, 'phone', 'phone')),
        billingAddress: toStr(pick(p, 'billingAddress', 'billing_address')),
        creditLimit: toNum(pick(p, 'creditLimit', 'credit_limit'), 0),
        updatedAt,
        deletedAt,
        version,
      };
    case 'items':
      return {
        id,
        workspaceId,
        sku: toStr(pick(p, 'sku', 'sku'), 'SKU-000'),
        name: toStr(pick(p, 'name', 'name'), 'Unnamed Item'),
        category: toStr(pick(p, 'category', 'category'), 'General'),
        hsnSac: toStr(pick(p, 'hsnSac', 'hsn_sac'), '8471'),
        unit: toStr(pick(p, 'unit', 'unit'), 'PCS'),
        purchasePrice: toNum(pick(p, 'purchasePrice', 'purchase_price'), 0),
        sellingPrice: toNum(pick(p, 'sellingPrice', 'selling_price'), 0),
        gstRate: toNum(pick(p, 'gstRate', 'gst_rate'), 18),
        stockQty: toNum(pick(p, 'stockQty', 'stock_qty'), 0),
        reorderLevel: toNum(pick(p, 'reorderLevel', 'reorder_level'), 10),
        updatedAt,
        deletedAt,
        version,
      };
    case 'sales_orders': {
      const converted = pick(p, 'convertedInvoiceId', 'converted_invoice_id');
      return {
        id,
        workspaceId,
        orderNumber: toStr(pick(p, 'orderNumber', 'order_number')),
        customerId: toStr(pick(p, 'customerId', 'customer_id')),
        customerName: toStr(pick(p, 'customerName', 'customer_name')),
        orderDate: toStr(pick(p, 'orderDate', 'order_date')),
        expectedDate: toStr(pick(p, 'expectedDate', 'expected_date')),
        placeOfSupplyCode: toStr(pick(p, 'placeOfSupplyCode', 'place_of_supply_code'), '27'),
        taxMode: toStr(pick(p, 'taxMode', 'tax_mode'), 'INTRA_STATE'),
        status: toStr(pick(p, 'status', 'status'), 'Draft'),
        subtotal: toNum(pick(p, 'subtotal', 'subtotal'), 0),
        cgstTotal: toNum(pick(p, 'cgstTotal', 'cgst_total'), 0),
        sgstTotal: toNum(pick(p, 'sgstTotal', 'sgst_total'), 0),
        igstTotal: toNum(pick(p, 'igstTotal', 'igst_total'), 0),
        grandTotal: toNum(pick(p, 'grandTotal', 'grand_total'), 0),
        notes: toStr(pick(p, 'notes', 'notes')),
        poNumber: toStr(pick(p, 'poNumber', 'po_number')),
        poDate: toStr(pick(p, 'poDate', 'po_date')),
        convertedInvoiceId: converted ? toStr(converted) : null,
        updatedAt,
        deletedAt,
        version,
      };
    }
    case 'sales_order_items':
      return {
        id,
        workspaceId,
        orderId: toStr(pick(p, 'orderId', 'order_id')),
        itemId: toStr(pick(p, 'itemId', 'item_id')),
        itemName: toStr(pick(p, 'itemName', 'item_name')),
        sku: toStr(pick(p, 'sku', 'sku')),
        hsnSac: toStr(pick(p, 'hsnSac', 'hsn_sac')),
        unit: toStr(pick(p, 'unit', 'unit'), 'PCS'),
        qty: toNum(pick(p, 'qty', 'qty'), 1),
        rate: toNum(pick(p, 'rate', 'rate'), 0),
        discountPct: toNum(pick(p, 'discountPct', 'discount_pct'), 0),
        gstRate: toNum(pick(p, 'gstRate', 'gst_rate'), 18),
        taxableValue: toNum(pick(p, 'taxableValue', 'taxable_value'), 0),
        cgstAmount: toNum(pick(p, 'cgstAmount', 'cgst_amount'), 0),
        sgstAmount: toNum(pick(p, 'sgstAmount', 'sgst_amount'), 0),
        igstAmount: toNum(pick(p, 'igstAmount', 'igst_amount'), 0),
        lineTotal: toNum(pick(p, 'lineTotal', 'line_total'), 0),
        updatedAt,
        deletedAt,
        version,
      };
    case 'invoices': {
      const sourceOrder = pick(p, 'sourceOrderId', 'source_order_id');
      return {
        id,
        workspaceId,
        invoiceNumber: toStr(pick(p, 'invoiceNumber', 'invoice_number')),
        customerId: toStr(pick(p, 'customerId', 'customer_id')),
        customerName: toStr(pick(p, 'customerName', 'customer_name')),
        customerGstin: toStr(pick(p, 'customerGstin', 'customer_gstin')),
        placeOfSupplyCode: toStr(pick(p, 'placeOfSupplyCode', 'place_of_supply_code'), '27'),
        placeOfSupplyName: toStr(pick(p, 'placeOfSupplyName', 'place_of_supply_name'), 'Maharashtra'),
        taxMode: toStr(pick(p, 'taxMode', 'tax_mode'), 'INTRA_STATE'),
        invoiceDate: toStr(pick(p, 'invoiceDate', 'invoice_date')),
        dueDate: toStr(pick(p, 'dueDate', 'due_date')),
        status: toStr(pick(p, 'status', 'status'), 'Draft'),
        subtotal: toNum(pick(p, 'subtotal', 'subtotal'), 0),
        freightCharges: toNum(pick(p, 'freightCharges', 'freight_charges'), 0),
        freightGstRate: toNum(pick(p, 'freightGstRate', 'freight_gst_rate'), 18),
        cgstTotal: toNum(pick(p, 'cgstTotal', 'cgst_total'), 0),
        sgstTotal: toNum(pick(p, 'sgstTotal', 'sgst_total'), 0),
        igstTotal: toNum(pick(p, 'igstTotal', 'igst_total'), 0),
        roundOff: toNum(pick(p, 'roundOff', 'round_off'), 0),
        grandTotal: toNum(pick(p, 'grandTotal', 'grand_total'), 0),
        amountPaid: toNum(pick(p, 'amountPaid', 'amount_paid'), 0),
        notes: toStr(pick(p, 'notes', 'notes')),
        poNumber: toStr(pick(p, 'poNumber', 'po_number')),
        poDate: toStr(pick(p, 'poDate', 'po_date')),
        ewayBillNumber: toStr(pick(p, 'ewayBillNumber', 'eway_bill_number')),
        vehicleNumber: toStr(pick(p, 'vehicleNumber', 'vehicle_number')),
        sourceOrderId: sourceOrder ? toStr(sourceOrder) : null,
        updatedAt,
        deletedAt,
        version,
      };
    }
    case 'invoice_items':
      return {
        id,
        workspaceId,
        invoiceId: toStr(pick(p, 'invoiceId', 'invoice_id')),
        itemId: toStr(pick(p, 'itemId', 'item_id')),
        itemName: toStr(pick(p, 'itemName', 'item_name')),
        sku: toStr(pick(p, 'sku', 'sku')),
        hsnSac: toStr(pick(p, 'hsnSac', 'hsn_sac')),
        unit: toStr(pick(p, 'unit', 'unit'), 'PCS'),
        qty: toNum(pick(p, 'qty', 'qty'), 1),
        rate: toNum(pick(p, 'rate', 'rate'), 0),
        discountPct: toNum(pick(p, 'discountPct', 'discount_pct'), 0),
        gstRate: toNum(pick(p, 'gstRate', 'gst_rate'), 18),
        taxableValue: toNum(pick(p, 'taxableValue', 'taxable_value'), 0),
        cgstAmount: toNum(pick(p, 'cgstAmount', 'cgst_amount'), 0),
        sgstAmount: toNum(pick(p, 'sgstAmount', 'sgst_amount'), 0),
        igstAmount: toNum(pick(p, 'igstAmount', 'igst_amount'), 0),
        lineTotal: toNum(pick(p, 'lineTotal', 'line_total'), 0),
        updatedAt,
        deletedAt,
        version,
      };
    case 'payments':
      return {
        id,
        workspaceId,
        invoiceId: toStr(pick(p, 'invoiceId', 'invoice_id')),
        invoiceNumber: toStr(pick(p, 'invoiceNumber', 'invoice_number')),
        customerId: toStr(pick(p, 'customerId', 'customer_id')),
        customerName: toStr(pick(p, 'customerName', 'customer_name')),
        paymentDate: toStr(pick(p, 'paymentDate', 'payment_date')),
        amount: toNum(pick(p, 'amount', 'amount'), 0),
        mode: toStr(pick(p, 'mode', 'mode'), 'UPI'),
        referenceNumber: toStr(pick(p, 'referenceNumber', 'reference_number')),
        notes: toStr(pick(p, 'notes', 'notes')),
        updatedAt,
        deletedAt,
        version,
      };
    case 'stock_movements':
      return {
        id,
        workspaceId,
        itemId: toStr(pick(p, 'itemId', 'item_id')),
        itemName: toStr(pick(p, 'itemName', 'item_name')),
        sku: toStr(pick(p, 'sku', 'sku')),
        deltaQty: toNum(pick(p, 'deltaQty', 'delta_qty'), 0),
        movementType: toStr(pick(p, 'movementType', 'movement_type'), 'ADJUSTMENT'),
        referenceId: toStr(pick(p, 'referenceId', 'reference_id')),
        note: toStr(pick(p, 'note', 'note')),
        movementDate: toStr(pick(p, 'movementDate', 'movement_date')),
        updatedAt,
        deletedAt,
        version,
      };
    case 'purchases':
      return {
        id,
        workspaceId,
        billNumber: toStr(pick(p, 'billNumber', 'bill_number')),
        supplierName: toStr(pick(p, 'supplierName', 'supplier_name')),
        supplierGstin: toStr(pick(p, 'supplierGstin', 'supplier_gstin')),
        supplierStateCode: toStr(pick(p, 'supplierStateCode', 'supplier_state_code'), '27'),
        supplierStateName: toStr(pick(p, 'supplierStateName', 'supplier_state_name'), 'Maharashtra'),
        taxMode: toStr(pick(p, 'taxMode', 'tax_mode'), 'INTRA_STATE'),
        billDate: toStr(pick(p, 'billDate', 'bill_date')),
        dueDate: toStr(pick(p, 'dueDate', 'due_date')),
        status: toStr(pick(p, 'status', 'status'), 'Received'),
        subtotal: toNum(pick(p, 'subtotal', 'subtotal'), 0),
        cgstTotal: toNum(pick(p, 'cgstTotal', 'cgst_total'), 0),
        sgstTotal: toNum(pick(p, 'sgstTotal', 'sgst_total'), 0),
        igstTotal: toNum(pick(p, 'igstTotal', 'igst_total'), 0),
        roundOff: toNum(pick(p, 'roundOff', 'round_off'), 0),
        grandTotal: toNum(pick(p, 'grandTotal', 'grand_total'), 0),
        amountPaid: toNum(pick(p, 'amountPaid', 'amount_paid'), 0),
        notes: toStr(pick(p, 'notes', 'notes')),
        updatedAt,
        deletedAt,
        version,
      };
    case 'purchase_items':
      return {
        id,
        workspaceId,
        purchaseId: toStr(pick(p, 'purchaseId', 'purchase_id')),
        itemId: toStr(pick(p, 'itemId', 'item_id')),
        itemName: toStr(pick(p, 'itemName', 'item_name')),
        sku: toStr(pick(p, 'sku', 'sku')),
        hsnSac: toStr(pick(p, 'hsnSac', 'hsn_sac')),
        unit: toStr(pick(p, 'unit', 'unit'), 'PCS'),
        qty: toNum(pick(p, 'qty', 'qty'), 1),
        rate: toNum(pick(p, 'rate', 'rate'), 0),
        discountPct: toNum(pick(p, 'discountPct', 'discount_pct'), 0),
        gstRate: toNum(pick(p, 'gstRate', 'gst_rate'), 18),
        taxableValue: toNum(pick(p, 'taxableValue', 'taxable_value'), 0),
        cgstAmount: toNum(pick(p, 'cgstAmount', 'cgst_amount'), 0),
        sgstAmount: toNum(pick(p, 'sgstAmount', 'sgst_amount'), 0),
        igstAmount: toNum(pick(p, 'igstAmount', 'igst_amount'), 0),
        lineTotal: toNum(pick(p, 'lineTotal', 'line_total'), 0),
        updatedAt,
        deletedAt,
        version,
      };
    case 'dispatches': {
      const orderId = pick(p, 'orderId', 'order_id');
      const orderItemId = pick(p, 'orderItemId', 'order_item_id');
      return {
        id,
        workspaceId,
        dispatchNumber: toStr(pick(p, 'dispatchNumber', 'dispatch_number')),
        customerId: toStr(pick(p, 'customerId', 'customer_id')),
        customerName: toStr(pick(p, 'customerName', 'customer_name')),
        orderId: orderId ? toStr(orderId) : null,
        orderNumber: toStr(pick(p, 'orderNumber', 'order_number')),
        orderItemId: orderItemId ? toStr(orderItemId) : null,
        itemId: toStr(pick(p, 'itemId', 'item_id')),
        itemName: toStr(pick(p, 'itemName', 'item_name')),
        sku: toStr(pick(p, 'sku', 'sku')),
        unit: toStr(pick(p, 'unit', 'unit'), 'PCS'),
        orderedQty: toNum(pick(p, 'orderedQty', 'ordered_qty'), 0),
        dispatchedQty: toNum(pick(p, 'dispatchedQty', 'dispatched_qty'), 0),
        dispatchDate: toStr(pick(p, 'dispatchDate', 'dispatch_date')),
        transporterName: toStr(pick(p, 'transporterName', 'transporter_name')),
        vehicleNumber: toStr(pick(p, 'vehicleNumber', 'vehicle_number')),
        lrNumber: toStr(pick(p, 'lrNumber', 'lr_number')),
        notes: toStr(pick(p, 'notes', 'notes')),
        updatedAt,
        deletedAt,
        version,
      };
    }
  }
}

function buildExcludedUpdateSet(tableName: SyncEntityTable): Record<string, ReturnType<typeof sql>> {
  const updateSet: Record<string, ReturnType<typeof sql>> = {};
  for (const col of SQL_COLUMNS[tableName]) {
    if (col === 'id' || col === 'workspace_id') continue;
    updateSet[snakeToCamel(col)] = sql`excluded.${sql.identifier(col)}`;
  }
  return updateSet;
}

const EXISTING_CHECK_CHUNK = 200;
const UPSERT_BATCH_SIZE = 100;

export async function restoreWorkspaceFromBackup(
  uid: string,
  email: string,
  displayName: string,
  opts: {
    workspaceId?: string;
    mode: BackupRestoreMode;
    tables: Partial<Record<SyncEntityTable, unknown>>;
  },
): Promise<BackupRestoreResponse> {
  const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
  const ownedWorkspaceIds = new Set(userWorkspaces.map((w) => w.id));
  const workspace = opts.workspaceId
    ? userWorkspaces.find((w) => w.id === opts.workspaceId)
    : userWorkspaces[0];
  if (!workspace) {
    throw new Error('UNAUTHORIZED_WORKSPACE');
  }
  const mode: BackupRestoreMode = opts.mode === 'replace' ? 'replace' : 'merge';
  const serverTime = new Date();
  let restoredCount = 0;
  let skippedCount = 0;

  await db.transaction(async (tx) => {
    if (mode === 'replace') {
      for (const tableName of BACKUP_TABLES) {
        const table = TABLE_MAP[tableName];
        await tx.delete(table).where(eq(table.workspaceId, workspace.id));
      }
    }

    for (const tableName of BACKUP_TABLES) {
      const rawRows = opts.tables[tableName];
      if (!Array.isArray(rawRows)) continue;
      if (rawRows.length > MAX_ROWS_PER_TABLE) {
        throw new Error(`INVALID_BACKUP_SIZE`);
      }

      const table = TABLE_MAP[tableName] as any;
      const normalizedById = new Map<string, Record<string, unknown>>();
      for (const item of rawRows) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          skippedCount++;
          continue;
        }
        const normalized = normalizeRowForTable(
          tableName,
          item as Record<string, unknown>,
          workspace.id,
          serverTime,
        );
        if (!normalized) {
          skippedCount++;
          continue;
        }
        normalizedById.set(String(normalized['id']), normalized);
      }

      const allIds = Array.from(normalizedById.keys());
      if (allIds.length === 0) continue;

      // Batch check existing row owners:
      // - Block IDs belonging to a different user's workspace (cross-tenant security)
      // - Allow moving/updating IDs belonging to another workspace of THIS same user
      const blockedIds = new Set<string>();
      const relocateIds = new Set<string>();
      for (let i = 0; i < allIds.length; i += EXISTING_CHECK_CHUNK) {
        const idChunk = allIds.slice(i, i + EXISTING_CHECK_CHUNK);
        const existingRows = (await tx
          .select({ id: table.id, workspaceId: table.workspaceId })
          .from(table)
          .where(inArray(table.id, idChunk))) as Array<{ id: string; workspaceId: string }>;
        for (const row of existingRows) {
          if (row.workspaceId !== workspace.id) {
            if (ownedWorkspaceIds.has(row.workspaceId)) {
              relocateIds.add(String(row.id));
            } else {
              blockedIds.add(String(row.id));
            }
          }
        }
      }

      const rowsToUpsert: Array<Record<string, unknown>> = [];
      const rowsToRelocate: Array<Record<string, unknown>> = [];
      for (const [id, row] of normalizedById.entries()) {
        if (blockedIds.has(id)) {
          if (tableName === 'business_profiles') {
            // Remap colliding profile IDs (e.g. legacy default profile UUID) to this workspace
            rowsToUpsert.push({
              ...row,
              id: `profile-${workspace.id}`,
              workspaceId: workspace.id,
            });
            continue;
          }
          skippedCount++;
          continue;
        }
        if (relocateIds.has(id)) {
          rowsToRelocate.push(row);
        } else {
          rowsToUpsert.push(row);
        }
      }

      const updateSet = buildExcludedUpdateSet(tableName);
      for (let i = 0; i < rowsToUpsert.length; i += UPSERT_BATCH_SIZE) {
        const batch = rowsToUpsert.slice(i, i + UPSERT_BATCH_SIZE);
        await tx
          .insert(table)
          .values(batch)
          .onConflictDoUpdate({
            target: table.id,
            set: updateSet,
          });
        restoredCount += batch.length;
      }

      const relocateUpdateSet = {
        ...updateSet,
        workspaceId: sql`excluded.${sql.identifier('workspace_id')}`,
      };
      for (let i = 0; i < rowsToRelocate.length; i += UPSERT_BATCH_SIZE) {
        const batch = rowsToRelocate.slice(i, i + UPSERT_BATCH_SIZE);
        await tx
          .insert(table)
          .values(batch)
          .onConflictDoUpdate({
            target: table.id,
            set: relocateUpdateSet,
          });
        restoredCount += batch.length;
      }
    }
  });

  const changes = await readWorkspaceTables(workspace.id);
  const counts = emptyCounts();
  let pulledCount = 0;
  for (const t of BACKUP_TABLES) {
    counts[t] = changes[t].length;
    pulledCount += changes[t].length;
  }

  return {
    workspace,
    serverTime: serverTime.toISOString(),
    pushedCount: restoredCount,
    pulledCount,
    changes,
    mode,
    restoredCount,
    skippedCount,
    counts,
  };
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // unspecified, RFC1918, loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('ff')) return true; // multicast
  const mappedIdx = lower.lastIndexOf('::ffff:');
  if (mappedIdx !== -1) {
    const v4 = lower.slice(mappedIdx + 7);
    if (net.isIPv4(v4)) return isBlockedIpv4(v4);
  }
  return false;
}

function isBlockedIpAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

function maskHostLabel(hostname: string): string {
  const lower = hostname.toLowerCase();
  if (lower.endsWith('.supabase.co') || lower.endsWith('.supabase.com')) {
    const parts = hostname.split('.');
    if (parts.length >= 3) {
      return `***.${parts.slice(-3).join('.')}`;
    }
  }
  if (hostname.length > 24) {
    return `${hostname.slice(0, 6)}...${hostname.slice(-12)}`;
  }
  return hostname;
}

export async function validateExternalPostgresUrl(connectionUrl: string): Promise<{
  parsedUrl: URL;
  sourceType: 'supabase' | 'postgresql';
  hostLabel: string;
  databaseName: string;
}> {
  if (!connectionUrl || typeof connectionUrl !== 'string') {
    throw new Error('INVALID_URL:Please enter a PostgreSQL or Supabase connection URL.');
  }

  const trimmed = connectionUrl.trim();
  if (/\[YOUR-PASSWORD\]/i.test(trimmed)) {
    throw new Error(
      'INVALID_URL:Replace [YOUR-PASSWORD] in the connection string with your actual Supabase database password.',
    );
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error('INVALID_URL:The connection URL format is invalid.');
  }

  if (parsedUrl.protocol !== 'postgres:' && parsedUrl.protocol !== 'postgresql:') {
    throw new Error('INVALID_URL:Connection URL must start with postgresql:// or postgres://.');
  }

  const hostname = parsedUrl.hostname.trim().toLowerCase();
  if (!hostname) {
    throw new Error('INVALID_URL:Connection URL is missing a database host.');
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('BLOCKED_HOST:Private or internal database hosts cannot be accessed directly. Export a JSON backup file instead.');
  }

  // Strip IPv6 brackets for net.isIP check
  const bareHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  if (net.isIP(bareHost)) {
    if (isBlockedIpAddress(bareHost)) {
      throw new Error('BLOCKED_HOST:Private or internal IP addresses cannot be accessed directly. Export a JSON backup file instead.');
    }
  } else {
    let resolved: Array<{ address: string }>;
    try {
      resolved = await dns.lookup(bareHost, { all: true });
    } catch {
      throw new Error('CONNECTION_FAILED:Could not resolve the database hostname. Check the host and try again.');
    }
    if (resolved.length === 0 || resolved.some((r) => isBlockedIpAddress(r.address))) {
      throw new Error('BLOCKED_HOST:That hostname resolves to a private or restricted network address. Export a JSON backup file instead.');
    }
  }

  const isSupabase =
    hostname.includes('supabase.co') || hostname.includes('supabase.com');
  const databaseName = parsedUrl.pathname.replace(/^\//, '') || 'postgres';

  return {
    parsedUrl,
    sourceType: isSupabase ? 'supabase' : 'postgresql',
    hostLabel: maskHostLabel(hostname),
    databaseName,
  };
}

function sanitizePgError(err: unknown, sourceType?: 'supabase' | 'postgresql'): string {
  const raw = err instanceof Error ? err.message : 'Unable to connect to the database.';
  // Never echo passwords or connection URIs in error responses
  if (/password authentication failed/i.test(raw)) {
    return 'Authentication failed. Check your database username and password.';
  }
  if (/self-signed certificate|unable to verify/i.test(raw)) {
    if (sourceType === 'supabase') {
      return 'TLS certificate verification failed. For Supabase, download prod-ca-2021.crt from Project Settings → Database → SSL Configuration and upload it in the Optional CA Certificate field.';
    }
    return 'TLS certificate verification failed for the remote PostgreSQL server. Upload the server CA certificate (.crt / .pem) in the Optional CA Certificate field.';
  }
  if (/timeout|timed out/i.test(raw)) {
    return 'Connection timed out. Verify the host, port, and firewall/pooler settings.';
  }
  if (/ECONNREFUSED|ENOTFOUND|ENETUNREACH|EAI_AGAIN/i.test(raw)) {
    if (sourceType === 'supabase') {
      return 'Unable to reach the Supabase host. If you used the Direct Connection URL (db.*.supabase.co), it is often IPv6-only — switch to the Supabase Session Pooler URL (aws-0-*.pooler.supabase.com:5432) from Project Settings → Database → Connect.';
    }
    return 'Unable to reach the remote database host. Check the host, port, and firewall rules.';
  }
  if (/SSL/i.test(raw)) {
    return 'The remote PostgreSQL server rejected the TLS/SSL connection.';
  }
  if (/postgres(?:ql)?:\/\//i.test(raw)) {
    return 'Could not connect to the remote database.';
  }
  return raw.slice(0, 220);
}

async function createReadOnlyExternalClient(
  connectionUrl: string,
  caCert?: string,
): Promise<{
  client: Client;
  sourceType: 'supabase' | 'postgresql';
  hostLabel: string;
  databaseName: string;
}> {
  const info = await validateExternalPostgresUrl(connectionUrl);
  const ssl = buildTlsOptions(caCert?.trim() || loadConfiguredCaCert(info.parsedUrl.toString()));
  const client = new Client({
    connectionString: stripConflictingSslParams(info.parsedUrl),
    ssl,
    connectionTimeoutMillis: 8000,
    query_timeout: 15000,
    statement_timeout: 15000,
    application_name: 'N3Rah-Ledger-Backup-Restore',
  });

  try {
    await client.connect();
    await client.query('BEGIN TRANSACTION READ ONLY');
  } catch (err) {
    await client.end().catch(() => {});
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, info.sourceType)}`);
  }

  return {
    client,
    sourceType: info.sourceType,
    hostLabel: info.hostLabel,
    databaseName: info.databaseName,
  };
}

export async function previewExternalPostgresBackup(
  connectionUrl: string,
  caCert?: string,
): Promise<ExternalBackupPreviewResponse> {
  const { client, sourceType, hostLabel, databaseName } =
    await createReadOnlyExternalClient(connectionUrl, caCert);

  try {
    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]],
    );
    const existingSet = new Set(tablesRes.rows.map((r) => r.table_name));
    const foundTables: SyncEntityTable[] = [];
    const missingTables: SyncEntityTable[] = [];
    const counts = emptyCounts();
    let totalRecords = 0;

    for (const t of BACKUP_TABLES) {
      if (!existingSet.has(t)) {
        missingTables.push(t);
        continue;
      }
      foundTables.push(t);
      const countRes = await client.query<{ cnt: string }>(
        `SELECT COUNT(*)::text AS cnt FROM "public"."${t}"`,
      );
      const cnt = Math.max(0, Number.parseInt(countRes.rows[0]?.cnt ?? '0', 10) || 0);
      counts[t] = cnt;
      totalRecords += cnt;
    }

    await client.query('ROLLBACK').catch(() => {});

    return {
      sourceType,
      hostLabel,
      databaseName,
      foundTables,
      missingTables,
      counts,
      totalRecords,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, sourceType)}`);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function restoreFromExternalPostgres(
  uid: string,
  email: string,
  displayName: string,
  opts: {
    workspaceId?: string;
    connectionUrl: string;
    caCert?: string;
    mode: BackupRestoreMode;
  },
): Promise<BackupRestoreResponse> {
  const { client, sourceType } = await createReadOnlyExternalClient(
    opts.connectionUrl,
    opts.caCert,
  );
  const fetchedTables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>> = {};

  try {
    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]],
    );
    const existingSet = new Set(tablesRes.rows.map((r) => r.table_name));

    if (existingSet.size === 0) {
      throw new Error('NO_MATCHING_TABLES');
    }

    for (const t of BACKUP_TABLES) {
      if (!existingSet.has(t)) continue;
      const rowsRes = await client.query<Record<string, unknown>>(
        `SELECT * FROM "public"."${t}" LIMIT $1`,
        [MAX_ROWS_PER_TABLE + 1],
      );
      if (rowsRes.rows.length > MAX_ROWS_PER_TABLE) {
        throw new Error('INVALID_BACKUP_SIZE');
      }
      fetchedTables[t] = rowsRes.rows;
    }

    await client.query('ROLLBACK').catch(() => {});
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (
      err instanceof Error &&
      (err.message === 'NO_MATCHING_TABLES' || err.message === 'INVALID_BACKUP_SIZE')
    ) {
      throw err;
    }
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, sourceType)}`);
  } finally {
    await client.end().catch(() => {});
  }

  return restoreWorkspaceFromBackup(uid, email, displayName, {
    workspaceId: opts.workspaceId,
    mode: opts.mode,
    tables: fetchedTables,
  });
}

const EXTERNAL_TABLE_DDL: Record<SyncEntityTable, string> = {
  business_profiles: `
    CREATE TABLE IF NOT EXISTS "public"."business_profiles" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "legal_name" TEXT NOT NULL,
      "trade_name" TEXT NOT NULL DEFAULT '',
      "gstin" TEXT NOT NULL DEFAULT '',
      "state_code" TEXT NOT NULL DEFAULT '27',
      "state_name" TEXT NOT NULL DEFAULT 'Maharashtra',
      "address" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "email" TEXT NOT NULL DEFAULT '',
      "invoice_prefix" TEXT NOT NULL DEFAULT 'INV',
      "order_prefix" TEXT NOT NULL DEFAULT 'SO',
      "terms_notes" TEXT NOT NULL DEFAULT '',
      "bank_account_holder" TEXT NOT NULL DEFAULT '',
      "bank_name" TEXT NOT NULL DEFAULT '',
      "bank_account_number" TEXT NOT NULL DEFAULT '',
      "bank_ifsc" TEXT NOT NULL DEFAULT '',
      "bank_branch" TEXT NOT NULL DEFAULT '',
      "upi_id" TEXT NOT NULL DEFAULT '',
      "logo_data_url" TEXT NOT NULL DEFAULT '',
      "watermark_text" TEXT NOT NULL DEFAULT '',
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  customers: `
    CREATE TABLE IF NOT EXISTS "public"."customers" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "company_name" TEXT NOT NULL DEFAULT '',
      "gstin" TEXT NOT NULL DEFAULT '',
      "state_code" TEXT NOT NULL DEFAULT '27',
      "state_name" TEXT NOT NULL DEFAULT 'Maharashtra',
      "email" TEXT NOT NULL DEFAULT '',
      "phone" TEXT NOT NULL DEFAULT '',
      "billing_address" TEXT NOT NULL DEFAULT '',
      "credit_limit" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  items: `
    CREATE TABLE IF NOT EXISTS "public"."items" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "sku" TEXT NOT NULL,
      "name" TEXT NOT NULL,
      "category" TEXT NOT NULL DEFAULT 'General',
      "hsn_sac" TEXT NOT NULL DEFAULT '8471',
      "unit" TEXT NOT NULL DEFAULT 'PCS',
      "purchase_price" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "selling_price" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
      "stock_qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "reorder_level" DOUBLE PRECISION NOT NULL DEFAULT 10,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  sales_orders: `
    CREATE TABLE IF NOT EXISTS "public"."sales_orders" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "order_number" TEXT NOT NULL,
      "customer_id" TEXT NOT NULL,
      "customer_name" TEXT NOT NULL,
      "order_date" TEXT NOT NULL,
      "expected_date" TEXT NOT NULL DEFAULT '',
      "place_of_supply_code" TEXT NOT NULL DEFAULT '27',
      "tax_mode" TEXT NOT NULL DEFAULT 'INTRA_STATE',
      "status" TEXT NOT NULL DEFAULT 'Draft',
      "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "cgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "grand_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "po_number" TEXT NOT NULL DEFAULT '',
      "po_date" TEXT NOT NULL DEFAULT '',
      "converted_invoice_id" TEXT,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  sales_order_items: `
    CREATE TABLE IF NOT EXISTS "public"."sales_order_items" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "order_id" TEXT NOT NULL,
      "item_id" TEXT NOT NULL,
      "item_name" TEXT NOT NULL,
      "sku" TEXT NOT NULL DEFAULT '',
      "hsn_sac" TEXT NOT NULL DEFAULT '',
      "unit" TEXT NOT NULL DEFAULT 'PCS',
      "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
      "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "discount_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
      "taxable_value" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "cgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "line_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  invoices: `
    CREATE TABLE IF NOT EXISTS "public"."invoices" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "invoice_number" TEXT NOT NULL,
      "customer_id" TEXT NOT NULL,
      "customer_name" TEXT NOT NULL,
      "customer_gstin" TEXT NOT NULL DEFAULT '',
      "place_of_supply_code" TEXT NOT NULL DEFAULT '27',
      "place_of_supply_name" TEXT NOT NULL DEFAULT 'Maharashtra',
      "tax_mode" TEXT NOT NULL DEFAULT 'INTRA_STATE',
      "invoice_date" TEXT NOT NULL,
      "due_date" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'Draft',
      "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "freight_charges" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "freight_gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
      "cgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "round_off" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "grand_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "amount_paid" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "po_number" TEXT NOT NULL DEFAULT '',
      "po_date" TEXT NOT NULL DEFAULT '',
      "eway_bill_number" TEXT NOT NULL DEFAULT '',
      "vehicle_number" TEXT NOT NULL DEFAULT '',
      "source_order_id" TEXT,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  invoice_items: `
    CREATE TABLE IF NOT EXISTS "public"."invoice_items" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "invoice_id" TEXT NOT NULL,
      "item_id" TEXT NOT NULL,
      "item_name" TEXT NOT NULL,
      "sku" TEXT NOT NULL DEFAULT '',
      "hsn_sac" TEXT NOT NULL DEFAULT '',
      "unit" TEXT NOT NULL DEFAULT 'PCS',
      "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
      "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "discount_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
      "taxable_value" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "cgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "line_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  payments: `
    CREATE TABLE IF NOT EXISTS "public"."payments" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "invoice_id" TEXT NOT NULL,
      "invoice_number" TEXT NOT NULL,
      "customer_id" TEXT NOT NULL,
      "customer_name" TEXT NOT NULL,
      "payment_date" TEXT NOT NULL,
      "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "mode" TEXT NOT NULL DEFAULT 'UPI',
      "reference_number" TEXT NOT NULL DEFAULT '',
      "notes" TEXT NOT NULL DEFAULT '',
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  stock_movements: `
    CREATE TABLE IF NOT EXISTS "public"."stock_movements" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "item_id" TEXT NOT NULL,
      "item_name" TEXT NOT NULL,
      "sku" TEXT NOT NULL DEFAULT '',
      "delta_qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "movement_type" TEXT NOT NULL DEFAULT 'ADJUSTMENT',
      "reference_id" TEXT NOT NULL DEFAULT '',
      "note" TEXT NOT NULL DEFAULT '',
      "movement_date" TEXT NOT NULL,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  purchases: `
    CREATE TABLE IF NOT EXISTS "public"."purchases" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "bill_number" TEXT NOT NULL,
      "supplier_name" TEXT NOT NULL,
      "supplier_gstin" TEXT NOT NULL DEFAULT '',
      "supplier_state_code" TEXT NOT NULL DEFAULT '27',
      "supplier_state_name" TEXT NOT NULL DEFAULT 'Maharashtra',
      "tax_mode" TEXT NOT NULL DEFAULT 'INTRA_STATE',
      "bill_date" TEXT NOT NULL,
      "due_date" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'Received',
      "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "cgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "round_off" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "grand_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "amount_paid" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "notes" TEXT NOT NULL DEFAULT '',
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  purchase_items: `
    CREATE TABLE IF NOT EXISTS "public"."purchase_items" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "purchase_id" TEXT NOT NULL,
      "item_id" TEXT NOT NULL,
      "item_name" TEXT NOT NULL,
      "sku" TEXT NOT NULL DEFAULT '',
      "hsn_sac" TEXT NOT NULL DEFAULT '',
      "unit" TEXT NOT NULL DEFAULT 'PCS',
      "qty" DOUBLE PRECISION NOT NULL DEFAULT 1,
      "rate" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "discount_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "gst_rate" DOUBLE PRECISION NOT NULL DEFAULT 18,
      "taxable_value" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "cgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "sgst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "igst_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "line_total" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
  dispatches: `
    CREATE TABLE IF NOT EXISTS "public"."dispatches" (
      "id" TEXT PRIMARY KEY,
      "workspace_id" TEXT NOT NULL,
      "dispatch_number" TEXT NOT NULL,
      "customer_id" TEXT NOT NULL,
      "customer_name" TEXT NOT NULL,
      "order_id" TEXT,
      "order_number" TEXT NOT NULL DEFAULT '',
      "order_item_id" TEXT,
      "item_id" TEXT NOT NULL,
      "item_name" TEXT NOT NULL,
      "sku" TEXT NOT NULL DEFAULT '',
      "unit" TEXT NOT NULL DEFAULT 'PCS',
      "ordered_qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "dispatched_qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
      "dispatch_date" TEXT NOT NULL,
      "transporter_name" TEXT NOT NULL DEFAULT '',
      "vehicle_number" TEXT NOT NULL DEFAULT '',
      "lr_number" TEXT NOT NULL DEFAULT '',
      "notes" TEXT NOT NULL DEFAULT '',
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "deleted_at" TIMESTAMPTZ,
      "version" INTEGER NOT NULL DEFAULT 1
    )`,
};

export async function pushWorkspaceToExternalPostgres(
  uid: string,
  email: string,
  displayName: string,
  opts: {
    workspaceId?: string;
    connectionUrl: string;
    caCert?: string;
    mode: BackupRestoreMode;
    createMissingTables?: boolean;
  },
): Promise<ExternalBackupPushResponse> {
  const workspace = await resolveWorkspace(uid, email, displayName, opts.workspaceId);
  const mode: BackupRestoreMode = opts.mode === 'replace' ? 'replace' : 'merge';
  const createMissingTables = opts.createMissingTables !== false;
  const info = await validateExternalPostgresUrl(opts.connectionUrl);
  const ssl = buildTlsOptions(opts.caCert?.trim() || loadConfiguredCaCert(info.parsedUrl.toString()));
  const sourceTables = await readWorkspaceTables(workspace.id);

  const client = new Client({
    connectionString: stripConflictingSslParams(info.parsedUrl),
    ssl,
    connectionTimeoutMillis: 8000,
    query_timeout: 30000,
    statement_timeout: 30000,
    application_name: 'N3Rah-Ledger-Backup-Push',
  });

  const createdTables: SyncEntityTable[] = [];
  const counts = emptyCounts();
  let pushedCount = 0;

  try {
    await client.connect();
    await client.query('BEGIN');

    const tablesRes = await client.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]],
    );
    const existingSet = new Set(tablesRes.rows.map((r) => r.table_name));

    for (const tableName of BACKUP_TABLES) {
      if (!existingSet.has(tableName)) {
        if (!createMissingTables) {
          continue;
        }
        await client.query(EXTERNAL_TABLE_DDL[tableName]);
        createdTables.push(tableName);
        existingSet.add(tableName);
      }

      if (mode === 'replace') {
        await client.query(`DELETE FROM "public"."${tableName}"`);
      }

      const rows = sourceTables[tableName];
      if (rows.length === 0) continue;

      const cols = SQL_COLUMNS[tableName];
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const placeholders = cols.map((_c, idx) => `$${idx + 1}`).join(', ');
      const updateSet = cols
        .filter((c) => c !== 'id')
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(', ');
      const upsertSql = `INSERT INTO "public"."${tableName}" (${colList}) VALUES (${placeholders}) ON CONFLICT ("id") DO UPDATE SET ${updateSet}`;

      for (const row of rows) {
        const params = cols.map((col) => {
          const camel = snakeToCamel(col);
          const value = row[camel] ?? row[col];
          return value === undefined ? null : value;
        });
        await client.query(upsertSql, params);
        counts[tableName]++;
        pushedCount++;
      }
    }

    if (existingSet.size === 0) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error('NO_MATCHING_TABLES');
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err instanceof Error && err.message === 'NO_MATCHING_TABLES') {
      throw err;
    }
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, info.sourceType)}`);
  } finally {
    await client.end().catch(() => {});
  }

  return {
    sourceType: info.sourceType,
    hostLabel: info.hostLabel,
    databaseName: info.databaseName,
    mode,
    createdTables,
    pushedCount,
    counts,
  };
}
