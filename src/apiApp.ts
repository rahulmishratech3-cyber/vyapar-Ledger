import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { requireAdmin, requireAuth, type AuthRequest } from './middleware/auth.ts';
import {
  authenticateManagedUser,
  createManagedUser,
  deleteManagedUser,
  isUserAdmin,
  listAdminUsers,
  updateManagedUser,
} from './db/adminUsers.ts';
import {
  joinWorkspaceByInviteCode,
  syncWorkspaceDelta,
  upsertUserAndEnsureWorkspace,
} from './db/sync.ts';
import {
  exportWorkspaceBackup,
  exportWorkspaceSqlDump,
  formatRestoreDbError,
  previewExternalPostgresBackup,
  pushWorkspaceToExternalPostgres,
  restoreFromExternalPostgres,
  restoreWorkspaceFromBackup,
} from './db/backup.ts';
import type {
  BackupRestoreMode,
  SyncEntityTable,
  SyncPayloadRequest,
} from './types/ledger.ts';

const app = express();

app.use(express.json({ limit: '25mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email.trim() || !password) {
      res.status(400).json({ error: 'Please enter your email and password.' });
      return;
    }
    const result = await authenticateManagedUser(email, password);
    if (result.status === 'not_managed') {
      res.status(404).json({ error: 'Invalid email or password.', tryExternalAuth: true });
      return;
    }
    if (result.status === 'invalid') {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token: result.token, user: result.user });
  } catch (error) {
    console.error('Managed login failed:', error);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const name = req.user!.name ?? email.split('@')[0] ?? 'User';
    const isAdmin = await isUserAdmin(uid, email);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      uid,
      email,
      displayName: name,
      role: req.user!.role ?? (isAdmin ? 'admin' : 'staff'),
      isAdmin,
      authSource: req.user!.authSource,
    });
  } catch (error) {
    console.error('Failed to read current user:', error);
    res.status(500).json({ error: 'Unable to verify account details.' });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const usersList = await listAdminUsers();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ users: usersList });
  } catch (error) {
    console.error('Failed to list users:', error);
    res.status(500).json({ error: 'Unable to load users.' });
  }
});

app.post('/api/admin/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const role = typeof req.body?.role === 'string' ? req.body.role : 'staff';
    const workspaceId =
      typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()
        ? req.body.workspaceId.trim()
        : undefined;

    const created = await createManagedUser(
      {
        uid: req.user!.uid,
        email: req.user!.email ?? '',
        name: req.user!.name ?? req.user!.email?.split('@')[0] ?? 'Admin',
      },
      { email, displayName, password, role, workspaceId },
    );
    res.status(201).json({ user: created });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (
      msg.startsWith('INVALID_EMAIL:') ||
      msg.startsWith('INVALID_PASSWORD:') ||
      msg.startsWith('EMAIL_EXISTS:')
    ) {
      res.status(msg.startsWith('EMAIL_EXISTS:') ? 409 : 400).json({
        error: msg.slice(msg.indexOf(':') + 1),
      });
      return;
    }
    console.error('Failed to create user:', error);
    res.status(500).json({ error: 'Unable to create user.' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const userId = String(req.params['id'] ?? '').trim();
    if (!userId) {
      res.status(400).json({ error: 'User ID is required.' });
      return;
    }
    const updated = await updateManagedUser(req.user!.uid, userId, {
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      role: typeof req.body?.role === 'string' ? req.body.role : undefined,
      password: typeof req.body?.password === 'string' ? req.body.password : undefined,
      isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined,
    });
    res.json({ user: updated });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (
      msg.startsWith('USER_NOT_FOUND:') ||
      msg.startsWith('INVALID_PASSWORD:') ||
      msg.startsWith('CANNOT_DISABLE_SELF:') ||
      msg.startsWith('CANNOT_DEMOTE_SELF:')
    ) {
      res.status(msg.startsWith('USER_NOT_FOUND:') ? 404 : 400).json({
        error: msg.slice(msg.indexOf(':') + 1),
      });
      return;
    }
    console.error('Failed to update user:', error);
    res.status(500).json({ error: 'Unable to update user.' });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const userId = String(req.params['id'] ?? '').trim();
    if (!userId) {
      res.status(400).json({ error: 'User ID is required.' });
      return;
    }
    await deleteManagedUser(req.user!.uid, userId);
    res.json({ ok: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('USER_NOT_FOUND:') || msg.startsWith('CANNOT_DELETE_SELF:')) {
      res.status(msg.startsWith('USER_NOT_FOUND:') ? 404 : 400).json({
        error: msg.slice(msg.indexOf(':') + 1),
      });
      return;
    }
    console.error('Failed to delete user:', error);
    res.status(500).json({ error: 'Unable to delete user.' });
  }
});

app.get('/api/workspaces', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const workspaces = await upsertUserAndEnsureWorkspace(uid, email, displayName);
    res.json({ workspaces });
  } catch (error: unknown) {
    console.error('Failed to load workspaces:', error);
    const message = error instanceof Error ? error.message : 'Unable to load workspaces';
    res.status(500).json({ error: message });
  }
});

