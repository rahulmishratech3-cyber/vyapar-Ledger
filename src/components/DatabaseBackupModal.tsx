import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  FileJson,
  Lock,
  LogIn,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  applyBackupTablesLocal,
  applyCloudSyncResponse,
  exportLocalBackupJson,
  isSqliteBinaryFile,
  parseSqliteDbBackup,
  resetAllLocalData,
} from '../local/sqliteDb';
import type {
  BackupRestoreMode,
  BackupRestoreResponse,
  ExternalBackupPreviewResponse,
  ExternalBackupPushResponse,
  SyncEntityTable,
  SyncPayloadResponse,
} from '../types/ledger';

type ModalTab = 'file' | 'external' | 'export';

const TABLE_LABELS: Record<SyncEntityTable, string> = {
  business_profiles: 'Business Profile',
  customers: 'Customers',
  items: 'Inventory Items',
  sales_orders: 'Sales Orders',
  sales_order_items: 'Order Line Items',
  invoices: 'GST Invoices',
  invoice_items: 'Invoice Line Items',
  payments: 'Customer Payments',
  stock_movements: 'Stock Movements',
  purchases: 'Purchase Bills',
  purchase_items: 'Purchase Line Items',
  dispatches: 'Dispatch Records',
};

const KNOWN_TABLES = Object.keys(TABLE_LABELS) as SyncEntityTable[];

interface RestoreSummary {
  workspaceName: string;
  restoredCount: number;
  skippedCount: number;
  activeTotal: number;
  deletedTotal: number;
  activeByTable: Partial<Record<SyncEntityTable, number>>;
}

function isDeletedValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  const s = String(value).trim().toLowerCase();
  return s !== '' && s !== 'null' && s !== 'undefined';
}

function buildRestoreSummary(result: BackupRestoreResponse): RestoreSummary {
  const activeByTable: Partial<Record<SyncEntityTable, number>> = {};
  let activeTotal = 0;
  let deletedTotal = 0;

  for (const t of KNOWN_TABLES) {
    const rows = result.changes[t] ?? [];
    if (rows.length === 0) continue;
    let active = 0;
    for (const row of rows) {
      if (isDeletedValue(row['deletedAt'] ?? row['deleted_at'])) {
        deletedTotal++;
      } else {
        active++;
        activeTotal++;
      }
    }
    if (active > 0) {
      activeByTable[t] = active;
    }
  }

  return {
    workspaceName: result.workspace.name,
    restoredCount: result.restoredCount,
    skippedCount: result.skippedCount,
    activeTotal,
    deletedTotal,
    activeByTable,
  };
}

interface ParsedFilePreview {
  fileName: string;
  sourceLabel: string;
  exportedAt: string | null;
  tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>>;
  counts: Partial<Record<SyncEntityTable, number>>;
  totalRecords: number;
}

function parseUploadedBackupJson(rawText: string, fileName: string): ParsedFilePreview {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('The uploaded JSON file must contain an object.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawTables =
    obj['tables'] && typeof obj['tables'] === 'object' && !Array.isArray(obj['tables'])
      ? (obj['tables'] as Record<string, unknown>)
      : obj;

  const tables: Partial<Record<SyncEntityTable, Array<Record<string, unknown>>>> = {};
  const counts: Partial<Record<SyncEntityTable, number>> = {};
  let totalRecords = 0;

  for (const key of KNOWN_TABLES) {
    const val = rawTables[key];
    if (Array.isArray(val)) {
      const validRows = val.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item),
      );
      tables[key] = validRows;
      counts[key] = validRows.length;
      totalRecords += validRows.length;
    }
  }

  if (Object.keys(tables).length === 0) {
    throw new Error(
      'No matching N3Rah Ledger tables found. Upload an N3Rah Ledger JSON backup or a JSON object keyed by table names.',
    );
  }

  const sourceRaw = typeof obj['source'] === 'string' ? obj['source'] : '';
  const sourceLabel =
    sourceRaw === 'supabase'
      ? 'Supabase Backup'
      : sourceRaw === 'postgresql'
        ? 'PostgreSQL Backup'
        : sourceRaw === 'local'
          ? 'N3Rah Ledger Backup'
          : 'JSON Export';

  return {
    fileName,
    sourceLabel,
    exportedAt: typeof obj['exportedAt'] === 'string' ? obj['exportedAt'] : null,
    tables,
    counts,
    totalRecords,
  };
}

function triggerTextDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

async function readApiJson<T>(res: Response, fallbackError: string): Promise<T> {
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      if (res.status === 404) {
        throw new Error(
          'API endpoint not found (404). Make sure the backend API is deployed alongside the frontend.',
        );
      }
      throw new Error(
        `Server returned an unexpected response (HTTP ${res.status}): ${text.slice(0, 100)}`,
      );
    }
  }
  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : fallbackError;
    throw new Error(errMsg);
  }
  return parsed as T;
}

interface DatabaseBackupModalProps {
  initialTab?: ModalTab;
  user: User | null;
  activeWorkspaceId: string | null;
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onDownloadSqliteBackup: () => void;
  onRestored: (message: string, opts?: { skipAutoSync?: boolean }) => void;
}

export const DatabaseBackupModal: React.FC<DatabaseBackupModalProps> = ({
  initialTab = 'file',
  user,
  activeWorkspaceId,
  onClose,
  onSignIn,
  onDownloadSqliteBackup,
  onRestored,
}) => {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);

  // File upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [filePreview, setFilePreview] = useState<ParsedFilePreview | null>(null);

  // External PostgreSQL / Supabase URL state (kept strictly in React memory)
  const [externalAction, setExternalAction] = useState<'import' | 'push'>('push');
  const [createMissingTables, setCreateMissingTables] = useState(true);
  const [connectionUrl, setConnectionUrl] = useState('');
  const [caCert, setCaCert] = useState('');
  const [caCertName, setCaCertName] = useState('');
  const caCertInputRef = useRef<HTMLInputElement | null>(null);
  const [externalPreview, setExternalPreview] = useState<ExternalBackupPreviewResponse | null>(null);
  const [confirmPushReplace, setConfirmPushReplace] = useState(false);

  // Operation state
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [restoreSummary, setRestoreSummary] = useState<RestoreSummary | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busyAction, onClose]);

  const clearFeedback = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setRestoreSummary(null);
    setConfirmReplace(false);
    setConfirmPushReplace(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    clearFeedback();
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const lowerName = file.name.toLowerCase();
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const isSqliteExt =
        lowerName.endsWith('.db') ||
        lowerName.endsWith('.sqlite') ||
        lowerName.endsWith('.sqlite3');

      if (isSqliteExt || isSqliteBinaryFile(bytes)) {
        const parsed = await parseSqliteDbBackup(bytes, file.name);
        setFilePreview({
          fileName: parsed.fileName,
          sourceLabel: parsed.sourceLabel,
          exportedAt: parsed.exportedAt,
          tables: parsed.tables,
          counts: parsed.counts,
          totalRecords: parsed.totalRecords,
        });
      } else {
        const text = new TextDecoder('utf-8').decode(bytes);
        const parsed = parseUploadedBackupJson(text, file.name);
        setFilePreview(parsed);
      }
    } catch (err) {
      setFilePreview(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const applyServerRestoreResult = async (result: BackupRestoreResponse) => {
    if (result.mode === 'replace') {
      await resetAllLocalData();
    }
    await applyCloudSyncResponse(result, []);
  };

  const handleRestoreFromFile = async (forceLocal = false) => {
    if (!filePreview) return;
    if (restoreMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setBusyAction('restore-file');
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (!forceLocal && user && navigator.onLine) {
        const res = await authFetch('/api/backup/restore', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspaceId ?? undefined,
            mode: restoreMode,
            tables: filePreview.tables,
          }),
        });
        const result = await readApiJson<BackupRestoreResponse>(
          res,
          'Failed to restore backup into PostgreSQL.',
        );
        await applyServerRestoreResult(result);
        const summary = buildRestoreSummary(result);
        setRestoreSummary(summary);
        const msg =
          result.restoredCount === 0 && result.skippedCount > 0
            ? `0 records restored into ${result.workspace.name}; ${result.skippedCount} records were skipped because matching IDs already belong to another workspace or were invalid.`
            : `Restored ${result.restoredCount} records into ${result.workspace.name}${
                result.skippedCount > 0 ? ` (${result.skippedCount} skipped)` : ''
              }.`;
        if (result.restoredCount === 0 && result.skippedCount > 0) {
          setErrorMsg(msg);
          setSuccessMsg(null);
        } else {
          setSuccessMsg(msg);
        }
        setConfirmReplace(false);
        onRestored(msg, { skipAutoSync: true });
      } else {
        const count = await applyBackupTablesLocal(
          filePreview.tables,
          restoreMode,
          true,
        );
        const activeByTable: Partial<Record<SyncEntityTable, number>> = {};
        let activeTotal = 0;
        for (const t of KNOWN_TABLES) {
          const n = filePreview.counts[t] ?? 0;
          if (n > 0) {
            activeByTable[t] = n;
            activeTotal += n;
          }
        }
        setRestoreSummary({
          workspaceName: 'This Browser Ledger',
          restoredCount: count,
          skippedCount: 0,
          activeTotal,
          deletedTotal: 0,
          activeByTable,
        });
        const msg = `Restored ${count} records into your ledger${
          user ? ' (queued to sync when back online).' : '. Sign in to sync with Cloud SQL.'
        }`;
        setSuccessMsg(msg);
        setConfirmReplace(false);
        onRestored(msg, { skipAutoSync: false });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePreviewExternal = async () => {
    if (!connectionUrl.trim()) {
      setErrorMsg('Enter your PostgreSQL or Supabase connection URL first.');
      return;
    }
    clearFeedback();
    setExternalPreview(null);
    setBusyAction('preview-external');

    try {
      const res = await authFetch('/api/backup/external/preview', {
        method: 'POST',
        body: JSON.stringify({
          connectionUrl: connectionUrl.trim(),
          caCert: caCert.trim() || undefined,
        }),
      });
      const preview = await readApiJson<ExternalBackupPreviewResponse>(
        res,
        'Could not inspect the remote database.',
      );
      setExternalPreview(preview);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreExternal = async () => {
    if (!externalPreview || !connectionUrl.trim()) return;
    if (restoreMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setBusyAction('restore-external');
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await authFetch('/api/backup/external/restore', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspaceId ?? undefined,
          connectionUrl: connectionUrl.trim(),
          caCert: caCert.trim() || undefined,
          mode: restoreMode,
        }),
      });
      const result = await readApiJson<BackupRestoreResponse>(
        res,
        'Failed to restore from external database.',
      );
      await applyServerRestoreResult(result);
      const summary = buildRestoreSummary(result);
      const sourceLabel = externalPreview.sourceType === 'supabase' ? 'Supabase' : 'PostgreSQL';
      // Clear credentials from memory after completed import
      setConnectionUrl('');
      setCaCert('');
      setCaCertName('');
      setExternalPreview(null);
      setConfirmReplace(false);
      setRestoreSummary(summary);
      if (result.restoredCount === 0 && result.skippedCount > 0) {
        const msg = `0 records imported from ${sourceLabel} into ${result.workspace.name}; ${result.skippedCount} records were skipped because matching IDs already belong to another workspace or were invalid.`;
        setErrorMsg(msg);
        setSuccessMsg(null);
        onRestored(msg, { skipAutoSync: true });
      } else if (summary.activeTotal === 0 && result.restoredCount > 0) {
        const msg = `Imported ${result.restoredCount} records from ${sourceLabel}, but all ${summary.deletedTotal} records are marked deleted and hidden from active ledger views.`;
        setErrorMsg(msg);
        setSuccessMsg(null);
        onRestored(msg, { skipAutoSync: true });
      } else {
        const msg = `Imported ${result.restoredCount} records from ${sourceLabel} into ${result.workspace.name}${
          result.skippedCount > 0 ? ` (${result.skippedCount} skipped)` : ''
        }.`;
        setSuccessMsg(msg);
        onRestored(msg, { skipAutoSync: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePushExternal = async () => {
    if (!user || !connectionUrl.trim()) {
      setErrorMsg('Enter your PostgreSQL or Supabase connection URL first.');
      return;
    }
    if (restoreMode === 'replace' && !confirmPushReplace) {
      setConfirmPushReplace(true);
      return;
    }

    setBusyAction('push-external');
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // Flush local browser records to Cloud SQL first so external push includes latest edits
      const localBackup = exportLocalBackupJson();
      const totalLocal = Object.values(localBackup.counts).reduce((sum, n) => sum + n, 0);
      if (totalLocal > 0) {
        const flushRes = await authFetch('/api/backup/restore', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: activeWorkspaceId ?? undefined,
            mode: 'merge',
            tables: localBackup.tables,
          }),
        });
        const flushed = await readApiJson<BackupRestoreResponse>(
          flushRes,
          'Could not sync browser records before pushing.',
        );
        await applyCloudSyncResponse(flushed, []);
      }

      const res = await authFetch('/api/backup/external/push', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspaceId ?? undefined,
          connectionUrl: connectionUrl.trim(),
          caCert: caCert.trim() || undefined,
          mode: restoreMode,
          createMissingTables,
        }),
      });
      const result = await readApiJson<ExternalBackupPushResponse>(
        res,
        'Failed to push data to the target database.',
      );
      // Clear credentials from memory after successful push
      setConnectionUrl('');
      setCaCert('');
      setCaCertName('');
      setExternalPreview(null);
      setConfirmPushReplace(false);
      const targetName = result.sourceType === 'supabase' ? 'Supabase' : 'PostgreSQL';
      const createdNote =
        result.createdTables.length > 0
          ? ` (created ${result.createdTables.length} new table${
              result.createdTables.length === 1 ? '' : 's'
            })`
          : '';
      const msg = `Pushed ${result.pushedCount} records to ${targetName} (${result.databaseName})${createdNote}.`;
      setSuccessMsg(msg);
      onRestored(msg, { skipAutoSync: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Push failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePushCloudSnapshot = async () => {
    if (!user) return;
    clearFeedback();
    setBusyAction('push-cloud');

    try {
      const localBackup = exportLocalBackupJson();
      const res = await authFetch('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspaceId ?? undefined,
          mode: 'merge',
          tables: localBackup.tables,
        }),
      });
      const result = await readApiJson<BackupRestoreResponse>(
        res,
        'Could not push data to Cloud SQL.',
      );
      await applyCloudSyncResponse(result, []);
      const msg = `Pushed ${result.restoredCount} records to Cloud SQL PostgreSQL (${result.workspace.name}).`;
      setSuccessMsg(msg);
      onRestored(msg, { skipAutoSync: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud push failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePullCloudSnapshot = async () => {
    if (!user) return;
    clearFeedback();
    setBusyAction('pull-cloud');

    try {
      const res = await authFetch('/api/sync', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspaceId ?? undefined,
          lastSyncedAt: null,
          mutations: [],
        }),
      });
      const syncResp = await readApiJson<SyncPayloadResponse>(
        res,
        'Could not download cloud snapshot.',
      );
      await resetAllLocalData();
      await applyCloudSyncResponse(syncResp, []);
      const msg = `Restored ${syncResp.pulledCount} records from Cloud SQL (${syncResp.workspace.name}).`;
      setSuccessMsg(msg);
      onRestored(msg, { skipAutoSync: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cloud restore failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportJson = async () => {
    clearFeedback();
    setBusyAction('export-json');
    try {
      if (user && navigator.onLine) {
        const qs = new URLSearchParams({ format: 'json' });
        if (activeWorkspaceId) qs.set('workspaceId', activeWorkspaceId);
        const res = await authFetch(`/api/backup/export?${qs.toString()}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error((body as { error?: string }).error || 'Failed to export JSON backup.');
        }
        const text = await res.text();
        triggerTextDownload(
          text,
          `n3rah-ledger-postgres-backup-${new Date().toISOString().slice(0, 10)}.json`,
          'application/json',
        );
        setSuccessMsg('Downloaded PostgreSQL JSON backup.');
      } else {
        const backup = exportLocalBackupJson();
        triggerTextDownload(
          JSON.stringify(backup, null, 2),
          `n3rah-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`,
          'application/json',
        );
        setSuccessMsg('Downloaded browser ledger JSON backup.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportSql = async () => {
    if (!user) return;
    clearFeedback();
    setBusyAction('export-sql');
    try {
      const qs = new URLSearchParams({ format: 'sql' });
      if (activeWorkspaceId) qs.set('workspaceId', activeWorkspaceId);
      const res = await authFetch(`/api/backup/export?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || 'Failed to export SQL dump.');
      }
      const sqlText = await res.text();
      triggerTextDownload(
        sqlText,
        `n3rah-ledger-postgres-backup-${new Date().toISOString().slice(0, 10)}.sql`,
        'application/sql',
      );
      setSuccessMsg('Downloaded PostgreSQL / Supabase SQL dump (.sql).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SQL export failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                PostgreSQL / Supabase Backup, Push &amp; Restore
              </h2>
              <p className="text-[11px] text-slate-500">
                Push workspace data to PostgreSQL/Supabase, or restore from a database or JSON backup.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6">
          {(
            [
              { id: 'file', label: 'Upload Backup File' },
              { id: 'external', label: 'PostgreSQL / Supabase URL' },
              { id: 'export', label: 'Export & Cloud Snapshot' },
            ] as Array<{ id: ModalTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                clearFeedback();
              }}
              className={`border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-blue-700 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="space-y-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{successMsg}</span>
                </div>
                {restoreSummary && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="shrink-0 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
                  >
                    Done — View Ledger
                  </button>
                )}
              </div>
              {restoreSummary && restoreSummary.activeTotal > 0 && (
                <div className="space-y-2 border-t border-emerald-200/80 pt-2 text-[11px]">
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {KNOWN_TABLES.filter((t) => (restoreSummary.activeByTable[t] ?? 0) > 0).map((t) => (
                      <div
                        key={t}
                        className="flex items-center justify-between rounded bg-white/80 px-2 py-1 text-emerald-950"
                      >
                        <span className="truncate">{TABLE_LABELS[t]}</span>
                        <span className="ml-2 font-mono font-semibold tabular-nums">
                          {restoreSummary.activeByTable[t]}
                        </span>
                      </div>
                    ))}
                  </div>
                  {(restoreSummary.activeByTable.invoices ?? 0) === 0 &&
                    ((restoreSummary.activeByTable.items ?? 0) > 0 ||
                      (restoreSummary.activeByTable.sales_orders ?? 0) > 0 ||
                      (restoreSummary.activeByTable.payments ?? 0) > 0) && (
                      <p className="text-emerald-800">
                        No GST Invoices were in this backup. View your restored records under{' '}
                        <strong>Inventory</strong>, <strong>Sales Orders</strong>, and{' '}
                        <strong>GST Invoices → Payments Received</strong>.
                      </p>
                    )}
                </div>
              )}
            </div>
          )}

          {/* TAB 1: UPLOAD BACKUP JSON */}
          {tab === 'file' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".db,.sqlite,.sqlite3,.json,application/x-sqlite3,application/vnd.sqlite3,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-7 text-slate-600 transition-colors hover:border-blue-600 hover:bg-blue-50/40 hover:text-blue-700"
              >
                {filePreview?.sourceLabel.startsWith('SQLite') ? (
                  <Database className="h-7 w-7 text-blue-600" />
                ) : (
                  <FileJson className="h-7 w-7 text-slate-400" />
                )}
                <span className="font-medium text-slate-800">
                  {filePreview
                    ? 'Choose a different .db or .json backup file'
                    : 'Select a .db, .sqlite, or .json backup file'}
                </span>
                <span className="text-[11px] text-slate-500">
                  Supports N3Rah Ledger SQLite (<span className="font-mono">.db</span> /{' '}
                  <span className="font-mono">.sqlite</span>) database backups and JSON backups.
                </span>
              </button>

              {filePreview && (
                <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="font-semibold text-slate-900">{filePreview.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {filePreview.sourceLabel}
                        {filePreview.exportedAt
                          ? ` · Exported ${new Date(filePreview.exportedAt).toLocaleString('en-IN')}`
                          : ''}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {filePreview.totalRecords} records
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                    {KNOWN_TABLES.filter((t) => filePreview.counts[t] !== undefined).map((t) => (
                      <div
                        key={t}
                        className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-slate-600">{TABLE_LABELS[t]}</span>
                        <span className="ml-2 font-mono font-semibold tabular-nums text-slate-900">
                          {filePreview.counts[t]}
                        </span>
                      </div>
                    ))}
                  </div>

                  <RestoreModeSelector
                    mode={restoreMode}
                    onChange={(m) => {
                      setRestoreMode(m);
                      setConfirmReplace(false);
                    }}
                  />

                  {confirmReplace && restoreMode === 'replace' && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
                      Replace mode will clear all existing records in your{' '}
                      {user ? 'active Cloud SQL workspace and browser' : 'browser ledger'} before
                      restoring these {filePreview.totalRecords} records. Click{' '}
                      <strong>Confirm Replace &amp; Restore</strong> to continue.
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    {confirmReplace && (
                      <button
                        type="button"
                        onClick={() => setConfirmReplace(false)}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    )}
                    {user && navigator.onLine && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleRestoreFromFile(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Database className="h-3.5 w-3.5 text-slate-600" />
                        Restore to Local Ledger
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handleRestoreFromFile(false)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50 ${
                        confirmReplace ? 'bg-red-700 hover:bg-red-800' : 'bg-blue-700 hover:bg-blue-800'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {busyAction === 'restore-file'
                        ? 'Restoring...'
                        : confirmReplace
                          ? 'Confirm Replace & Restore'
                          : 'Restore Backup'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: EXTERNAL POSTGRESQL / SUPABASE URL */}
          {tab === 'external' && (
            <div className="space-y-4">
              {!user ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-center space-y-3">
                  <p className="text-slate-700">
                    Sign in with Google to import a backup directly from a PostgreSQL or Supabase
                    database into your workspace.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in with Google
                  </button>
                </div>
              ) : (
                <>
                  {/* Direction toggle */}
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setExternalAction('push');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        externalAction === 'push'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      Push Data to DB
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExternalAction('import');
                        clearFeedback();
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        externalAction === 'import'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      Import Backup from DB
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block font-medium text-slate-700">
                      PostgreSQL or Supabase Connection String
                    </label>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"
                      value={connectionUrl}
                      onChange={(e) => {
                        setConnectionUrl(e.target.value);
                        setExternalPreview(null);
                        setConfirmReplace(false);
                        setConfirmPushReplace(false);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                    />
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                      <span className="font-medium text-slate-800">From Supabase:</span> click{' '}
                      <span className="font-medium">Connect</span> (or{' '}
                      <span className="font-medium">Project Settings → Database</span>), copy the{' '}
                      <span className="font-medium">Session pooler</span> URI, and replace{' '}
                      <span className="font-mono">[YOUR-PASSWORD]</span> with your database password.
                      Your Supabase email does not need to match your Google sign-in email here.
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block font-medium text-slate-700">
                          Optional CA Certificate (.crt / .pem) — recommended for Supabase TLS
                        </label>
                        {caCertName && (
                          <button
                            type="button"
                            onClick={() => {
                              setCaCert('');
                              setCaCertName('');
                            }}
                            className="text-[11px] font-medium text-slate-500 hover:text-red-700"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        ref={caCertInputRef}
                        type="file"
                        accept=".crt,.pem,.cer,application/x-x509-ca-cert,text/plain"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (file.size > 64 * 1024) {
                            setErrorMsg('CA certificate file is too large (max 64 KB).');
                            return;
                          }
                          try {
                            const text = await file.text();
                            if (
                              !text.includes('-----BEGIN CERTIFICATE-----') ||
                              !text.includes('-----END CERTIFICATE-----')
                            ) {
                              setErrorMsg(
                                'Please select a valid PEM certificate (.crt or .pem) file.',
                              );
                              return;
                            }
                            setErrorMsg(null);
                            setCaCert(text.trim());
                            setCaCertName(file.name);
                          } catch {
                            setErrorMsg('Could not read certificate file.');
                          }
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => caCertInputRef.current?.click()}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-blue-600 hover:bg-blue-50/40 hover:text-blue-700"
                      >
                        <Upload className="h-3.5 w-3.5 text-slate-500" />
                        <span>
                          {caCertName
                            ? `Attached: ${caCertName}`
                            : 'Upload Supabase prod-ca-2021.crt (or PostgreSQL CA cert)'}
                        </span>
                      </button>
                      <p className="text-[11px] text-slate-500">
                        In Supabase, download it from{' '}
                        <span className="font-medium text-slate-700">
                          Project Settings → Database → SSL Configuration → Download Certificate
                        </span>
                        . Used once in memory for verified TLS.
                      </p>
                    </div>
                    <div className="flex items-start gap-1.5 text-[11px] text-slate-500">
                      <Lock className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                      <span>
                        {externalAction === 'push'
                          ? 'Verified TLS connection. Your URL and password are used once for this push and are never saved or logged. Private/localhost hosts are blocked—use the SQL Dump (.sql) export for local databases.'
                          : 'Read-only TLS connection. Your URL and password are used once for this import and are never saved or logged. Private/localhost hosts are blocked—use the JSON backup file tab for local databases.'}
                      </span>
                    </div>
                  </div>

                  {externalAction === 'push' && (
                    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={createMissingTables}
                          onChange={(e) => setCreateMissingTables(e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-blue-700"
                        />
                        <div>
                          <div className="font-medium text-slate-800">
                            Create missing N3Rah Ledger tables automatically
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Recommended for a fresh Supabase or PostgreSQL database. Uses safe{' '}
                            <span className="font-mono">CREATE TABLE IF NOT EXISTS</span>.
                          </div>
                        </div>
                      </label>

                      <RestoreModeSelector
                        mode={restoreMode}
                        onChange={(m) => {
                          setRestoreMode(m);
                          setConfirmPushReplace(false);
                        }}
                      />

                      {confirmPushReplace && restoreMode === 'replace' && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
                          Replace mode will delete existing rows inside the 12 N3Rah Ledger tables
                          on the target database before pushing your workspace data. Click{' '}
                          <strong>Confirm Replace &amp; Push</strong> to proceed.
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction) || !connectionUrl.trim()}
                      onClick={() => void handlePreviewExternal()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 text-blue-700 ${
                          busyAction === 'preview-external' ? 'animate-spin' : ''
                        }`}
                      />
                      {busyAction === 'preview-external'
                        ? 'Connecting...'
                        : 'Test Connection & Preview'}
                    </button>

                    {externalAction === 'push' && (
                      <>
                        {confirmPushReplace && (
                          <button
                            type="button"
                            onClick={() => setConfirmPushReplace(false)}
                            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={Boolean(busyAction) || !connectionUrl.trim()}
                          onClick={() => void handlePushExternal()}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50 ${
                            confirmPushReplace
                              ? 'bg-red-700 hover:bg-red-800'
                              : 'bg-blue-700 hover:bg-blue-800'
                          }`}
                        >
                          <CloudUpload className="h-3.5 w-3.5" />
                          {busyAction === 'push-external'
                            ? 'Pushing...'
                            : confirmPushReplace
                              ? 'Confirm Replace & Push'
                              : 'Push Data to Database'}
                        </button>
                      </>
                    )}
                  </div>

                  {externalPreview && (
                    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {externalPreview.sourceType === 'supabase' ? 'Supabase' : 'PostgreSQL'}{' '}
                            · {externalPreview.databaseName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {externalPreview.hostLabel} · {externalPreview.foundTables.length}/
                            {KNOWN_TABLES.length} tables found
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-slate-900 tabular-nums">
                          {externalPreview.totalRecords} existing records
                        </div>
                      </div>

                      {externalAction === 'push' ? (
                        <div className="space-y-2 text-[11px] text-slate-600">
                          {externalPreview.missingTables.length > 0 && (
                            <div>
                              {externalPreview.missingTables.length} table
                              {externalPreview.missingTables.length === 1 ? '' : 's'} not yet
                              present:{' '}
                              {createMissingTables
                                ? 'will be created automatically on push.'
                                : 'enable "Create missing tables automatically" to push them.'}
                            </div>
                          )}
                          {externalPreview.foundTables.length > 0 && (
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                              {externalPreview.foundTables.map((t) => (
                                <div
                                  key={t}
                                  className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5"
                                >
                                  <span className="truncate text-slate-600">{TABLE_LABELS[t]}</span>
                                  <span className="ml-2 font-mono font-semibold tabular-nums text-slate-900">
                                    {externalPreview.counts[t]}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : externalPreview.foundTables.length === 0 ? (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                          Connected successfully, but no N3Rah Ledger tables were found in the{' '}
                          <span className="font-mono">public</span> schema of this database.
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                            {externalPreview.foundTables.map((t) => (
                              <div
                                key={t}
                                className="flex items-center justify-between rounded bg-slate-50 px-2.5 py-1.5 text-[11px]"
                              >
                                <span className="truncate text-slate-600">{TABLE_LABELS[t]}</span>
                                <span className="ml-2 font-mono font-semibold tabular-nums text-slate-900">
                                  {externalPreview.counts[t]}
                                </span>
                              </div>
                            ))}
                          </div>

                          <RestoreModeSelector
                            mode={restoreMode}
                            onChange={(m) => {
                              setRestoreMode(m);
                              setConfirmReplace(false);
                            }}
                          />

                          {confirmReplace && restoreMode === 'replace' && (
                            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
                              Replace mode will clear all existing records in your active Cloud SQL
                              workspace and browser before importing these{' '}
                              {externalPreview.totalRecords} records. Click{' '}
                              <strong>Confirm Replace &amp; Import</strong> to continue.
                            </div>
                          )}

                          <div className="flex justify-end gap-2 pt-1">
                            {confirmReplace && (
                              <button
                                type="button"
                                onClick={() => setConfirmReplace(false)}
                                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={Boolean(busyAction)}
                              onClick={() => void handleRestoreExternal()}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium text-white disabled:opacity-50 ${
                                confirmReplace
                                  ? 'bg-red-700 hover:bg-red-800'
                                  : 'bg-blue-700 hover:bg-blue-800'
                              }`}
                            >
                              <CloudDownload className="h-3.5 w-3.5" />
                              {busyAction === 'restore-external'
                                ? 'Importing...'
                                : confirmReplace
                                  ? 'Confirm Replace & Import'
                                  : 'Restore from Database'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: EXPORT & CLOUD SNAPSHOT */}
          {tab === 'export' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                <div className="font-semibold text-slate-900">Cloud SQL PostgreSQL Snapshot</div>
                <p className="text-[11px] text-slate-500">
                  Push all current browser records up to Cloud SQL PostgreSQL, or pull a complete
                  fresh snapshot down to this browser.
                </p>
                {user ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePushCloudSnapshot()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      {busyAction === 'push-cloud'
                        ? 'Pushing data...'
                        : 'Push All Data to Cloud SQL'}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePullCloudSnapshot()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <CloudDownload className="h-3.5 w-3.5 text-blue-700" />
                      {busyAction === 'pull-cloud'
                        ? 'Restoring snapshot...'
                        : 'Pull Full Snapshot from Cloud SQL'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in with Google
                  </button>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                <div className="font-semibold text-slate-900">Download Portable Backups</div>
                <p className="text-[11px] text-slate-500">
                  Save a full backup as a SQLite database (<span className="font-mono">.db</span>),
                  portable JSON, or PostgreSQL / Supabase SQL dump (<span className="font-mono">.sql</span>).
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={onDownloadSqliteBackup}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Database (.db)
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleExportJson()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-600" />
                    {busyAction === 'export-json' ? 'Exporting...' : 'JSON Backup'}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyAction) || !user}
                    title={!user ? 'Sign in with Google to export PostgreSQL SQL dump' : undefined}
                    onClick={() => void handleExportSql()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-blue-700" />
                    {busyAction === 'export-sql' ? 'Exporting...' : 'SQL Dump (.sql)'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const RestoreModeSelector: React.FC<{
  mode: BackupRestoreMode;
  onChange: (mode: BackupRestoreMode) => void;
}> = ({ mode, onChange }) => (
  <div className="space-y-1.5">
    <div className="font-medium text-slate-700">Restore Mode</div>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <button
        type="button"
        onClick={() => onChange('merge')}
        className={`rounded-lg border px-3 py-2 text-left transition-colors ${
          mode === 'merge'
            ? 'border-blue-700 bg-blue-50/70 text-blue-950'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <div className="font-semibold">Merge with existing data</div>
        <div className="text-[11px] text-slate-500">
          Keep current records and add or update matching IDs.
        </div>
      </button>
      <button
        type="button"
        onClick={() => onChange('replace')}
        className={`rounded-lg border px-3 py-2 text-left transition-colors ${
          mode === 'replace'
            ? 'border-red-600 bg-red-50/70 text-red-950'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <div className="font-semibold">Replace workspace data</div>
        <div className="text-[11px] text-slate-500">
          Clear existing records first, then load only this backup.
        </div>
      </button>
    </div>
  </div>
);
