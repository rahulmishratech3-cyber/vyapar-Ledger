import { createRequire } from 'module'; const require = createRequire(import.meta.url);
var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/apiApp.ts
import "dotenv/config";
import express from "express";

// src/lib/firebase-admin.ts
import fs from "fs";
import path from "path";
import { initializeApp, getApps, getApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
var DEFAULT_FIREBASE_PROJECT_ID = "project-2eb078a8-db96-41a5-889";
function resolveProjectId() {
  const envProjectId = process.env["FIREBASE_PROJECT_ID"]?.trim() || process.env["VITE_FIREBASE_PROJECT_ID"]?.trim();
  if (envProjectId) {
    return envProjectId;
  }
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (typeof parsed.projectId === "string" && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch (error) {
    console.warn("Could not read firebase-applet-config.json, using default projectId:", error);
  }
  return DEFAULT_FIREBASE_PROJECT_ID;
}
var adminApp = getApps().length ? getApp() : initializeApp({
  projectId: resolveProjectId()
});
var adminAuth = getAuth(adminApp);

// src/middleware/auth.ts
var requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized: Missing token" });
    return;
  }
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Unauthorized: Empty token" });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    res.status(401).json({ error: "Unauthorized: Invalid token" });
    return;
  }
};

// src/db/sync.ts
import crypto from "crypto";
import { and, asc, eq, gt, sql } from "drizzle-orm";

