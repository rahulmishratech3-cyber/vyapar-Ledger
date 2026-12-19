import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import {
  auth,
  authFetch,
  getManagedSessionUser,
  logOut,
  signInWithGoogle,
  subscribeManagedSession,
  toSessionUser,
} from './lib/firebase';
import {
  adjustItemStock,
  applyCloudSyncResponse,
  convertSalesOrderToInvoice,
  createInvoiceLocal,
  createPurchaseLocal,
  deleteDispatchRecordLocal,
  exportLocalSqliteFile,
  getPendingOutboxMutations,
  initLocalSqlite,
  readLedgerSnapshot,
  recordDispatchBatchLocal,
  recordPaymentLocal,
  recordPurchasePaymentLocal,
  resetAllLocalData,
  saveCustomer,
  saveItem,
  saveProfile,
  saveSalesOrder,
  setActiveWorkspaceMeta,
  updateOrderStatusLocal,
  type LocalLedgerSnapshot,
} from './local/sqliteDb';
import { AccountStatementModal } from './components/AccountStatementModal';
import { AlertsView } from './components/AlertsView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { DispatchModal } from './components/DispatchModal';
import { DispatchTrackerView } from './components/DispatchTrackerView';
import { EwayBillModal } from './components/EwayBillModal';
import { ExcelImportModal } from './components/ExcelImportModal';
import { LineEditorModal } from './components/InvoiceModal';
import { InvoicePreviewModal } from './components/InvoicePreviewModal';
import { InvoicesView } from './components/InvoicesView';
import { InventoryView } from './components/InventoryView';
import { LoginModal } from './components/LoginModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OrdersView } from './components/OrdersView';
import { PurchaseModal } from './components/PurchaseModal';
import { PurchasesView } from './components/PurchasesView';
import { ReportsView } from './components/ReportsView';
import { SettingsSyncView } from './components/SettingsSyncView';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { computeLowStockAlerts, computePaymentReminders } from './utils/alerts';
import type { ImportEntityKey } from './utils/excelImport';
import type { StatementPartyType } from './utils/accountStatementPdf';
import { downloadInvoicePdf } from './utils/invoicePdf';
import type {
  Invoice,
  OrderStatus,
  PurchaseBill,
  SalesOrder,
  SessionUser,
  SyncPayloadResponse,
  SyncWorkspaceInfo,
} from './types/ledger';

