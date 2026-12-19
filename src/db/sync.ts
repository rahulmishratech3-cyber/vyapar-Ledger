import crypto from 'crypto';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
  users,
  workspaceMembers,
  workspaces,
} from './schema.ts';
import type {
  SyncEntityTable,
  SyncPayloadRequest,
  SyncPayloadResponse,
  SyncWorkspaceInfo,
} from '../types/ledger.ts';

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'VYP-';
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function toDate(value: unknown, fallback = new Date()): Date {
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
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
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

export async function upsertUserAndEnsureWorkspace(
  uid: string,
  email: string,
  displayName: string,
): Promise<SyncWorkspaceInfo[]> {
  try {
    await db
      .insert(users)
      .values({ uid, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      });

    const createdOrExisting = await db.transaction(async (tx) => {
      // Serialize first-login workspace creation per user UID to prevent duplicate workspaces
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${uid}))`);

      const existingMemberships = await tx
        .select({
          workspaceId: workspaceMembers.workspaceId,
          role: workspaceMembers.role,
          name: workspaces.name,
          inviteCode: workspaces.inviteCode,
        })
        .from(workspaceMembers)
        .innerJoin(workspaces, eq(workspaceMembers.workspaceId, workspaces.id))
        .where(eq(workspaceMembers.userUid, uid))
        .orderBy(asc(workspaces.createdAt), asc(workspaces.id));

      if (existingMemberships.length > 0) {
        return existingMemberships;
      }

      const workspaceId = crypto.randomUUID();
      const inviteCode = generateInviteCode();
      const workspaceName = displayName ? `${displayName}'s Ledger` : 'Primary Business Ledger';

      await tx.insert(workspaces).values({
        id: workspaceId,
        name: workspaceName,
        ownerUid: uid,
        inviteCode,
      });
      await tx.insert(workspaceMembers).values({
        workspaceId,
        userUid: uid,
        role: 'owner',
      });

      return [
        {
          workspaceId,
          role: 'owner',
          name: workspaceName,
          inviteCode,
        },
      ];
    });

    const existingMemberships = createdOrExisting;

    const result: SyncWorkspaceInfo[] = [];
    for (const m of existingMemberships) {
      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspaceId, m.workspaceId));
      result.push({
        id: m.workspaceId,
        name: m.name,
        inviteCode: m.inviteCode,
        role: m.role,
        memberCount: countRows[0]?.count ?? 1,
      });
    }
    return result;
  } catch (error) {
    console.error('Database user/workspace sync failed:', error);
    const causeCode =
      error instanceof Error &&
      typeof error.cause === 'object' &&
      error.cause !== null &&
      'code' in error.cause
        ? String((error.cause as { code?: unknown }).code ?? '')
        : '';
    const causeMsg =
      error instanceof Error
        ? `${error.message} ${error.cause instanceof Error ? error.cause.message : ''} ${causeCode}`
        : '';
    if (
      /self-signed certificate|unable to verify|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT/i.test(
        causeMsg,
      )
    ) {
      throw new Error(
        'Database TLS certificate verification failed. Set DATABASE_SSL_CA to the contents of your Supabase prod-ca-2021.crt certificate (or base64-encoded PEM), or add certs/prod-ca-2021.crt to the project.',
        { cause: error },
      );
    }
    throw new Error('Unable to initialize cloud workspace. Please try again.', { cause: error });
  }
}

export async function joinWorkspaceByInviteCode(
  uid: string,
  inviteCode: string,
): Promise<SyncWorkspaceInfo> {
  try {
    const cleanCode = inviteCode.trim().toUpperCase();
    const found = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.inviteCode, cleanCode));

    if (found.length === 0) {
      throw new Error('WORKSPACE_NOT_FOUND');
    }

    const ws = found[0];
    await db
      .insert(workspaceMembers)
      .values({
        workspaceId: ws.id,
        userUid: uid,
        role: 'member',
      })
      .onConflictDoNothing();

    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.workspaceId, ws.id));

    return {
      id: ws.id,
      name: ws.name,
      inviteCode: ws.inviteCode,
      role: ws.ownerUid === uid ? 'owner' : 'member',
      memberCount: countRows[0]?.count ?? 1,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'WORKSPACE_NOT_FOUND') {
      throw error;
    }
    console.error('Failed to join workspace by invite code:', error);
    throw new Error('Unable to join workspace right now.', { cause: error });
  }
}

