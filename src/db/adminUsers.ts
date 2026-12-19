import crypto from 'crypto';
import { asc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { appUsers, users, workspaceMembers } from './schema.ts';
import { upsertUserAndEnsureWorkspace } from './sync.ts';
import type { AdminUserRecord, AppUserRole } from '../types/ledger.ts';

const INITIAL_ADMIN_EMAILS = ['mishra.rudresh057@gmail.com'];
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const SCRYPT_KEY_LEN = 64;

// Use SESSION_SECRET from env when configured, falling back to an ephemeral in-memory secret
const SESSION_SECRET =
  process.env['SESSION_SECRET']?.trim() || crypto.randomBytes(32).toString('hex');

let ensureTablePromise: Promise<void> | null = null;

export async function ensureAppUsersTable(): Promise<void> {
  if (!ensureTablePromise) {
    ensureTablePromise = db
      .execute(sql`SELECT to_regclass('public.app_users') AS tbl`)
      .then((res) => {
        const tbl = (res.rows[0] as { tbl?: string | null } | undefined)?.tbl;
        if (!tbl) {
          throw new Error('USER_TABLE_MISSING:User management table is not initialized yet.');
        }
      })
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  return ensureTablePromise;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeRole(role: unknown): AppUserRole {
  if (role === 'admin' || role === 'viewer' || role === 'staff') {
    return role;
  }
  return 'staff';
}

function getConfiguredAdminEmails(): Set<string> {
  const list = [...INITIAL_ADMIN_EMAILS];
  const envRaw = process.env['ADMIN_EMAILS']?.trim();
  if (envRaw) {
    for (const entry of envRaw.split(',')) {
      const cleaned = normalizeEmail(entry);
      if (cleaned) list.push(cleaned);
    }
  }
  return new Set(list.map(normalizeEmail));
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, SCRYPT_KEY_LEN, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    let expected: Buffer;
    try {
      expected = Buffer.from(keyHex, 'hex');
    } catch {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, expected.length, (err, derived) => {
      if (err || derived.length !== expected.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derived, expected));
    });
  });
}

export interface ManagedTokenPayload {
  uid: string;
  email: string;
  name: string;
  role: AppUserRole;
  exp: number;
}

function signToken(payload: ManagedTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `n3r.${body}.${sig}`;
}

export async function verifyManagedSession(token: string): Promise<ManagedTokenPayload | null> {
  if (!token.startsWith('n3r.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const body = parts[1];
  const sig = parts[2];
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    return null;
  }

  let parsed: ManagedTokenPayload;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ManagedTokenPayload;
  } catch {
    return null;
  }

  if (!parsed.uid || !parsed.email || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
    return null;
  }

  // Re-verify account still exists and is active so deleted/disabled users lose access immediately
  await ensureAppUsersTable();
  const rows = await db
    .select({
      id: appUsers.id,
      email: appUsers.email,
      displayName: appUsers.displayName,
      role: appUsers.role,
      isActive: appUsers.isActive,
    })
    .from(appUsers)
    .where(eq(appUsers.id, parsed.uid));

  const row = rows[0];
  if (!row || !row.isActive) return null;

  return {
    uid: row.id,
    email: row.email,
    name: row.displayName || row.email.split('@')[0] || 'User',
    role: normalizeRole(row.role),
    exp: parsed.exp,
  };
}

export async function isUserAdmin(uid: string, email: string): Promise<boolean> {
  const normalized = normalizeEmail(email);
  if (normalized && getConfiguredAdminEmails().has(normalized)) {
    return true;
  }

  await ensureAppUsersTable();
  const byUid = await db
    .select({ role: appUsers.role, isActive: appUsers.isActive })
    .from(appUsers)
    .where(eq(appUsers.id, uid));
  if (byUid[0]?.isActive && byUid[0].role === 'admin') {
    return true;
  }

  if (normalized) {
    const byEmail = await db
      .select({ role: appUsers.role, isActive: appUsers.isActive })
      .from(appUsers)
      .where(eq(appUsers.email, normalized));
    if (byEmail[0]?.isActive && byEmail[0].role === 'admin') {
      return true;
    }
  }

  return false;
}