type NavKey =
  | 'dashboard'
  | 'invoices'
  | 'alerts'
  | 'orders'
  | 'dispatches'
  | 'purchases'
  | 'inventory'
  | 'customers'
  | 'reports'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavKey; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Analytics', icon: LayoutDashboard },
  { id: 'invoices', label: 'GST Invoices', icon: FileText },
  { id: 'alerts', label: 'Alerts & Reminders', icon: Bell },
  { id: 'orders', label: 'Sales Orders', icon: ClipboardList },
  { id: 'dispatches', label: 'Dispatch & Pending', icon: Truck },
  { id: 'purchases', label: 'Purchases', icon: Receipt },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'reports', label: 'GST Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Sync & Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<LocalLedgerSnapshot | null>(null);
  const [initError, setInitError] = useState<string | null>(null);

  const [user, setUser] = useState<SessionUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [workspaces, setWorkspaces] = useState<SyncWorkspaceInfo[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [editorModal, setEditorModal] = useState<{
    mode: 'invoice' | 'order';
    invoice?: Invoice | null;
    order?: SalesOrder | null;
  } | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [ewayBillInvoice, setEwayBillInvoice] = useState<Invoice | null>(null);
  const [whatsAppState, setWhatsAppState] = useState<{
    invoice: Invoice;
    template?: 'standard' | 'reminder';
  } | null>(null);
  const [purchaseModal, setPurchaseModal] = useState<{
    open: boolean;
    purchase: PurchaseBill | null;
  }>({ open: false, purchase: null });
  const [dispatchModal, setDispatchModal] = useState<{
    open: boolean;
    customerId?: string;
    orderId?: string | null;
    orderItemId?: string | null;
  }>({ open: false });
  const [dispatchCustomerFilter, setDispatchCustomerFilter] = useState<string>('');
  const [excelImportTarget, setExcelImportTarget] = useState<ImportEntityKey | null>(null);
  const [loginModal, setLoginModal] = useState<{ open: boolean; mode: 'signin' | 'setup' }>({
    open: false,
    mode: 'signin',
  });
  const [statementTarget, setStatementTarget] = useState<{
    partyType: StatementPartyType;
    partyId?: string;
  } | null>(null);

  const syncInFlightRef = useRef(false);
  const pendingAutoSyncRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSyncCooldownUntilRef = useRef(0);
  const userRef = useRef<SessionUser | null>(null);
  const workspacesRef = useRef<SyncWorkspaceInfo[]>([]);
  const snapshotRef = useRef<LocalLedgerSnapshot | null>(null);
  const lastAutoSyncedUserIdRef = useRef<string | null>(null);
  const runSyncRef = useRef<(opts?: { overrideWorkspaceId?: string; silent?: boolean }) => Promise<void>>(
    async () => {},
  );

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  const showToast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  }, []);

  const scheduleAutoSync = useCallback(() => {
    if (!userRef.current || !navigator.onLine) return;
    if (Date.now() < autoSyncCooldownUntilRef.current) return;
    if (autoSyncTimerRef.current) {
      clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = setTimeout(() => {
      autoSyncTimerRef.current = null;
      void runSyncRef.current({ silent: true });
    }, 800);
  }, []);

  const refreshSnapshot = useCallback(
    (opts?: { skipAutoSync?: boolean }) => {
      const next = readLedgerSnapshot();
      snapshotRef.current = next;
      setSnapshot(next);
      if (!opts?.skipAutoSync && next.pendingSyncCount > 0) {
        scheduleAutoSync();
      }
    },
    [scheduleAutoSync],
  );

  useEffect(() => {
    initLocalSqlite()
      .then(() => {
        refreshSnapshot({ skipAutoSync: true });
      })
      .catch((err) => {
        console.error('Failed to initialize local SQLite:', err);
        setInitError(err instanceof Error ? err.message : 'Unable to start local database.');
      });
  }, [refreshSnapshot]);

  const fetchWorkspaces = useCallback(async () => {
    try {
      const res = await authFetch('/api/workspaces');
      if (!res.ok) return;
      const data = (await res.json()) as { workspaces: SyncWorkspaceInfo[] };
      const list = data.workspaces ?? [];
      workspacesRef.current = list;
      setWorkspaces(list);
    } catch {
      // Ignore offline workspace lookup failures
    }
  }, []);

  const fetchCurrentRole = useCallback(async () => {
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return;
      const data = (await res.json()) as { isAdmin?: boolean };
      setIsAdmin(Boolean(data.isAdmin));
    } catch {
      // Leave current role unchanged when offline
    }
  }, []);

  useEffect(() => {
    const applyActiveUser = (next: SessionUser | null) => {
      userRef.current = next;
      setUser(next);
      setAuthChecked(true);
      if (next) {
        setIsAdmin(Boolean(next.isAdmin));
        setOfflineMode(false);
        void fetchWorkspaces();
        void fetchCurrentRole();
      } else {
        setIsAdmin(false);
        workspacesRef.current = [];
        setWorkspaces([]);
        lastAutoSyncedUserIdRef.current = null;
      }
    };

    const unsubFb = onAuthStateChanged(auth, (fbUser) => {
      const managed = getManagedSessionUser();
      if (managed) {
        applyActiveUser(managed);
        return;
      }
      applyActiveUser(fbUser ? toSessionUser(fbUser) : null);
    });

    const unsubManaged = subscribeManagedSession((managed) => {
      if (managed) {
        applyActiveUser(managed);
      } else {
        const fbUser = auth.currentUser;
        applyActiveUser(fbUser ? toSessionUser(fbUser) : null);
      }
    });

    return () => {
      unsubFb();
      unsubManaged();
    };
  }, [fetchCurrentRole, fetchWorkspaces]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in. Syncing your ledger...');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.', 'error');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setOfflineMode(false);
    showToast('Signed out.');
  };

  const runSync = useCallback(
    async (opts?: { overrideWorkspaceId?: string; silent?: boolean }) => {
      const currentUser = userRef.current;
      if (!currentUser) {
        if (!opts?.silent) {
          setActiveNav('settings');
          showToast('Sign in with Google to sync your data across devices.', 'error');
        }
        return;
      }
      if (!navigator.onLine) {
        if (!opts?.silent) {
          showToast(
            'No internet connection. Changes are saved in this browser and will sync automatically when online.',
            'error',
          );
        }
        return;
      }
      if (syncInFlightRef.current) {
        pendingAutoSyncRef.current = true;
        return;
      }

      syncInFlightRef.current = true;
      setSyncing(true);
      try {
        const outbox = getPendingOutboxMutations();
        const currentSnapshot = snapshotRef.current;
        const targetWorkspaceId =
          opts?.overrideWorkspaceId ??
          currentSnapshot?.activeWorkspaceId ??
          workspacesRef.current[0]?.id;

        const res = await authFetch('/api/sync', {
          method: 'POST',
          body: JSON.stringify({
            workspaceId: targetWorkspaceId,
            lastSyncedAt: currentSnapshot?.lastSyncedAt ?? null,
            mutations: outbox.map((m) => ({ table: m.table, payload: m.payload })),
          }),
        });

        const body = await res.json();
        if (!res.ok) {
          throw new Error(body.error || 'Cloud SQL synchronization failed.');
        }

        const syncResp = body as SyncPayloadResponse;
        await applyCloudSyncResponse(
          syncResp,
          outbox.map((m) => m.id),
        );
        await fetchWorkspaces();
        refreshSnapshot({ skipAutoSync: true });
        autoSyncCooldownUntilRef.current = 0;

        if (!opts?.silent) {
          showToast(
            `Synced with ${syncResp.workspace.name}: pushed ${syncResp.pushedCount}, pulled ${syncResp.pulledCount}.`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed.';
        const wasCooldownExpired = Date.now() >= autoSyncCooldownUntilRef.current;
        autoSyncCooldownUntilRef.current = Date.now() + 60_000;
        if (!opts?.silent || wasCooldownExpired) {
          showToast(`Cloud sync failed: ${msg}`, 'error');
        }
      } finally {
        syncInFlightRef.current = false;
        setSyncing(false);
        if (pendingAutoSyncRef.current && userRef.current && navigator.onLine) {
          pendingAutoSyncRef.current = false;
          void runSyncRef.current({ silent: true });
        }
      }
    },
    [fetchWorkspaces, refreshSnapshot, showToast],
  );

  useEffect(() => {
    runSyncRef.current = runSync;
  }, [runSync]);

  // Auto-sync once when signed in and local ledger finishes loading
  useEffect(() => {
    if (!user || !snapshot) return;
    if (lastAutoSyncedUserIdRef.current === user.uid) return;
    lastAutoSyncedUserIdRef.current = user.uid;
    if (navigator.onLine) {
      void runSync({ silent: true });
    }
  }, [user, snapshot, runSync]);

  // Auto-sync when coming back online or returning to the browser tab
  useEffect(() => {
    const handleOnline = () => {
      if (userRef.current) {
        autoSyncCooldownUntilRef.current = 0;
        void runSyncRef.current({ silent: true });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && userRef.current && navigator.onLine) {
        void runSyncRef.current({ silent: true });
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (autoSyncTimerRef.current) {
        clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, []);

  const handleJoinWorkspace = async (inviteCode: string) => {
    try {
      const res = await authFetch('/api/workspaces/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not join workspace.');
      const ws = body.workspace as SyncWorkspaceInfo;
      await setActiveWorkspaceMeta(ws.id);
      await fetchWorkspaces();
      refreshSnapshot({ skipAutoSync: true });
      await runSync({ overrideWorkspaceId: ws.id });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Join failed.', 'error');
    }
  };

  const handleSelectWorkspace = async (workspaceId: string) => {
    await setActiveWorkspaceMeta(workspaceId);
    refreshSnapshot({ skipAutoSync: true });
    showToast('Switched active sync workspace.');
    if (userRef.current && navigator.onLine) {
      void runSync({ overrideWorkspaceId: workspaceId, silent: true });
    }
  };

  const handleDownloadSqliteBackup = () => {
    const bytes = exportLocalSqliteFile();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/x-sqlite3' });
    const url = URL.createObjectURL(blob);
    const fileName = `n3rah-ledger-backup-${new Date().toISOString().slice(0, 10)}.db`;
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded database backup (${fileName}).`);
  };

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center">
          <BrandLogo variant="icon" className="mx-auto mb-3 h-10 w-10" />
          <h1 className="text-base font-semibold text-slate-900">Unable to Load N3Rah Ledger</h1>
          <p className="mt-2 text-xs text-red-700">{initError}</p>
        </div>
      </div>
    );
  }

  if (!snapshot || !authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center space-y-3">
          <BrandLogo variant="full" className="mx-auto w-28 border border-slate-200 shadow-xs" />
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-blue-700" />
          <div className="text-xs font-medium text-slate-600">Loading N3Rah Ledger...</div>
        </div>
      </div>
    );
  }

  if (!user && !offlineMode) {
    return (
      <>
        <LoginModal
          variant="screen"
          onContinueOffline={() => setOfflineMode(true)}
          onSuccess={(msg) => showToast(msg)}
        />
        {toast && (
          <div
            className={`no-print fixed bottom-4 right-4 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-sm ${
              toast.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-slate-200 bg-slate-900 text-white'
            }`}
          >
            {toast.text}
          </div>
        )}
      </>
    );
  }

  const nextInvoiceNumber = `${snapshot.profile.invoicePrefix}-2026-${String(
    snapshot.invoices.length + 1,
  ).padStart(4, '0')}`;
  const nextOrderNumber = `${snapshot.profile.orderPrefix}-2026-${String(
    snapshot.orders.length + 1,
  ).padStart(4, '0')}`;
  const nextPurchaseBillNumber = `PB-2026-${String(snapshot.purchases.length + 1).padStart(4, '0')}`;
  const uniqueDispatchNumbers = new Set(snapshot.dispatches.map((d) => d.dispatchNumber)).size;
  const nextDispatchNumber = `DC-2026-${String(uniqueDispatchNumbers + 1).padStart(4, '0')}`;

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeNav) ?? NAV_ITEMS[0];
  const lowStockAlertCount = computeLowStockAlerts(snapshot.items).length;
  const urgentPaymentCount = computePaymentReminders(snapshot.invoices, snapshot.customers).filter(
    (r) => r.bucket === 'overdue' || r.bucket === 'due-soon',
  ).length;
  const totalAlertCount = lowStockAlertCount + urgentPaymentCount;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-62 border-r border-slate-200 bg-white flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <BrandLogo variant="icon" className="h-9 w-9" />
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              N3Rah Ledger
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded p-1 text-slate-500 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'dispatches') {
                    setDispatchCustomerFilter('');
                  }
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'alerts' && totalAlertCount > 0 && (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      active ? 'text-amber-300' : 'text-amber-700'
                    }`}
                  >
                    {totalAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 text-xs">
          <div className="font-medium text-slate-900 truncate">
            {snapshot.profile.tradeName || snapshot.profile.legalName || 'Business Profile Not Set'}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 truncate">
            {snapshot.profile.gstin || 'No GSTIN configured'}
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>{user ? 'Cloud Sync' : 'Browser Storage'}</span>
            <span className="font-mono font-semibold tabular-nums text-slate-800">
              {user
                ? syncing
                  ? 'Syncing...'
                  : snapshot.pendingSyncCount > 0
                    ? `${snapshot.pendingSyncCount} pending`
                    : 'Up to date'
                : 'Offline mode'}
            </span>
          </div>
          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-3 w-3" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex min-w-0 flex-1 flex-col ${previewInvoice ? 'no-print' : ''}`}>
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentNavItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveNav('alerts')}
              title="Low Stock Alerts & Payment Reminders"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              <Bell className={`h-3.5 w-3.5 ${totalAlertCount > 0 ? 'text-amber-600' : 'text-slate-500'}`} />
              <span className="hidden sm:inline">Alerts</span>
              {totalAlertCount > 0 && (
                <span className="font-mono font-semibold tabular-nums text-amber-700">
                  {totalAlertCount}
                </span>
              )}
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => void runSync()}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-blue-700 ${syncing ? 'animate-spin' : ''}`}
                />
                <span>
                  {syncing
                    ? 'Syncing...'
                    : snapshot.pendingSyncCount > 0
                      ? `Sync (${snapshot.pendingSyncCount})`
                      : 'Sync'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModal({ open: true, mode: 'signin' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5 text-blue-700" />
                <span>Sign in</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setEditorModal({ mode: 'invoice', invoice: null })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Invoice
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              invoices={snapshot.invoices}
              orders={snapshot.orders}
              items={snapshot.items}
              payments={snapshot.payments}
              customers={snapshot.customers}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onOpenWhatsAppReminder={(inv) => setWhatsAppState({ invoice: inv, template: 'reminder' })}
              onNavigate={(v) => setActiveNav(v)}
            />
          )}

          {activeNav === 'alerts' && (
            <AlertsView
              items={snapshot.items}
              invoices={snapshot.invoices}
              customers={snapshot.customers}
              profile={snapshot.profile}
              onOpenWhatsAppReminder={(inv) => setWhatsAppState({ invoice: inv, template: 'reminder' })}
              onQuickRestock={async (itemId, qty, note) => {
                await adjustItemStock(itemId, qty, 'RESTOCK', note);
                refreshSnapshot();
                showToast(`Restocked +${qty} units.`);
              }}
              onOpenNewPurchase={() => setPurchaseModal({ open: true, purchase: null })}
              onOpenInvoices={() => setActiveNav('invoices')}
              onNotify={(msg) => showToast(msg)}
            />
          )}

          {activeNav === 'invoices' && (
            <InvoicesView
              invoices={snapshot.invoices}
              payments={snapshot.payments}
              customers={snapshot.customers}
              onNewInvoice={() => setEditorModal({ mode: 'invoice', invoice: null })}
              onEditInvoice={(inv) => setEditorModal({ mode: 'invoice', invoice: inv })}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onOpenEwayBill={(inv) => setEwayBillInvoice(inv)}
              onOpenWhatsApp={(inv) => setWhatsAppState({ invoice: inv })}
              onSendReminder={(inv) => setWhatsAppState({ invoice: inv, template: 'reminder' })}
              onDownloadSinglePdf={async (inv) => {
                const fileName = await downloadInvoicePdf({
                  invoice: inv,
                  profile: snapshot.profile,
                  customer: snapshot.customers.find((c) => c.id === inv.customerId),
                  mode: 'single',
                });
                showToast(`Downloaded ${fileName}`);
              }}
              onDownloadQuadPdf={async (inv) => {
                const fileName = await downloadInvoicePdf({
                  invoice: inv,
                  profile: snapshot.profile,
                  customer: snapshot.customers.find((c) => c.id === inv.customerId),
                  mode: 'quad',
                });
                showToast(`Downloaded ${fileName} (4 copies)`);
              }}
              onOpenBankBranding={() => setActiveNav('settings')}
              onOpenImport={(target) => setExcelImportTarget(target)}
              onRecordPayment={async (input) => {
                await recordPaymentLocal(input);
                refreshSnapshot();
                showToast('Payment recorded.');
              }}
            />
          )}

          {activeNav === 'orders' && (
            <OrdersView
              orders={snapshot.orders}
              dispatches={snapshot.dispatches}
              onNewOrder={() => setEditorModal({ mode: 'order', order: null })}
              onEditOrder={(ord) => setEditorModal({ mode: 'order', order: ord })}
              onUpdateStatus={async (id: string, status: OrderStatus) => {
                await updateOrderStatusLocal(id, status);
                refreshSnapshot();
                showToast(`Order marked as ${status}.`);
              }}
              onConvertToInvoice={async (orderId: string) => {
                const inv = await convertSalesOrderToInvoice(orderId);
                refreshSnapshot();
                setPreviewInvoice(inv);
                showToast(`Converted to GST Invoice ${inv.invoiceNumber}.`);
              }}
              onRecordDispatch={(ord) =>
                setDispatchModal({
                  open: true,
                  customerId: ord.customerId,
                  orderId: ord.id,
                })
              }
              onOpenImport={() => setExcelImportTarget('sales_orders')}
            />
          )}

          {activeNav === 'dispatches' && (
            <DispatchTrackerView
              customers={snapshot.customers}
              orders={snapshot.orders}
              dispatches={snapshot.dispatches}
              initialCustomerFilter={dispatchCustomerFilter}
              onOpenRecordDispatch={(opts) =>
                setDispatchModal({
                  open: true,
                  customerId: opts?.customerId,
                  orderId: opts?.orderId,
                  orderItemId: opts?.orderItemId,
                })
              }
              onDeleteDispatch={async (dispatchId) => {
                await deleteDispatchRecordLocal(dispatchId);
                refreshSnapshot();
                showToast('Dispatch record deleted.');
              }}
              onOpenImport={() => setExcelImportTarget('dispatches')}
            />
          )}

          {activeNav === 'purchases' && (
            <PurchasesView
              purchases={snapshot.purchases}
              onNewPurchase={() => setPurchaseModal({ open: true, purchase: null })}
              onEditPurchase={(pb) => setPurchaseModal({ open: true, purchase: pb })}
              onRecordPayment={async (purchaseId, amount) => {
                await recordPurchasePaymentLocal(purchaseId, amount);
                refreshSnapshot();
                showToast('Supplier payment recorded.');
              }}
              onOpenImport={() => setExcelImportTarget('purchases')}
              onOpenSupplierStatement={(supplierKey) =>
                setStatementTarget({ partyType: 'supplier', partyId: supplierKey })
              }
            />
          )}

          {activeNav === 'inventory' && (
            <InventoryView
              items={snapshot.items}
              movements={snapshot.stockMovements}
              onSaveItem={async (item) => {
                await saveItem(item);
                refreshSnapshot();
                showToast(`Saved SKU ${item.sku}.`);
              }}
              onAdjustStock={async (itemId, delta, type, note) => {
                await adjustItemStock(itemId, delta, type, note);
                refreshSnapshot();
                showToast('Stock movement logged.');
              }}
              onOpenImport={(target) => setExcelImportTarget(target)}
            />
          )}

          {activeNav === 'customers' && (
            <CustomersView
              customers={snapshot.customers}
              invoices={snapshot.invoices}
              orders={snapshot.orders}
              dispatches={snapshot.dispatches}
              onSaveCustomer={async (c) => {
                await saveCustomer(c);
                refreshSnapshot();
                showToast(`Saved customer ${c.companyName || c.name}.`);
              }}
              onViewDispatches={(customerId) => {
                setDispatchCustomerFilter(customerId);
                setActiveNav('dispatches');
              }}
              onOpenStatement={(customerId) =>
                setStatementTarget({ partyType: 'customer', partyId: customerId })
              }
              onOpenImport={() => setExcelImportTarget('customers')}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsView
              invoices={snapshot.invoices}
              purchases={snapshot.purchases}
              items={snapshot.items}
              customers={snapshot.customers}
              payments={snapshot.payments}
              profile={snapshot.profile}
              onOpenStatement={(partyType, partyId) => setStatementTarget({ partyType, partyId })}
              onNotify={(msg) => showToast(msg)}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsSyncView
              profile={snapshot.profile}
              user={user}
              isAdmin={isAdmin}
              workspaces={workspaces}
              activeWorkspaceId={snapshot.activeWorkspaceId}
              pendingSyncCount={snapshot.pendingSyncCount}
              lastSyncedAt={snapshot.lastSyncedAt}
              syncing={syncing}
              onSaveProfile={async (p) => {
                await saveProfile(p);
                refreshSnapshot();
                showToast('Business GST profile saved.');
              }}
              onSignIn={handleSignIn}
              onOpenEmailLogin={(mode = 'signin') => setLoginModal({ open: true, mode })}
              onSignOut={handleSignOut}
              onSyncNow={(workspaceId) => runSync({ overrideWorkspaceId: workspaceId })}
              onSelectWorkspace={handleSelectWorkspace}
              onJoinWorkspace={handleJoinWorkspace}
              onDownloadBackup={handleDownloadSqliteBackup}
              onBackupRestored={(message, opts) => {
                refreshSnapshot({ skipAutoSync: opts?.skipAutoSync ?? true });
                showToast(message);
              }}
              onResetLocalData={async () => {
                await resetAllLocalData();
                refreshSnapshot({ skipAutoSync: true });
                showToast('All local ledger data cleared.');
              }}
              onOpenExcelImport={(target) => setExcelImportTarget(target ?? 'all')}
            />
          )}
        </main>
      </div>

      {editorModal && (
        <LineEditorModal
          mode={editorModal.mode}
          profile={snapshot.profile}
          customers={snapshot.customers}
          catalog={snapshot.items}
          nextNumber={editorModal.mode === 'invoice' ? nextInvoiceNumber : nextOrderNumber}
          initialInvoice={editorModal.invoice}
          initialOrder={editorModal.order}
          onClose={() => setEditorModal(null)}
          onSaveInvoice={async (meta, lines) => {
            await createInvoiceLocal(meta, lines);
            refreshSnapshot();
            showToast(`Saved GST Invoice ${meta.invoiceNumber}.`);
          }}
          onSaveOrder={async (meta, lines) => {
            await saveSalesOrder(meta, lines);
            refreshSnapshot();
            showToast(`Saved Sales Order ${meta.orderNumber}.`);
          }}
        />
      )}

      {previewInvoice && (
        <InvoicePreviewModal
          invoice={previewInvoice}
          profile={snapshot.profile}
          customer={snapshot.customers.find((c) => c.id === previewInvoice.customerId)}
          onClose={() => setPreviewInvoice(null)}
          onOpenEwayBill={(inv) => {
            setPreviewInvoice(null);
            setEwayBillInvoice(inv);
          }}
          onOpenBrandingSettings={() => {
            setPreviewInvoice(null);
            setActiveNav('settings');
          }}
          onOpenWhatsApp={(inv) => {
            setPreviewInvoice(null);
            setWhatsAppState({ invoice: inv });
          }}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {whatsAppState && (
        <WhatsAppShareModal
          invoice={whatsAppState.invoice}
          profile={snapshot.profile}
          customer={snapshot.customers.find((c) => c.id === whatsAppState.invoice.customerId)}
          initialTemplate={whatsAppState.template}
          onClose={() => setWhatsAppState(null)}
          onDownloadSinglePdf={async (inv) => {
            const fileName = await downloadInvoicePdf({
              invoice: inv,
              profile: snapshot.profile,
              customer: snapshot.customers.find((c) => c.id === inv.customerId),
              mode: 'single',
            });
            showToast(`Downloaded ${fileName}`);
          }}
          onDownloadQuadPdf={async (inv) => {
            const fileName = await downloadInvoicePdf({
              invoice: inv,
              profile: snapshot.profile,
              customer: snapshot.customers.find((c) => c.id === inv.customerId),
              mode: 'quad',
            });
            showToast(`Downloaded ${fileName} (4 copies)`);
          }}
        />
      )}

      {ewayBillInvoice && (
        <EwayBillModal
          invoice={ewayBillInvoice}
          profile={snapshot.profile}
          customer={snapshot.customers.find((c) => c.id === ewayBillInvoice.customerId)}
          onClose={() => setEwayBillInvoice(null)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {purchaseModal.open && (
        <PurchaseModal
          profile={snapshot.profile}
          catalog={snapshot.items}
          nextBillNumber={nextPurchaseBillNumber}
          initialPurchase={purchaseModal.purchase}
          onClose={() => setPurchaseModal({ open: false, purchase: null })}
          onSavePurchase={async (meta, lines) => {
            await createPurchaseLocal(meta, lines);
            refreshSnapshot();
            showToast(
              meta.id
                ? `Updated purchase bill ${meta.billNumber}.`
                : meta.status === 'Draft'
                  ? `Saved draft purchase bill ${meta.billNumber}.`
                  : `Saved purchase bill ${meta.billNumber} and updated inventory stock.`,
            );
          }}
        />
      )}

      {dispatchModal.open && (
        <DispatchModal
          customers={snapshot.customers}
          orders={snapshot.orders}
          dispatches={snapshot.dispatches}
          catalog={snapshot.items}
          nextDispatchNumber={nextDispatchNumber}
          initialCustomerId={dispatchModal.customerId}
          initialOrderId={dispatchModal.orderId}
          initialOrderItemId={dispatchModal.orderItemId}
          onClose={() => setDispatchModal({ open: false })}
          onSaveDispatch={async (meta, lines) => {
            await recordDispatchBatchLocal(meta, lines);
            refreshSnapshot();
            showToast(
              `Recorded dispatch ${meta.dispatchNumber} (${lines.length} ${
                lines.length === 1 ? 'item' : 'items'
              }).`,
            );
          }}
        />
      )}

      {excelImportTarget !== null && (
        <ExcelImportModal
          initialEntity={excelImportTarget}
          existing={{
            profile: snapshot.profile,
            customers: snapshot.customers,
            items: snapshot.items,
            orders: snapshot.orders,
            invoices: snapshot.invoices,
            purchases: snapshot.purchases,
          }}
          onClose={() => setExcelImportTarget(null)}
          onImported={(msg) => {
            refreshSnapshot();
            showToast(msg);
          }}
        />
      )}

      {loginModal.open && (
        <LoginModal
          initialMode={loginModal.mode}
          onClose={() => setLoginModal({ open: false, mode: 'signin' })}
          onSuccess={(msg) => showToast(msg)}
        />
      )}

      {statementTarget && (
        <AccountStatementModal
          initialPartyType={statementTarget.partyType}
          initialPartyId={statementTarget.partyId}
          profile={snapshot.profile}
          customers={snapshot.customers}
          invoices={snapshot.invoices}
          payments={snapshot.payments}
          purchases={snapshot.purchases}
          onClose={() => setStatementTarget(null)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      <OfflineIndicator />

      {toast && (
        <div
          className={`no-print fixed bottom-4 right-4 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-sm ${
            toast.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-slate-200 bg-slate-900 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