export async function syncWorkspaceDelta(
  uid: string,
  email: string,
  displayName: string,
  request: SyncPayloadRequest,
): Promise<SyncPayloadResponse> {
  try {
    const userWorkspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
    const activeWorkspace =
      (request.workspaceId
        ? userWorkspaces.find((w) => w.id === request.workspaceId)
        : undefined) ?? userWorkspaces[0];

    if (!activeWorkspace) {
      throw new Error('UNAUTHORIZED_WORKSPACE');
    }

    const workspaceId = activeWorkspace.id;
    const serverTime = new Date();
    let pushedCount = 0;

    await db.transaction(async (tx) => {
      for (const mut of request.mutations ?? []) {
        const p = mut.payload;
        const id = toStr(p['id']);
        if (!id) continue;

        const incomingUpdatedAt = toDate(p['updatedAt'], serverTime);
        const deletedAt = toNullableDate(p['deletedAt']);
        const version = toSafeVersion(p['version']);

        const shouldApply = async (
          existingRow: { workspaceId: string; updatedAt: Date } | undefined,
        ): Promise<boolean> => {
          if (!existingRow) return true;
          if (existingRow.workspaceId !== workspaceId) return false;
          return incomingUpdatedAt.getTime() >= existingRow.updatedAt.getTime();
        };

        switch (mut.table) {
          case 'business_profiles': {
            let targetProfileId = id;
            const existing = await tx
              .select({ workspaceId: businessProfiles.workspaceId, updatedAt: businessProfiles.updatedAt })
              .from(businessProfiles)
              .where(eq(businessProfiles.id, targetProfileId));
            if (existing[0] && existing[0].workspaceId !== workspaceId) {
              // Remap legacy shared profile ID to a workspace-scoped ID so no account loses its profile
              targetProfileId = `profile-${workspaceId}`;
              const scopedExisting = await tx
                .select({ workspaceId: businessProfiles.workspaceId, updatedAt: businessProfiles.updatedAt })
                .from(businessProfiles)
                .where(eq(businessProfiles.id, targetProfileId));
              if (!(await shouldApply(scopedExisting[0]))) break;
            } else if (!(await shouldApply(existing[0]))) {
              break;
            }

            const row = {
              id: targetProfileId,
              workspaceId,
              legalName: toStr(p['legalName'], 'My Business'),
              tradeName: toStr(p['tradeName']),
              gstin: toStr(p['gstin']),
              stateCode: toStr(p['stateCode'], '27'),
              stateName: toStr(p['stateName'], 'Maharashtra'),
              address: toStr(p['address']),
              phone: toStr(p['phone']),
              email: toStr(p['email']),
              invoicePrefix: toStr(p['invoicePrefix'], 'INV'),
              orderPrefix: toStr(p['orderPrefix'], 'SO'),
              termsNotes: toStr(p['termsNotes']),
              bankAccountHolder: toStr(p['bankAccountHolder']),
              bankName: toStr(p['bankName']),
              bankAccountNumber: toStr(p['bankAccountNumber']),
              bankIfsc: toStr(p['bankIfsc']),
              bankBranch: toStr(p['bankBranch']),
              upiId: toStr(p['upiId']),
              logoDataUrl: toStr(p['logoDataUrl']),
              watermarkText: toStr(p['watermarkText']),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(businessProfiles).values(row).onConflictDoUpdate({
              target: businessProfiles.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'customers': {
            const existing = await tx
              .select({ workspaceId: customers.workspaceId, updatedAt: customers.updatedAt })
              .from(customers)
              .where(eq(customers.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              name: toStr(p['name'], 'Unnamed Customer'),
              companyName: toStr(p['companyName']),
              gstin: toStr(p['gstin']),
              stateCode: toStr(p['stateCode'], '27'),
              stateName: toStr(p['stateName'], 'Maharashtra'),
              email: toStr(p['email']),
              phone: toStr(p['phone']),
              billingAddress: toStr(p['billingAddress']),
              creditLimit: toNum(p['creditLimit'], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(customers).values(row).onConflictDoUpdate({
              target: customers.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'items': {
            const existing = await tx
              .select({ workspaceId: items.workspaceId, updatedAt: items.updatedAt })
              .from(items)
              .where(eq(items.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              sku: toStr(p['sku'], 'SKU-000'),
              name: toStr(p['name'], 'Unnamed Item'),
              category: toStr(p['category'], 'General'),
              hsnSac: toStr(p['hsnSac'], '8471'),
              unit: toStr(p['unit'], 'PCS'),
              purchasePrice: toNum(p['purchasePrice'], 0),
              sellingPrice: toNum(p['sellingPrice'], 0),
              gstRate: toNum(p['gstRate'], 18),
              stockQty: toNum(p['stockQty'], 0),
              reorderLevel: toNum(p['reorderLevel'], 10),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(items).values(row).onConflictDoUpdate({
              target: items.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'sales_orders': {
            const existing = await tx
              .select({ workspaceId: salesOrders.workspaceId, updatedAt: salesOrders.updatedAt })
              .from(salesOrders)
              .where(eq(salesOrders.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              orderNumber: toStr(p['orderNumber']),
              customerId: toStr(p['customerId']),
              customerName: toStr(p['customerName']),
              orderDate: toStr(p['orderDate']),
              expectedDate: toStr(p['expectedDate']),
              placeOfSupplyCode: toStr(p['placeOfSupplyCode'], '27'),
              taxMode: toStr(p['taxMode'], 'INTRA_STATE'),
              status: toStr(p['status'], 'Draft'),
              subtotal: toNum(p['subtotal'], 0),
              cgstTotal: toNum(p['cgstTotal'], 0),
              sgstTotal: toNum(p['sgstTotal'], 0),
              igstTotal: toNum(p['igstTotal'], 0),
              grandTotal: toNum(p['grandTotal'], 0),
              notes: toStr(p['notes']),
              poNumber: toStr(p['poNumber']),
              poDate: toStr(p['poDate']),
              convertedInvoiceId: p['convertedInvoiceId'] ? toStr(p['convertedInvoiceId']) : null,
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(salesOrders).values(row).onConflictDoUpdate({
              target: salesOrders.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'sales_order_items': {
            const existing = await tx
              .select({ workspaceId: salesOrderItems.workspaceId, updatedAt: salesOrderItems.updatedAt })
              .from(salesOrderItems)
              .where(eq(salesOrderItems.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              orderId: toStr(p['orderId']),
              itemId: toStr(p['itemId']),
              itemName: toStr(p['itemName']),
              sku: toStr(p['sku']),
              hsnSac: toStr(p['hsnSac']),
              unit: toStr(p['unit'], 'PCS'),
              qty: toNum(p['qty'], 1),
              rate: toNum(p['rate'], 0),
              discountPct: toNum(p['discountPct'], 0),
              gstRate: toNum(p['gstRate'], 18),
              taxableValue: toNum(p['taxableValue'], 0),
              cgstAmount: toNum(p['cgstAmount'], 0),
              sgstAmount: toNum(p['sgstAmount'], 0),
              igstAmount: toNum(p['igstAmount'], 0),
              lineTotal: toNum(p['lineTotal'], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(salesOrderItems).values(row).onConflictDoUpdate({
              target: salesOrderItems.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'invoices': {
            const existing = await tx
              .select({ workspaceId: invoices.workspaceId, updatedAt: invoices.updatedAt })
              .from(invoices)
              .where(eq(invoices.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              invoiceNumber: toStr(p['invoiceNumber']),
              customerId: toStr(p['customerId']),
              customerName: toStr(p['customerName']),
              customerGstin: toStr(p['customerGstin']),
              placeOfSupplyCode: toStr(p['placeOfSupplyCode'], '27'),
              placeOfSupplyName: toStr(p['placeOfSupplyName'], 'Maharashtra'),
              taxMode: toStr(p['taxMode'], 'INTRA_STATE'),
              invoiceDate: toStr(p['invoiceDate']),
              dueDate: toStr(p['dueDate']),
              status: toStr(p['status'], 'Draft'),
              subtotal: toNum(p['subtotal'], 0),
              freightCharges: toNum(p['freightCharges'], 0),
              freightGstRate: toNum(p['freightGstRate'], 18),
              cgstTotal: toNum(p['cgstTotal'], 0),
              sgstTotal: toNum(p['sgstTotal'], 0),
              igstTotal: toNum(p['igstTotal'], 0),
              roundOff: toNum(p['roundOff'], 0),
              grandTotal: toNum(p['grandTotal'], 0),
              amountPaid: toNum(p['amountPaid'], 0),
              notes: toStr(p['notes']),
              poNumber: toStr(p['poNumber']),
              poDate: toStr(p['poDate']),
              ewayBillNumber: toStr(p['ewayBillNumber']),
              vehicleNumber: toStr(p['vehicleNumber']),
              sourceOrderId: p['sourceOrderId'] ? toStr(p['sourceOrderId']) : null,
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(invoices).values(row).onConflictDoUpdate({
              target: invoices.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'invoice_items': {
            const existing = await tx
              .select({ workspaceId: invoiceItems.workspaceId, updatedAt: invoiceItems.updatedAt })
              .from(invoiceItems)
              .where(eq(invoiceItems.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              invoiceId: toStr(p['invoiceId']),
              itemId: toStr(p['itemId']),
              itemName: toStr(p['itemName']),
              sku: toStr(p['sku']),
              hsnSac: toStr(p['hsnSac']),
              unit: toStr(p['unit'], 'PCS'),
              qty: toNum(p['qty'], 1),
              rate: toNum(p['rate'], 0),
              discountPct: toNum(p['discountPct'], 0),
              gstRate: toNum(p['gstRate'], 18),
              taxableValue: toNum(p['taxableValue'], 0),
              cgstAmount: toNum(p['cgstAmount'], 0),
              sgstAmount: toNum(p['sgstAmount'], 0),
              igstAmount: toNum(p['igstAmount'], 0),
              lineTotal: toNum(p['lineTotal'], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(invoiceItems).values(row).onConflictDoUpdate({
              target: invoiceItems.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'payments': {
            const existing = await tx
              .select({ workspaceId: payments.workspaceId, updatedAt: payments.updatedAt })
              .from(payments)
              .where(eq(payments.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              invoiceId: toStr(p['invoiceId']),
              invoiceNumber: toStr(p['invoiceNumber']),
              customerId: toStr(p['customerId']),
              customerName: toStr(p['customerName']),
              paymentDate: toStr(p['paymentDate']),
              amount: toNum(p['amount'], 0),
              mode: toStr(p['mode'], 'UPI'),
              referenceNumber: toStr(p['referenceNumber']),
              notes: toStr(p['notes']),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(payments).values(row).onConflictDoUpdate({
              target: payments.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'stock_movements': {
            const existing = await tx
              .select({ workspaceId: stockMovements.workspaceId, updatedAt: stockMovements.updatedAt })
              .from(stockMovements)
              .where(eq(stockMovements.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              itemId: toStr(p['itemId']),
              itemName: toStr(p['itemName']),
              sku: toStr(p['sku']),
              deltaQty: toNum(p['deltaQty'], 0),
              movementType: toStr(p['movementType'], 'ADJUSTMENT'),
              referenceId: toStr(p['referenceId']),
              note: toStr(p['note']),
              movementDate: toStr(p['movementDate']),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(stockMovements).values(row).onConflictDoUpdate({
              target: stockMovements.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'purchases': {
            const existing = await tx
              .select({ workspaceId: purchases.workspaceId, updatedAt: purchases.updatedAt })
              .from(purchases)
              .where(eq(purchases.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              billNumber: toStr(p['billNumber']),
              supplierName: toStr(p['supplierName']),
              supplierGstin: toStr(p['supplierGstin']),
              supplierStateCode: toStr(p['supplierStateCode'], '27'),
              supplierStateName: toStr(p['supplierStateName'], 'Maharashtra'),
              taxMode: toStr(p['taxMode'], 'INTRA_STATE'),
              billDate: toStr(p['billDate']),
              dueDate: toStr(p['dueDate']),
              status: toStr(p['status'], 'Received'),
              subtotal: toNum(p['subtotal'], 0),
              cgstTotal: toNum(p['cgstTotal'], 0),
              sgstTotal: toNum(p['sgstTotal'], 0),
              igstTotal: toNum(p['igstTotal'], 0),
              roundOff: toNum(p['roundOff'], 0),
              grandTotal: toNum(p['grandTotal'], 0),
              amountPaid: toNum(p['amountPaid'], 0),
              notes: toStr(p['notes']),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(purchases).values(row).onConflictDoUpdate({
              target: purchases.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'purchase_items': {
            const existing = await tx
              .select({ workspaceId: purchaseItems.workspaceId, updatedAt: purchaseItems.updatedAt })
              .from(purchaseItems)
              .where(eq(purchaseItems.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              purchaseId: toStr(p['purchaseId']),
              itemId: toStr(p['itemId']),
              itemName: toStr(p['itemName']),
              sku: toStr(p['sku']),
              hsnSac: toStr(p['hsnSac']),
              unit: toStr(p['unit'], 'PCS'),
              qty: toNum(p['qty'], 1),
              rate: toNum(p['rate'], 0),
              discountPct: toNum(p['discountPct'], 0),
              gstRate: toNum(p['gstRate'], 18),
              taxableValue: toNum(p['taxableValue'], 0),
              cgstAmount: toNum(p['cgstAmount'], 0),
              sgstAmount: toNum(p['sgstAmount'], 0),
              igstAmount: toNum(p['igstAmount'], 0),
              lineTotal: toNum(p['lineTotal'], 0),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(purchaseItems).values(row).onConflictDoUpdate({
              target: purchaseItems.id,
              set: row,
            });
            pushedCount++;
            break;
          }

          case 'dispatches': {
            const existing = await tx
              .select({ workspaceId: dispatches.workspaceId, updatedAt: dispatches.updatedAt })
              .from(dispatches)
              .where(eq(dispatches.id, id));
            if (!(await shouldApply(existing[0]))) break;

            const row = {
              id,
              workspaceId,
              dispatchNumber: toStr(p['dispatchNumber']),
              customerId: toStr(p['customerId']),
              customerName: toStr(p['customerName']),
              orderId: p['orderId'] ? toStr(p['orderId']) : null,
              orderNumber: toStr(p['orderNumber']),
              orderItemId: p['orderItemId'] ? toStr(p['orderItemId']) : null,
              itemId: toStr(p['itemId']),
              itemName: toStr(p['itemName']),
              sku: toStr(p['sku']),
              unit: toStr(p['unit'], 'PCS'),
              orderedQty: toNum(p['orderedQty'], 0),
              dispatchedQty: toNum(p['dispatchedQty'], 0),
              dispatchDate: toStr(p['dispatchDate']),
              transporterName: toStr(p['transporterName']),
              vehicleNumber: toStr(p['vehicleNumber']),
              lrNumber: toStr(p['lrNumber']),
              notes: toStr(p['notes']),
              updatedAt: incomingUpdatedAt,
              deletedAt,
              version,
            };
            await tx.insert(dispatches).values(row).onConflictDoUpdate({
              target: dispatches.id,
              set: row,
            });
            pushedCount++;
            break;
          }
        }
      }
    });

    const since = request.lastSyncedAt ? toNullableDate(request.lastSyncedAt) : null;
    const serialize = <T extends { updatedAt: Date; deletedAt: Date | null }>(rows: T[]) =>
      rows.map((r) => ({
        ...r,
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
      }));

    const pullTable = async <T extends { workspaceId: unknown; updatedAt: unknown }>(
      table: any,
    ) => {
      const condition = since
        ? and(eq(table.workspaceId, workspaceId), gt(table.updatedAt, since))
        : eq(table.workspaceId, workspaceId);
      const rows = await db.select().from(table).where(condition);
      return serialize(rows as Array<{ updatedAt: Date; deletedAt: Date | null }>);
    };

    const changes: Record<SyncEntityTable, Array<Record<string, unknown>>> = {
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
      dispatches: await pullTable(dispatches),
    };

    const pulledCount = Object.values(changes).reduce((sum, arr) => sum + arr.length, 0);

    return {
      workspace: activeWorkspace,
      serverTime: serverTime.toISOString(),
      pushedCount,
      pulledCount,
      changes,
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === 'UNAUTHORIZED_WORKSPACE' ||
        error.message.includes('Database TLS certificate verification failed'))
    ) {
      throw error;
    }
    console.error('Cloud SQL delta sync failed:', error);
    throw new Error('Synchronization failed. Please try again later.', { cause: error });
  }
}