export async function authenticateManagedUser(
  rawEmail: string,
  password: string,
): Promise<
  | { status: 'not_managed' }
  | { status: 'invalid' }
  | {
      status: 'ok';
      token: string;
      user: {
        uid: string;
        email: string;
        displayName: string;
        role: AppUserRole;
        isAdmin: boolean;
        authSource: 'managed';
      };
    }
> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email) || !password) {
    return { status: 'invalid' };
  }

  await ensureAppUsersTable();
  const rows = await db
    .select()
    .from(appUsers)
    .where(eq(appUsers.email, email));
  const row = rows[0];
  if (!row) {
    return { status: 'not_managed' };
  }

  if (!row.isActive) {
    return { status: 'invalid' };
  }

  const ok = await verifyPassword(password, row.passwordHash);
  if (!ok) {
    return { status: 'invalid' };
  }

  const role = normalizeRole(row.role);
  const displayName = row.displayName || email.split('@')[0] || 'User';

  // Ensure the user record and workspace membership stay synced for ledger access
  if (row.workspaceId) {
    await db
      .insert(users)
      .values({ uid: row.id, email: row.email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: row.email, displayName },
      });
    await db
      .insert(workspaceMembers)
      .values({
        workspaceId: row.workspaceId,
        userUid: row.id,
        role: role === 'admin' ? 'owner' : 'member',
      })
      .onConflictDoNothing();
  }

  const token = signToken({
    uid: row.id,
    email: row.email,
    name: displayName,
    role,
    exp: Date.now() + SESSION_TTL_MS,
  });

  return {
    status: 'ok',
    token,
    user: {
      uid: row.id,
      email: row.email,
      displayName,
      role,
      isAdmin: role === 'admin' || getConfiguredAdminEmails().has(email),
      authSource: 'managed',
    },
  };
}