// src/db/index.ts
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// src/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  businessProfiles: () => businessProfiles,
  customers: () => customers,
  dispatches: () => dispatches,
  invoiceItems: () => invoiceItems,
  invoices: () => invoices,
  items: () => items,
  payments: () => payments,
  purchaseItems: () => purchaseItems,
  purchases: () => purchases,
  salesOrderItems: () => salesOrderItems,
  salesOrders: () => salesOrders,
  stockMovements: () => stockMovements,
  users: () => users,
  workspaceMembers: () => workspaceMembers,
  workspaces: () => workspaces
});
import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core";
var users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name").default("").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
var workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerUid: text("owner_uid").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
});
var workspaceMembers = pgTable(
  "workspace_members",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
    userUid: text("user_uid").notNull(),
    role: text("role").default("member").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).defaultNow().notNull()
  },
  (t) => [uniqueIndex("workspace_member_unique_idx").on(t.workspaceId, t.userUid)]
);
var businessProfiles = pgTable("business_profiles", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  legalName: text("legal_name").notNull(),
  tradeName: text("trade_name").default("").notNull(),
  gstin: text("gstin").default("").notNull(),
  stateCode: text("state_code").default("27").notNull(),
  stateName: text("state_name").default("Maharashtra").notNull(),
  address: text("address").default("").notNull(),
  phone: text("phone").default("").notNull(),
  email: text("email").default("").notNull(),
  invoicePrefix: text("invoice_prefix").default("INV").notNull(),
  orderPrefix: text("order_prefix").default("SO").notNull(),
  termsNotes: text("terms_notes").default("").notNull(),
  bankAccountHolder: text("bank_account_holder").default("").notNull(),
  bankName: text("bank_name").default("").notNull(),
  bankAccountNumber: text("bank_account_number").default("").notNull(),
  bankIfsc: text("bank_ifsc").default("").notNull(),
  bankBranch: text("bank_branch").default("").notNull(),
  upiId: text("upi_id").default("").notNull(),
  logoDataUrl: text("logo_data_url").default("").notNull(),
  watermarkText: text("watermark_text").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var customers = pgTable("customers", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  name: text("name").notNull(),
  companyName: text("company_name").default("").notNull(),
  gstin: text("gstin").default("").notNull(),
  stateCode: text("state_code").default("27").notNull(),
  stateName: text("state_name").default("Maharashtra").notNull(),
  email: text("email").default("").notNull(),
  phone: text("phone").default("").notNull(),
  billingAddress: text("billing_address").default("").notNull(),
  creditLimit: doublePrecision("credit_limit").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var items = pgTable("items", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  sku: text("sku").notNull(),
  name: text("name").notNull(),
  category: text("category").default("General").notNull(),
  hsnSac: text("hsn_sac").default("8471").notNull(),
  unit: text("unit").default("PCS").notNull(),
  purchasePrice: doublePrecision("purchase_price").default(0).notNull(),
  sellingPrice: doublePrecision("selling_price").default(0).notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  stockQty: doublePrecision("stock_qty").default(0).notNull(),
  reorderLevel: doublePrecision("reorder_level").default(10).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var salesOrders = pgTable("sales_orders", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  orderNumber: text("order_number").notNull(),
  customerId: text("customer_id").notNull(),
  customerName: text("customer_name").notNull(),
  orderDate: text("order_date").notNull(),
  expectedDate: text("expected_date").default("").notNull(),
  placeOfSupplyCode: text("place_of_supply_code").default("27").notNull(),
  taxMode: text("tax_mode").default("INTRA_STATE").notNull(),
  status: text("status").default("Draft").notNull(),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  cgstTotal: doublePrecision("cgst_total").default(0).notNull(),
  sgstTotal: doublePrecision("sgst_total").default(0).notNull(),
  igstTotal: doublePrecision("igst_total").default(0).notNull(),
  grandTotal: doublePrecision("grand_total").default(0).notNull(),
  notes: text("notes").default("").notNull(),
  poNumber: text("po_number").default("").notNull(),
  poDate: text("po_date").default("").notNull(),
  convertedInvoiceId: text("converted_invoice_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var salesOrderItems = pgTable("sales_order_items", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  orderId: text("order_id").notNull(),
  itemId: text("item_id").notNull(),
  itemName: text("item_name").notNull(),
  sku: text("sku").default("").notNull(),
  hsnSac: text("hsn_sac").default("").notNull(),
  unit: text("unit").default("PCS").notNull(),
  qty: doublePrecision("qty").default(1).notNull(),
  rate: doublePrecision("rate").default(0).notNull(),
  discountPct: doublePrecision("discount_pct").default(0).notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  taxableValue: doublePrecision("taxable_value").default(0).notNull(),
  cgstAmount: doublePrecision("cgst_amount").default(0).notNull(),
  sgstAmount: doublePrecision("sgst_amount").default(0).notNull(),
  igstAmount: doublePrecision("igst_amount").default(0).notNull(),
  lineTotal: doublePrecision("line_total").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var invoices = pgTable("invoices", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  customerId: text("customer_id").notNull(),
  customerName: text("customer_name").notNull(),
  customerGstin: text("customer_gstin").default("").notNull(),
  placeOfSupplyCode: text("place_of_supply_code").default("27").notNull(),
  placeOfSupplyName: text("place_of_supply_name").default("Maharashtra").notNull(),
  taxMode: text("tax_mode").default("INTRA_STATE").notNull(),
  invoiceDate: text("invoice_date").notNull(),
  dueDate: text("due_date").notNull(),
  status: text("status").default("Draft").notNull(),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  freightCharges: doublePrecision("freight_charges").default(0).notNull(),
  freightGstRate: doublePrecision("freight_gst_rate").default(18).notNull(),
  cgstTotal: doublePrecision("cgst_total").default(0).notNull(),
  sgstTotal: doublePrecision("sgst_total").default(0).notNull(),
  igstTotal: doublePrecision("igst_total").default(0).notNull(),
  roundOff: doublePrecision("round_off").default(0).notNull(),
  grandTotal: doublePrecision("grand_total").default(0).notNull(),
  amountPaid: doublePrecision("amount_paid").default(0).notNull(),
  notes: text("notes").default("").notNull(),
  poNumber: text("po_number").default("").notNull(),
  poDate: text("po_date").default("").notNull(),
  ewayBillNumber: text("eway_bill_number").default("").notNull(),
  vehicleNumber: text("vehicle_number").default("").notNull(),
  sourceOrderId: text("source_order_id"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var invoiceItems = pgTable("invoice_items", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  invoiceId: text("invoice_id").notNull(),
  itemId: text("item_id").notNull(),
  itemName: text("item_name").notNull(),
  sku: text("sku").default("").notNull(),
  hsnSac: text("hsn_sac").default("").notNull(),
  unit: text("unit").default("PCS").notNull(),
  qty: doublePrecision("qty").default(1).notNull(),
  rate: doublePrecision("rate").default(0).notNull(),
  discountPct: doublePrecision("discount_pct").default(0).notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  taxableValue: doublePrecision("taxable_value").default(0).notNull(),
  cgstAmount: doublePrecision("cgst_amount").default(0).notNull(),
  sgstAmount: doublePrecision("sgst_amount").default(0).notNull(),
  igstAmount: doublePrecision("igst_amount").default(0).notNull(),
  lineTotal: doublePrecision("line_total").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var payments = pgTable("payments", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  invoiceId: text("invoice_id").notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  customerId: text("customer_id").notNull(),
  customerName: text("customer_name").notNull(),
  paymentDate: text("payment_date").notNull(),
  amount: doublePrecision("amount").default(0).notNull(),
  mode: text("mode").default("UPI").notNull(),
  referenceNumber: text("reference_number").default("").notNull(),
  notes: text("notes").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var stockMovements = pgTable("stock_movements", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  itemId: text("item_id").notNull(),
  itemName: text("item_name").notNull(),
  sku: text("sku").default("").notNull(),
  deltaQty: doublePrecision("delta_qty").default(0).notNull(),
  movementType: text("movement_type").default("ADJUSTMENT").notNull(),
  referenceId: text("reference_id").default("").notNull(),
  note: text("note").default("").notNull(),
  movementDate: text("movement_date").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var purchases = pgTable("purchases", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  billNumber: text("bill_number").notNull(),
  supplierName: text("supplier_name").notNull(),
  supplierGstin: text("supplier_gstin").default("").notNull(),
  supplierStateCode: text("supplier_state_code").default("27").notNull(),
  supplierStateName: text("supplier_state_name").default("Maharashtra").notNull(),
  taxMode: text("tax_mode").default("INTRA_STATE").notNull(),
  billDate: text("bill_date").notNull(),
  dueDate: text("due_date").notNull(),
  status: text("status").default("Received").notNull(),
  subtotal: doublePrecision("subtotal").default(0).notNull(),
  cgstTotal: doublePrecision("cgst_total").default(0).notNull(),
  sgstTotal: doublePrecision("sgst_total").default(0).notNull(),
  igstTotal: doublePrecision("igst_total").default(0).notNull(),
  roundOff: doublePrecision("round_off").default(0).notNull(),
  grandTotal: doublePrecision("grand_total").default(0).notNull(),
  amountPaid: doublePrecision("amount_paid").default(0).notNull(),
  notes: text("notes").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var purchaseItems = pgTable("purchase_items", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  purchaseId: text("purchase_id").notNull(),
  itemId: text("item_id").notNull(),
  itemName: text("item_name").notNull(),
  sku: text("sku").default("").notNull(),
  hsnSac: text("hsn_sac").default("").notNull(),
  unit: text("unit").default("PCS").notNull(),
  qty: doublePrecision("qty").default(1).notNull(),
  rate: doublePrecision("rate").default(0).notNull(),
  discountPct: doublePrecision("discount_pct").default(0).notNull(),
  gstRate: doublePrecision("gst_rate").default(18).notNull(),
  taxableValue: doublePrecision("taxable_value").default(0).notNull(),
  cgstAmount: doublePrecision("cgst_amount").default(0).notNull(),
  sgstAmount: doublePrecision("sgst_amount").default(0).notNull(),
  igstAmount: doublePrecision("igst_amount").default(0).notNull(),
  lineTotal: doublePrecision("line_total").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});
var dispatches = pgTable("dispatches", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").references(() => workspaces.id).notNull(),
  dispatchNumber: text("dispatch_number").notNull(),
  customerId: text("customer_id").notNull(),
  customerName: text("customer_name").notNull(),
  orderId: text("order_id"),
  orderNumber: text("order_number").default("").notNull(),
  orderItemId: text("order_item_id"),
  itemId: text("item_id").notNull(),
  itemName: text("item_name").notNull(),
  sku: text("sku").default("").notNull(),
  unit: text("unit").default("PCS").notNull(),
  orderedQty: doublePrecision("ordered_qty").default(0).notNull(),
  dispatchedQty: doublePrecision("dispatched_qty").default(0).notNull(),
  dispatchDate: text("dispatch_date").notNull(),
  transporterName: text("transporter_name").default("").notNull(),
  vehicleNumber: text("vehicle_number").default("").notNull(),
  lrNumber: text("lr_number").default("").notNull(),
  notes: text("notes").default("").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  version: integer("version").default(1).notNull()
});

// src/db/tls.ts
import fs2 from "fs";
import path2 from "path";
import tls from "tls";
var MAX_CA_CERT_BYTES = 64 * 1024;
function normalizeCaCert(raw) {
  if (!raw || typeof raw !== "string") return void 0;
  let value = raw.trim();
  if (!value) return void 0;
  if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
    value = value.slice(1, -1).trim();
  }
  value = value.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
  if (!value.includes("-----BEGIN CERTIFICATE-----")) {
    try {
      const decoded = Buffer.from(value, "base64").toString("utf8").trim();
      if (decoded.includes("-----BEGIN CERTIFICATE-----") && decoded.includes("-----END CERTIFICATE-----")) {
        value = decoded.replace(/\r\n/g, "\n").trim();
      }
    } catch {
    }
  }
  value = value.split("\n").map((line) => line.trim()).filter((line) => line.length > 0).join("\n");
  if (value.length > MAX_CA_CERT_BYTES) {
    throw new Error("INVALID_URL:CA certificate file is too large (max 64 KB).");
  }
  if (!value.includes("-----BEGIN CERTIFICATE-----") || !value.includes("-----END CERTIFICATE-----")) {
    throw new Error(
      "INVALID_URL:CA certificate must be a valid PEM file (.crt or .pem) containing BEGIN/END CERTIFICATE."
    );
  }
  return value;
}
function isSupabaseHost(connectionUrl) {
  if (!connectionUrl) return false;
  try {
    const host = new URL(connectionUrl).hostname.toLowerCase();
    return host.endsWith(".supabase.co") || host.endsWith(".supabase.com") || host === "supabase.co" || host === "supabase.com";
  } catch {
    return false;
  }
}
function loadConfiguredCaCert(connectionUrl) {
  const inlineEnv = process.env["DATABASE_SSL_CA"]?.trim();
  if (inlineEnv) {
    return inlineEnv;
  }
  const explicitPath = process.env["DATABASE_SSL_CA_PATH"]?.trim();
  if (explicitPath) {
    const resolved = path2.resolve(process.cwd(), explicitPath);
    try {
      if (fs2.existsSync(resolved) && fs2.statSync(resolved).isFile()) {
        const content = fs2.readFileSync(resolved, "utf8").trim();
        if (content) return content;
      }
    } catch {
    }
  }
  if (isSupabaseHost(connectionUrl)) {
    const supabaseCertPaths = [
      path2.resolve(process.cwd(), "certs", "prod-ca-2021.crt"),
      path2.resolve(process.cwd(), "prod-ca-2021.crt")
    ];
    for (const certPath of supabaseCertPaths) {
      try {
        if (fs2.existsSync(certPath) && fs2.statSync(certPath).isFile()) {
          const content = fs2.readFileSync(certPath, "utf8").trim();
          if (content) return content;
        }
      } catch {
      }
    }
  }
  return void 0;
}
function readNodeExtraCaCert() {
  const extraPath = process.env["NODE_EXTRA_CA_CERTS"]?.trim();
  if (!extraPath) return void 0;
  try {
    if (fs2.existsSync(extraPath) && fs2.statSync(extraPath).isFile()) {
      return fs2.readFileSync(extraPath, "utf8").trim() || void 0;
    }
  } catch {
  }
  return void 0;
}
function stripConflictingSslParams(parsedUrl) {
  const clean = new URL(parsedUrl.toString());
  clean.searchParams.delete("sslmode");
  clean.searchParams.delete("ssl");
  clean.searchParams.delete("sslrootcert");
  clean.searchParams.delete("sslcert");
  clean.searchParams.delete("sslkey");
  return clean.toString();
}
function buildVerifiedTlsOptions(rawCaCert) {
  const caCert = normalizeCaCert(rawCaCert);
  if (!caCert) {
    return { rejectUnauthorized: true };
  }
  const extraCa = readNodeExtraCaCert();
  const caList = extraCa ? [...tls.rootCertificates, extraCa, caCert] : [...tls.rootCertificates, caCert];
  return {
    rejectUnauthorized: true,
    ca: caList
  };
}

// src/db/index.ts
function createFailingPool(message) {
  const err = new Error(message);
  const pool2 = new Pool({ max: 0, idleTimeoutMillis: 1 });
  pool2.connect = ((...args) => {
    const maybeCb = args[args.length - 1];
    if (typeof maybeCb === "function") {
      maybeCb(err);
      return;
    }
    return Promise.reject(err);
  });
  pool2.query = ((...args) => {
    const maybeCb = args[args.length - 1];
    if (typeof maybeCb === "function") {
      maybeCb(err);
      return;
    }
    return Promise.reject(err);
  });
  return pool2;
}
var createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env["DATABASE_URL"]?.trim();
    if (databaseUrl) {
      let cleanUrl = databaseUrl;
      try {
        cleanUrl = stripConflictingSslParams(new URL(databaseUrl));
      } catch {
      }
      let ssl;
      try {
        ssl = buildVerifiedTlsOptions(loadConfiguredCaCert(cleanUrl));
      } catch (error) {
        const rawMsg = error instanceof Error ? error.message : "Invalid DATABASE_SSL_CA value.";
        const cleanMsg = rawMsg.startsWith("INVALID_URL:") ? rawMsg.slice("INVALID_URL:".length) : rawMsg;
        const friendlyMsg = `Invalid DATABASE_SSL_CA environment variable: ${cleanMsg}`;
        console.error(friendlyMsg);
        global._postgresPool = createFailingPool(friendlyMsg);
        return global._postgresPool;
      }
      global._postgresPool = new Pool({
        connectionString: cleanUrl,
        ssl,
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env["SQL_HOST"],
        user: process.env["SQL_USER"],
        password: process.env["SQL_PASSWORD"],
        database: process.env["SQL_DB_NAME"],
        max: 10,
        connectionTimeoutMillis: 15e3
      });
    }
    global._postgresPool.on("error", (err) => {
      console.error("Unexpected error on idle SQL pool client:", err);
    });
  }
  return global._postgresPool;
};
var pool = createPool();
var db = drizzle(pool, { schema: schema_exports });

// src/db/sync.ts
function generateInviteCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "VYP-";
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}
function toDate(value, fallback = /* @__PURE__ */ new Date()) {
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}
function toNullableDate(value) {
  if (value === null || value === void 0 || value === "") return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function toStr(value, fallback = "") {
  return typeof value === "string" ? value : value === null || value === void 0 ? fallback : String(value);
}
function toNum(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
async function upsertUserAndEnsureWorkspace(uid, email, displayName) {
  try {
    await db.insert(users).values({ uid, email, displayName }).onConflictDoUpdate({
      target: users.uid,
      set: { email, displayName }
    });
    const existingMemberships = await db.select({
      workspaceId: workspaceMembers.workspaceId,
      role: workspaceMembers.role,
      name: workspaces.name,
      inviteCode: workspaces.inviteCode
    }).from(workspaceMembers).innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id)).where(eq(workspaceMembers.userUid, uid)).orderBy(asc(workspaces.createdAt), asc(workspaces.id));
    if (existingMemberships.length === 0) {
      const workspaceId = crypto.randomUUID();
      const inviteCode = generateInviteCode();
      const workspaceName = displayName ? `${displayName}'s Ledger` : "Primary Business Ledger";
      await db.transaction(async (tx) => {
        await tx.insert(workspaces).values({
          id: workspaceId,
          name: workspaceName,
          ownerUid: uid,
          inviteCode
        });
        await tx.insert(workspaceMembers).values({
          workspaceId,
          userUid: uid,
          role: "owner"
        });
      });
      return [
        {
          id: workspaceId,
          name: workspaceName,
          inviteCode,
          role: "owner",
          memberCount: 1
        }
      ];
    }
    const result = [];
    for (const m of existingMemberships) {
      const countRows = await db.select({ count: sql`count(*)::int` }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, m.workspaceId));
      result.push({
        id: m.workspaceId,
        name: m.name,
        inviteCode: m.inviteCode,
        role: m.role,
        memberCount: countRows[0]?.count ?? 1
      });
    }
    return result;
  } catch (error) {
    console.error("Database user/workspace sync failed:", error);
    const causeCode = error instanceof Error && typeof error.cause === "object" && error.cause !== null && "code" in error.cause ? String(error.cause.code ?? "") : "";
    const causeMsg = error instanceof Error ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ""} ${causeCode}` : "";
    if (/self-signed certificate|unable to verify|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT/i.test(
      causeMsg
    )) {
      throw new Error(
        "Database TLS certificate verification failed. Set DATABASE_SSL_CA to the contents of your Supabase prod-ca-2021.crt certificate (or base64-encoded PEM), or add certs/prod-ca-2021.crt to the project.",
        { cause: error }
      );
    }
    throw new Error("Unable to initialize cloud workspace. Please try again.", { cause: error });
  }
}
async function joinWorkspaceByInviteCode(uid, inviteCode) {
  try {
    const cleanCode = inviteCode.trim().toUpperCase();
    const found = await db.select().from(workspaces).where(eq(workspaces.inviteCode, cleanCode));
    if (found.length === 0) {
      throw new Error("WORKSPACE_NOT_FOUND");
    }
    const ws = found[0];
    await db.insert(workspaceMembers).values({
      workspaceId: ws.id,
      userUid: uid,
      role: "member"
    }).onConflictDoNothing();
    const countRows = await db.select({ count: sql`count(*)::int` }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, ws.id));
    return {
      id: ws.id,
      name: ws.name,
      inviteCode: ws.inviteCode,
      role: ws.ownerUid === uid ? "owner" : "member",
      memberCount: countRows[0]?.count ?? 1
    };
  } catch (error) {
    if (error instanceof Error && error.message === "WORKSPACE_NOT_FOUND") {
      throw error;
    }
    console.error("Failed to join workspace by invite code:", error);
    throw new Error("Unable to join workspace right now.", { cause: error });
  }
}
async function syncWorkspaceDelta(uid, email, displayName, request) {
  try {
    const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
    const activeWorkspace = (request.workspaceId ? userWorkspaces.find((w) => w.id === request.workspaceId) : void 0) ?? userWorkspaces[0];
    if (!activeWorkspace) {
      throw new Error("UNAUTHORIZED_WORKSPACE");
    }
    const workspaceId = activeWorkspace.id;
    const serverTime = /* @__PURE__ */ new Date();
    let pushedCount = 0;
    await db.transaction(async (tx) => {
      for (const mut of request.mutations ?? []) {
        const p = mut.payload;
        const id = toStr(p["id"]);
        if (!id) continue;
        const incomingUpdatedAt = toDate(p["updatedAt"], serverTime);
        const deletedAt = toNullableDate(p["deletedAt"]);
        const version = Math.max(1, Math.trunc(toNum(p["version"], 1)));
        const shouldApply = async (existingRow) => {
          if (!existingRow) return true;
          if (existingRow.workspaceId !== workspaceId) return false;
          return incomingUpdatedAt.getTime() >= existingRow.updatedAt.getTime();
        };
        switch (mut.table) {
          case "business_profiles": {
            const existing = await tx.select({ workspaceId: businessProfiles.workspaceId, updatedAt: businessProfiles.updatedAt }).from(businessProfiles).where(eq(businessProfiles.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              legalName: toStr(p["legalName"], "My Business"),
              tradeName: toStr(p["tradeName"]),
              gstin: toStr(p["gstin"]),
              stateCode: toStr(p["stateCode"], "27"),
              stateName: toStr(p["stateName"], "Maharashtra"),
              address: toStr(p["address"]),
              phone: toStr(p["phone"]),
              email: toStr(p["email"]),
              invoicePrefix: toStr(p["invoicePrefix"], "INV"),
              orderPrefix: toStr(p["orderPrefix"], "SO"),
              termsNotes: toStr(p["termsNotes"]),
              bankAccountHolder: toStr(p["bankAccountHolder"]),
              bankName: toStr(p["bankName"]),
              bankAccountNumber: toStr(p["bankAccountNumber"]),
              bankIfsc: toStr(p["bankIfsc"]),
              bankBranch: toStr(p["bankBranch"]),
              upiId: toStr(p["upiId"]),
              logoDataUrl: toStr(p["logoDataUrl"]),
              watermarkText: toStr(p["watermarkText"]),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(businessProfiles).values(row).onConflictDoUpdate({
              target: businessProfiles.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "customers": {
            const existing = await tx.select({ workspaceId: customers.workspaceId, updatedAt: customers.updatedAt }).from(customers).where(eq(customers.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              name: toStr(p["name"], "Unnamed Customer"),
              companyName: toStr(p["companyName"]),
              gstin: toStr(p["gstin"]),
              stateCode: toStr(p["stateCode"], "27"),
              stateName: toStr(p["stateName"], "Maharashtra"),
              email: toStr(p["email"]),
              phone: toStr(p["phone"]),
              billingAddress: toStr(p["billingAddress"]),
              creditLimit: toNum(p["creditLimit"], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(customers).values(row).onConflictDoUpdate({
              target: customers.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "items": {
            const existing = await tx.select({ workspaceId: items.workspaceId, updatedAt: items.updatedAt }).from(items).where(eq(items.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              sku: toStr(p["sku"], "SKU-000"),
              name: toStr(p["name"], "Unnamed Item"),
              category: toStr(p["category"], "General"),
              hsnSac: toStr(p["hsnSac"], "8471"),
              unit: toStr(p["unit"], "PCS"),
              purchasePrice: toNum(p["purchasePrice"], 0),
              sellingPrice: toNum(p["sellingPrice"], 0),
              gstRate: toNum(p["gstRate"], 18),
              stockQty: toNum(p["stockQty"], 0),
              reorderLevel: toNum(p["reorderLevel"], 10),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(items).values(row).onConflictDoUpdate({
              target: items.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "sales_orders": {
            const existing = await tx.select({ workspaceId: salesOrders.workspaceId, updatedAt: salesOrders.updatedAt }).from(salesOrders).where(eq(salesOrders.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              orderNumber: toStr(p["orderNumber"]),
              customerId: toStr(p["customerId"]),
              customerName: toStr(p["customerName"]),
              orderDate: toStr(p["orderDate"]),
              expectedDate: toStr(p["expectedDate"]),
              placeOfSupplyCode: toStr(p["placeOfSupplyCode"], "27"),
              taxMode: toStr(p["taxMode"], "INTRA_STATE"),
              status: toStr(p["status"], "Draft"),
              subtotal: toNum(p["subtotal"], 0),
              cgstTotal: toNum(p["cgstTotal"], 0),
              sgstTotal: toNum(p["sgstTotal"], 0),
              igstTotal: toNum(p["igstTotal"], 0),
              grandTotal: toNum(p["grandTotal"], 0),
              notes: toStr(p["notes"]),
              poNumber: toStr(p["poNumber"]),
              poDate: toStr(p["poDate"]),
              convertedInvoiceId: p["convertedInvoiceId"] ? toStr(p["convertedInvoiceId"]) : null,
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(salesOrders).values(row).onConflictDoUpdate({
              target: salesOrders.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "sales_order_items": {
            const existing = await tx.select({ workspaceId: salesOrderItems.workspaceId, updatedAt: salesOrderItems.updatedAt }).from(salesOrderItems).where(eq(salesOrderItems.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              orderId: toStr(p["orderId"]),
              itemId: toStr(p["itemId"]),
              itemName: toStr(p["itemName"]),
              sku: toStr(p["sku"]),
              hsnSac: toStr(p["hsnSac"]),
              unit: toStr(p["unit"], "PCS"),
              qty: toNum(p["qty"], 1),
              rate: toNum(p["rate"], 0),
              discountPct: toNum(p["discountPct"], 0),
              gstRate: toNum(p["gstRate"], 18),
              taxableValue: toNum(p["taxableValue"], 0),
              cgstAmount: toNum(p["cgstAmount"], 0),
              sgstAmount: toNum(p["sgstAmount"], 0),
              igstAmount: toNum(p["igstAmount"], 0),
              lineTotal: toNum(p["lineTotal"], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(salesOrderItems).values(row).onConflictDoUpdate({
              target: salesOrderItems.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "invoices": {
            const existing = await tx.select({ workspaceId: invoices.workspaceId, updatedAt: invoices.updatedAt }).from(invoices).where(eq(invoices.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              invoiceNumber: toStr(p["invoiceNumber"]),
              customerId: toStr(p["customerId"]),
              customerName: toStr(p["customerName"]),
              customerGstin: toStr(p["customerGstin"]),
              placeOfSupplyCode: toStr(p["placeOfSupplyCode"], "27"),
              placeOfSupplyName: toStr(p["placeOfSupplyName"], "Maharashtra"),
              taxMode: toStr(p["taxMode"], "INTRA_STATE"),
              invoiceDate: toStr(p["invoiceDate"]),
              dueDate: toStr(p["dueDate"]),
              status: toStr(p["status"], "Draft"),
              subtotal: toNum(p["subtotal"], 0),
              freightCharges: toNum(p["freightCharges"], 0),
              freightGstRate: toNum(p["freightGstRate"], 18),
              cgstTotal: toNum(p["cgstTotal"], 0),
              sgstTotal: toNum(p["sgstTotal"], 0),
              igstTotal: toNum(p["igstTotal"], 0),
              roundOff: toNum(p["roundOff"], 0),
              grandTotal: toNum(p["grandTotal"], 0),
              amountPaid: toNum(p["amountPaid"], 0),
              notes: toStr(p["notes"]),
              poNumber: toStr(p["poNumber"]),
              poDate: toStr(p["poDate"]),
              ewayBillNumber: toStr(p["ewayBillNumber"]),
              vehicleNumber: toStr(p["vehicleNumber"]),
              sourceOrderId: p["sourceOrderId"] ? toStr(p["sourceOrderId"]) : null,
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(invoices).values(row).onConflictDoUpdate({
              target: invoices.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "invoice_items": {
            const existing = await tx.select({ workspaceId: invoiceItems.workspaceId, updatedAt: invoiceItems.updatedAt }).from(invoiceItems).where(eq(invoiceItems.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              invoiceId: toStr(p["invoiceId"]),
              itemId: toStr(p["itemId"]),
              itemName: toStr(p["itemName"]),
              sku: toStr(p["sku"]),
              hsnSac: toStr(p["hsnSac"]),
              unit: toStr(p["unit"], "PCS"),
              qty: toNum(p["qty"], 1),
              rate: toNum(p["rate"], 0),
              discountPct: toNum(p["discountPct"], 0),
              gstRate: toNum(p["gstRate"], 18),
              taxableValue: toNum(p["taxableValue"], 0),
              cgstAmount: toNum(p["cgstAmount"], 0),
              sgstAmount: toNum(p["sgstAmount"], 0),
              igstAmount: toNum(p["igstAmount"], 0),
              lineTotal: toNum(p["lineTotal"], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(invoiceItems).values(row).onConflictDoUpdate({
              target: invoiceItems.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "payments": {
            const existing = await tx.select({ workspaceId: payments.workspaceId, updatedAt: payments.updatedAt }).from(payments).where(eq(payments.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              invoiceId: toStr(p["invoiceId"]),
              invoiceNumber: toStr(p["invoiceNumber"]),
              customerId: toStr(p["customerId"]),
              customerName: toStr(p["customerName"]),
              paymentDate: toStr(p["paymentDate"]),
              amount: toNum(p["amount"], 0),
              mode: toStr(p["mode"], "UPI"),
              referenceNumber: toStr(p["referenceNumber"]),
              notes: toStr(p["notes"]),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(payments).values(row).onConflictDoUpdate({
              target: payments.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "stock_movements": {
            const existing = await tx.select({ workspaceId: stockMovements.workspaceId, updatedAt: stockMovements.updatedAt }).from(stockMovements).where(eq(stockMovements.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              itemId: toStr(p["itemId"]),
              itemName: toStr(p["itemName"]),
              sku: toStr(p["sku"]),
              deltaQty: toNum(p["deltaQty"], 0),
              movementType: toStr(p["movementType"], "ADJUSTMENT"),
              referenceId: toStr(p["referenceId"]),
              note: toStr(p["note"]),
              movementDate: toStr(p["movementDate"]),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(stockMovements).values(row).onConflictDoUpdate({
              target: stockMovements.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "purchases": {
            const existing = await tx.select({ workspaceId: purchases.workspaceId, updatedAt: purchases.updatedAt }).from(purchases).where(eq(purchases.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              billNumber: toStr(p["billNumber"]),
              supplierName: toStr(p["supplierName"]),
              supplierGstin: toStr(p["supplierGstin"]),
              supplierStateCode: toStr(p["supplierStateCode"], "27"),
              supplierStateName: toStr(p["supplierStateName"], "Maharashtra"),
              taxMode: toStr(p["taxMode"], "INTRA_STATE"),
              billDate: toStr(p["billDate"]),
              dueDate: toStr(p["dueDate"]),
              status: toStr(p["status"], "Received"),
              subtotal: toNum(p["subtotal"], 0),
              cgstTotal: toNum(p["cgstTotal"], 0),
              sgstTotal: toNum(p["sgstTotal"], 0),
              igstTotal: toNum(p["igstTotal"], 0),
              roundOff: toNum(p["roundOff"], 0),
              grandTotal: toNum(p["grandTotal"], 0),
              amountPaid: toNum(p["amountPaid"], 0),
              notes: toStr(p["notes"]),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(purchases).values(row).onConflictDoUpdate({
              target: purchases.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "purchase_items": {
            const existing = await tx.select({ workspaceId: purchaseItems.workspaceId, updatedAt: purchaseItems.updatedAt }).from(purchaseItems).where(eq(purchaseItems.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              purchaseId: toStr(p["purchaseId"]),
              itemId: toStr(p["itemId"]),
              itemName: toStr(p["itemName"]),
              sku: toStr(p["sku"]),
              hsnSac: toStr(p["hsnSac"]),
              unit: toStr(p["unit"], "PCS"),
              qty: toNum(p["qty"], 1),
              rate: toNum(p["rate"], 0),
              discountPct: toNum(p["discountPct"], 0),
              gstRate: toNum(p["gstRate"], 18),
              taxableValue: toNum(p["taxableValue"], 0),
              cgstAmount: toNum(p["cgstAmount"], 0),
              sgstAmount: toNum(p["sgstAmount"], 0),
              igstAmount: toNum(p["igstAmount"], 0),
              lineTotal: toNum(p["lineTotal"], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(purchaseItems).values(row).onConflictDoUpdate({
              target: purchaseItems.id,
              set: row
            });
            pushedCount++;
            break;
          }
          case "dispatches": {
            const existing = await tx.select({ workspaceId: dispatches.workspaceId, updatedAt: dispatches.updatedAt }).from(dispatches).where(eq(dispatches.id, id));
            if (!await shouldApply(existing[0])) break;
            const row = {
              id,
              workspaceId,
              dispatchNumber: toStr(p["dispatchNumber"]),
              customerId: toStr(p["customerId"]),
              customerName: toStr(p["customerName"]),
              orderId: p["orderId"] ? toStr(p["orderId"]) : null,
              orderNumber: toStr(p["orderNumber"]),
              orderItemId: p["orderItemId"] ? toStr(p["orderItemId"]) : null,
              itemId: toStr(p["itemId"]),
              itemName: toStr(p["itemName"]),
              sku: toStr(p["sku"]),
              unit: toStr(p["unit"], "PCS"),
              orderedQty: toNum(p["orderedQty"], 0),
              dispatchedQty: toNum(p["dispatchedQty"], 0),
              dispatchDate: toStr(p["dispatchDate"]),
              transporterName: toStr(p["transporterName"]),
              vehicleNumber: toStr(p["vehicleNumber"]),
              lrNumber: toStr(p["lrNumber"]),
              notes: toStr(p["notes"]),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version
            };
            await tx.insert(dispatches).values(row).onConflictDoUpdate({
              target: dispatches.id,
              set: row
            });
            pushedCount++;
            break;
          }
        }
      }
    });
    const since = request.lastSyncedAt ? toNullableDate(request.lastSyncedAt) : null;
    const serialize = (rows) => rows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
      deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null
    }));
    const pullTable = async (table) => {
      const condition = since ? and(eq(table.workspaceId, workspaceId), gt(table.updatedAt, since)) : eq(table.workspaceId, workspaceId);
      const rows = await db.select().from(table).where(condition);
      return serialize(rows);
    };
    const changes = {
      business_profiles: await pullTable(businessProfiles),
      customers: await pullTable(customers),
      items: await pullTable(items),
      sales_orders: await pullTable(salesOrders),
      sales_order_items: await pullTable(salesOrderItems),
      invoices: await pullTable(invoices),
      invoice_items: await pullTable(invoiceItems),
      payments: await pullTable(payments),
      stock_movements: await pullTable(stockMovements),
      purchases: await pullTable(purchases),
      purchase_items: await pullTable(purchaseItems),
      dispatches: await pullTable(dispatches)
    };
    const pulledCount = Object.values(changes).reduce((sum, arr) => sum + arr.length, 0);
    return {
      workspace: activeWorkspace,
      serverTime: serverTime.toISOString(),
      pushedCount,
      pulledCount,
      changes
    };
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED_WORKSPACE" || error.message.includes("Database TLS certificate verification failed"))) {
      throw error;
    }
    console.error("Cloud SQL delta sync failed:", error);
    throw new Error("Synchronization failed. Please try again later.", { cause: error });
  }
}

// src/db/backup.ts
import dns from "dns/promises";
import net from "net";
import { eq as eq2, inArray, sql as sql2 } from "drizzle-orm";
import { Client } from "pg";
var BACKUP_TABLES = [
  "business_profiles",
  "customers",
  "items",
  "sales_orders",
  "sales_order_items",
  "invoices",
  "invoice_items",
  "payments",
  "stock_movements",
  "purchases",
  "purchase_items",
  "dispatches"
];
var TABLE_MAP = {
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
  dispatches
};
var MAX_ROWS_PER_TABLE = 25e3;
var SQL_COLUMNS = {
  business_profiles: [
    "id",
    "workspace_id",
    "legal_name",
    "trade_name",
    "gstin",
    "state_code",
    "state_name",
    "address",
    "phone",
    "email",
    "invoice_prefix",
    "order_prefix",
    "terms_notes",
    "bank_account_holder",
    "bank_name",
    "bank_account_number",
    "bank_ifsc",
    "bank_branch",
    "upi_id",
    "logo_data_url",
    "watermark_text",
    "updated_at",
    "deleted_at",
    "version"
  ],
  customers: [
    "id",
    "workspace_id",
    "name",
    "company_name",
    "gstin",
    "state_code",
    "state_name",
    "email",
    "phone",
    "billing_address",
    "credit_limit",
    "updated_at",
    "deleted_at",
    "version"
  ],
  items: [
    "id",
    "workspace_id",
    "sku",
    "name",
    "category",
    "hsn_sac",
    "unit",
    "purchase_price",
    "selling_price",
    "gst_rate",
    "stock_qty",
    "reorder_level",
    "updated_at",
    "deleted_at",
    "version"
  ],
  sales_orders: [
    "id",
    "workspace_id",
    "order_number",
    "customer_id",
    "customer_name",
    "order_date",
    "expected_date",
    "place_of_supply_code",
    "tax_mode",
    "status",
    "subtotal",
    "cgst_total",
    "sgst_total",
    "igst_total",
    "grand_total",
    "notes",
    "po_number",
    "po_date",
    "converted_invoice_id",
    "updated_at",
    "deleted_at",
    "version"
  ],
  sales_order_items: [
    "id",
    "workspace_id",
    "order_id",
    "item_id",
    "item_name",
    "sku",
    "hsn_sac",
    "unit",
    "qty",
    "rate",
    "discount_pct",
    "gst_rate",
    "taxable_value",
    "cgst_amount",
    "sgst_amount",
    "igst_amount",
    "line_total",
    "updated_at",
    "deleted_at",
    "version"
  ],
  invoices: [
    "id",
    "workspace_id",
    "invoice_number",
    "customer_id",
    "customer_name",
    "customer_gstin",
    "place_of_supply_code",
    "place_of_supply_name",
    "tax_mode",
    "invoice_date",
    "due_date",
    "status",
    "subtotal",
    "freight_charges",
    "freight_gst_rate",
    "cgst_total",
    "sgst_total",
    "igst_total",
    "round_off",
    "grand_total",
    "amount_paid",
    "notes",
    "po_number",
    "po_date",
    "eway_bill_number",
    "vehicle_number",
    "source_order_id",
    "updated_at",
    "deleted_at",
    "version"
  ],
  invoice_items: [
    "id",
    "workspace_id",
    "invoice_id",
    "item_id",
    "item_name",
    "sku",
    "hsn_sac",
    "unit",
    "qty",
    "rate",
    "discount_pct",
    "gst_rate",
    "taxable_value",
    "cgst_amount",
    "sgst_amount",
    "igst_amount",
    "line_total",
    "updated_at",
    "deleted_at",
    "version"
  ],
  payments: [
    "id",
    "workspace_id",
    "invoice_id",
    "invoice_number",
    "customer_id",
    "customer_name",
    "payment_date",
    "amount",
    "mode",
    "reference_number",
    "notes",
    "updated_at",
    "deleted_at",
    "version"
  ],
  stock_movements: [
    "id",
    "workspace_id",
    "item_id",
    "item_name",
    "sku",
    "delta_qty",
    "movement_type",
    "reference_id",
    "note",
    "movement_date",
    "updated_at",
    "deleted_at",
    "version"
  ],
  purchases: [
    "id",
    "workspace_id",
    "bill_number",
    "supplier_name",
    "supplier_gstin",
    "supplier_state_code",
    "supplier_state_name",
    "tax_mode",
    "bill_date",
    "due_date",
    "status",
    "subtotal",
    "cgst_total",
    "sgst_total",
    "igst_total",
    "round_off",
    "grand_total",
    "amount_paid",
    "notes",
    "updated_at",
    "deleted_at",
    "version"
  ],
  purchase_items: [
    "id",
    "workspace_id",
    "purchase_id",
    "item_id",
    "item_name",
    "sku",
    "hsn_sac",
    "unit",
    "qty",
    "rate",
    "discount_pct",
    "gst_rate",
    "taxable_value",
    "cgst_amount",
    "sgst_amount",
    "igst_amount",
    "line_total",
    "updated_at",
    "deleted_at",
    "version"
  ],
  dispatches: [
    "id",
    "workspace_id",
    "dispatch_number",
    "customer_id",
    "customer_name",
    "order_id",
    "order_number",
    "order_item_id",
    "item_id",
    "item_name",
    "sku",
    "unit",
    "ordered_qty",
    "dispatched_qty",
    "dispatch_date",
    "transporter_name",
    "vehicle_number",
    "lr_number",
    "notes",
    "updated_at",
    "deleted_at",
    "version"
  ]
};
function snakeToCamel(key) {
  return key.replace(/_([a-z])/g, (_m, ch) => ch.toUpperCase());
}
function emptyCounts() {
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
    dispatches: 0
  };
}
function toStr2(value, fallback = "") {
  return typeof value === "string" ? value : value === null || value === void 0 ? fallback : String(value);
}
function toNum2(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function toDate2(value, fallback = /* @__PURE__ */ new Date()) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallback;
}
function toNullableDate2(value) {
  if (value === null || value === void 0 || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function pick(row, camel, snake) {
  if (Object.prototype.hasOwnProperty.call(row, camel)) return row[camel];
  if (Object.prototype.hasOwnProperty.call(row, snake)) return row[snake];
  return void 0;
}
function serializeRows(rows) {
  return rows.map((r) => {
    const out = { ...r };
    if (out["updatedAt"] instanceof Date) {
      out["updatedAt"] = out["updatedAt"].toISOString();
    }
    if (out["deletedAt"] instanceof Date) {
      out["deletedAt"] = out["deletedAt"].toISOString();
    } else if (out["deletedAt"] === void 0) {
      out["deletedAt"] = null;
    }
    return out;
  });
}
async function resolveWorkspace(uid, email, displayName, requestedWorkspaceId) {
  const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
  if (requestedWorkspaceId) {
    const matched = userWorkspaces.find((w) => w.id === requestedWorkspaceId);
    if (!matched) {
      throw new Error("UNAUTHORIZED_WORKSPACE");
    }
    return matched;
  }
  const fallback = userWorkspaces[0];
  if (!fallback) {
    throw new Error("UNAUTHORIZED_WORKSPACE");
  }
  return fallback;
}
async function readWorkspaceTables(workspaceId) {
  const out = {};
  for (const tableName of BACKUP_TABLES) {
    const table = TABLE_MAP[tableName];
    const rows = await db.select().from(table).where(eq2(table.workspaceId, workspaceId));
    out[tableName] = serializeRows(rows);
  }
  return out;
}
async function exportWorkspaceBackup(uid, email, displayName, workspaceId) {
  const workspace = await resolveWorkspace(uid, email, displayName, workspaceId);
  const tables = await readWorkspaceTables(workspace.id);
  const counts = emptyCounts();
  for (const t of BACKUP_TABLES) {
    counts[t] = tables[t].length;
  }
  return {
    format: "vyaparledger-backup",
    version: 1,
    source: "postgresql",
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    workspaceName: workspace.name,
    counts,
    tables
  };
}
function escapeSqlLiteral(val) {
  if (val === null || val === void 0) return "NULL";
  if (typeof val === "number") {
    return Number.isFinite(val) ? String(val) : "0";
  }
  if (typeof val === "boolean") {
    return val ? "TRUE" : "FALSE";
  }
  const raw = val instanceof Date ? val.toISOString() : String(val);
  const cleaned = raw.replace(/\0/g, "").replace(/'/g, "''");
  return `'${cleaned}'`;
}
async function exportWorkspaceSqlDump(uid, email, displayName, workspaceId) {
  const backup = await exportWorkspaceBackup(uid, email, displayName, workspaceId);
  const lines = [
    "-- VyaparLedger PostgreSQL / Supabase Backup Export",
    `-- Exported At: ${backup.exportedAt}`,
    `-- Workspace: ${(backup.workspaceName ?? "Primary").replace(/[\r\n]+/g, " ")}`,
    "BEGIN;",
    ""
  ];
  for (const tableName of BACKUP_TABLES) {
    const rows = backup.tables[tableName];
    if (rows.length === 0) continue;
    const cols = SQL_COLUMNS[tableName];
    const colList = cols.map((c) => `"${c}"`).join(", ");
    const updateSet = cols.filter((c) => c !== "id").map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ");
    lines.push(`-- Table: public.${tableName} (${rows.length} rows)`);
    for (const row of rows) {
      const vals = cols.map((col) => {
        const camel = snakeToCamel(col);
        return escapeSqlLiteral(row[camel] ?? row[col] ?? null);
      });
      lines.push(
        `INSERT INTO "public"."${tableName}" (${colList}) VALUES (${vals.join(", ")}) ON CONFLICT ("id") DO UPDATE SET ${updateSet};`
      );
    }
    lines.push("");
  }
  lines.push("COMMIT;");
  lines.push("");
  const dateStr = backup.exportedAt.slice(0, 10);
  return {
    fileName: `vyaparledger-postgres-backup-${dateStr}.sql`,
    sqlText: lines.join("\n")
  };
}
function normalizeRowForTable(tableName, p, workspaceId, now) {
  const id = toStr2(pick(p, "id", "id")).trim();
  if (!id) return null;
  const updatedAt = toDate2(pick(p, "updatedAt", "updated_at"), now);
  const deletedAt = toNullableDate2(pick(p, "deletedAt", "deleted_at"));
  const version = Math.max(1, Math.trunc(toNum2(pick(p, "version", "version"), 1)));
  switch (tableName) {
    case "business_profiles":
      return {
        id,
        workspaceId,
        legalName: toStr2(pick(p, "legalName", "legal_name"), "My Business"),
        tradeName: toStr2(pick(p, "tradeName", "trade_name")),
        gstin: toStr2(pick(p, "gstin", "gstin")),
        stateCode: toStr2(pick(p, "stateCode", "state_code"), "27"),
        stateName: toStr2(pick(p, "stateName", "state_name"), "Maharashtra"),
        address: toStr2(pick(p, "address", "address")),
        phone: toStr2(pick(p, "phone", "phone")),
        email: toStr2(pick(p, "email", "email")),
        invoicePrefix: toStr2(pick(p, "invoicePrefix", "invoice_prefix"), "INV"),
        orderPrefix: toStr2(pick(p, "orderPrefix", "order_prefix"), "SO"),
        termsNotes: toStr2(pick(p, "termsNotes", "terms_notes")),
        bankAccountHolder: toStr2(pick(p, "bankAccountHolder", "bank_account_holder")),
        bankName: toStr2(pick(p, "bankName", "bank_name")),
        bankAccountNumber: toStr2(pick(p, "bankAccountNumber", "bank_account_number")),
        bankIfsc: toStr2(pick(p, "bankIfsc", "bank_ifsc")),
        bankBranch: toStr2(pick(p, "bankBranch", "bank_branch")),
        upiId: toStr2(pick(p, "upiId", "upi_id")),
        logoDataUrl: toStr2(pick(p, "logoDataUrl", "logo_data_url")),
        watermarkText: toStr2(pick(p, "watermarkText", "watermark_text")),
        updatedAt,
        deletedAt,
        version
      };
    case "customers":
      return {
        id,
        workspaceId,
        name: toStr2(pick(p, "name", "name"), "Unnamed Customer"),
        companyName: toStr2(pick(p, "companyName", "company_name")),
        gstin: toStr2(pick(p, "gstin", "gstin")),
        stateCode: toStr2(pick(p, "stateCode", "state_code"), "27"),
        stateName: toStr2(pick(p, "stateName", "state_name"), "Maharashtra"),
        email: toStr2(pick(p, "email", "email")),
        phone: toStr2(pick(p, "phone", "phone")),
        billingAddress: toStr2(pick(p, "billingAddress", "billing_address")),
        creditLimit: toNum2(pick(p, "creditLimit", "credit_limit"), 0),
        updatedAt,
        deletedAt,
        version
      };
    case "items":
      return {
        id,
        workspaceId,
        sku: toStr2(pick(p, "sku", "sku"), "SKU-000"),
        name: toStr2(pick(p, "name", "name"), "Unnamed Item"),
        category: toStr2(pick(p, "category", "category"), "General"),
        hsnSac: toStr2(pick(p, "hsnSac", "hsn_sac"), "8471"),
        unit: toStr2(pick(p, "unit", "unit"), "PCS"),
        purchasePrice: toNum2(pick(p, "purchasePrice", "purchase_price"), 0),
        sellingPrice: toNum2(pick(p, "sellingPrice", "selling_price"), 0),
        gstRate: toNum2(pick(p, "gstRate", "gst_rate"), 18),
        stockQty: toNum2(pick(p, "stockQty", "stock_qty"), 0),
        reorderLevel: toNum2(pick(p, "reorderLevel", "reorder_level"), 10),
        updatedAt,
        deletedAt,
        version
      };
    case "sales_orders": {
      const converted = pick(p, "convertedInvoiceId", "converted_invoice_id");
      return {
        id,
        workspaceId,
        orderNumber: toStr2(pick(p, "orderNumber", "order_number")),
        customerId: toStr2(pick(p, "customerId", "customer_id")),
        customerName: toStr2(pick(p, "customerName", "customer_name")),
        orderDate: toStr2(pick(p, "orderDate", "order_date")),
        expectedDate: toStr2(pick(p, "expectedDate", "expected_date")),
        placeOfSupplyCode: toStr2(pick(p, "placeOfSupplyCode", "place_of_supply_code"), "27"),
        taxMode: toStr2(pick(p, "taxMode", "tax_mode"), "INTRA_STATE"),
        status: toStr2(pick(p, "status", "status"), "Draft"),
        subtotal: toNum2(pick(p, "subtotal", "subtotal"), 0),
        cgstTotal: toNum2(pick(p, "cgstTotal", "cgst_total"), 0),
        sgstTotal: toNum2(pick(p, "sgstTotal", "sgst_total"), 0),
        igstTotal: toNum2(pick(p, "igstTotal", "igst_total"), 0),
        grandTotal: toNum2(pick(p, "grandTotal", "grand_total"), 0),
        notes: toStr2(pick(p, "notes", "notes")),
        poNumber: toStr2(pick(p, "poNumber", "po_number")),
        poDate: toStr2(pick(p, "poDate", "po_date")),
        convertedInvoiceId: converted ? toStr2(converted) : null,
        updatedAt,
        deletedAt,
        version
      };
    }
    case "sales_order_items":
      return {
        id,
        workspaceId,
        orderId: toStr2(pick(p, "orderId", "order_id")),
        itemId: toStr2(pick(p, "itemId", "item_id")),
        itemName: toStr2(pick(p, "itemName", "item_name")),
        sku: toStr2(pick(p, "sku", "sku")),
        hsnSac: toStr2(pick(p, "hsnSac", "hsn_sac")),
        unit: toStr2(pick(p, "unit", "unit"), "PCS"),
        qty: toNum2(pick(p, "qty", "qty"), 1),
        rate: toNum2(pick(p, "rate", "rate"), 0),
        discountPct: toNum2(pick(p, "discountPct", "discount_pct"), 0),
        gstRate: toNum2(pick(p, "gstRate", "gst_rate"), 18),
        taxableValue: toNum2(pick(p, "taxableValue", "taxable_value"), 0),
        cgstAmount: toNum2(pick(p, "cgstAmount", "cgst_amount"), 0),
        sgstAmount: toNum2(pick(p, "sgstAmount", "sgst_amount"), 0),
        igstAmount: toNum2(pick(p, "igstAmount", "igst_amount"), 0),
        lineTotal: toNum2(pick(p, "lineTotal", "line_total"), 0),
        updatedAt,
        deletedAt,
        version
      };
    case "invoices": {
      const sourceOrder = pick(p, "sourceOrderId", "source_order_id");
      return {
        id,
        workspaceId,
        invoiceNumber: toStr2(pick(p, "invoiceNumber", "invoice_number")),
        customerId: toStr2(pick(p, "customerId", "customer_id")),
        customerName: toStr2(pick(p, "customerName", "customer_name")),
        customerGstin: toStr2(pick(p, "customerGstin", "customer_gstin")),
        placeOfSupplyCode: toStr2(pick(p, "placeOfSupplyCode", "place_of_supply_code"), "27"),
        placeOfSupplyName: toStr2(pick(p, "placeOfSupplyName", "place_of_supply_name"), "Maharashtra"),
        taxMode: toStr2(pick(p, "taxMode", "tax_mode"), "INTRA_STATE"),
        invoiceDate: toStr2(pick(p, "invoiceDate", "invoice_date")),
        dueDate: toStr2(pick(p, "dueDate", "due_date")),
        status: toStr2(pick(p, "status", "status"), "Draft"),
        subtotal: toNum2(pick(p, "subtotal", "subtotal"), 0),
        freightCharges: toNum2(pick(p, "freightCharges", "freight_charges"), 0),
        freightGstRate: toNum2(pick(p, "freightGstRate", "freight_gst_rate"), 18),
        cgstTotal: toNum2(pick(p, "cgstTotal", "cgst_total"), 0),
        sgstTotal: toNum2(pick(p, "sgstTotal", "sgst_total"), 0),
        igstTotal: toNum2(pick(p, "igstTotal", "igst_total"), 0),
        roundOff: toNum2(pick(p, "roundOff", "round_off"), 0),
        grandTotal: toNum2(pick(p, "grandTotal", "grand_total"), 0),
        amountPaid: toNum2(pick(p, "amountPaid", "amount_paid"), 0),
        notes: toStr2(pick(p, "notes", "notes")),
        poNumber: toStr2(pick(p, "poNumber", "po_number")),
        poDate: toStr2(pick(p, "poDate", "po_date")),
        ewayBillNumber: toStr2(pick(p, "ewayBillNumber", "eway_bill_number")),
        vehicleNumber: toStr2(pick(p, "vehicleNumber", "vehicle_number")),
        sourceOrderId: sourceOrder ? toStr2(sourceOrder) : null,
        updatedAt,
        deletedAt,
        version
      };
    }
    case "invoice_items":
      return {
        id,
        workspaceId,
        invoiceId: toStr2(pick(p, "invoiceId", "invoice_id")),
        itemId: toStr2(pick(p, "itemId", "item_id")),
        itemName: toStr2(pick(p, "itemName", "item_name")),
        sku: toStr2(pick(p, "sku", "sku")),
        hsnSac: toStr2(pick(p, "hsnSac", "hsn_sac")),
        unit: toStr2(pick(p, "unit", "unit"), "PCS"),
        qty: toNum2(pick(p, "qty", "qty"), 1),
        rate: toNum2(pick(p, "rate", "rate"), 0),
        discountPct: toNum2(pick(p, "discountPct", "discount_pct"), 0),
        gstRate: toNum2(pick(p, "gstRate", "gst_rate"), 18),
        taxableValue: toNum2(pick(p, "taxableValue", "taxable_value"), 0),
        cgstAmount: toNum2(pick(p, "cgstAmount", "cgst_amount"), 0),
        sgstAmount: toNum2(pick(p, "sgstAmount", "sgst_amount"), 0),
        igstAmount: toNum2(pick(p, "igstAmount", "igst_amount"), 0),
        lineTotal: toNum2(pick(p, "lineTotal", "line_total"), 0),
        updatedAt,
        deletedAt,
        version
      };
    case "payments":
      return {
        id,
        workspaceId,
        invoiceId: toStr2(pick(p, "invoiceId", "invoice_id")),
        invoiceNumber: toStr2(pick(p, "invoiceNumber", "invoice_number")),
        customerId: toStr2(pick(p, "customerId", "customer_id")),
        customerName: toStr2(pick(p, "customerName", "customer_name")),
        paymentDate: toStr2(pick(p, "paymentDate", "payment_date")),
        amount: toNum2(pick(p, "amount", "amount"), 0),
        mode: toStr2(pick(p, "mode", "mode"), "UPI"),
        referenceNumber: toStr2(pick(p, "referenceNumber", "reference_number")),
        notes: toStr2(pick(p, "notes", "notes")),
        updatedAt,
        deletedAt,
        version
      };
    case "stock_movements":
      return {
        id,
        workspaceId,
        itemId: toStr2(pick(p, "itemId", "item_id")),
        itemName: toStr2(pick(p, "itemName", "item_name")),
        sku: toStr2(pick(p, "sku", "sku")),
        deltaQty: toNum2(pick(p, "deltaQty", "delta_qty"), 0),
        movementType: toStr2(pick(p, "movementType", "movement_type"), "ADJUSTMENT"),
        referenceId: toStr2(pick(p, "referenceId", "reference_id")),
        note: toStr2(pick(p, "note", "note")),
        movementDate: toStr2(pick(p, "movementDate", "movement_date")),
        updatedAt,
        deletedAt,
        version
      };
    case "purchases":
      return {
        id,
        workspaceId,
        billNumber: toStr2(pick(p, "billNumber", "bill_number")),
        supplierName: toStr2(pick(p, "supplierName", "supplier_name")),
        supplierGstin: toStr2(pick(p, "supplierGstin", "supplier_gstin")),
        supplierStateCode: toStr2(pick(p, "supplierStateCode", "supplier_state_code"), "27"),
        supplierStateName: toStr2(pick(p, "supplierStateName", "supplier_state_name"), "Maharashtra"),
        taxMode: toStr2(pick(p, "taxMode", "tax_mode"), "INTRA_STATE"),
        billDate: toStr2(pick(p, "billDate", "bill_date")),
        dueDate: toStr2(pick(p, "dueDate", "due_date")),
        status: toStr2(pick(p, "status", "status"), "Received"),
        subtotal: toNum2(pick(p, "subtotal", "subtotal"), 0),
        cgstTotal: toNum2(pick(p, "cgstTotal", "cgst_total"), 0),
        sgstTotal: toNum2(pick(p, "sgstTotal", "sgst_total"), 0),
        igstTotal: toNum2(pick(p, "igstTotal", "igst_total"), 0),
        roundOff: toNum2(pick(p, "roundOff", "round_off"), 0),
        grandTotal: toNum2(pick(p, "grandTotal", "grand_total"), 0),
        amountPaid: toNum2(pick(p, "amountPaid", "amount_paid"), 0),
        notes: toStr2(pick(p, "notes", "notes")),
        updatedAt,
        deletedAt,
        version
      };
    case "purchase_items":
      return {
        id,
        workspaceId,
        purchaseId: toStr2(pick(p, "purchaseId", "purchase_id")),
        itemId: toStr2(pick(p, "itemId", "item_id")),
        itemName: toStr2(pick(p, "itemName", "item_name")),
        sku: toStr2(pick(p, "sku", "sku")),
        hsnSac: toStr2(pick(p, "hsnSac", "hsn_sac")),
        unit: toStr2(pick(p, "unit", "unit"), "PCS"),
        qty: toNum2(pick(p, "qty", "qty"), 1),
        rate: toNum2(pick(p, "rate", "rate"), 0),
        discountPct: toNum2(pick(p, "discountPct", "discount_pct"), 0),
        gstRate: toNum2(pick(p, "gstRate", "gst_rate"), 18),
        taxableValue: toNum2(pick(p, "taxableValue", "taxable_value"), 0),
        cgstAmount: toNum2(pick(p, "cgstAmount", "cgst_amount"), 0),
        sgstAmount: toNum2(pick(p, "sgstAmount", "sgst_amount"), 0),
        igstAmount: toNum2(pick(p, "igstAmount", "igst_amount"), 0),
        lineTotal: toNum2(pick(p, "lineTotal", "line_total"), 0),
        updatedAt,
        deletedAt,
        version
      };
    case "dispatches": {
      const orderId = pick(p, "orderId", "order_id");
      const orderItemId = pick(p, "orderItemId", "order_item_id");
      return {
        id,
        workspaceId,
        dispatchNumber: toStr2(pick(p, "dispatchNumber", "dispatch_number")),
        customerId: toStr2(pick(p, "customerId", "customer_id")),
        customerName: toStr2(pick(p, "customerName", "customer_name")),
        orderId: orderId ? toStr2(orderId) : null,
        orderNumber: toStr2(pick(p, "orderNumber", "order_number")),
        orderItemId: orderItemId ? toStr2(orderItemId) : null,
        itemId: toStr2(pick(p, "itemId", "item_id")),
        itemName: toStr2(pick(p, "itemName", "item_name")),
        sku: toStr2(pick(p, "sku", "sku")),
        unit: toStr2(pick(p, "unit", "unit"), "PCS"),
        orderedQty: toNum2(pick(p, "orderedQty", "ordered_qty"), 0),
        dispatchedQty: toNum2(pick(p, "dispatchedQty", "dispatched_qty"), 0),
        dispatchDate: toStr2(pick(p, "dispatchDate", "dispatch_date")),
        transporterName: toStr2(pick(p, "transporterName", "transporter_name")),
        vehicleNumber: toStr2(pick(p, "vehicleNumber", "vehicle_number")),
        lrNumber: toStr2(pick(p, "lrNumber", "lr_number")),
        notes: toStr2(pick(p, "notes", "notes")),
        updatedAt,
        deletedAt,
        version
      };
    }
  }
}
function buildExcludedUpdateSet(tableName) {
  const updateSet = {};
  for (const col of SQL_COLUMNS[tableName]) {
    if (col === "id" || col === "workspace_id") continue;
    updateSet[snakeToCamel(col)] = sql2`excluded.${sql2.identifier(col)}`;
  }
  return updateSet;
}
var EXISTING_CHECK_CHUNK = 200;
var UPSERT_BATCH_SIZE = 100;
async function restoreWorkspaceFromBackup(uid, email, displayName, opts) {
  const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
  const ownedWorkspaceIds = new Set(userWorkspaces.map((w) => w.id));
  const workspace = await resolveWorkspace(uid, email, displayName, opts.workspaceId);
  const mode = opts.mode === "replace" ? "replace" : "merge";
  const serverTime = /* @__PURE__ */ new Date();
  let restoredCount = 0;
  let skippedCount = 0;
  await db.transaction(async (tx) => {
    if (mode === "replace") {
      for (const tableName of BACKUP_TABLES) {
        const table = TABLE_MAP[tableName];
        await tx.delete(table).where(eq2(table.workspaceId, workspace.id));
      }
    }
    for (const tableName of BACKUP_TABLES) {
      const rawRows = opts.tables[tableName];
      if (!Array.isArray(rawRows)) continue;
      if (rawRows.length > MAX_ROWS_PER_TABLE) {
        throw new Error(`INVALID_BACKUP_SIZE`);
      }
      const table = TABLE_MAP[tableName];
      const normalizedById = /* @__PURE__ */ new Map();
      for (const item of rawRows) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          skippedCount++;
          continue;
        }
        const normalized = normalizeRowForTable(
          tableName,
          item,
          workspace.id,
          serverTime
        );
        if (!normalized) {
          skippedCount++;
          continue;
        }
        normalizedById.set(String(normalized["id"]), normalized);
      }
      const allIds = Array.from(normalizedById.keys());
      if (allIds.length === 0) continue;
      const blockedIds = /* @__PURE__ */ new Set();
      const relocateIds = /* @__PURE__ */ new Set();
      for (let i = 0; i < allIds.length; i += EXISTING_CHECK_CHUNK) {
        const idChunk = allIds.slice(i, i + EXISTING_CHECK_CHUNK);
        const existingRows = await tx.select({ id: table.id, workspaceId: table.workspaceId }).from(table).where(inArray(table.id, idChunk));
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
      const rowsToUpsert = [];
      const rowsToRelocate = [];
      for (const [id, row] of normalizedById.entries()) {
        if (blockedIds.has(id)) {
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
        await tx.insert(table).values(batch).onConflictDoUpdate({
          target: table.id,
          set: updateSet
        });
        restoredCount += batch.length;
      }
      const relocateUpdateSet = {
        ...updateSet,
        workspaceId: sql2`excluded.${sql2.identifier("workspace_id")}`
      };
      for (let i = 0; i < rowsToRelocate.length; i += UPSERT_BATCH_SIZE) {
        const batch = rowsToRelocate.slice(i, i + UPSERT_BATCH_SIZE);
        await tx.insert(table).values(batch).onConflictDoUpdate({
          target: table.id,
          set: relocateUpdateSet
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
    counts
  };
}
function isBlockedIpv4(ip) {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}
function isBlockedIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("ff")) return true;
  const mappedIdx = lower.lastIndexOf("::ffff:");
  if (mappedIdx !== -1) {
    const v4 = lower.slice(mappedIdx + 7);
    if (net.isIPv4(v4)) return isBlockedIpv4(v4);
  }
  return false;
}
function isBlockedIpAddress(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}
function maskHostLabel(hostname) {
  const lower = hostname.toLowerCase();
  if (lower.endsWith(".supabase.co") || lower.endsWith(".supabase.com")) {
    const parts = hostname.split(".");
    if (parts.length >= 3) {
      return `***.${parts.slice(-3).join(".")}`;
    }
  }
  if (hostname.length > 24) {
    return `${hostname.slice(0, 6)}...${hostname.slice(-12)}`;
  }
  return hostname;
}
async function validateExternalPostgresUrl(connectionUrl) {
  if (!connectionUrl || typeof connectionUrl !== "string") {
    throw new Error("INVALID_URL:Please enter a PostgreSQL or Supabase connection URL.");
  }
  const trimmed = connectionUrl.trim();
  if (/\[YOUR-PASSWORD\]/i.test(trimmed)) {
    throw new Error(
      "INVALID_URL:Replace [YOUR-PASSWORD] in the connection string with your actual Supabase database password."
    );
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new Error("INVALID_URL:The connection URL format is invalid.");
  }
  if (parsedUrl.protocol !== "postgres:" && parsedUrl.protocol !== "postgresql:") {
    throw new Error("INVALID_URL:Connection URL must start with postgresql:// or postgres://.");
  }
  const hostname = parsedUrl.hostname.trim().toLowerCase();
  if (!hostname) {
    throw new Error("INVALID_URL:Connection URL is missing a database host.");
  }
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "metadata.google.internal" || hostname === "metadata" || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    throw new Error("BLOCKED_HOST:Private or internal database hosts cannot be accessed directly. Export a JSON backup file instead.");
  }
  const bareHost = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bareHost)) {
    if (isBlockedIpAddress(bareHost)) {
      throw new Error("BLOCKED_HOST:Private or internal IP addresses cannot be accessed directly. Export a JSON backup file instead.");
    }
  } else {
    let resolved;
    try {
      resolved = await dns.lookup(bareHost, { all: true });
    } catch {
      throw new Error("CONNECTION_FAILED:Could not resolve the database hostname. Check the host and try again.");
    }
    if (resolved.length === 0 || resolved.some((r) => isBlockedIpAddress(r.address))) {
      throw new Error("BLOCKED_HOST:That hostname resolves to a private or restricted network address. Export a JSON backup file instead.");
    }
  }
  const isSupabase = hostname.includes("supabase.co") || hostname.includes("supabase.com");
  const databaseName = parsedUrl.pathname.replace(/^\//, "") || "postgres";
  return {
    parsedUrl,
    sourceType: isSupabase ? "supabase" : "postgresql",
    hostLabel: maskHostLabel(hostname),
    databaseName
  };
}
function sanitizePgError(err, sourceType) {
  const raw = err instanceof Error ? err.message : "Unable to connect to the database.";
  if (/password authentication failed/i.test(raw)) {
    return "Authentication failed. Check your database username and password.";
  }
  if (/self-signed certificate|unable to verify/i.test(raw)) {
    if (sourceType === "supabase") {
      return "TLS certificate verification failed. For Supabase, download prod-ca-2021.crt from Project Settings \u2192 Database \u2192 SSL Configuration and upload it in the Optional CA Certificate field.";
    }
    return "TLS certificate verification failed for the remote PostgreSQL server. Upload the server CA certificate (.crt / .pem) in the Optional CA Certificate field.";
  }
  if (/timeout|timed out/i.test(raw)) {
    return "Connection timed out. Verify the host, port, and firewall/pooler settings.";
  }
  if (/ECONNREFUSED|ENOTFOUND/i.test(raw)) {
    return "Unable to reach the remote database host.";
  }
  if (/SSL/i.test(raw)) {
    return "The remote PostgreSQL server rejected the TLS/SSL connection.";
  }
  if (/postgres(?:ql)?:\/\//i.test(raw)) {
    return "Could not connect to the remote database.";
  }
  return raw.slice(0, 220);
}
async function createReadOnlyExternalClient(connectionUrl, caCert) {
  const info = await validateExternalPostgresUrl(connectionUrl);
  const ssl = buildVerifiedTlsOptions(caCert);
  const client = new Client({
    connectionString: stripConflictingSslParams(info.parsedUrl),
    ssl,
    connectionTimeoutMillis: 8e3,
    query_timeout: 15e3,
    statement_timeout: 15e3,
    application_name: "VyaparLedger-Backup-Restore"
  });
  try {
    await client.connect();
    await client.query("BEGIN TRANSACTION READ ONLY");
  } catch (err) {
    await client.end().catch(() => {
    });
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, info.sourceType)}`);
  }
  return {
    client,
    sourceType: info.sourceType,
    hostLabel: info.hostLabel,
    databaseName: info.databaseName
  };
}
async function previewExternalPostgresBackup(connectionUrl, caCert) {
  const { client, sourceType, hostLabel, databaseName } = await createReadOnlyExternalClient(connectionUrl, caCert);
  try {
    const tablesRes = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]]
    );
    const existingSet = new Set(tablesRes.rows.map((r) => r.table_name));
    const foundTables = [];
    const missingTables = [];
    const counts = emptyCounts();
    let totalRecords = 0;
    for (const t of BACKUP_TABLES) {
      if (!existingSet.has(t)) {
        missingTables.push(t);
        continue;
      }
      foundTables.push(t);
      const countRes = await client.query(
        `SELECT COUNT(*)::text AS cnt FROM "public"."${t}"`
      );
      const cnt = Math.max(0, Number.parseInt(countRes.rows[0]?.cnt ?? "0", 10) || 0);
      counts[t] = cnt;
      totalRecords += cnt;
    }
    await client.query("ROLLBACK").catch(() => {
    });
    return {
      sourceType,
      hostLabel,
      databaseName,
      foundTables,
      missingTables,
      counts,
      totalRecords
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, sourceType)}`);
  } finally {
    await client.end().catch(() => {
    });
  }
}
async function restoreFromExternalPostgres(uid, email, displayName, opts) {
  const { client, sourceType } = await createReadOnlyExternalClient(
    opts.connectionUrl,
    opts.caCert
  );
  const fetchedTables = {};
  try {
    const tablesRes = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]]
    );
    const existingSet = new Set(tablesRes.rows.map((r) => r.table_name));
    if (existingSet.size === 0) {
      throw new Error("NO_MATCHING_TABLES");
    }
    for (const t of BACKUP_TABLES) {
      if (!existingSet.has(t)) continue;
      const rowsRes = await client.query(
        `SELECT * FROM "public"."${t}" LIMIT $1`,
        [MAX_ROWS_PER_TABLE + 1]
      );
      if (rowsRes.rows.length > MAX_ROWS_PER_TABLE) {
        throw new Error("INVALID_BACKUP_SIZE");
      }
      fetchedTables[t] = rowsRes.rows;
    }
    await client.query("ROLLBACK").catch(() => {
    });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {
    });
    if (err instanceof Error && (err.message === "NO_MATCHING_TABLES" || err.message === "INVALID_BACKUP_SIZE")) {
      throw err;
    }
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, sourceType)}`);
  } finally {
    await client.end().catch(() => {
    });
  }
  return restoreWorkspaceFromBackup(uid, email, displayName, {
    workspaceId: opts.workspaceId,
    mode: opts.mode,
    tables: fetchedTables
  });
}
var EXTERNAL_TABLE_DDL = {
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
    )`
};
async function pushWorkspaceToExternalPostgres(uid, email, displayName, opts) {
  const workspace = await resolveWorkspace(uid, email, displayName, opts.workspaceId);
  const mode = opts.mode === "replace" ? "replace" : "merge";
  const createMissingTables = opts.createMissingTables !== false;
  const info = await validateExternalPostgresUrl(opts.connectionUrl);
  const ssl = buildVerifiedTlsOptions(opts.caCert);
  const sourceTables = await readWorkspaceTables(workspace.id);
  const client = new Client({
    connectionString: stripConflictingSslParams(info.parsedUrl),
    ssl,
    connectionTimeoutMillis: 8e3,
    query_timeout: 3e4,
    statement_timeout: 3e4,
    application_name: "VyaparLedger-Backup-Push"
  });
  const createdTables = [];
  const counts = emptyCounts();
  let pushedCount = 0;
  try {
    await client.connect();
    await client.query("BEGIN");
    const tablesRes = await client.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
      [[...BACKUP_TABLES]]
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
      if (mode === "replace") {
        await client.query(`DELETE FROM "public"."${tableName}"`);
      }
      const rows = sourceTables[tableName];
      if (rows.length === 0) continue;
      const cols = SQL_COLUMNS[tableName];
      const colList = cols.map((c) => `"${c}"`).join(", ");
      const placeholders = cols.map((_c, idx) => `$${idx + 1}`).join(", ");
      const updateSet = cols.filter((c) => c !== "id").map((c) => `"${c}" = EXCLUDED."${c}"`).join(", ");
      const upsertSql = `INSERT INTO "public"."${tableName}" (${colList}) VALUES (${placeholders}) ON CONFLICT ("id") DO UPDATE SET ${updateSet}`;
      for (const row of rows) {
        const params = cols.map((col) => {
          const camel = snakeToCamel(col);
          const value = row[camel] ?? row[col];
          return value === void 0 ? null : value;
        });
        await client.query(upsertSql, params);
        counts[tableName]++;
        pushedCount++;
      }
    }
    if (existingSet.size === 0) {
      await client.query("ROLLBACK").catch(() => {
      });
      throw new Error("NO_MATCHING_TABLES");
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {
    });
    if (err instanceof Error && err.message === "NO_MATCHING_TABLES") {
      throw err;
    }
    throw new Error(`CONNECTION_FAILED:${sanitizePgError(err, info.sourceType)}`);
  } finally {
    await client.end().catch(() => {
    });
  }
  return {
    sourceType: info.sourceType,
    hostLabel: info.hostLabel,
    databaseName: info.databaseName,
    mode,
    createdTables,
    pushedCount,
    counts
  };
}

// src/apiApp.ts
var app = express();
app.use(express.json({ limit: "10mb" }));
app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.get("/api/workspaces", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const workspaces2 = await upsertUserAndEnsureWorkspace(uid, email, displayName);
    res.json({ workspaces: workspaces2 });
  } catch (error) {
    console.error("Failed to load workspaces:", error);
    const message = error instanceof Error ? error.message : "Unable to load workspaces";
    res.status(500).json({ error: message });
  }
});
app.post("/api/workspaces/join", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const inviteCode = typeof req.body?.inviteCode === "string" ? req.body.inviteCode : "";
    if (!inviteCode.trim()) {
      res.status(400).json({ error: "Invite code is required." });
      return;
    }
    const workspace = await joinWorkspaceByInviteCode(uid, inviteCode);
    res.json({ workspace });
  } catch (error) {
    if (error instanceof Error && error.message === "WORKSPACE_NOT_FOUND") {
      res.status(404).json({ error: "No workspace matched that invite code." });
      return;
    }
    console.error("Failed to join workspace:", error);
    const message = error instanceof Error ? error.message : "Unable to join workspace";
    res.status(500).json({ error: message });
  }
});
app.post("/api/sync", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const payload = req.body ?? {};
    const result = await syncWorkspaceDelta(uid, email, displayName, payload);
    res.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED_WORKSPACE") {
      res.status(403).json({ error: "You do not have access to this workspace." });
      return;
    }
    console.error("Sync request failed:", error);
    const message = error instanceof Error ? error.message : "Synchronization failed";
    res.status(500).json({ error: message });
  }
});
app.get("/api/backup/export", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const workspaceId = typeof req.query["workspaceId"] === "string" && req.query["workspaceId"].trim() ? req.query["workspaceId"].trim() : void 0;
    const format = req.query["format"] === "sql" ? "sql" : "json";
    if (format === "sql") {
      const { fileName, sqlText } = await exportWorkspaceSqlDump(uid, email, displayName, workspaceId);
      res.setHeader("Content-Type", "application/sql; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
      res.setHeader("Cache-Control", "no-store");
      res.send(sqlText);
      return;
    }
    const backup = await exportWorkspaceBackup(uid, email, displayName, workspaceId);
    const dateStr = backup.exportedAt.slice(0, 10);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="vyaparledger-postgres-backup-${dateStr}.json"`
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(backup);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED_WORKSPACE") {
      res.status(403).json({ error: "You do not have access to this workspace." });
      return;
    }
    console.error("Backup export failed:", error);
    res.status(500).json({ error: "Failed to export PostgreSQL backup." });
  }
});
app.post("/api/backup/restore", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const workspaceId = typeof req.body?.workspaceId === "string" && req.body.workspaceId.trim() ? req.body.workspaceId.trim() : void 0;
    const mode = req.body?.mode === "replace" ? "replace" : "merge";
    const tables = req.body?.tables;
    if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
      res.status(400).json({ error: 'Backup file must include a valid "tables" object.' });
      return;
    }
    const result = await restoreWorkspaceFromBackup(uid, email, displayName, {
      workspaceId,
      mode,
      tables
    });
    res.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED_WORKSPACE") {
      res.status(403).json({ error: "You do not have access to this workspace." });
      return;
    }
    if (error instanceof Error && error.message === "INVALID_BACKUP_SIZE") {
      res.status(413).json({ error: "Backup exceeds the maximum supported rows per table." });
      return;
    }
    console.error("Backup restore failed:", error);
    res.status(500).json({ error: "Failed to restore backup into PostgreSQL." });
  }
});
app.post("/api/backup/external/preview", requireAuth, async (req, res) => {
  try {
    const connectionUrl = typeof req.body?.connectionUrl === "string" ? req.body.connectionUrl : "";
    const caCert = typeof req.body?.caCert === "string" ? req.body.caCert : void 0;
    if (!connectionUrl.trim()) {
      res.status(400).json({ error: "Please enter a PostgreSQL or Supabase connection URL." });
      return;
    }
    const preview = await previewExternalPostgresBackup(connectionUrl, caCert);
    res.setHeader("Cache-Control", "no-store");
    res.json(preview);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.startsWith("INVALID_URL:") || msg.startsWith("BLOCKED_HOST:")) {
      res.status(400).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    if (msg.startsWith("CONNECTION_FAILED:")) {
      res.status(502).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    res.status(500).json({ error: "Could not inspect the external database." });
  }
});
app.post("/api/backup/external/restore", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const connectionUrl = typeof req.body?.connectionUrl === "string" ? req.body.connectionUrl : "";
    const caCert = typeof req.body?.caCert === "string" ? req.body.caCert : void 0;
    const workspaceId = typeof req.body?.workspaceId === "string" && req.body.workspaceId.trim() ? req.body.workspaceId.trim() : void 0;
    const mode = req.body?.mode === "replace" ? "replace" : "merge";
    if (!connectionUrl.trim()) {
      res.status(400).json({ error: "Please enter a PostgreSQL or Supabase connection URL." });
      return;
    }
    const result = await restoreFromExternalPostgres(uid, email, displayName, {
      workspaceId,
      connectionUrl,
      caCert,
      mode
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg === "UNAUTHORIZED_WORKSPACE") {
      res.status(403).json({ error: "You do not have access to this workspace." });
      return;
    }
    if (msg === "NO_MATCHING_TABLES") {
      res.status(400).json({
        error: "No VyaparLedger tables were found in the public schema of that database."
      });
      return;
    }
    if (msg === "INVALID_BACKUP_SIZE") {
      res.status(413).json({ error: "Remote database exceeds the maximum supported rows per table." });
      return;
    }
    if (msg.startsWith("INVALID_URL:") || msg.startsWith("BLOCKED_HOST:")) {
      res.status(400).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    if (msg.startsWith("CONNECTION_FAILED:")) {
      res.status(502).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    res.status(500).json({ error: "Failed to restore from the external database." });
  }
});
app.post("/api/backup/external/push", requireAuth, async (req, res) => {
  try {
    const uid = req.user.uid;
    const email = req.user.email ?? "";
    const displayName = req.user.name ?? email.split("@")[0] ?? "User";
    const connectionUrl = typeof req.body?.connectionUrl === "string" ? req.body.connectionUrl : "";
    const caCert = typeof req.body?.caCert === "string" ? req.body.caCert : void 0;
    const workspaceId = typeof req.body?.workspaceId === "string" && req.body.workspaceId.trim() ? req.body.workspaceId.trim() : void 0;
    const mode = req.body?.mode === "replace" ? "replace" : "merge";
    const createMissingTables = req.body?.createMissingTables !== false;
    if (!connectionUrl.trim()) {
      res.status(400).json({ error: "Please enter a PostgreSQL or Supabase connection URL." });
      return;
    }
    const result = await pushWorkspaceToExternalPostgres(uid, email, displayName, {
      workspaceId,
      connectionUrl,
      caCert,
      mode,
      createMissingTables
    });
    res.setHeader("Cache-Control", "no-store");
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg === "UNAUTHORIZED_WORKSPACE") {
      res.status(403).json({ error: "You do not have access to this workspace." });
      return;
    }
    if (msg === "NO_MATCHING_TABLES") {
      res.status(400).json({
        error: 'No VyaparLedger tables found on the target database. Enable "Create missing tables automatically" and try again.'
      });
      return;
    }
    if (msg.startsWith("INVALID_URL:") || msg.startsWith("BLOCKED_HOST:")) {
      res.status(400).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    if (msg.startsWith("CONNECTION_FAILED:")) {
      res.status(502).json({ error: msg.slice(msg.indexOf(":") + 1) });
      return;
    }
    res.status(500).json({ error: "Failed to push data to the external database." });
  }
});
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});
app.use("/api", (err, _req, res, _next) => {
  if (res.headersSent) return;
  const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
  const message = err instanceof Error ? err.message : "Unexpected server error.";
  console.error("Unhandled API error:", err);
  res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
});
var apiApp_default = app;
export {
  app,
  apiApp_default as default
};
