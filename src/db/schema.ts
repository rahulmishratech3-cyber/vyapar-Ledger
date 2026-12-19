import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default('').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const appUsers = pgTable('app_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').default('').notNull(),
  role: text('role').default('staff').notNull(),
  passwordHash: text('password_hash').notNull(),
  workspaceId: text('workspace_id'),
  isActive: boolean('is_active').default(true).notNull(),
  createdBy: text('created_by').default('').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ownerUid: text('owner_uid').notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    id: serial('id').primaryKey(),
    workspaceId: text('workspace_id')
      .references(() => workspaces.id)
      .notNull(),
    userUid: text('user_uid').notNull(),
    role: text('role').default('member').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('workspace_member_unique_idx').on(t.workspaceId, t.userUid)],
);

export const businessProfiles = pgTable('business_profiles', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  legalName: text('legal_name').notNull(),
  tradeName: text('trade_name').default('').notNull(),
  gstin: text('gstin').default('').notNull(),
  stateCode: text('state_code').default('27').notNull(),
  stateName: text('state_name').default('Maharashtra').notNull(),
  address: text('address').default('').notNull(),
  phone: text('phone').default('').notNull(),
  email: text('email').default('').notNull(),
  invoicePrefix: text('invoice_prefix').default('INV').notNull(),
  orderPrefix: text('order_prefix').default('SO').notNull(),
  termsNotes: text('terms_notes').default('').notNull(),
  bankAccountHolder: text('bank_account_holder').default('').notNull(),
  bankName: text('bank_name').default('').notNull(),
  bankAccountNumber: text('bank_account_number').default('').notNull(),
  bankIfsc: text('bank_ifsc').default('').notNull(),
  bankBranch: text('bank_branch').default('').notNull(),
  upiId: text('upi_id').default('').notNull(),
  logoDataUrl: text('logo_data_url').default('').notNull(),
  watermarkText: text('watermark_text').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const customers = pgTable('customers', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  name: text('name').notNull(),
  companyName: text('company_name').default('').notNull(),
  gstin: text('gstin').default('').notNull(),
  stateCode: text('state_code').default('27').notNull(),
  stateName: text('state_name').default('Maharashtra').notNull(),
  email: text('email').default('').notNull(),
  phone: text('phone').default('').notNull(),
  billingAddress: text('billing_address').default('').notNull(),
  creditLimit: doublePrecision('credit_limit').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const items = pgTable('items', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  category: text('category').default('General').notNull(),
  hsnSac: text('hsn_sac').default('8471').notNull(),
  unit: text('unit').default('PCS').notNull(),
  purchasePrice: doublePrecision('purchase_price').default(0).notNull(),
  sellingPrice: doublePrecision('selling_price').default(0).notNull(),
  gstRate: doublePrecision('gst_rate').default(18).notNull(),
  stockQty: doublePrecision('stock_qty').default(0).notNull(),
  reorderLevel: doublePrecision('reorder_level').default(10).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const salesOrders = pgTable('sales_orders', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  orderNumber: text('order_number').notNull(),
  customerId: text('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  orderDate: text('order_date').notNull(),
  expectedDate: text('expected_date').default('').notNull(),
  placeOfSupplyCode: text('place_of_supply_code').default('27').notNull(),
  taxMode: text('tax_mode').default('INTRA_STATE').notNull(),
  status: text('status').default('Draft').notNull(),
  subtotal: doublePrecision('subtotal').default(0).notNull(),
  cgstTotal: doublePrecision('cgst_total').default(0).notNull(),
  sgstTotal: doublePrecision('sgst_total').default(0).notNull(),
  igstTotal: doublePrecision('igst_total').default(0).notNull(),
  grandTotal: doublePrecision('grand_total').default(0).notNull(),
  notes: text('notes').default('').notNull(),
  poNumber: text('po_number').default('').notNull(),
  poDate: text('po_date').default('').notNull(),
  convertedInvoiceId: text('converted_invoice_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const salesOrderItems = pgTable('sales_order_items', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  orderId: text('order_id').notNull(),
  itemId: text('item_id').notNull(),
  itemName: text('item_name').notNull(),
  sku: text('sku').default('').notNull(),
  hsnSac: text('hsn_sac').default('').notNull(),
  unit: text('unit').default('PCS').notNull(),
  qty: doublePrecision('qty').default(1).notNull(),
  rate: doublePrecision('rate').default(0).notNull(),
  discountPct: doublePrecision('discount_pct').default(0).notNull(),
  gstRate: doublePrecision('gst_rate').default(18).notNull(),
  taxableValue: doublePrecision('taxable_value').default(0).notNull(),
  cgstAmount: doublePrecision('cgst_amount').default(0).notNull(),
  sgstAmount: doublePrecision('sgst_amount').default(0).notNull(),
  igstAmount: doublePrecision('igst_amount').default(0).notNull(),
  lineTotal: doublePrecision('line_total').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  invoiceNumber: text('invoice_number').notNull(),
  customerId: text('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  customerGstin: text('customer_gstin').default('').notNull(),
  placeOfSupplyCode: text('place_of_supply_code').default('27').notNull(),
  placeOfSupplyName: text('place_of_supply_name').default('Maharashtra').notNull(),
  taxMode: text('tax_mode').default('INTRA_STATE').notNull(),
  invoiceDate: text('invoice_date').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').default('Draft').notNull(),
  subtotal: doublePrecision('subtotal').default(0).notNull(),
  freightCharges: doublePrecision('freight_charges').default(0).notNull(),
  freightGstRate: doublePrecision('freight_gst_rate').default(18).notNull(),
  cgstTotal: doublePrecision('cgst_total').default(0).notNull(),
  sgstTotal: doublePrecision('sgst_total').default(0).notNull(),
  igstTotal: doublePrecision('igst_total').default(0).notNull(),
  roundOff: doublePrecision('round_off').default(0).notNull(),
  grandTotal: doublePrecision('grand_total').default(0).notNull(),
  amountPaid: doublePrecision('amount_paid').default(0).notNull(),
  notes: text('notes').default('').notNull(),
  poNumber: text('po_number').default('').notNull(),
  poDate: text('po_date').default('').notNull(),
  ewayBillNumber: text('eway_bill_number').default('').notNull(),
  vehicleNumber: text('vehicle_number').default('').notNull(),
  sourceOrderId: text('source_order_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const invoiceItems = pgTable('invoice_items', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  invoiceId: text('invoice_id').notNull(),
  itemId: text('item_id').notNull(),
  itemName: text('item_name').notNull(),
  sku: text('sku').default('').notNull(),
  hsnSac: text('hsn_sac').default('').notNull(),
  unit: text('unit').default('PCS').notNull(),
  qty: doublePrecision('qty').default(1).notNull(),
  rate: doublePrecision('rate').default(0).notNull(),
  discountPct: doublePrecision('discount_pct').default(0).notNull(),
  gstRate: doublePrecision('gst_rate').default(18).notNull(),
  taxableValue: doublePrecision('taxable_value').default(0).notNull(),
  cgstAmount: doublePrecision('cgst_amount').default(0).notNull(),
  sgstAmount: doublePrecision('sgst_amount').default(0).notNull(),
  igstAmount: doublePrecision('igst_amount').default(0).notNull(),
  lineTotal: doublePrecision('line_total').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  invoiceId: text('invoice_id').notNull(),
  invoiceNumber: text('invoice_number').notNull(),
  customerId: text('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  paymentDate: text('payment_date').notNull(),
  amount: doublePrecision('amount').default(0).notNull(),
  mode: text('mode').default('UPI').notNull(),
  referenceNumber: text('reference_number').default('').notNull(),
  notes: text('notes').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  itemId: text('item_id').notNull(),
  itemName: text('item_name').notNull(),
  sku: text('sku').default('').notNull(),
  deltaQty: doublePrecision('delta_qty').default(0).notNull(),
  movementType: text('movement_type').default('ADJUSTMENT').notNull(),
  referenceId: text('reference_id').default('').notNull(),
  note: text('note').default('').notNull(),
  movementDate: text('movement_date').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const purchases = pgTable('purchases', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  billNumber: text('bill_number').notNull(),
  supplierName: text('supplier_name').notNull(),
  supplierGstin: text('supplier_gstin').default('').notNull(),
  supplierStateCode: text('supplier_state_code').default('27').notNull(),
  supplierStateName: text('supplier_state_name').default('Maharashtra').notNull(),
  taxMode: text('tax_mode').default('INTRA_STATE').notNull(),
  billDate: text('bill_date').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').default('Received').notNull(),
  subtotal: doublePrecision('subtotal').default(0).notNull(),
  cgstTotal: doublePrecision('cgst_total').default(0).notNull(),
  sgstTotal: doublePrecision('sgst_total').default(0).notNull(),
  igstTotal: doublePrecision('igst_total').default(0).notNull(),
  roundOff: doublePrecision('round_off').default(0).notNull(),
  grandTotal: doublePrecision('grand_total').default(0).notNull(),
  amountPaid: doublePrecision('amount_paid').default(0).notNull(),
  notes: text('notes').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const purchaseItems = pgTable('purchase_items', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  purchaseId: text('purchase_id').notNull(),
  itemId: text('item_id').notNull(),
  itemName: text('item_name').notNull(),
  sku: text('sku').default('').notNull(),
  hsnSac: text('hsn_sac').default('').notNull(),
  unit: text('unit').default('PCS').notNull(),
  qty: doublePrecision('qty').default(1).notNull(),
  rate: doublePrecision('rate').default(0).notNull(),
  discountPct: doublePrecision('discount_pct').default(0).notNull(),
  gstRate: doublePrecision('gst_rate').default(18).notNull(),
  taxableValue: doublePrecision('taxable_value').default(0).notNull(),
  cgstAmount: doublePrecision('cgst_amount').default(0).notNull(),
  sgstAmount: doublePrecision('sgst_amount').default(0).notNull(),
  igstAmount: doublePrecision('igst_amount').default(0).notNull(),
  lineTotal: doublePrecision('line_total').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});

export const dispatches = pgTable('dispatches', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id)
    .notNull(),
  dispatchNumber: text('dispatch_number').notNull(),
  customerId: text('customer_id').notNull(),
  customerName: text('customer_name').notNull(),
  orderId: text('order_id'),
  orderNumber: text('order_number').default('').notNull(),
  orderItemId: text('order_item_id'),
  itemId: text('item_id').notNull(),
  itemName: text('item_name').notNull(),
  sku: text('sku').default('').notNull(),
  unit: text('unit').default('PCS').notNull(),
  orderedQty: doublePrecision('ordered_qty').default(0).notNull(),
  dispatchedQty: doublePrecision('dispatched_qty').default(0).notNull(),
  dispatchDate: text('dispatch_date').notNull(),
  transporterName: text('transporter_name').default('').notNull(),
  vehicleNumber: text('vehicle_number').default('').notNull(),
  lrNumber: text('lr_number').default('').notNull(),
  notes: text('notes').default('').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  version: integer('version').default(1).notNull(),
});