app.post('/api/workspaces/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode : '';
    if (!inviteCode.trim()) {
      res.status(400).json({ error: 'Invite code is required.' });
      return;
    }
    const workspace = await joinWorkspaceByInviteCode(uid, inviteCode);
    res.json({ workspace });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'WORKSPACE_NOT_FOUND') {
      res.status(404).json({ error: 'No workspace matched that invite code.' });
      return;
    }
    console.error('Failed to join workspace:', error);
    const message = error instanceof Error ? error.message : 'Unable to join workspace';
    res.status(500).json({ error: message });
  }
});

app.post('/api/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const payload = (req.body ?? {}) as SyncPayloadRequest;
    const result = await syncWorkspaceDelta(uid, email, displayName, payload);
    res.json(result);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_WORKSPACE') {
      res.status(403).json({ error: 'You do not have access to this workspace.' });
      return;
    }
    console.error('Sync request failed:', error);
    const message = error instanceof Error ? error.message : 'Synchronization failed';
    res.status(500).json({ error: message });
  }
});

app.get('/api/backup/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const workspaceId =
      typeof req.query['workspaceId'] === 'string' && req.query['workspaceId'].trim()
        ? req.query['workspaceId'].trim()
        : undefined;
    const format = req.query['format'] === 'sql' ? 'sql' : 'json';

    if (format === 'sql') {
      const { fileName, sqlText } = await exportWorkspaceSqlDump(uid, email, displayName, workspaceId);
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(sqlText);
      return;
    }

    const backup = await exportWorkspaceBackup(uid, email, displayName, workspaceId);
    const dateStr = backup.exportedAt.slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="n3rah-ledger-postgres-backup-${dateStr}.json"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(backup);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_WORKSPACE') {
      res.status(403).json({ error: 'You do not have access to this workspace.' });
      return;
    }
    console.error('Backup export failed:', error);
    res.status(500).json({ error: 'Failed to export PostgreSQL backup.' });
  }
});

app.post('/api/backup/restore', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const workspaceId =
      typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()
        ? req.body.workspaceId.trim()
        : undefined;
    const mode: BackupRestoreMode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const tables = req.body?.tables;

    if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
      res.status(400).json({ error: 'Backup file must include a valid "tables" object.' });
      return;
    }

    const result = await restoreWorkspaceFromBackup(uid, email, displayName, {
      workspaceId,
      mode,
      tables: tables as Partial<Record<SyncEntityTable, unknown>>,
    });
    res.json(result);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_WORKSPACE') {
      res.status(403).json({ error: 'You do not have access to this workspace.' });
      return;
    }
    if (error instanceof Error && error.message === 'INVALID_BACKUP_SIZE') {
      res.status(413).json({ error: 'Backup exceeds the maximum supported rows per table.' });
      return;
    }
    console.error('Backup restore failed:', error);
    res.status(500).json({ error: formatRestoreDbError(error) });
  }
});

