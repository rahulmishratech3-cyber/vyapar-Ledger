import initSqlJs, { type Database } from 'sql.js';
import { loadSqliteSnapshot, saveSqliteSnapshot } from './idbPersist';
import {
  computeLineTax,
  getPurchaseTaxMode,
  getStateName,
  resolveSupplierStateCode,
  round2,
  splitGstAmount,
  UP_STATE_CODE,
  type BusinessProfile,
  type Customer,
  type DispatchRecord,
  type InventoryItem,
  type Invoice,
  type InvoiceItem,
  type InvoiceStatus,
  type LineItemDraft,
  type OrderStatus,
  type PaymentRecord,
  type PurchaseBill,
  type PurchaseItem,
  type PurchaseStatus,
  type SalesOrder,
  type SalesOrderItem,
  type StockMovement,
  type StockMovementType,
  type SyncEntityTable,
  type SyncMutation,
  type SyncPayloadResponse,
} from '../types/ledger';

let dbInstance: Database | null = null;

function nowIso(): string {
  return new Date().toISOString();
}

export function newUuid(): string {
  return crypto.randomUUID();
}

function createSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS business_profiles (
      id TEXT PRIMARY KEY,
      legal_name TEXT NOT NULL,
      trade_name TEXT NOT NULL,
      gstin TEXT NOT NULL,
      state_code TEXT NOT NULL,
      state_name TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      invoice_prefix TEXT NOT NULL,
      order_prefix TEXT NOT NULL,
      terms_notes TEXT NOT NULL,
      bank_account_holder TEXT NOT NULL DEFAULT '',
      bank_name TEXT NOT NULL DEFAULT '',
      bank_account_number TEXT NOT NULL DEFAULT '',
      bank_ifsc TEXT NOT NULL DEFAULT '',
      bank_branch TEXT NOT NULL DEFAULT '',
      upi_id TEXT NOT NULL DEFAULT '',
      logo_data_url TEXT NOT NULL DEFAULT '',
      watermark_text TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_name TEXT NOT NULL,
      gstin TEXT NOT NULL,
      state_code TEXT NOT NULL,
      state_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      billing_address TEXT NOT NULL,
      credit_limit REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      hsn_sac TEXT NOT NULL,
      unit TEXT NOT NULL,
      purchase_price REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      stock_qty REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 10,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sales_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      order_date TEXT NOT NULL,
      expected_date TEXT NOT NULL,
      place_of_supply_code TEXT NOT NULL,
      tax_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      cgst_total REAL NOT NULL DEFAULT 0,
      sgst_total REAL NOT NULL DEFAULT 0,
      igst_total REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      po_number TEXT NOT NULL DEFAULT '',
      po_date TEXT NOT NULL DEFAULT '',
      converted_invoice_id TEXT,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sales_order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      hsn_sac TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1,
      rate REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      taxable_value REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_gstin TEXT NOT NULL,
      place_of_supply_code TEXT NOT NULL,
      place_of_supply_name TEXT NOT NULL,
      tax_mode TEXT NOT NULL,
      invoice_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      freight_charges REAL NOT NULL DEFAULT 0,
      freight_gst_rate REAL NOT NULL DEFAULT 18,
      cgst_total REAL NOT NULL DEFAULT 0,
      sgst_total REAL NOT NULL DEFAULT 0,
      igst_total REAL NOT NULL DEFAULT 0,
      round_off REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      po_number TEXT NOT NULL DEFAULT '',
      po_date TEXT NOT NULL DEFAULT '',
      eway_bill_number TEXT NOT NULL DEFAULT '',
      vehicle_number TEXT NOT NULL DEFAULT '',
      source_order_id TEXT,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      hsn_sac TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1,
      rate REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      taxable_value REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      mode TEXT NOT NULL,
      reference_number TEXT NOT NULL,
      notes TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      delta_qty REAL NOT NULL DEFAULT 0,
      movement_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      note TEXT NOT NULL,
      movement_date TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id TEXT PRIMARY KEY,
      bill_number TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      supplier_gstin TEXT NOT NULL,
      supplier_state_code TEXT NOT NULL,
      supplier_state_name TEXT NOT NULL,
      tax_mode TEXT NOT NULL,
      bill_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL,
      subtotal REAL NOT NULL DEFAULT 0,
      cgst_total REAL NOT NULL DEFAULT 0,
      sgst_total REAL NOT NULL DEFAULT 0,
      igst_total REAL NOT NULL DEFAULT 0,
      round_off REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS purchase_items (
      id TEXT PRIMARY KEY,
      purchase_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      sku TEXT NOT NULL,
      hsn_sac TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty REAL NOT NULL DEFAULT 1,
      rate REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 18,
      taxable_value REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS dispatches (
      id TEXT PRIMARY KEY,
      dispatch_number TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      order_id TEXT,
      order_number TEXT NOT NULL DEFAULT '',
      order_item_id TEXT,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'PCS',
      ordered_qty REAL NOT NULL DEFAULT 0,
      dispatched_qty REAL NOT NULL DEFAULT 0,
      dispatch_date TEXT NOT NULL,
      transporter_name TEXT NOT NULL DEFAULT '',
      vehicle_number TEXT NOT NULL DEFAULT '',
      lr_number TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS sync_outbox (
      id TEXT PRIMARY KEY,
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      queued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const profileCols = new Set(
    queryRows<{ name: string }>(db, `PRAGMA table_info(business_profiles)`).map((c) => c.name),
  );
  const newProfileCols = [
    'bank_account_holder',
    'bank_name',
    'bank_account_number',
    'bank_ifsc',
    'bank_branch',
    'upi_id',
    'logo_data_url',
    'watermark_text',
  ];
  for (const col of newProfileCols) {
    if (!profileCols.has(col)) {
      db.run(`ALTER TABLE business_profiles ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
    }
  }

  const orderCols = new Set(
    queryRows<{ name: string }>(db, `PRAGMA table_info(sales_orders)`).map((c) => c.name),
  );
  if (!orderCols.has('po_number')) {
    db.run(`ALTER TABLE sales_orders ADD COLUMN po_number TEXT NOT NULL DEFAULT ''`);
  }
  if (!orderCols.has('po_date')) {
    db.run(`ALTER TABLE sales_orders ADD COLUMN po_date TEXT NOT NULL DEFAULT ''`);
  }

  const invoiceCols = new Set(
    queryRows<{ name: string }>(db, `PRAGMA table_info(invoices)`).map((c) => c.name),
  );
  if (!invoiceCols.has('freight_charges')) {
    db.run(`ALTER TABLE invoices ADD COLUMN freight_charges REAL NOT NULL DEFAULT 0`);
  }
  if (!invoiceCols.has('freight_gst_rate')) {
    db.run(`ALTER TABLE invoices ADD COLUMN freight_gst_rate REAL NOT NULL DEFAULT 18`);
  }
  for (const col of ['po_number', 'po_date', 'eway_bill_number', 'vehicle_number']) {
    if (!invoiceCols.has(col)) {
      db.run(`ALTER TABLE invoices ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
    }
  }
}

function queryRows<T>(db: Database, sqlStr: string, params: unknown[] = []): T[] {
  const stmt = db.prepare(sqlStr);
  stmt.bind(params as (string | number | null | Uint8Array)[]);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

function queueOutbox(
  db: Database,
  tableName: SyncEntityTable,
  recordId: string,
  payload: Record<string, unknown>,
): void {
  db.run(
    `DELETE FROM sync_outbox WHERE table_name = ? AND record_id = ?`,
    [tableName, recordId],
  );
  db.run(
    `INSERT INTO sync_outbox (id, table_name, record_id, payload_json, queued_at) VALUES (?, ?, ?, ?, ?)`,
    [newUuid(), tableName, recordId, JSON.stringify(payload), nowIso()],
  );
}

function createEmptyProfile(): BusinessProfile {
  return {
    id: newUuid(),
    legalName: '',
    tradeName: '',
    gstin: '',
    stateCode: UP_STATE_CODE,
    stateName: getStateName(UP_STATE_CODE),
    address: '',
    phone: '',
    email: '',
    invoicePrefix: 'INV',
    orderPrefix: 'SO',
    termsNotes: '',
    bankAccountHolder: '',
    bankName: '',
    bankAccountNumber: '',
    bankIfsc: '',
    bankBranch: '',
    upiId: '',
    logoDataUrl: '',
    watermarkText: '',
    updatedAt: nowIso(),
    deletedAt: null,
    version: 1,
  };
}

function clearEwbDraftStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('vyaparledger_ewb_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

function wipeAllLedgerTables(db: Database): void {
  db.run('BEGIN TRANSACTION');
  try {
    db.run(`DELETE FROM dispatches`);
    db.run(`DELETE FROM purchase_items`);
    db.run(`DELETE FROM purchases`);
    db.run(`DELETE FROM stock_movements`);
    db.run(`DELETE FROM payments`);
    db.run(`DELETE FROM invoice_items`);
    db.run(`DELETE FROM invoices`);
    db.run(`DELETE FROM sales_order_items`);
    db.run(`DELETE FROM sales_orders`);
    db.run(`DELETE FROM items`);
    db.run(`DELETE FROM customers`);
    db.run(`DELETE FROM business_profiles`);
    db.run(`DELETE FROM sync_outbox`);
    db.run(`DELETE FROM sync_meta WHERE key IN ('last_synced_at', 'active_workspace_id')`);
    insertProfileRow(db, createEmptyProfile(), false);
    db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('purged_hardcoded_seed_v1', '1')`);
    db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('purged_all_data_v2', '1')`);
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  clearEwbDraftStorage();
}

function purgeHardcodedSeedDataAndEnsureProfile(db: Database): void {
  const purgedAllFlag = queryRows<{ value: string }>(
    db,
    `SELECT value FROM sync_meta WHERE key = 'purged_all_data_v2'`,
  );

  if (purgedAllFlag.length === 0) {
    // Only mark the migration flag without destroying existing user records
    db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('purged_all_data_v2', '1')`);
  }

  const existingProfile = queryRows<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM business_profiles WHERE deleted_at IS NULL`,
  );
  if ((existingProfile[0]?.cnt ?? 0) === 0) {
    insertProfileRow(db, createEmptyProfile(), false);
  }
}

function insertProfileRow(db: Database, p: BusinessProfile, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO business_profiles (
      id, legal_name, trade_name, gstin, state_code, state_name, address, phone, email,
      invoice_prefix, order_prefix, terms_notes,
      bank_account_holder, bank_name, bank_account_number, bank_ifsc, bank_branch, upi_id,
      logo_data_url, watermark_text,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.id,
      p.legalName,
      p.tradeName,
      p.gstin,
      p.stateCode,
      p.stateName,
      p.address,
      p.phone,
      p.email,
      p.invoicePrefix,
      p.orderPrefix,
      p.termsNotes,
      p.bankAccountHolder,
      p.bankName,
      p.bankAccountNumber,
      p.bankIfsc,
      p.bankBranch,
      p.upiId,
      p.logoDataUrl,
      p.watermarkText,
      p.updatedAt,
      p.deletedAt,
      p.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'business_profiles', p.id, p as unknown as Record<string, unknown>);
}

function insertCustomerRow(db: Database, c: Customer, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO customers (
      id, name, company_name, gstin, state_code, state_name, email, phone,
      billing_address, credit_limit, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      c.id,
      c.name,
      c.companyName,
      c.gstin,
      c.stateCode,
      c.stateName,
      c.email,
      c.phone,
      c.billingAddress,
      c.creditLimit,
      c.updatedAt,
      c.deletedAt,
      c.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'customers', c.id, c as unknown as Record<string, unknown>);
}

function insertItemRow(db: Database, item: InventoryItem, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO items (
      id, sku, name, category, hsn_sac, unit, purchase_price, selling_price,
      gst_rate, stock_qty, reorder_level, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.sku,
      item.name,
      item.category,
      item.hsnSac,
      item.unit,
      item.purchasePrice,
      item.sellingPrice,
      item.gstRate,
      item.stockQty,
      item.reorderLevel,
      item.updatedAt,
      item.deletedAt,
      item.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'items', item.id, item as unknown as Record<string, unknown>);
}

function insertOrderRow(db: Database, o: SalesOrder, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO sales_orders (
      id, order_number, customer_id, customer_name, order_date, expected_date,
      place_of_supply_code, tax_mode, status, subtotal, cgst_total, sgst_total,
      igst_total, grand_total, notes, po_number, po_date, converted_invoice_id,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      o.id,
      o.orderNumber,
      o.customerId,
      o.customerName,
      o.orderDate,
      o.expectedDate,
      o.placeOfSupplyCode,
      o.taxMode,
      o.status,
      o.subtotal,
      o.cgstTotal,
      o.sgstTotal,
      o.igstTotal,
      o.grandTotal,
      o.notes,
      o.poNumber ?? '',
      o.poDate ?? '',
      o.convertedInvoiceId,
      o.updatedAt,
      o.deletedAt,
      o.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'sales_orders', o.id, o as unknown as Record<string, unknown>);
}

function insertOrderItemRow(db: Database, oi: SalesOrderItem, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO sales_order_items (
      id, order_id, item_id, item_name, sku, hsn_sac, unit, qty, rate, discount_pct,
      gst_rate, taxable_value, cgst_amount, sgst_amount, igst_amount, line_total,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      oi.id,
      oi.orderId,
      oi.itemId,
      oi.itemName,
      oi.sku,
      oi.hsnSac,
      oi.unit,
      oi.qty,
      oi.rate,
      oi.discountPct,
      oi.gstRate,
      oi.taxableValue,
      oi.cgstAmount,
      oi.sgstAmount,
      oi.igstAmount,
      oi.lineTotal,
      oi.updatedAt,
      oi.deletedAt,
      oi.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'sales_order_items', oi.id, oi as unknown as Record<string, unknown>);
}

function insertInvoiceRow(db: Database, inv: Invoice, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO invoices (
      id, invoice_number, customer_id, customer_name, customer_gstin,
      place_of_supply_code, place_of_supply_name, tax_mode, invoice_date, due_date,
      status, subtotal, freight_charges, freight_gst_rate, cgst_total, sgst_total, igst_total,
      round_off, grand_total, amount_paid, notes, po_number, po_date, eway_bill_number, vehicle_number,
      source_order_id, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      inv.id,
      inv.invoiceNumber,
      inv.customerId,
      inv.customerName,
      inv.customerGstin,
      inv.placeOfSupplyCode,
      inv.placeOfSupplyName,
      inv.taxMode,
      inv.invoiceDate,
      inv.dueDate,
      inv.status,
      inv.subtotal,
      inv.freightCharges ?? 0,
      inv.freightGstRate ?? 18,
      inv.cgstTotal,
      inv.sgstTotal,
      inv.igstTotal,
      inv.roundOff,
      inv.grandTotal,
      inv.amountPaid,
      inv.notes,
      inv.poNumber ?? '',
      inv.poDate ?? '',
      inv.ewayBillNumber ?? '',
      inv.vehicleNumber ?? '',
      inv.sourceOrderId,
      inv.updatedAt,
      inv.deletedAt,
      inv.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'invoices', inv.id, inv as unknown as Record<string, unknown>);
}

function insertInvoiceItemRow(db: Database, ii: InvoiceItem, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO invoice_items (
      id, invoice_id, item_id, item_name, sku, hsn_sac, unit, qty, rate, discount_pct,
      gst_rate, taxable_value, cgst_amount, sgst_amount, igst_amount, line_total,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      ii.id,
      ii.invoiceId,
      ii.itemId,
      ii.itemName,
      ii.sku,
      ii.hsnSac,
      ii.unit,
      ii.qty,
      ii.rate,
      ii.discountPct,
      ii.gstRate,
      ii.taxableValue,
      ii.cgstAmount,
      ii.sgstAmount,
      ii.igstAmount,
      ii.lineTotal,
      ii.updatedAt,
      ii.deletedAt,
      ii.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'invoice_items', ii.id, ii as unknown as Record<string, unknown>);
}

function insertPaymentRow(db: Database, p: PaymentRecord, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO payments (
      id, invoice_id, invoice_number, customer_id, customer_name, payment_date,
      amount, mode, reference_number, notes, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      p.id,
      p.invoiceId,
      p.invoiceNumber,
      p.customerId,
      p.customerName,
      p.paymentDate,
      p.amount,
      p.mode,
      p.referenceNumber,
      p.notes,
      p.updatedAt,
      p.deletedAt,
      p.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'payments', p.id, p as unknown as Record<string, unknown>);
}

function insertStockMovementRow(db: Database, sm: StockMovement, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO stock_movements (
      id, item_id, item_name, sku, delta_qty, movement_type, reference_id,
      note, movement_date, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      sm.id,
      sm.itemId,
      sm.itemName,
      sm.sku,
      sm.deltaQty,
      sm.movementType,
      sm.referenceId,
      sm.note,
      sm.movementDate,
      sm.updatedAt,
      sm.deletedAt,
      sm.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'stock_movements', sm.id, sm as unknown as Record<string, unknown>);
}

function insertPurchaseRow(db: Database, pb: PurchaseBill, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO purchases (
      id, bill_number, supplier_name, supplier_gstin, supplier_state_code, supplier_state_name,
      tax_mode, bill_date, due_date, status, subtotal, cgst_total, sgst_total, igst_total,
      round_off, grand_total, amount_paid, notes, updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      pb.id,
      pb.billNumber,
      pb.supplierName,
      pb.supplierGstin,
      pb.supplierStateCode,
      pb.supplierStateName,
      pb.taxMode,
      pb.billDate,
      pb.dueDate,
      pb.status,
      pb.subtotal,
      pb.cgstTotal,
      pb.sgstTotal,
      pb.igstTotal,
      pb.roundOff,
      pb.grandTotal,
      pb.amountPaid,
      pb.notes,
      pb.updatedAt,
      pb.deletedAt,
      pb.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'purchases', pb.id, pb as unknown as Record<string, unknown>);
}

function insertPurchaseItemRow(db: Database, pi: PurchaseItem, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO purchase_items (
      id, purchase_id, item_id, item_name, sku, hsn_sac, unit, qty, rate, discount_pct,
      gst_rate, taxable_value, cgst_amount, sgst_amount, igst_amount, line_total,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      pi.id,
      pi.purchaseId,
      pi.itemId,
      pi.itemName,
      pi.sku,
      pi.hsnSac,
      pi.unit,
      pi.qty,
      pi.rate,
      pi.discountPct,
      pi.gstRate,
      pi.taxableValue,
      pi.cgstAmount,
      pi.sgstAmount,
      pi.igstAmount,
      pi.lineTotal,
      pi.updatedAt,
      pi.deletedAt,
      pi.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'purchase_items', pi.id, pi as unknown as Record<string, unknown>);
}

function insertDispatchRow(db: Database, d: DispatchRecord, enqueue: boolean): void {
  db.run(
    `INSERT OR REPLACE INTO dispatches (
      id, dispatch_number, customer_id, customer_name, order_id, order_number,
      order_item_id, item_id, item_name, sku, unit, ordered_qty, dispatched_qty,
      dispatch_date, transporter_name, vehicle_number, lr_number, notes,
      updated_at, deleted_at, version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      d.id,
      d.dispatchNumber,
      d.customerId,
      d.customerName,
      d.orderId,
      d.orderNumber,
      d.orderItemId,
      d.itemId,
      d.itemName,
      d.sku,
      d.unit,
      d.orderedQty,
      d.dispatchedQty,
      d.dispatchDate,
      d.transporterName,
      d.vehicleNumber,
      d.lrNumber,
      d.notes,
      d.updatedAt,
      d.deletedAt,
      d.version,
    ],
  );
  if (enqueue) queueOutbox(db, 'dispatches', d.id, d as unknown as Record<string, unknown>);
}

async function persistDb(db: Database): Promise<void> {
  const bytes = db.export();
  await saveSqliteSnapshot(bytes);
}

let sqlJsModule: Awaited<ReturnType<typeof initSqlJs>> | null = null;

async function getSqlJs() {
  if (!sqlJsModule) {
    sqlJsModule = await initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    });
  }
  return sqlJsModule;
}

export async function initLocalSqlite(): Promise<Database> {
  if (dbInstance) return dbInstance;
  const SQL = await getSqlJs();
  const saved = await loadSqliteSnapshot();
  dbInstance = saved ? new SQL.Database(saved) : new SQL.Database();
  createSchema(dbInstance);
  purgeHardcodedSeedDataAndEnsureProfile(dbInstance);
  await persistDb(dbInstance);
  return dbInstance;
}

function getDb(): Database {
  if (!dbInstance) {
    throw new Error('Local SQLite database has not been initialized yet.');
  }
  return dbInstance;
}

export interface LocalLedgerSnapshot {
  profile: BusinessProfile;
  customers: Customer[];
  items: InventoryItem[];
  orders: SalesOrder[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  purchases: PurchaseBill[];
  stockMovements: StockMovement[];
  dispatches: DispatchRecord[];
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  activeWorkspaceId: string | null;
}

export function readLedgerSnapshot(): LocalLedgerSnapshot {
  const db = getDb();

  const profileRows = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM business_profiles WHERE deleted_at IS NULL LIMIT 1`,
  );
  const pRow = profileRows[0];
  const profile: BusinessProfile = pRow
    ? {
        id: String(pRow['id']),
        legalName: String(pRow['legal_name']),
        tradeName: String(pRow['trade_name']),
        gstin: String(pRow['gstin']),
        stateCode: String(pRow['state_code']),
        stateName: String(pRow['state_name']),
        address: String(pRow['address']),
        phone: String(pRow['phone']),
        email: String(pRow['email']),
        invoicePrefix: String(pRow['invoice_prefix']),
        orderPrefix: String(pRow['order_prefix']),
        termsNotes: String(pRow['terms_notes']),
        bankAccountHolder: String(pRow['bank_account_holder'] ?? ''),
        bankName: String(pRow['bank_name'] ?? ''),
        bankAccountNumber: String(pRow['bank_account_number'] ?? ''),
        bankIfsc: String(pRow['bank_ifsc'] ?? ''),
        bankBranch: String(pRow['bank_branch'] ?? ''),
        upiId: String(pRow['upi_id'] ?? ''),
        logoDataUrl: String(pRow['logo_data_url'] ?? ''),
        watermarkText: String(pRow['watermark_text'] ?? ''),
        updatedAt: String(pRow['updated_at']),
        deletedAt: pRow['deleted_at'] ? String(pRow['deleted_at']) : null,
        version: Number(pRow['version']),
      }
    : createEmptyProfile();

  const customers = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM customers WHERE deleted_at IS NULL ORDER BY company_name, name`,
  ).map((r) => ({
    id: String(r['id']),
    name: String(r['name']),
    companyName: String(r['company_name']),
    gstin: String(r['gstin']),
    stateCode: String(r['state_code']),
    stateName: String(r['state_name']),
    email: String(r['email']),
    phone: String(r['phone']),
    billingAddress: String(r['billing_address']),
    creditLimit: Number(r['credit_limit']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const items = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM items WHERE deleted_at IS NULL ORDER BY name`,
  ).map((r) => ({
    id: String(r['id']),
    sku: String(r['sku']),
    name: String(r['name']),
    category: String(r['category']),
    hsnSac: String(r['hsn_sac']),
    unit: String(r['unit']),
    purchasePrice: Number(r['purchase_price']),
    sellingPrice: Number(r['selling_price']),
    gstRate: Number(r['gst_rate']),
    stockQty: Number(r['stock_qty']),
    reorderLevel: Number(r['reorder_level']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const orderItemsAll = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM sales_order_items WHERE deleted_at IS NULL`,
  ).map((r) => ({
    id: String(r['id']),
    orderId: String(r['order_id']),
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku']),
    hsnSac: String(r['hsn_sac']),
    unit: String(r['unit']),
    qty: Number(r['qty']),
    rate: Number(r['rate']),
    discountPct: Number(r['discount_pct']),
    gstRate: Number(r['gst_rate']),
    taxableValue: Number(r['taxable_value']),
    cgstAmount: Number(r['cgst_amount']),
    sgstAmount: Number(r['sgst_amount']),
    igstAmount: Number(r['igst_amount']),
    lineTotal: Number(r['line_total']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const orders = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM sales_orders WHERE deleted_at IS NULL ORDER BY order_date DESC, order_number DESC`,
  ).map((r) => {
    const id = String(r['id']);
    return {
      id,
      orderNumber: String(r['order_number']),
      customerId: String(r['customer_id']),
      customerName: String(r['customer_name']),
      orderDate: String(r['order_date']),
      expectedDate: String(r['expected_date']),
      placeOfSupplyCode: String(r['place_of_supply_code']),
      taxMode: String(r['tax_mode']) as SalesOrder['taxMode'],
      status: String(r['status']) as OrderStatus,
      subtotal: Number(r['subtotal']),
      cgstTotal: Number(r['cgst_total']),
      sgstTotal: Number(r['sgst_total']),
      igstTotal: Number(r['igst_total']),
      grandTotal: Number(r['grand_total']),
      notes: String(r['notes']),
      poNumber: String(r['po_number'] ?? ''),
      poDate: String(r['po_date'] ?? ''),
      convertedInvoiceId: r['converted_invoice_id'] ? String(r['converted_invoice_id']) : null,
      updatedAt: String(r['updated_at']),
      deletedAt: null,
      version: Number(r['version']),
      items: orderItemsAll.filter((oi) => oi.orderId === id),
    };
  });

  const invoiceItemsAll = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM invoice_items WHERE deleted_at IS NULL`,
  ).map((r) => ({
    id: String(r['id']),
    invoiceId: String(r['invoice_id']),
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku']),
    hsnSac: String(r['hsn_sac']),
    unit: String(r['unit']),
    qty: Number(r['qty']),
    rate: Number(r['rate']),
    discountPct: Number(r['discount_pct']),
    gstRate: Number(r['gst_rate']),
    taxableValue: Number(r['taxable_value']),
    cgstAmount: Number(r['cgst_amount']),
    sgstAmount: Number(r['sgst_amount']),
    igstAmount: Number(r['igst_amount']),
    lineTotal: Number(r['line_total']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const invoices = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM invoices WHERE deleted_at IS NULL ORDER BY invoice_date DESC, invoice_number DESC`,
  ).map((r) => {
    const id = String(r['id']);
    return {
      id,
      invoiceNumber: String(r['invoice_number']),
      customerId: String(r['customer_id']),
      customerName: String(r['customer_name']),
      customerGstin: String(r['customer_gstin']),
      placeOfSupplyCode: String(r['place_of_supply_code']),
      placeOfSupplyName: String(r['place_of_supply_name']),
      taxMode: String(r['tax_mode']) as Invoice['taxMode'],
      invoiceDate: String(r['invoice_date']),
      dueDate: String(r['due_date']),
      status: String(r['status']) as InvoiceStatus,
      subtotal: Number(r['subtotal']),
      freightCharges: Number(r['freight_charges'] ?? 0),
      freightGstRate: Number(r['freight_gst_rate'] ?? 18),
      cgstTotal: Number(r['cgst_total']),
      sgstTotal: Number(r['sgst_total']),
      igstTotal: Number(r['igst_total']),
      roundOff: Number(r['round_off']),
      grandTotal: Number(r['grand_total']),
      amountPaid: Number(r['amount_paid']),
      notes: String(r['notes']),
      poNumber: String(r['po_number'] ?? ''),
      poDate: String(r['po_date'] ?? ''),
      ewayBillNumber: String(r['eway_bill_number'] ?? ''),
      vehicleNumber: String(r['vehicle_number'] ?? ''),
      sourceOrderId: r['source_order_id'] ? String(r['source_order_id']) : null,
      updatedAt: String(r['updated_at']),
      deletedAt: null,
      version: Number(r['version']),
      items: invoiceItemsAll.filter((ii) => ii.invoiceId === id),
    };
  });

  const payments = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM payments WHERE deleted_at IS NULL ORDER BY payment_date DESC`,
  ).map((r) => ({
    id: String(r['id']),
    invoiceId: String(r['invoice_id']),
    invoiceNumber: String(r['invoice_number']),
    customerId: String(r['customer_id']),
    customerName: String(r['customer_name']),
    paymentDate: String(r['payment_date']),
    amount: Number(r['amount']),
    mode: String(r['mode']) as PaymentRecord['mode'],
    referenceNumber: String(r['reference_number']),
    notes: String(r['notes']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const stockMovements = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM stock_movements WHERE deleted_at IS NULL ORDER BY movement_date DESC, updated_at DESC`,
  ).map((r) => ({
    id: String(r['id']),
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku']),
    deltaQty: Number(r['delta_qty']),
    movementType: String(r['movement_type']) as StockMovementType,
    referenceId: String(r['reference_id']),
    note: String(r['note']),
    movementDate: String(r['movement_date']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const purchaseItemsAll = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM purchase_items WHERE deleted_at IS NULL`,
  ).map((r) => ({
    id: String(r['id']),
    purchaseId: String(r['purchase_id']),
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku']),
    hsnSac: String(r['hsn_sac']),
    unit: String(r['unit']),
    qty: Number(r['qty']),
    rate: Number(r['rate']),
    discountPct: Number(r['discount_pct']),
    gstRate: Number(r['gst_rate']),
    taxableValue: Number(r['taxable_value']),
    cgstAmount: Number(r['cgst_amount']),
    sgstAmount: Number(r['sgst_amount']),
    igstAmount: Number(r['igst_amount']),
    lineTotal: Number(r['line_total']),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version']),
  }));

  const purchases = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM purchases WHERE deleted_at IS NULL ORDER BY bill_date DESC, bill_number DESC`,
  ).map((r) => {
    const id = String(r['id']);
    const supplierGstin = String(r['supplier_gstin']);
    const supplierStateCode = resolveSupplierStateCode(
      String(r['supplier_state_code']),
      supplierGstin,
      UP_STATE_CODE,
    );
    const taxMode = getPurchaseTaxMode(supplierStateCode, supplierGstin);
    const rawItems = purchaseItemsAll.filter((pi) => pi.purchaseId === id);
    const normalizedItems = rawItems.map((pi) => {
      const lineTotalTax = round2(pi.cgstAmount + pi.sgstAmount + pi.igstAmount);
      const split = splitGstAmount(lineTotalTax, taxMode);
      return {
        ...pi,
        cgstAmount: split.cgst,
        sgstAmount: split.sgst,
        igstAmount: split.igst,
      };
    });
    const billTotalTax = round2(
      Number(r['cgst_total']) + Number(r['sgst_total']) + Number(r['igst_total']),
    );
    const billSplit = splitGstAmount(billTotalTax, taxMode);
    return {
      id,
      billNumber: String(r['bill_number']),
      supplierName: String(r['supplier_name']),
      supplierGstin,
      supplierStateCode,
      supplierStateName: getStateName(supplierStateCode),
      taxMode,
      billDate: String(r['bill_date']),
      dueDate: String(r['due_date']),
      status: String(r['status']) as PurchaseStatus,
      subtotal: Number(r['subtotal']),
      cgstTotal: billSplit.cgst,
      sgstTotal: billSplit.sgst,
      igstTotal: billSplit.igst,
      roundOff: Number(r['round_off']),
      grandTotal: Number(r['grand_total']),
      amountPaid: Number(r['amount_paid']),
      notes: String(r['notes']),
      updatedAt: String(r['updated_at']),
      deletedAt: null,
      version: Number(r['version']),
      items: normalizedItems,
    };
  });

  const dispatches = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM dispatches WHERE deleted_at IS NULL ORDER BY dispatch_date DESC, dispatch_number DESC`,
  ).map((r) => ({
    id: String(r['id']),
    dispatchNumber: String(r['dispatch_number']),
    customerId: String(r['customer_id']),
    customerName: String(r['customer_name']),
    orderId: r['order_id'] ? String(r['order_id']) : null,
    orderNumber: String(r['order_number'] ?? ''),
    orderItemId: r['order_item_id'] ? String(r['order_item_id']) : null,
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku'] ?? ''),
    unit: String(r['unit'] ?? 'PCS'),
    orderedQty: Number(r['ordered_qty'] ?? 0),
    dispatchedQty: Number(r['dispatched_qty'] ?? 0),
    dispatchDate: String(r['dispatch_date']),
    transporterName: String(r['transporter_name'] ?? ''),
    vehicleNumber: String(r['vehicle_number'] ?? ''),
    lrNumber: String(r['lr_number'] ?? ''),
    notes: String(r['notes'] ?? ''),
    updatedAt: String(r['updated_at']),
    deletedAt: null,
    version: Number(r['version'] ?? 1),
  }));

  const outboxCount = queryRows<{ cnt: number }>(db, `SELECT COUNT(*) AS cnt FROM sync_outbox`)[0]?.cnt ?? 0;
  const metaRows = queryRows<{ key: string; value: string }>(db, `SELECT key, value FROM sync_meta`);
  const metaMap = Object.fromEntries(metaRows.map((m) => [m.key, m.value]));

  return {
    profile,
    customers,
    items,
    orders,
    invoices,
    payments,
    purchases,
    stockMovements,
    dispatches,
    pendingSyncCount: Number(outboxCount),
    lastSyncedAt: metaMap['last_synced_at'] ?? null,
    activeWorkspaceId: metaMap['active_workspace_id'] ?? null,
  };
}

export async function saveProfile(input: Omit<BusinessProfile, 'updatedAt' | 'deletedAt' | 'version'>): Promise<void> {
  const db = getDb();
  const profile: BusinessProfile = {
    ...input,
    stateName: getStateName(input.stateCode),
    updatedAt: nowIso(),
    deletedAt: null,
    version: Date.now() % 1000000,
  };
  insertProfileRow(db, profile, true);
  await persistDb(db);
}

export async function saveCustomer(
  input: Omit<Customer, 'updatedAt' | 'deletedAt' | 'version'>,
): Promise<Customer> {
  const db = getDb();
  const customer: Customer = {
    ...input,
    id: input.id || newUuid(),
    stateName: getStateName(input.stateCode),
    updatedAt: nowIso(),
    deletedAt: null,
    version: 1,
  };
  insertCustomerRow(db, customer, true);
  await persistDb(db);
  return customer;
}

export async function deleteCustomerLocal(id: string): Promise<void> {
  const db = getDb();
  const rows = queryRows<Record<string, unknown>>(db, `SELECT * FROM customers WHERE id = ?`, [id]);
  if (rows.length === 0) return;
  const r = rows[0];
  const deleted: Customer = {
    id,
    name: String(r['name']),
    companyName: String(r['company_name']),
    gstin: String(r['gstin']),
    stateCode: String(r['state_code']),
    stateName: String(r['state_name']),
    email: String(r['email']),
    phone: String(r['phone']),
    billingAddress: String(r['billing_address']),
    creditLimit: Number(r['credit_limit']),
    updatedAt: nowIso(),
    deletedAt: nowIso(),
    version: Number(r['version']) + 1,
  };
  insertCustomerRow(db, deleted, true);
  await persistDb(db);
}

export async function saveItem(
  input: Omit<InventoryItem, 'updatedAt' | 'deletedAt' | 'version'>,
): Promise<InventoryItem> {
  const db = getDb();
  const existing = queryRows<{ stock_qty: number; version: number }>(
    db,
    `SELECT stock_qty, version FROM items WHERE id = ?`,
    [input.id],
  )[0];
  const isNew = !existing;
  const item: InventoryItem = {
    ...input,
    id: input.id || newUuid(),
    updatedAt: nowIso(),
    deletedAt: null,
    version: (existing?.version ?? 0) + 1,
  };
  db.run('BEGIN TRANSACTION');
  try {
    insertItemRow(db, item, true);
    if (isNew && item.stockQty !== 0) {
      const sm: StockMovement = {
        id: newUuid(),
        itemId: item.id,
        itemName: item.name,
        sku: item.sku,
        deltaQty: item.stockQty,
        movementType: 'OPENING',
        referenceId: item.sku,
        note: 'Opening stock entry',
        movementDate: nowIso().slice(0, 10),
        updatedAt: nowIso(),
        deletedAt: null,
        version: 1,
      };
      insertStockMovementRow(db, sm, true);
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  await persistDb(db);
  return item;
}

export async function adjustItemStock(
  itemId: string,
  deltaQty: number,
  movementType: StockMovementType,
  note: string,
  referenceId = '',
): Promise<void> {
  const db = getDb();
  const rows = queryRows<Record<string, unknown>>(db, `SELECT * FROM items WHERE id = ?`, [itemId]);
  if (rows.length === 0) throw new Error('Item not found.');
  const r = rows[0];
  const ts = nowIso();
  const updatedItem: InventoryItem = {
    id: String(r['id']),
    sku: String(r['sku']),
    name: String(r['name']),
    category: String(r['category']),
    hsnSac: String(r['hsn_sac']),
    unit: String(r['unit']),
    purchasePrice: Number(r['purchase_price']),
    sellingPrice: Number(r['selling_price']),
    gstRate: Number(r['gst_rate']),
    stockQty: round2(Math.max(0, Number(r['stock_qty']) + deltaQty)),
    reorderLevel: Number(r['reorder_level']),
    updatedAt: ts,
    deletedAt: null,
    version: Number(r['version']) + 1,
  };
  const sm: StockMovement = {
    id: newUuid(),
    itemId: updatedItem.id,
    itemName: updatedItem.name,
    sku: updatedItem.sku,
    deltaQty,
    movementType,
    referenceId,
    note,
    movementDate: ts.slice(0, 10),
    updatedAt: ts,
    deletedAt: null,
    version: 1,
  };
  db.run('BEGIN TRANSACTION');
  try {
    insertItemRow(db, updatedItem, true);
    insertStockMovementRow(db, sm, true);
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  await persistDb(db);
}

export async function saveSalesOrder(
  orderInput: {
    id?: string;
    orderNumber: string;
    customerId: string;
    orderDate: string;
    expectedDate: string;
    status: OrderStatus;
    notes: string;
    poNumber?: string;
    poDate?: string;
  },
  lines: LineItemDraft[],
): Promise<SalesOrder> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const customer = snapshot.customers.find((c) => c.id === orderInput.customerId);
  if (!customer) throw new Error('Select a valid customer.');

  const taxMode =
    customer.stateCode === snapshot.profile.stateCode ? 'INTRA_STATE' : 'INTER_STATE';
  const orderId = orderInput.id || newUuid();
  const ts = nowIso();

  const orderItems: SalesOrderItem[] = lines.map((l) => {
    const calc = computeLineTax(l.qty, l.rate, l.discountPct, l.gstRate, taxMode);
    return {
      ...l,
      id: l.id || newUuid(),
      orderId,
      ...calc,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
    };
  });

  const subtotal = round2(orderItems.reduce((s, x) => s + x.taxableValue, 0));
  const cgstTotal = round2(orderItems.reduce((s, x) => s + x.cgstAmount, 0));
  const sgstTotal = round2(orderItems.reduce((s, x) => s + x.sgstAmount, 0));
  const igstTotal = round2(orderItems.reduce((s, x) => s + x.igstAmount, 0));
  const grandTotal = Math.round(subtotal + cgstTotal + sgstTotal + igstTotal);

  const existing = snapshot.orders.find((o) => o.id === orderId);
  const order: SalesOrder = {
    id: orderId,
    orderNumber: orderInput.orderNumber,
    customerId: customer.id,
    customerName: customer.companyName || customer.name,
    orderDate: orderInput.orderDate,
    expectedDate: orderInput.expectedDate,
    placeOfSupplyCode: customer.stateCode,
    taxMode,
    status: orderInput.status,
    subtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    grandTotal,
    notes: orderInput.notes,
    poNumber: (orderInput.poNumber ?? existing?.poNumber ?? '').trim(),
    poDate: orderInput.poDate ?? existing?.poDate ?? '',
    convertedInvoiceId: existing?.convertedInvoiceId ?? null,
    updatedAt: ts,
    deletedAt: null,
    version: (existing?.version ?? 0) + 1,
  };

  db.run('BEGIN TRANSACTION');
  try {
    if (existing?.items) {
      for (const oldItem of existing.items) {
        if (!orderItems.some((n) => n.id === oldItem.id)) {
          insertOrderItemRow(db, { ...oldItem, deletedAt: ts, updatedAt: ts, version: oldItem.version + 1 }, true);
        }
      }
    }
    insertOrderRow(db, order, true);
    for (const oi of orderItems) {
      insertOrderItemRow(db, oi, true);
    }
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
  return { ...order, items: orderItems };
}

export async function updateOrderStatusLocal(orderId: string, status: OrderStatus): Promise<void> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const existing = snapshot.orders.find((o) => o.id === orderId);
  if (!existing) throw new Error('Order not found.');
  const updated: SalesOrder = {
    ...existing,
    status,
    updatedAt: nowIso(),
    version: existing.version + 1,
  };
  insertOrderRow(db, updated, true);
  await persistDb(db);
}

export async function createInvoiceLocal(
  input: {
    id?: string;
    invoiceNumber: string;
    customerId: string;
    invoiceDate: string;
    dueDate: string;
    status: InvoiceStatus;
    freightCharges?: number;
    freightGstRate?: number;
    notes: string;
    poNumber?: string;
    poDate?: string;
    ewayBillNumber?: string;
    vehicleNumber?: string;
    sourceOrderId?: string | null;
  },
  lines: LineItemDraft[],
): Promise<Invoice> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const customer = snapshot.customers.find((c) => c.id === input.customerId);
  if (!customer) throw new Error('Select a valid customer.');

  const taxMode =
    customer.stateCode === snapshot.profile.stateCode ? 'INTRA_STATE' : 'INTER_STATE';
  const invoiceId = input.id || newUuid();
  const ts = nowIso();
  const existing = snapshot.invoices.find((inv) => inv.id === invoiceId);
  const isNew = !existing;

  const invoiceItems: InvoiceItem[] = lines.map((l) => {
    const calc = computeLineTax(l.qty, l.rate, l.discountPct, l.gstRate, taxMode);
    return {
      ...l,
      id: l.id || newUuid(),
      invoiceId,
      ...calc,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
    };
  });

  const subtotal = round2(invoiceItems.reduce((s, x) => s + x.taxableValue, 0));
  const freightCharges = round2(Math.max(0, input.freightCharges ?? existing?.freightCharges ?? 0));
  const freightGstRate = Math.max(0, input.freightGstRate ?? existing?.freightGstRate ?? 18);
  const freightGstTotal = round2((freightCharges * freightGstRate) / 100);
  const freightCgst = taxMode === 'INTRA_STATE' ? round2(freightGstTotal / 2) : 0;
  const freightSgst = taxMode === 'INTRA_STATE' ? round2(freightGstTotal - freightCgst) : 0;
  const freightIgst = taxMode === 'INTER_STATE' ? freightGstTotal : 0;

  const cgstTotal = round2(invoiceItems.reduce((s, x) => s + x.cgstAmount, 0) + freightCgst);
  const sgstTotal = round2(invoiceItems.reduce((s, x) => s + x.sgstAmount, 0) + freightSgst);
  const igstTotal = round2(invoiceItems.reduce((s, x) => s + x.igstAmount, 0) + freightIgst);
  const rawGrand = subtotal + freightCharges + cgstTotal + sgstTotal + igstTotal;
  const grandTotal = Math.round(rawGrand);
  const roundOff = round2(grandTotal - rawGrand);

  const invoice: Invoice = {
    id: invoiceId,
    invoiceNumber: input.invoiceNumber,
    customerId: customer.id,
    customerName: customer.companyName || customer.name,
    customerGstin: customer.gstin,
    placeOfSupplyCode: customer.stateCode,
    placeOfSupplyName: customer.stateName,
    taxMode,
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    status: input.status,
    subtotal,
    freightCharges,
    freightGstRate,
    cgstTotal,
    sgstTotal,
    igstTotal,
    roundOff,
    grandTotal,
    amountPaid: existing?.amountPaid ?? 0,
    notes: input.notes,
    poNumber: (input.poNumber ?? existing?.poNumber ?? '').trim(),
    poDate: input.poDate ?? existing?.poDate ?? '',
    ewayBillNumber: (input.ewayBillNumber ?? existing?.ewayBillNumber ?? '').trim().toUpperCase(),
    vehicleNumber: (input.vehicleNumber ?? existing?.vehicleNumber ?? '').trim().toUpperCase(),
    sourceOrderId: input.sourceOrderId ?? existing?.sourceOrderId ?? null,
    updatedAt: ts,
    deletedAt: null,
    version: (existing?.version ?? 0) + 1,
  };

  db.run('BEGIN TRANSACTION');
  try {
    if (existing?.items) {
      for (const oldItem of existing.items) {
        if (!invoiceItems.some((n) => n.id === oldItem.id)) {
          insertInvoiceItemRow(
            db,
            { ...oldItem, deletedAt: ts, updatedAt: ts, version: oldItem.version + 1 },
            true,
          );
        }
      }
    }

    insertInvoiceRow(db, invoice, true);
    for (const ii of invoiceItems) {
      insertInvoiceItemRow(db, ii, true);
      if (isNew) {
        const invItemRow = queryRows<Record<string, unknown>>(
          db,
          `SELECT * FROM items WHERE id = ? AND deleted_at IS NULL`,
          [ii.itemId],
        )[0];
        if (invItemRow) {
          const currentQty = Number(invItemRow['stock_qty']);
          const updatedInvItem: InventoryItem = {
            id: String(invItemRow['id']),
            sku: String(invItemRow['sku']),
            name: String(invItemRow['name']),
            category: String(invItemRow['category']),
            hsnSac: String(invItemRow['hsn_sac']),
            unit: String(invItemRow['unit']),
            purchasePrice: Number(invItemRow['purchase_price']),
            sellingPrice: Number(invItemRow['selling_price']),
            gstRate: Number(invItemRow['gst_rate']),
            stockQty: round2(Math.max(0, currentQty - ii.qty)),
            reorderLevel: Number(invItemRow['reorder_level']),
            updatedAt: ts,
            deletedAt: null,
            version: Number(invItemRow['version']) + 1,
          };
          insertItemRow(db, updatedInvItem, true);
          insertStockMovementRow(
            db,
            {
              id: newUuid(),
              itemId: updatedInvItem.id,
              itemName: updatedInvItem.name,
              sku: updatedInvItem.sku,
              deltaQty: -ii.qty,
              movementType: 'SALE',
              referenceId: invoice.invoiceNumber,
              note: `Billed on ${invoice.invoiceNumber}`,
              movementDate: invoice.invoiceDate,
              updatedAt: ts,
              deletedAt: null,
              version: 1,
            },
            true,
          );
        }
      }
    }

    if (invoice.sourceOrderId) {
      const order = snapshot.orders.find((o) => o.id === invoice.sourceOrderId);
      if (order) {
        insertOrderRow(
          db,
          {
            ...order,
            status: 'Invoiced',
            convertedInvoiceId: invoice.id,
            updatedAt: ts,
            version: order.version + 1,
          },
          true,
        );
      }
    }

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
  return { ...invoice, items: invoiceItems };
}

export async function convertSalesOrderToInvoice(orderId: string): Promise<Invoice> {
  const snapshot = readLedgerSnapshot();
  const order = snapshot.orders.find((o) => o.id === orderId);
  if (!order) throw new Error('Sales order not found.');
  if (order.convertedInvoiceId) {
    const existingInv = snapshot.invoices.find((i) => i.id === order.convertedInvoiceId);
    if (existingInv) return existingInv;
  }

  const nextNum = `${snapshot.profile.invoicePrefix}-2026-${String(snapshot.invoices.length + 1).padStart(4, '0')}`;
  const today = nowIso().slice(0, 10);
  const due = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const lines: LineItemDraft[] = (order.items ?? []).map((oi) => ({
    id: newUuid(),
    itemId: oi.itemId,
    itemName: oi.itemName,
    sku: oi.sku,
    hsnSac: oi.hsnSac,
    unit: oi.unit,
    qty: oi.qty,
    rate: oi.rate,
    discountPct: oi.discountPct,
    gstRate: oi.gstRate,
    taxableValue: oi.taxableValue,
    cgstAmount: oi.cgstAmount,
    sgstAmount: oi.sgstAmount,
    igstAmount: oi.igstAmount,
    lineTotal: oi.lineTotal,
  }));

  return createInvoiceLocal(
    {
      invoiceNumber: nextNum,
      customerId: order.customerId,
      invoiceDate: today,
      dueDate: due,
      status: 'Sent',
      freightCharges: 0,
      freightGstRate: 18,
      notes: order.notes || 'Converted from Sales Order ' + order.orderNumber,
      poNumber: order.poNumber ?? '',
      poDate: order.poDate ?? '',
      ewayBillNumber: '',
      vehicleNumber: '',
      sourceOrderId: order.id,
    },
    lines,
  );
}

export async function recordPaymentLocal(input: {
  invoiceId: string;
  paymentDate: string;
  amount: number;
  mode: PaymentRecord['mode'];
  referenceNumber: string;
  notes: string;
}): Promise<void> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const invoice = snapshot.invoices.find((i) => i.id === input.invoiceId);
  if (!invoice) throw new Error('Invoice not found.');

  const ts = nowIso();
  const amount = round2(Math.max(0, input.amount));
  const newPaid = round2(Math.min(invoice.grandTotal, invoice.amountPaid + amount));
  const newStatus: InvoiceStatus =
    newPaid >= invoice.grandTotal ? 'Paid' : newPaid > 0 ? 'Partial' : invoice.status;

  const payment: PaymentRecord = {
    id: newUuid(),
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerId: invoice.customerId,
    customerName: invoice.customerName,
    paymentDate: input.paymentDate,
    amount,
    mode: input.mode,
    referenceNumber: input.referenceNumber,
    notes: input.notes,
    updatedAt: ts,
    deletedAt: null,
    version: 1,
  };

  const updatedInvoice: Invoice = {
    ...invoice,
    amountPaid: newPaid,
    status: newStatus,
    updatedAt: ts,
    version: invoice.version + 1,
  };

  db.run('BEGIN TRANSACTION');
  try {
    insertPaymentRow(db, payment, true);
    insertInvoiceRow(db, updatedInvoice, true);
    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  await persistDb(db);
}

export async function createPurchaseLocal(
  input: {
    id?: string;
    billNumber: string;
    supplierName: string;
    supplierGstin: string;
    supplierStateCode: string;
    billDate: string;
    dueDate: string;
    status: PurchaseStatus;
    amountPaid?: number;
    notes: string;
  },
  lines: LineItemDraft[],
): Promise<PurchaseBill> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const normalizedSupplierStateCode = resolveSupplierStateCode(
    input.supplierStateCode,
    input.supplierGstin,
    UP_STATE_CODE,
  );
  const taxMode = getPurchaseTaxMode(normalizedSupplierStateCode, input.supplierGstin);
  const purchaseId = input.id || newUuid();
  const ts = nowIso();
  const existing = snapshot.purchases.find((p) => p.id === purchaseId);
  const isNew = !existing;

  const purchaseItems: PurchaseItem[] = lines.map((l) => {
    const calc = computeLineTax(l.qty, l.rate, l.discountPct, l.gstRate, taxMode);
    return {
      ...l,
      id: l.id || newUuid(),
      purchaseId,
      ...calc,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
    };
  });

  const subtotal = round2(purchaseItems.reduce((s, x) => s + x.taxableValue, 0));
  const cgstTotal = round2(purchaseItems.reduce((s, x) => s + x.cgstAmount, 0));
  const sgstTotal = round2(purchaseItems.reduce((s, x) => s + x.sgstAmount, 0));
  const igstTotal = round2(purchaseItems.reduce((s, x) => s + x.igstAmount, 0));
  const rawGrand = subtotal + cgstTotal + sgstTotal + igstTotal;
  const grandTotal = Math.round(rawGrand);
  const roundOff = round2(grandTotal - rawGrand);

  const amountPaid =
    input.status === 'Paid'
      ? grandTotal
      : round2(Math.min(grandTotal, input.amountPaid ?? existing?.amountPaid ?? 0));

  const bill: PurchaseBill = {
    id: purchaseId,
    billNumber: input.billNumber,
    supplierName: input.supplierName,
    supplierGstin: input.supplierGstin,
    supplierStateCode: normalizedSupplierStateCode,
    supplierStateName: getStateName(normalizedSupplierStateCode),
    taxMode,
    billDate: input.billDate,
    dueDate: input.dueDate,
    status: input.status,
    subtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    roundOff,
    grandTotal,
    amountPaid,
    notes: input.notes,
    updatedAt: ts,
    deletedAt: null,
    version: (existing?.version ?? 0) + 1,
  };

  db.run('BEGIN TRANSACTION');
  try {
    if (existing?.items) {
      for (const oldItem of existing.items) {
        if (!purchaseItems.some((n) => n.id === oldItem.id)) {
          insertPurchaseItemRow(
            db,
            { ...oldItem, deletedAt: ts, updatedAt: ts, version: oldItem.version + 1 },
            true,
          );
        }
      }
    }

    insertPurchaseRow(db, bill, true);
    for (const pi of purchaseItems) {
      insertPurchaseItemRow(db, pi, true);
    }

    const oldStockMap = new Map<string, number>();
    if (existing && existing.status !== 'Draft') {
      for (const oldItem of existing.items ?? []) {
        oldStockMap.set(
          oldItem.itemId,
          round2((oldStockMap.get(oldItem.itemId) ?? 0) + oldItem.qty),
        );
      }
    }

    const newStockMap = new Map<string, number>();
    const latestRateMap = new Map<string, number>();
    if (bill.status !== 'Draft') {
      for (const pi of purchaseItems) {
        newStockMap.set(pi.itemId, round2((newStockMap.get(pi.itemId) ?? 0) + pi.qty));
        if (pi.rate > 0) {
          latestRateMap.set(pi.itemId, pi.rate);
        }
      }
    }

    const affectedItemIds = new Set([...oldStockMap.keys(), ...newStockMap.keys()]);
    for (const itemId of affectedItemIds) {
      const deltaQty = round2((newStockMap.get(itemId) ?? 0) - (oldStockMap.get(itemId) ?? 0));
      const newCost = latestRateMap.get(itemId);
      if (deltaQty === 0 && newCost === undefined) continue;

      const invItemRow = queryRows<Record<string, unknown>>(
        db,
        `SELECT * FROM items WHERE id = ? AND deleted_at IS NULL`,
        [itemId],
      )[0];
      if (!invItemRow) continue;

      const currentQty = Number(invItemRow['stock_qty']);
      const updatedInvItem: InventoryItem = {
        id: String(invItemRow['id']),
        sku: String(invItemRow['sku']),
        name: String(invItemRow['name']),
        category: String(invItemRow['category']),
        hsnSac: String(invItemRow['hsn_sac']),
        unit: String(invItemRow['unit']),
        purchasePrice:
          newCost !== undefined ? newCost : Number(invItemRow['purchase_price']),
        sellingPrice: Number(invItemRow['selling_price']),
        gstRate: Number(invItemRow['gst_rate']),
        stockQty: round2(Math.max(0, currentQty + deltaQty)),
        reorderLevel: Number(invItemRow['reorder_level']),
        updatedAt: ts,
        deletedAt: null,
        version: Number(invItemRow['version']) + 1,
      };
      insertItemRow(db, updatedInvItem, true);

      if (deltaQty !== 0) {
        insertStockMovementRow(
          db,
          {
            id: newUuid(),
            itemId: updatedInvItem.id,
            itemName: updatedInvItem.name,
            sku: updatedInvItem.sku,
            deltaQty,
            movementType: deltaQty > 0 ? 'RESTOCK' : 'ADJUSTMENT',
            referenceId: bill.billNumber,
            note: isNew
              ? `Purchased from ${bill.supplierName} (${bill.billNumber})`
              : `Updated purchase ${bill.billNumber} (${bill.supplierName})`,
            movementDate: bill.billDate,
            updatedAt: ts,
            deletedAt: null,
            version: 1,
          },
          true,
        );
      }
    }

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
  return { ...bill, items: purchaseItems };
}

export async function recordPurchasePaymentLocal(
  purchaseId: string,
  amount: number,
): Promise<void> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const bill = snapshot.purchases.find((p) => p.id === purchaseId);
  if (!bill) throw new Error('Purchase bill not found.');

  const ts = nowIso();
  const newPaid = round2(Math.min(bill.grandTotal, bill.amountPaid + Math.max(0, amount)));
  const newStatus: PurchaseStatus =
    newPaid >= bill.grandTotal ? 'Paid' : newPaid > 0 ? 'Partial' : bill.status;

  insertPurchaseRow(
    db,
    {
      ...bill,
      amountPaid: newPaid,
      status: newStatus,
      updatedAt: ts,
      version: bill.version + 1,
    },
    true,
  );
  await persistDb(db);
}

export async function recordDispatchBatchLocal(
  input: {
    dispatchNumber: string;
    customerId: string;
    orderId?: string | null;
    orderNumber?: string;
    dispatchDate: string;
    transporterName: string;
    vehicleNumber: string;
    lrNumber: string;
    notes: string;
    deductStock?: boolean;
  },
  lines: Array<{
    orderItemId?: string | null;
    itemId: string;
    itemName: string;
    sku: string;
    unit: string;
    orderedQty: number;
    dispatchedQty: number;
  }>,
): Promise<DispatchRecord[]> {
  const db = getDb();
  const snapshot = readLedgerSnapshot();
  const customer = snapshot.customers.find((c) => c.id === input.customerId);
  if (!customer) throw new Error('Select a valid customer.');

  const activeLines = lines.filter((l) => l.itemId && l.dispatchedQty > 0);
  if (activeLines.length === 0) {
    throw new Error('Enter a dispatched quantity greater than 0 for at least one product.');
  }

  const ts = nowIso();
  const created: DispatchRecord[] = activeLines.map((line) => ({
    id: newUuid(),
    dispatchNumber: input.dispatchNumber.trim(),
    customerId: customer.id,
    customerName: customer.companyName || customer.name,
    orderId: input.orderId ?? null,
    orderNumber: input.orderNumber ?? '',
    orderItemId: line.orderItemId ?? null,
    itemId: line.itemId,
    itemName: line.itemName,
    sku: line.sku,
    unit: line.unit,
    orderedQty: round2(Math.max(0, line.orderedQty)),
    dispatchedQty: round2(line.dispatchedQty),
    dispatchDate: input.dispatchDate,
    transporterName: input.transporterName.trim(),
    vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
    lrNumber: input.lrNumber.trim(),
    notes: input.notes.trim(),
    updatedAt: ts,
    deletedAt: null,
    version: 1,
  }));

  db.run('BEGIN TRANSACTION');
  try {
    for (const rec of created) {
      insertDispatchRow(db, rec, true);

      if (input.deductStock) {
        const invItemRow = queryRows<Record<string, unknown>>(
          db,
          `SELECT * FROM items WHERE id = ? AND deleted_at IS NULL`,
          [rec.itemId],
        )[0];
        if (invItemRow) {
          const currentQty = Number(invItemRow['stock_qty']);
          const updatedInvItem: InventoryItem = {
            id: String(invItemRow['id']),
            sku: String(invItemRow['sku']),
            name: String(invItemRow['name']),
            category: String(invItemRow['category']),
            hsnSac: String(invItemRow['hsn_sac']),
            unit: String(invItemRow['unit']),
            purchasePrice: Number(invItemRow['purchase_price']),
            sellingPrice: Number(invItemRow['selling_price']),
            gstRate: Number(invItemRow['gst_rate']),
            stockQty: round2(Math.max(0, currentQty - rec.dispatchedQty)),
            reorderLevel: Number(invItemRow['reorder_level']),
            updatedAt: ts,
            deletedAt: null,
            version: Number(invItemRow['version']) + 1,
          };
          insertItemRow(db, updatedInvItem, true);
          insertStockMovementRow(
            db,
            {
              id: newUuid(),
              itemId: updatedInvItem.id,
              itemName: updatedInvItem.name,
              sku: updatedInvItem.sku,
              deltaQty: -rec.dispatchedQty,
              movementType: 'SALE',
              referenceId: rec.dispatchNumber,
              note: `Dispatched to ${rec.customerName} (${rec.dispatchNumber})`,
              movementDate: rec.dispatchDate,
              updatedAt: ts,
              deletedAt: null,
              version: 1,
            },
            true,
          );
        }
      }
    }

    if (input.orderId) {
      const order = snapshot.orders.find((o) => o.id === input.orderId);
      if (order && (order.status === 'Draft' || order.status === 'Confirmed' || order.status === 'Packed')) {
        const allOrderDispatches = queryRows<{
          order_item_id: string | null;
          item_id: string;
          dispatched_qty: number;
        }>(
          db,
          `SELECT order_item_id, item_id, dispatched_qty FROM dispatches WHERE order_id = ? AND deleted_at IS NULL`,
          [order.id],
        );
        const allFulfilled = (order.items ?? []).every((oi) => {
          const shipped = allOrderDispatches
            .filter((d) => (d.order_item_id ? d.order_item_id === oi.id : d.item_id === oi.itemId))
            .reduce((sum, d) => sum + Number(d.dispatched_qty || 0), 0);
          return shipped >= oi.qty;
        });
        if (allFulfilled && (order.items ?? []).length > 0) {
          insertOrderRow(
            db,
            {
              ...order,
              status: 'Dispatched',
              updatedAt: ts,
              version: order.version + 1,
            },
            true,
          );
        }
      }
    }

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
  return created;
}

export async function deleteDispatchRecordLocal(dispatchId: string): Promise<void> {
  const db = getDb();
  const rows = queryRows<Record<string, unknown>>(
    db,
    `SELECT * FROM dispatches WHERE id = ? AND deleted_at IS NULL`,
    [dispatchId],
  );
  if (rows.length === 0) return;
  const r = rows[0];
  const ts = nowIso();
  const deleted: DispatchRecord = {
    id: dispatchId,
    dispatchNumber: String(r['dispatch_number']),
    customerId: String(r['customer_id']),
    customerName: String(r['customer_name']),
    orderId: r['order_id'] ? String(r['order_id']) : null,
    orderNumber: String(r['order_number'] ?? ''),
    orderItemId: r['order_item_id'] ? String(r['order_item_id']) : null,
    itemId: String(r['item_id']),
    itemName: String(r['item_name']),
    sku: String(r['sku'] ?? ''),
    unit: String(r['unit'] ?? 'PCS'),
    orderedQty: Number(r['ordered_qty'] ?? 0),
    dispatchedQty: Number(r['dispatched_qty'] ?? 0),
    dispatchDate: String(r['dispatch_date']),
    transporterName: String(r['transporter_name'] ?? ''),
    vehicleNumber: String(r['vehicle_number'] ?? ''),
    lrNumber: String(r['lr_number'] ?? ''),
    notes: String(r['notes'] ?? ''),
    updatedAt: ts,
    deletedAt: ts,
    version: Number(r['version'] ?? 1) + 1,
  };
  insertDispatchRow(db, deleted, true);
  await persistDb(db);
}

export function getPendingOutboxMutations(): SyncMutation[] {
  const db = getDb();
  const rows = queryRows<{
    id: string;
    table_name: string;
    record_id: string;
    payload_json: string;
    queued_at: string;
  }>(db, `SELECT * FROM sync_outbox ORDER BY queued_at ASC`);

  return rows.map((r) => ({
    id: r.id,
    table: r.table_name as SyncEntityTable,
    recordId: r.record_id,
    payload: JSON.parse(r.payload_json) as Record<string, unknown>,
    queuedAt: r.queued_at,
  }));
}

export async function setActiveWorkspaceMeta(workspaceId: string): Promise<void> {
  const db = getDb();
  db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('active_workspace_id', ?)`, [workspaceId]);
  await persistDb(db);
}

function normStr(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function normNum(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normDeletedAt(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === 'null' || lower === 'undefined' || lower === 'nan' || lower === 'invalid date') {
    return null;
  }
  return s;
}

function normUpdatedAt(value: unknown, fallback: string): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  if (!s || s.toLowerCase() === 'undefined' || s.toLowerCase() === 'null') return fallback;
  return s;
}

function normNullableStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') return null;
  return s;
}

export async function applyCloudSyncResponse(
  response: SyncPayloadResponse,
  pushedMutationIds: string[],
): Promise<void> {
  const db = getDb();
  const fallbackTs = normUpdatedAt(response.serverTime, nowIso());
  db.run('BEGIN TRANSACTION');
  try {
    for (const mutId of pushedMutationIds) {
      db.run(`DELETE FROM sync_outbox WHERE id = ?`, [mutId]);
    }

    const c = response.changes;
    for (const row of c.business_profiles ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertProfileRow(
        db,
        {
          id,
          legalName: normStr(pickField(row, 'legalName', 'legal_name'), 'My Business'),
          tradeName: normStr(pickField(row, 'tradeName', 'trade_name')),
          gstin: normStr(pickField(row, 'gstin', 'gstin')),
          stateCode: normStr(pickField(row, 'stateCode', 'state_code'), '27'),
          stateName: normStr(pickField(row, 'stateName', 'state_name'), 'Maharashtra'),
          address: normStr(pickField(row, 'address', 'address')),
          phone: normStr(pickField(row, 'phone', 'phone')),
          email: normStr(pickField(row, 'email', 'email')),
          invoicePrefix: normStr(pickField(row, 'invoicePrefix', 'invoice_prefix'), 'INV'),
          orderPrefix: normStr(pickField(row, 'orderPrefix', 'order_prefix'), 'SO'),
          termsNotes: normStr(pickField(row, 'termsNotes', 'terms_notes')),
          bankAccountHolder: normStr(pickField(row, 'bankAccountHolder', 'bank_account_holder')),
          bankName: normStr(pickField(row, 'bankName', 'bank_name')),
          bankAccountNumber: normStr(pickField(row, 'bankAccountNumber', 'bank_account_number')),
          bankIfsc: normStr(pickField(row, 'bankIfsc', 'bank_ifsc')),
          bankBranch: normStr(pickField(row, 'bankBranch', 'bank_branch')),
          upiId: normStr(pickField(row, 'upiId', 'upi_id')),
          logoDataUrl: normStr(pickField(row, 'logoDataUrl', 'logo_data_url')),
          watermarkText: normStr(pickField(row, 'watermarkText', 'watermark_text')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.customers ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertCustomerRow(
        db,
        {
          id,
          name: normStr(pickField(row, 'name', 'name'), 'Unnamed Customer'),
          companyName: normStr(pickField(row, 'companyName', 'company_name')),
          gstin: normStr(pickField(row, 'gstin', 'gstin')),
          stateCode: normStr(pickField(row, 'stateCode', 'state_code'), '27'),
          stateName: normStr(pickField(row, 'stateName', 'state_name'), 'Maharashtra'),
          email: normStr(pickField(row, 'email', 'email')),
          phone: normStr(pickField(row, 'phone', 'phone')),
          billingAddress: normStr(pickField(row, 'billingAddress', 'billing_address')),
          creditLimit: normNum(pickField(row, 'creditLimit', 'credit_limit'), 0),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.items ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertItemRow(
        db,
        {
          id,
          sku: normStr(pickField(row, 'sku', 'sku'), 'SKU-000'),
          name: normStr(pickField(row, 'name', 'name'), 'Unnamed Item'),
          category: normStr(pickField(row, 'category', 'category'), 'General'),
          hsnSac: normStr(pickField(row, 'hsnSac', 'hsn_sac')),
          unit: normStr(pickField(row, 'unit', 'unit'), 'PCS'),
          purchasePrice: normNum(pickField(row, 'purchasePrice', 'purchase_price'), 0),
          sellingPrice: normNum(pickField(row, 'sellingPrice', 'selling_price'), 0),
          gstRate: normNum(pickField(row, 'gstRate', 'gst_rate'), 18),
          stockQty: normNum(pickField(row, 'stockQty', 'stock_qty'), 0),
          reorderLevel: normNum(pickField(row, 'reorderLevel', 'reorder_level'), 10),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.sales_orders ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertOrderRow(
        db,
        {
          id,
          orderNumber: normStr(pickField(row, 'orderNumber', 'order_number')),
          customerId: normStr(pickField(row, 'customerId', 'customer_id')),
          customerName: normStr(pickField(row, 'customerName', 'customer_name')),
          orderDate: normStr(pickField(row, 'orderDate', 'order_date')),
          expectedDate: normStr(pickField(row, 'expectedDate', 'expected_date')),
          placeOfSupplyCode: normStr(pickField(row, 'placeOfSupplyCode', 'place_of_supply_code'), '27'),
          taxMode: normStr(pickField(row, 'taxMode', 'tax_mode'), 'INTRA_STATE') as SalesOrder['taxMode'],
          status: normStr(pickField(row, 'status', 'status'), 'Draft') as OrderStatus,
          subtotal: normNum(pickField(row, 'subtotal', 'subtotal'), 0),
          cgstTotal: normNum(pickField(row, 'cgstTotal', 'cgst_total'), 0),
          sgstTotal: normNum(pickField(row, 'sgstTotal', 'sgst_total'), 0),
          igstTotal: normNum(pickField(row, 'igstTotal', 'igst_total'), 0),
          grandTotal: normNum(pickField(row, 'grandTotal', 'grand_total'), 0),
          notes: normStr(pickField(row, 'notes', 'notes')),
          poNumber: normStr(pickField(row, 'poNumber', 'po_number')),
          poDate: normStr(pickField(row, 'poDate', 'po_date')),
          convertedInvoiceId: normNullableStr(pickField(row, 'convertedInvoiceId', 'converted_invoice_id')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.sales_order_items ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertOrderItemRow(
        db,
        {
          id,
          orderId: normStr(pickField(row, 'orderId', 'order_id')),
          itemId: normStr(pickField(row, 'itemId', 'item_id')),
          itemName: normStr(pickField(row, 'itemName', 'item_name')),
          sku: normStr(pickField(row, 'sku', 'sku')),
          hsnSac: normStr(pickField(row, 'hsnSac', 'hsn_sac')),
          unit: normStr(pickField(row, 'unit', 'unit'), 'PCS'),
          qty: normNum(pickField(row, 'qty', 'qty'), 1),
          rate: normNum(pickField(row, 'rate', 'rate'), 0),
          discountPct: normNum(pickField(row, 'discountPct', 'discount_pct'), 0),
          gstRate: normNum(pickField(row, 'gstRate', 'gst_rate'), 18),
          taxableValue: normNum(pickField(row, 'taxableValue', 'taxable_value'), 0),
          cgstAmount: normNum(pickField(row, 'cgstAmount', 'cgst_amount'), 0),
          sgstAmount: normNum(pickField(row, 'sgstAmount', 'sgst_amount'), 0),
          igstAmount: normNum(pickField(row, 'igstAmount', 'igst_amount'), 0),
          lineTotal: normNum(pickField(row, 'lineTotal', 'line_total'), 0),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.invoices ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertInvoiceRow(
        db,
        {
          id,
          invoiceNumber: normStr(pickField(row, 'invoiceNumber', 'invoice_number')),
          customerId: normStr(pickField(row, 'customerId', 'customer_id')),
          customerName: normStr(pickField(row, 'customerName', 'customer_name')),
          customerGstin: normStr(pickField(row, 'customerGstin', 'customer_gstin')),
          placeOfSupplyCode: normStr(pickField(row, 'placeOfSupplyCode', 'place_of_supply_code'), '27'),
          placeOfSupplyName: normStr(pickField(row, 'placeOfSupplyName', 'place_of_supply_name'), 'Maharashtra'),
          taxMode: normStr(pickField(row, 'taxMode', 'tax_mode'), 'INTRA_STATE') as Invoice['taxMode'],
          invoiceDate: normStr(pickField(row, 'invoiceDate', 'invoice_date')),
          dueDate: normStr(pickField(row, 'dueDate', 'due_date')),
          status: normStr(pickField(row, 'status', 'status'), 'Draft') as InvoiceStatus,
          subtotal: normNum(pickField(row, 'subtotal', 'subtotal'), 0),
          freightCharges: normNum(pickField(row, 'freightCharges', 'freight_charges'), 0),
          freightGstRate: normNum(pickField(row, 'freightGstRate', 'freight_gst_rate'), 18),
          cgstTotal: normNum(pickField(row, 'cgstTotal', 'cgst_total'), 0),
          sgstTotal: normNum(pickField(row, 'sgstTotal', 'sgst_total'), 0),
          igstTotal: normNum(pickField(row, 'igstTotal', 'igst_total'), 0),
          roundOff: normNum(pickField(row, 'roundOff', 'round_off'), 0),
          grandTotal: normNum(pickField(row, 'grandTotal', 'grand_total'), 0),
          amountPaid: normNum(pickField(row, 'amountPaid', 'amount_paid'), 0),
          notes: normStr(pickField(row, 'notes', 'notes')),
          poNumber: normStr(pickField(row, 'poNumber', 'po_number')),
          poDate: normStr(pickField(row, 'poDate', 'po_date')),
          ewayBillNumber: normStr(pickField(row, 'ewayBillNumber', 'eway_bill_number')),
          vehicleNumber: normStr(pickField(row, 'vehicleNumber', 'vehicle_number')),
          sourceOrderId: normNullableStr(pickField(row, 'sourceOrderId', 'source_order_id')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.invoice_items ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertInvoiceItemRow(
        db,
        {
          id,
          invoiceId: normStr(pickField(row, 'invoiceId', 'invoice_id')),
          itemId: normStr(pickField(row, 'itemId', 'item_id')),
          itemName: normStr(pickField(row, 'itemName', 'item_name')),
          sku: normStr(pickField(row, 'sku', 'sku')),
          hsnSac: normStr(pickField(row, 'hsnSac', 'hsn_sac')),
          unit: normStr(pickField(row, 'unit', 'unit'), 'PCS'),
          qty: normNum(pickField(row, 'qty', 'qty'), 1),
          rate: normNum(pickField(row, 'rate', 'rate'), 0),
          discountPct: normNum(pickField(row, 'discountPct', 'discount_pct'), 0),
          gstRate: normNum(pickField(row, 'gstRate', 'gst_rate'), 18),
          taxableValue: normNum(pickField(row, 'taxableValue', 'taxable_value'), 0),
          cgstAmount: normNum(pickField(row, 'cgstAmount', 'cgst_amount'), 0),
          sgstAmount: normNum(pickField(row, 'sgstAmount', 'sgst_amount'), 0),
          igstAmount: normNum(pickField(row, 'igstAmount', 'igst_amount'), 0),
          lineTotal: normNum(pickField(row, 'lineTotal', 'line_total'), 0),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.payments ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertPaymentRow(
        db,
        {
          id,
          invoiceId: normStr(pickField(row, 'invoiceId', 'invoice_id')),
          invoiceNumber: normStr(pickField(row, 'invoiceNumber', 'invoice_number')),
          customerId: normStr(pickField(row, 'customerId', 'customer_id')),
          customerName: normStr(pickField(row, 'customerName', 'customer_name')),
          paymentDate: normStr(pickField(row, 'paymentDate', 'payment_date')),
          amount: normNum(pickField(row, 'amount', 'amount'), 0),
          mode: normStr(pickField(row, 'mode', 'mode'), 'UPI') as PaymentRecord['mode'],
          referenceNumber: normStr(pickField(row, 'referenceNumber', 'reference_number')),
          notes: normStr(pickField(row, 'notes', 'notes')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.stock_movements ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertStockMovementRow(
        db,
        {
          id,
          itemId: normStr(pickField(row, 'itemId', 'item_id')),
          itemName: normStr(pickField(row, 'itemName', 'item_name')),
          sku: normStr(pickField(row, 'sku', 'sku')),
          deltaQty: normNum(pickField(row, 'deltaQty', 'delta_qty'), 0),
          movementType: normStr(pickField(row, 'movementType', 'movement_type'), 'ADJUSTMENT') as StockMovementType,
          referenceId: normStr(pickField(row, 'referenceId', 'reference_id')),
          note: normStr(pickField(row, 'note', 'note')),
          movementDate: normStr(pickField(row, 'movementDate', 'movement_date')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.purchases ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertPurchaseRow(
        db,
        {
          id,
          billNumber: normStr(pickField(row, 'billNumber', 'bill_number')),
          supplierName: normStr(pickField(row, 'supplierName', 'supplier_name')),
          supplierGstin: normStr(pickField(row, 'supplierGstin', 'supplier_gstin')),
          supplierStateCode: normStr(pickField(row, 'supplierStateCode', 'supplier_state_code'), '27'),
          supplierStateName: normStr(pickField(row, 'supplierStateName', 'supplier_state_name'), 'Maharashtra'),
          taxMode: normStr(pickField(row, 'taxMode', 'tax_mode'), 'INTRA_STATE') as PurchaseBill['taxMode'],
          billDate: normStr(pickField(row, 'billDate', 'bill_date')),
          dueDate: normStr(pickField(row, 'dueDate', 'due_date')),
          status: normStr(pickField(row, 'status', 'status'), 'Received') as PurchaseStatus,
          subtotal: normNum(pickField(row, 'subtotal', 'subtotal'), 0),
          cgstTotal: normNum(pickField(row, 'cgstTotal', 'cgst_total'), 0),
          sgstTotal: normNum(pickField(row, 'sgstTotal', 'sgst_total'), 0),
          igstTotal: normNum(pickField(row, 'igstTotal', 'igst_total'), 0),
          roundOff: normNum(pickField(row, 'roundOff', 'round_off'), 0),
          grandTotal: normNum(pickField(row, 'grandTotal', 'grand_total'), 0),
          amountPaid: normNum(pickField(row, 'amountPaid', 'amount_paid'), 0),
          notes: normStr(pickField(row, 'notes', 'notes')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.purchase_items ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertPurchaseItemRow(
        db,
        {
          id,
          purchaseId: normStr(pickField(row, 'purchaseId', 'purchase_id')),
          itemId: normStr(pickField(row, 'itemId', 'item_id')),
          itemName: normStr(pickField(row, 'itemName', 'item_name')),
          sku: normStr(pickField(row, 'sku', 'sku')),
          hsnSac: normStr(pickField(row, 'hsnSac', 'hsn_sac')),
          unit: normStr(pickField(row, 'unit', 'unit'), 'PCS'),
          qty: normNum(pickField(row, 'qty', 'qty'), 1),
          rate: normNum(pickField(row, 'rate', 'rate'), 0),
          discountPct: normNum(pickField(row, 'discountPct', 'discount_pct'), 0),
          gstRate: normNum(pickField(row, 'gstRate', 'gst_rate'), 18),
          taxableValue: normNum(pickField(row, 'taxableValue', 'taxable_value'), 0),
          cgstAmount: normNum(pickField(row, 'cgstAmount', 'cgst_amount'), 0),
          sgstAmount: normNum(pickField(row, 'sgstAmount', 'sgst_amount'), 0),
          igstAmount: normNum(pickField(row, 'igstAmount', 'igst_amount'), 0),
          lineTotal: normNum(pickField(row, 'lineTotal', 'line_total'), 0),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    for (const row of c.dispatches ?? []) {
      const id = normStr(pickField(row, 'id', 'id')).trim();
      if (!id) continue;
      insertDispatchRow(
        db,
        {
          id,
          dispatchNumber: normStr(pickField(row, 'dispatchNumber', 'dispatch_number')),
          customerId: normStr(pickField(row, 'customerId', 'customer_id')),
          customerName: normStr(pickField(row, 'customerName', 'customer_name')),
          orderId: normNullableStr(pickField(row, 'orderId', 'order_id')),
          orderNumber: normStr(pickField(row, 'orderNumber', 'order_number')),
          orderItemId: normNullableStr(pickField(row, 'orderItemId', 'order_item_id')),
          itemId: normStr(pickField(row, 'itemId', 'item_id')),
          itemName: normStr(pickField(row, 'itemName', 'item_name')),
          sku: normStr(pickField(row, 'sku', 'sku')),
          unit: normStr(pickField(row, 'unit', 'unit'), 'PCS'),
          orderedQty: normNum(pickField(row, 'orderedQty', 'ordered_qty'), 0),
          dispatchedQty: normNum(pickField(row, 'dispatchedQty', 'dispatched_qty'), 0),
          dispatchDate: normStr(pickField(row, 'dispatchDate', 'dispatch_date')),
          transporterName: normStr(pickField(row, 'transporterName', 'transporter_name')),
          vehicleNumber: normStr(pickField(row, 'vehicleNumber', 'vehicle_number')),
          lrNumber: normStr(pickField(row, 'lrNumber', 'lr_number')),
          notes: normStr(pickField(row, 'notes', 'notes')),
          updatedAt: normUpdatedAt(pickField(row, 'updatedAt', 'updated_at'), fallbackTs),
          deletedAt: normDeletedAt(pickField(row, 'deletedAt', 'deleted_at')),
          version: normNum(pickField(row, 'version', 'version'), 1),
        },
        false,
      );
    }

    db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('last_synced_at', ?)`, [
      fallbackTs,
    ]);
    db.run(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('active_workspace_id', ?)`, [
      response.workspace.id,
    ]);

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
}

export function exportLocalSqliteFile(): Uint8Array {
  return getDb().export();
}

const SQLITE_HEADER = 'SQLite format 3\0';
const BACKUP_TABLES: SyncEntityTable[] = [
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
];

export function isSqliteBinaryFile(bytes: Uint8Array): boolean {
  if (bytes.byteLength < SQLITE_HEADER.length) return false;
  for (let i = 0; i < SQLITE_HEADER.length; i++) {
    if (bytes[i] !== SQLITE_HEADER.charCodeAt(i)) return false;
  }
  return true;
}

export interface ParsedSqliteDbBackup {
  fileName: string;
  sourceLabel: string;
  exportedAt: string | null;
  tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>>;
  counts: Partial<Record<SyncEntityTable, number>>;
  totalRecords: number;
  skippedDeletedCount: number;
}

export async function parseSqliteDbBackup(
  bytes: Uint8Array,
  fileName: string,
): Promise<ParsedSqliteDbBackup> {
  if (bytes.byteLength === 0) {
    throw new Error('The uploaded .db file is empty.');
  }
  if (bytes.byteLength > 50 * 1024 * 1024) {
    throw new Error('The .db file is too large (maximum 50 MB).');
  }
  if (!isSqliteBinaryFile(bytes)) {
    throw new Error(
      'This file is not a valid SQLite 3 database (.db / .sqlite). Make sure you selected an N3Rah Ledger database backup file.',
    );
  }

  const SQL = await getSqlJs();
  const tempDb = new SQL.Database(bytes);
  try {
    const existingTables = new Set(
      queryRows<{ name: string }>(
        tempDb,
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
      ).map((r) => r.name),
    );

    const tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>> = {};
    const counts: Partial<Record<SyncEntityTable, number>> = {};
    let totalRecords = 0;
    let skippedDeletedCount = 0;

    for (const table of BACKUP_TABLES) {
      if (!existingTables.has(table)) continue;
      const colInfo = queryRows<{ name: string }>(tempDb, `PRAGMA table_info("${table}")`);
      const hasDeletedAt = colInfo.some((c) => c.name === 'deleted_at');

      const allRows = queryRows<Record<string, unknown>>(tempDb, `SELECT * FROM "${table}"`);
      const activeRows = hasDeletedAt
        ? allRows.filter((r) => {
            const d = r['deleted_at'];
            if (d === null || d === undefined) return true;
            const s = String(d).trim().toLowerCase();
            return s === '' || s === 'null' || s === 'undefined';
          })
        : allRows;

      skippedDeletedCount += allRows.length - activeRows.length;
      if (activeRows.length > 0) {
        tables[table] = activeRows;
        counts[table] = activeRows.length;
        totalRecords += activeRows.length;
      }
    }

    const matchedTableCount = BACKUP_TABLES.filter((t) => existingTables.has(t)).length;
    if (matchedTableCount === 0) {
      const foundList = Array.from(existingTables).slice(0, 6).join(', ') || 'none';
      throw new Error(
        `No N3Rah Ledger ledger tables found inside "${fileName}" (tables found: ${foundList}).`,
      );
    }

    return {
      fileName,
      sourceLabel: `SQLite Database (.db) · ${(bytes.byteLength / 1024).toFixed(1)} KB`,
      exportedAt: null,
      tables,
      counts,
      totalRecords,
      skippedDeletedCount,
    };
  } finally {
    tempDb.close();
  }
}

export async function resetAllLocalData(): Promise<void> {
  const db = getDb();
  wipeAllLedgerTables(db);
  await persistDb(db);
}

function pickField(row: Record<string, unknown>, camel: string, snake: string): unknown {
  if (Object.prototype.hasOwnProperty.call(row, camel)) return row[camel];
  if (Object.prototype.hasOwnProperty.call(row, snake)) return row[snake];
  return undefined;
}

export function exportLocalBackupJson(): {
  format: 'vyaparledger-backup';
  version: 1;
  source: 'local';
  exportedAt: string;
  counts: Record<SyncEntityTable, number>;
  tables: Record<SyncEntityTable, Array<Record<string, unknown>>>;
} {
  const snap = readLedgerSnapshot();
  const orderItems = snap.orders.flatMap((o) => o.items ?? []);
  const invItems = snap.invoices.flatMap((i) => i.items ?? []);
  const purchItems = snap.purchases.flatMap((p) => p.items ?? []);
  const ordersOnly = snap.orders.map(({ items: _items, ...rest }) => rest);
  const invoicesOnly = snap.invoices.map(({ items: _items, ...rest }) => rest);
  const purchasesOnly = snap.purchases.map(({ items: _items, ...rest }) => rest);

  const tables: Record<SyncEntityTable, Array<Record<string, unknown>>> = {
    business_profiles: snap.profile.legalName || snap.profile.gstin ? [{ ...snap.profile }] : [],
    customers: snap.customers.map((r) => ({ ...r })),
    items: snap.items.map((r) => ({ ...r })),
    sales_orders: ordersOnly.map((r) => ({ ...r })),
    sales_order_items: orderItems.map((r) => ({ ...r })),
    invoices: invoicesOnly.map((r) => ({ ...r })),
    invoice_items: invItems.map((r) => ({ ...r })),
    payments: snap.payments.map((r) => ({ ...r })),
    stock_movements: snap.stockMovements.map((r) => ({ ...r })),
    purchases: purchasesOnly.map((r) => ({ ...r })),
    purchase_items: purchItems.map((r) => ({ ...r })),
    dispatches: snap.dispatches.map((r) => ({ ...r })),
  };

  const counts = Object.fromEntries(
    Object.entries(tables).map(([k, v]) => [k, v.length]),
  ) as Record<SyncEntityTable, number>;

  return {
    format: 'vyaparledger-backup',
    version: 1,
    source: 'local',
    exportedAt: nowIso(),
    counts,
    tables,
  };
}

export async function applyBackupTablesLocal(
  tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>>,
  mode: 'merge' | 'replace',
  queueForSync: boolean,
): Promise<number> {
  const db = getDb();
  const ts = nowIso();
  let restored = 0;

  db.run('BEGIN TRANSACTION');
  try {
    if (mode === 'replace') {
      const ledgerTables: SyncEntityTable[] = [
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
      ];
      for (const t of ledgerTables) {
        db.run(`DELETE FROM ${t}`);
      }
      if (queueForSync) {
        db.run(`DELETE FROM sync_outbox`);
      }
    }

    for (const row of tables.business_profiles ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertProfileRow(
        db,
        {
          id,
          legalName: String(pickField(row, 'legalName', 'legal_name') ?? 'My Business'),
          tradeName: String(pickField(row, 'tradeName', 'trade_name') ?? ''),
          gstin: String(pickField(row, 'gstin', 'gstin') ?? ''),
          stateCode: String(pickField(row, 'stateCode', 'state_code') ?? '27'),
          stateName: String(pickField(row, 'stateName', 'state_name') ?? 'Maharashtra'),
          address: String(pickField(row, 'address', 'address') ?? ''),
          phone: String(pickField(row, 'phone', 'phone') ?? ''),
          email: String(pickField(row, 'email', 'email') ?? ''),
          invoicePrefix: String(pickField(row, 'invoicePrefix', 'invoice_prefix') ?? 'INV'),
          orderPrefix: String(pickField(row, 'orderPrefix', 'order_prefix') ?? 'SO'),
          termsNotes: String(pickField(row, 'termsNotes', 'terms_notes') ?? ''),
          bankAccountHolder: String(pickField(row, 'bankAccountHolder', 'bank_account_holder') ?? ''),
          bankName: String(pickField(row, 'bankName', 'bank_name') ?? ''),
          bankAccountNumber: String(pickField(row, 'bankAccountNumber', 'bank_account_number') ?? ''),
          bankIfsc: String(pickField(row, 'bankIfsc', 'bank_ifsc') ?? ''),
          bankBranch: String(pickField(row, 'bankBranch', 'bank_branch') ?? ''),
          upiId: String(pickField(row, 'upiId', 'upi_id') ?? ''),
          logoDataUrl: String(pickField(row, 'logoDataUrl', 'logo_data_url') ?? ''),
          watermarkText: String(pickField(row, 'watermarkText', 'watermark_text') ?? ''),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.customers ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertCustomerRow(
        db,
        {
          id,
          name: String(pickField(row, 'name', 'name') ?? 'Unnamed Customer'),
          companyName: String(pickField(row, 'companyName', 'company_name') ?? ''),
          gstin: String(pickField(row, 'gstin', 'gstin') ?? ''),
          stateCode: String(pickField(row, 'stateCode', 'state_code') ?? '27'),
          stateName: String(pickField(row, 'stateName', 'state_name') ?? 'Maharashtra'),
          email: String(pickField(row, 'email', 'email') ?? ''),
          phone: String(pickField(row, 'phone', 'phone') ?? ''),
          billingAddress: String(pickField(row, 'billingAddress', 'billing_address') ?? ''),
          creditLimit: Number(pickField(row, 'creditLimit', 'credit_limit') ?? 0),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.items ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertItemRow(
        db,
        {
          id,
          sku: String(pickField(row, 'sku', 'sku') ?? 'SKU-000'),
          name: String(pickField(row, 'name', 'name') ?? 'Unnamed Item'),
          category: String(pickField(row, 'category', 'category') ?? 'General'),
          hsnSac: String(pickField(row, 'hsnSac', 'hsn_sac') ?? ''),
          unit: String(pickField(row, 'unit', 'unit') ?? 'PCS'),
          purchasePrice: Number(pickField(row, 'purchasePrice', 'purchase_price') ?? 0),
          sellingPrice: Number(pickField(row, 'sellingPrice', 'selling_price') ?? 0),
          gstRate: Number(pickField(row, 'gstRate', 'gst_rate') ?? 18),
          stockQty: Number(pickField(row, 'stockQty', 'stock_qty') ?? 0),
          reorderLevel: Number(pickField(row, 'reorderLevel', 'reorder_level') ?? 10),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.sales_orders ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      const converted = pickField(row, 'convertedInvoiceId', 'converted_invoice_id');
      insertOrderRow(
        db,
        {
          id,
          orderNumber: String(pickField(row, 'orderNumber', 'order_number') ?? ''),
          customerId: String(pickField(row, 'customerId', 'customer_id') ?? ''),
          customerName: String(pickField(row, 'customerName', 'customer_name') ?? ''),
          orderDate: String(pickField(row, 'orderDate', 'order_date') ?? ''),
          expectedDate: String(pickField(row, 'expectedDate', 'expected_date') ?? ''),
          placeOfSupplyCode: String(pickField(row, 'placeOfSupplyCode', 'place_of_supply_code') ?? '27'),
          taxMode: String(pickField(row, 'taxMode', 'tax_mode') ?? 'INTRA_STATE') as SalesOrder['taxMode'],
          status: String(pickField(row, 'status', 'status') ?? 'Draft') as OrderStatus,
          subtotal: Number(pickField(row, 'subtotal', 'subtotal') ?? 0),
          cgstTotal: Number(pickField(row, 'cgstTotal', 'cgst_total') ?? 0),
          sgstTotal: Number(pickField(row, 'sgstTotal', 'sgst_total') ?? 0),
          igstTotal: Number(pickField(row, 'igstTotal', 'igst_total') ?? 0),
          grandTotal: Number(pickField(row, 'grandTotal', 'grand_total') ?? 0),
          notes: String(pickField(row, 'notes', 'notes') ?? ''),
          poNumber: String(pickField(row, 'poNumber', 'po_number') ?? ''),
          poDate: String(pickField(row, 'poDate', 'po_date') ?? ''),
          convertedInvoiceId: converted ? String(converted) : null,
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.sales_order_items ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertOrderItemRow(
        db,
        {
          id,
          orderId: String(pickField(row, 'orderId', 'order_id') ?? ''),
          itemId: String(pickField(row, 'itemId', 'item_id') ?? ''),
          itemName: String(pickField(row, 'itemName', 'item_name') ?? ''),
          sku: String(pickField(row, 'sku', 'sku') ?? ''),
          hsnSac: String(pickField(row, 'hsnSac', 'hsn_sac') ?? ''),
          unit: String(pickField(row, 'unit', 'unit') ?? 'PCS'),
          qty: Number(pickField(row, 'qty', 'qty') ?? 1),
          rate: Number(pickField(row, 'rate', 'rate') ?? 0),
          discountPct: Number(pickField(row, 'discountPct', 'discount_pct') ?? 0),
          gstRate: Number(pickField(row, 'gstRate', 'gst_rate') ?? 18),
          taxableValue: Number(pickField(row, 'taxableValue', 'taxable_value') ?? 0),
          cgstAmount: Number(pickField(row, 'cgstAmount', 'cgst_amount') ?? 0),
          sgstAmount: Number(pickField(row, 'sgstAmount', 'sgst_amount') ?? 0),
          igstAmount: Number(pickField(row, 'igstAmount', 'igst_amount') ?? 0),
          lineTotal: Number(pickField(row, 'lineTotal', 'line_total') ?? 0),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.invoices ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      const sourceOrder = pickField(row, 'sourceOrderId', 'source_order_id');
      insertInvoiceRow(
        db,
        {
          id,
          invoiceNumber: String(pickField(row, 'invoiceNumber', 'invoice_number') ?? ''),
          customerId: String(pickField(row, 'customerId', 'customer_id') ?? ''),
          customerName: String(pickField(row, 'customerName', 'customer_name') ?? ''),
          customerGstin: String(pickField(row, 'customerGstin', 'customer_gstin') ?? ''),
          placeOfSupplyCode: String(pickField(row, 'placeOfSupplyCode', 'place_of_supply_code') ?? '27'),
          placeOfSupplyName: String(pickField(row, 'placeOfSupplyName', 'place_of_supply_name') ?? 'Maharashtra'),
          taxMode: String(pickField(row, 'taxMode', 'tax_mode') ?? 'INTRA_STATE') as Invoice['taxMode'],
          invoiceDate: String(pickField(row, 'invoiceDate', 'invoice_date') ?? ''),
          dueDate: String(pickField(row, 'dueDate', 'due_date') ?? ''),
          status: String(pickField(row, 'status', 'status') ?? 'Draft') as InvoiceStatus,
          subtotal: Number(pickField(row, 'subtotal', 'subtotal') ?? 0),
          freightCharges: Number(pickField(row, 'freightCharges', 'freight_charges') ?? 0),
          freightGstRate: Number(pickField(row, 'freightGstRate', 'freight_gst_rate') ?? 18),
          cgstTotal: Number(pickField(row, 'cgstTotal', 'cgst_total') ?? 0),
          sgstTotal: Number(pickField(row, 'sgstTotal', 'sgst_total') ?? 0),
          igstTotal: Number(pickField(row, 'igstTotal', 'igst_total') ?? 0),
          roundOff: Number(pickField(row, 'roundOff', 'round_off') ?? 0),
          grandTotal: Number(pickField(row, 'grandTotal', 'grand_total') ?? 0),
          amountPaid: Number(pickField(row, 'amountPaid', 'amount_paid') ?? 0),
          notes: String(pickField(row, 'notes', 'notes') ?? ''),
          poNumber: String(pickField(row, 'poNumber', 'po_number') ?? ''),
          poDate: String(pickField(row, 'poDate', 'po_date') ?? ''),
          ewayBillNumber: String(pickField(row, 'ewayBillNumber', 'eway_bill_number') ?? ''),
          vehicleNumber: String(pickField(row, 'vehicleNumber', 'vehicle_number') ?? ''),
          sourceOrderId: sourceOrder ? String(sourceOrder) : null,
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.invoice_items ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertInvoiceItemRow(
        db,
        {
          id,
          invoiceId: String(pickField(row, 'invoiceId', 'invoice_id') ?? ''),
          itemId: String(pickField(row, 'itemId', 'item_id') ?? ''),
          itemName: String(pickField(row, 'itemName', 'item_name') ?? ''),
          sku: String(pickField(row, 'sku', 'sku') ?? ''),
          hsnSac: String(pickField(row, 'hsnSac', 'hsn_sac') ?? ''),
          unit: String(pickField(row, 'unit', 'unit') ?? 'PCS'),
          qty: Number(pickField(row, 'qty', 'qty') ?? 1),
          rate: Number(pickField(row, 'rate', 'rate') ?? 0),
          discountPct: Number(pickField(row, 'discountPct', 'discount_pct') ?? 0),
          gstRate: Number(pickField(row, 'gstRate', 'gst_rate') ?? 18),
          taxableValue: Number(pickField(row, 'taxableValue', 'taxable_value') ?? 0),
          cgstAmount: Number(pickField(row, 'cgstAmount', 'cgst_amount') ?? 0),
          sgstAmount: Number(pickField(row, 'sgstAmount', 'sgst_amount') ?? 0),
          igstAmount: Number(pickField(row, 'igstAmount', 'igst_amount') ?? 0),
          lineTotal: Number(pickField(row, 'lineTotal', 'line_total') ?? 0),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.payments ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertPaymentRow(
        db,
        {
          id,
          invoiceId: String(pickField(row, 'invoiceId', 'invoice_id') ?? ''),
          invoiceNumber: String(pickField(row, 'invoiceNumber', 'invoice_number') ?? ''),
          customerId: String(pickField(row, 'customerId', 'customer_id') ?? ''),
          customerName: String(pickField(row, 'customerName', 'customer_name') ?? ''),
          paymentDate: String(pickField(row, 'paymentDate', 'payment_date') ?? ''),
          amount: Number(pickField(row, 'amount', 'amount') ?? 0),
          mode: String(pickField(row, 'mode', 'mode') ?? 'UPI') as PaymentRecord['mode'],
          referenceNumber: String(pickField(row, 'referenceNumber', 'reference_number') ?? ''),
          notes: String(pickField(row, 'notes', 'notes') ?? ''),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.stock_movements ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertStockMovementRow(
        db,
        {
          id,
          itemId: String(pickField(row, 'itemId', 'item_id') ?? ''),
          itemName: String(pickField(row, 'itemName', 'item_name') ?? ''),
          sku: String(pickField(row, 'sku', 'sku') ?? ''),
          deltaQty: Number(pickField(row, 'deltaQty', 'delta_qty') ?? 0),
          movementType: String(pickField(row, 'movementType', 'movement_type') ?? 'ADJUSTMENT') as StockMovementType,
          referenceId: String(pickField(row, 'referenceId', 'reference_id') ?? ''),
          note: String(pickField(row, 'note', 'note') ?? ''),
          movementDate: String(pickField(row, 'movementDate', 'movement_date') ?? ''),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.purchases ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertPurchaseRow(
        db,
        {
          id,
          billNumber: String(pickField(row, 'billNumber', 'bill_number') ?? ''),
          supplierName: String(pickField(row, 'supplierName', 'supplier_name') ?? ''),
          supplierGstin: String(pickField(row, 'supplierGstin', 'supplier_gstin') ?? ''),
          supplierStateCode: String(pickField(row, 'supplierStateCode', 'supplier_state_code') ?? '27'),
          supplierStateName: String(pickField(row, 'supplierStateName', 'supplier_state_name') ?? 'Maharashtra'),
          taxMode: String(pickField(row, 'taxMode', 'tax_mode') ?? 'INTRA_STATE') as PurchaseBill['taxMode'],
          billDate: String(pickField(row, 'billDate', 'bill_date') ?? ''),
          dueDate: String(pickField(row, 'dueDate', 'due_date') ?? ''),
          status: String(pickField(row, 'status', 'status') ?? 'Received') as PurchaseStatus,
          subtotal: Number(pickField(row, 'subtotal', 'subtotal') ?? 0),
          cgstTotal: Number(pickField(row, 'cgstTotal', 'cgst_total') ?? 0),
          sgstTotal: Number(pickField(row, 'sgstTotal', 'sgst_total') ?? 0),
          igstTotal: Number(pickField(row, 'igstTotal', 'igst_total') ?? 0),
          roundOff: Number(pickField(row, 'roundOff', 'round_off') ?? 0),
          grandTotal: Number(pickField(row, 'grandTotal', 'grand_total') ?? 0),
          amountPaid: Number(pickField(row, 'amountPaid', 'amount_paid') ?? 0),
          notes: String(pickField(row, 'notes', 'notes') ?? ''),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.purchase_items ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      insertPurchaseItemRow(
        db,
        {
          id,
          purchaseId: String(pickField(row, 'purchaseId', 'purchase_id') ?? ''),
          itemId: String(pickField(row, 'itemId', 'item_id') ?? ''),
          itemName: String(pickField(row, 'itemName', 'item_name') ?? ''),
          sku: String(pickField(row, 'sku', 'sku') ?? ''),
          hsnSac: String(pickField(row, 'hsnSac', 'hsn_sac') ?? ''),
          unit: String(pickField(row, 'unit', 'unit') ?? 'PCS'),
          qty: Number(pickField(row, 'qty', 'qty') ?? 1),
          rate: Number(pickField(row, 'rate', 'rate') ?? 0),
          discountPct: Number(pickField(row, 'discountPct', 'discount_pct') ?? 0),
          gstRate: Number(pickField(row, 'gstRate', 'gst_rate') ?? 18),
          taxableValue: Number(pickField(row, 'taxableValue', 'taxable_value') ?? 0),
          cgstAmount: Number(pickField(row, 'cgstAmount', 'cgst_amount') ?? 0),
          sgstAmount: Number(pickField(row, 'sgstAmount', 'sgst_amount') ?? 0),
          igstAmount: Number(pickField(row, 'igstAmount', 'igst_amount') ?? 0),
          lineTotal: Number(pickField(row, 'lineTotal', 'line_total') ?? 0),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    for (const row of tables.dispatches ?? []) {
      const id = String(pickField(row, 'id', 'id') ?? '').trim();
      if (!id) continue;
      const orderId = pickField(row, 'orderId', 'order_id');
      const orderItemId = pickField(row, 'orderItemId', 'order_item_id');
      insertDispatchRow(
        db,
        {
          id,
          dispatchNumber: String(pickField(row, 'dispatchNumber', 'dispatch_number') ?? ''),
          customerId: String(pickField(row, 'customerId', 'customer_id') ?? ''),
          customerName: String(pickField(row, 'customerName', 'customer_name') ?? ''),
          orderId: orderId ? String(orderId) : null,
          orderNumber: String(pickField(row, 'orderNumber', 'order_number') ?? ''),
          orderItemId: orderItemId ? String(orderItemId) : null,
          itemId: String(pickField(row, 'itemId', 'item_id') ?? ''),
          itemName: String(pickField(row, 'itemName', 'item_name') ?? ''),
          sku: String(pickField(row, 'sku', 'sku') ?? ''),
          unit: String(pickField(row, 'unit', 'unit') ?? 'PCS'),
          orderedQty: Number(pickField(row, 'orderedQty', 'ordered_qty') ?? 0),
          dispatchedQty: Number(pickField(row, 'dispatchedQty', 'dispatched_qty') ?? 0),
          dispatchDate: String(pickField(row, 'dispatchDate', 'dispatch_date') ?? ''),
          transporterName: String(pickField(row, 'transporterName', 'transporter_name') ?? ''),
          vehicleNumber: String(pickField(row, 'vehicleNumber', 'vehicle_number') ?? ''),
          lrNumber: String(pickField(row, 'lrNumber', 'lr_number') ?? ''),
          notes: String(pickField(row, 'notes', 'notes') ?? ''),
          updatedAt: String(pickField(row, 'updatedAt', 'updated_at') ?? ts),
          deletedAt: pickField(row, 'deletedAt', 'deleted_at')
            ? String(pickField(row, 'deletedAt', 'deleted_at'))
            : null,
          version: Number(pickField(row, 'version', 'version') ?? 1),
        },
        queueForSync,
      );
      restored++;
    }

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }

  await persistDb(db);
  return restored;
}
