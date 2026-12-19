import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { requireAuth, type AuthRequest } from './middleware/auth.ts';
import {
  joinWorkspaceByInviteCode,
  syncWorkspaceDelta,
  upsertUserAndEnsureWorkspace,
} from './db/sync.ts';
import {
  exportWorkspaceBackup,
  exportWorkspaceSqlDump,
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

app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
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
      `attachment; filename="vyaparledger-postgres-backup-${dateStr}.json"`,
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
    res.status(500).json({ error: 'Failed to restore backup into PostgreSQL.' });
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
        error: 'No VyaparLedger tables were found in the public schema of that database.',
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
          'No VyaparLedger tables found on the target database. Enable "Create missing tables automatically" and try again.',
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