app.post('/api/backup/external/preview', requireAuth, async (req: AuthRequest, res) => {
  try {
    const connectionUrl =
      typeof req.body?.connectionUrl === 'string' ? req.body.connectionUrl : '';
    const caCert = typeof req.body?.caCert === 'string' ? req.body.caCert : undefined;
    if (!connectionUrl.trim()) {
      res.status(400).json({ error: 'Please enter a PostgreSQL or Supabase connection URL.' });
      return;
    }
    const preview = await previewExternalPostgresBackup(connectionUrl, caCert);
    res.setHeader('Cache-Control', 'no-store');
    res.json(preview);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('INVALID_URL:') || msg.startsWith('BLOCKED_HOST:')) {
      res.status(400).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    if (msg.startsWith('CONNECTION_FAILED:')) {
      res.status(502).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    res.status(500).json({ error: 'Could not inspect the external database.' });
  }
});

app.post('/api/backup/external/restore', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const connectionUrl =
      typeof req.body?.connectionUrl === 'string' ? req.body.connectionUrl : '';
    const caCert = typeof req.body?.caCert === 'string' ? req.body.caCert : undefined;
    const workspaceId =
      typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()
        ? req.body.workspaceId.trim()
        : undefined;
    const mode: BackupRestoreMode = req.body?.mode === 'replace' ? 'replace' : 'merge';

    if (!connectionUrl.trim()) {
      res.status(400).json({ error: 'Please enter a PostgreSQL or Supabase connection URL.' });
      return;
    }

    const result = await restoreFromExternalPostgres(uid, email, displayName, {
      workspaceId,
      connectionUrl,
      caCert,
      mode,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED_WORKSPACE') {
      res.status(403).json({ error: 'You do not have access to this workspace.' });
      return;
    }
    if (msg === 'NO_MATCHING_TABLES') {
      res.status(400).json({
        error: 'No N3Rah Ledger tables were found in the public schema of that database.',
      });
      return;
    }
    if (msg === 'INVALID_BACKUP_SIZE') {
      res.status(413).json({ error: 'Remote database exceeds the maximum supported rows per table.' });
      return;
    }
    if (msg.startsWith('INVALID_URL:') || msg.startsWith('BLOCKED_HOST:')) {
      res.status(400).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    if (msg.startsWith('CONNECTION_FAILED:')) {
      res.status(502).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    res.status(500).json({ error: 'Failed to restore from the external database.' });
  }
});

app.post('/api/backup/external/push', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user!.uid;
    const email = req.user!.email ?? '';
    const displayName = req.user!.name ?? email.split('@')[0] ?? 'User';
    const connectionUrl =
      typeof req.body?.connectionUrl === 'string' ? req.body.connectionUrl : '';
    const caCert = typeof req.body?.caCert === 'string' ? req.body.caCert : undefined;
    const workspaceId =
      typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()
        ? req.body.workspaceId.trim()
        : undefined;
    const mode: BackupRestoreMode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const createMissingTables = req.body?.createMissingTables !== false;

    if (!connectionUrl.trim()) {
      res.status(400).json({ error: 'Please enter a PostgreSQL or Supabase connection URL.' });
      return;
    }

    const result = await pushWorkspaceToExternalPostgres(uid, email, displayName, {
      workspaceId,
      connectionUrl,
      caCert,
      mode,
      createMissingTables,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'UNAUTHORIZED_WORKSPACE') {
      res.status(403).json({ error: 'You do not have access to this workspace.' });
      return;
    }
    if (msg === 'NO_MATCHING_TABLES') {
      res.status(400).json({
        error:
          'No N3Rah Ledger tables found on the target database. Enable "Create missing tables automatically" and try again.',
      });
      return;
    }
    if (msg.startsWith('INVALID_URL:') || msg.startsWith('BLOCKED_HOST:')) {
      res.status(400).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    if (msg.startsWith('CONNECTION_FAILED:')) {
      res.status(502).json({ error: msg.slice(msg.indexOf(':') + 1) });
      return;
    }
    res.status(500).json({ error: 'Failed to push data to the external database.' });
  }
});

// Return JSON for unknown /api/* routes instead of HTML fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Ensure /api/* errors (e.g., invalid JSON body or payload too large) always respond with JSON
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message = err instanceof Error ? err.message : 'Unexpected server error.';
  console.error('Unhandled API error:', err);
  res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
});

export { app };
export default app;