export async function listAdminUsers(): Promise<AdminUserRecord[]> {
  await ensureAppUsersTable();
  const managedRows = await db
    .select({
      id: appUsers.id,
      email: appUsers.email,
      displayName: appUsers.displayName,
      role: appUsers.role,
      isActive: appUsers.isActive,
      workspaceId: appUsers.workspaceId,
      createdAt: appUsers.createdAt,
    })
    .from(appUsers)
    .orderBy(asc(appUsers.createdAt));

  const managedByEmail = new Set<string>();
  const managedByUid = new Set<string>();
  const out: AdminUserRecord[] = managedRows.map((r) => {
    managedByEmail.add(normalizeEmail(r.email));
    managedByUid.add(r.id);
    return {
      id: r.id,
      email: r.email,
      displayName: r.displayName || r.email.split('@')[0] || 'User',
      role: normalizeRole(r.role),
      source: 'managed',
      isActive: r.isActive,
      workspaceId: r.workspaceId,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const adminEmails = getConfiguredAdminEmails();
  const fbRows = await db
    .select({
      uid: users.uid,
      email: users.email,
      displayName: users.displayName,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(asc(users.createdAt));

  for (const r of fbRows) {
    const emailNorm = normalizeEmail(r.email);
    if (managedByUid.has(r.uid) || managedByEmail.has(emailNorm)) continue;
    out.push({
      id: r.uid,
      email: r.email,
      displayName: r.displayName || r.email.split('@')[0] || 'User',
      role: adminEmails.has(emailNorm) ? 'admin' : 'staff',
      source: 'firebase',
      isActive: true,
      workspaceId: null,
      createdAt: r.createdAt.toISOString(),
    });
  }

  return out;
}

export async function createManagedUser(
  adminActor: { uid: string; email: string; name: string },
  input: {
    email: string;
    displayName?: string;
    password: string;
    role?: string;
    workspaceId?: string;
  },
): Promise<AdminUserRecord> {
  await ensureAppUsersTable();
  const email = normalizeEmail(input.email || '');
  if (!isValidEmail(email)) {
    throw new Error('INVALID_EMAIL:Please enter a valid email address.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('INVALID_PASSWORD:Password must be at least 8 characters long.');
  }
  const role = normalizeRole(input.role);
  const displayName = (input.displayName ?? '').trim() || email.split('@')[0] || 'User';

  const existing = await db
    .select({ id: appUsers.id })
    .from(appUsers)
    .where(eq(appUsers.email, email));
  if (existing.length > 0) {
    throw new Error('EMAIL_EXISTS:A user with this email already exists.');
  }

  const adminWorkspaces = await upsertUserAndEnsureWorkspace(
    adminActor.uid,
    adminActor.email,
    adminActor.name,
  );
  const targetWs =
    (input.workspaceId ? adminWorkspaces.find((w) => w.id === input.workspaceId) : undefined) ??
    adminWorkspaces[0];

  const id = `usr-${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(appUsers).values({
      id,
      email,
      displayName,
      role,
      passwordHash,
      workspaceId: targetWs?.id ?? null,
      isActive: true,
      createdBy: adminActor.email || adminActor.uid,
      createdAt: now,
      updatedAt: now,
    });

    await tx
      .insert(users)
      .values({ uid: id, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      });

    if (targetWs) {
      await tx
        .insert(workspaceMembers)
        .values({
          workspaceId: targetWs.id,
          userUid: id,
          role: role === 'admin' ? 'owner' : 'member',
        })
        .onConflictDoNothing();
    }
  });

  return {
    id,
    email,
    displayName,
    role,
    source: 'managed',
    isActive: true,
    workspaceId: targetWs?.id ?? null,
    createdAt: now.toISOString(),
  };
}

export async function updateManagedUser(
  adminActorUid: string,
  userId: string,
  patch: {
    displayName?: string;
    role?: string;
    password?: string;
    isActive?: boolean;
  },
): Promise<AdminUserRecord> {
  await ensureAppUsersTable();
  const rows = await db.select().from(appUsers).where(eq(appUsers.id, userId));
  const current = rows[0];
  if (!current) {
    throw new Error('USER_NOT_FOUND:Only administrator-created accounts can be edited here.');
  }

  if (current.id === adminActorUid && patch.isActive === false) {
    throw new Error('CANNOT_DISABLE_SELF:You cannot deactivate your own active admin account.');
  }
  if (current.id === adminActorUid && patch.role && patch.role !== 'admin') {
    throw new Error('CANNOT_DEMOTE_SELF:You cannot remove admin access from your own account.');
  }

  const nextDisplayName =
    patch.displayName !== undefined ? patch.displayName.trim() || current.displayName : current.displayName;
  const nextRole = patch.role !== undefined ? normalizeRole(patch.role) : normalizeRole(current.role);
  const nextIsActive = patch.isActive !== undefined ? Boolean(patch.isActive) : current.isActive;
  let nextPasswordHash = current.passwordHash;

  if (patch.password !== undefined && patch.password !== '') {
    if (patch.password.length < 8) {
      throw new Error('INVALID_PASSWORD:New password must be at least 8 characters long.');
    }
    nextPasswordHash = await hashPassword(patch.password);
  }

  const now = new Date();
  await db
    .update(appUsers)
    .set({
      displayName: nextDisplayName,
      role: nextRole,
      isActive: nextIsActive,
      passwordHash: nextPasswordHash,
      updatedAt: now,
    })
    .where(eq(appUsers.id, userId));

  await db
    .update(users)
    .set({ displayName: nextDisplayName })
    .where(eq(users.uid, userId));

  return {
    id: current.id,
    email: current.email,
    displayName: nextDisplayName || current.email.split('@')[0] || 'User',
    role: nextRole,
    source: 'managed',
    isActive: nextIsActive,
    workspaceId: current.workspaceId,
    createdAt: current.createdAt.toISOString(),
  };
}

export async function deleteManagedUser(adminActorUid: string, userId: string): Promise<void> {
  await ensureAppUsersTable();
  if (userId === adminActorUid) {
    throw new Error('CANNOT_DELETE_SELF:You cannot delete your own currently signed-in account.');
  }
  const rows = await db.select({ id: appUsers.id }).from(appUsers).where(eq(appUsers.id, userId));
  if (rows.length === 0) {
    throw new Error('USER_NOT_FOUND:Only administrator-created accounts can be deleted here.');
  }
  await db.transaction(async (tx) => {
    await tx.delete(workspaceMembers).where(eq(workspaceMembers.userUid, userId));
    await tx.delete(appUsers).where(eq(appUsers.id, userId));
    await tx.delete(users).where(eq(users.uid, userId));
  });
}
