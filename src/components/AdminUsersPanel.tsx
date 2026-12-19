import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { AdminUserRecord, AppUserRole } from '../types/ledger';

interface AdminUsersPanelProps {
  currentUid: string;
  activeWorkspaceId: string | null;
}

export const AdminUsersPanel: React.FC<AdminUsersPanelProps> = ({
  currentUid,
  activeWorkspaceId,
}) => {
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create user form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AppUserRole>('staff');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [creating, setCreating] = useState(false);

  // Inline password reset state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  // Inline delete confirm state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/users');
      const body = (await res.json().catch(() => ({}))) as {
        users?: AdminUserRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(body.error || 'Could not load users.');
      }
      setUsers(body.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    const trimmedEmail = newEmail.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address for the new user.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setCreating(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          displayName: newName.trim(),
          email: trimmedEmail,
          password: newPassword,
          role: newRole,
          workspaceId: activeWorkspaceId ?? undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        user?: AdminUserRecord;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(body.error || 'Failed to create user.');
      }
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('staff');
      setSuccess(`Created account for ${body.user?.email ?? trimmedEmail}.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { role?: AppUserRole; password?: string; isActive?: boolean },
    okMessage: string,
  ) => {
    setError(null);
    setSuccess(null);
    setSavingId(userId);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'Failed to update user.');
      }
      setResetTargetId(null);
      setResetPassword('');
      setSuccess(okMessage);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteUser = async (userId: string, email: string) => {
    setError(null);
    setSuccess(null);
    setSavingId(userId);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'Failed to delete user.');
      }
      setConfirmDeleteId(null);
      setSuccess(`Deleted user ${email}.`);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Administrator · User Management
            </h2>
            <p className="text-xs text-slate-500">
              Create, update passwords, assign roles, or delete user accounts for your team.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="p-6 space-y-5 text-xs">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11px] text-red-800">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[11px] text-emerald-800">
            {success}
          </div>
        )}

        {/* Create User Form */}
        <form
          onSubmit={handleCreateUser}
          className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3"
        >
          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
            <UserPlus className="h-3.5 w-3.5 text-blue-700" />
            Create New User &amp; Set Password
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              placeholder="Full Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            />
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Password (min 8 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              >
                {showNewPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <select
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as AppUserRole)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
            >
              <option value="staff">Staff</option>
              <option value="admin">Administrator</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {creating ? 'Creating User...' : 'Create User'}
            </button>
          </div>
        </form>

        {/* User List Table */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5">User</th>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Auth Type</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No users found yet. Create a user above to get started.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUid;
                  const isManaged = u.source === 'managed';
                  const isResetting = resetTargetId === u.id;
                  const isDeleting = confirmDeleteId === u.id;
                  const busy = savingId === u.id;

                  return (
                    <React.Fragment key={u.id}>
                      <tr className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {u.displayName}
                            {isSelf && (
                              <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                (you)
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          {isManaged && !isSelf ? (
                            <select
                              value={u.role}
                              disabled={busy}
                              onChange={(e) =>
                                void handleUpdateUser(
                                  u.id,
                                  { role: e.target.value as AppUserRole },
                                  `Updated role for ${u.email}.`,
                                )
                              }
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                            >
                              <option value="staff">Staff</option>
                              <option value="admin">Admin</option>
                              <option value="viewer">Viewer</option>
                            </select>
                          ) : (
                            <span className="font-medium capitalize text-slate-700">{u.role}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {isManaged ? 'Admin-managed' : 'Google / Firebase'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-medium ${
                              u.isActive ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {u.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isManaged ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setResetTargetId(isResetting ? null : u.id);
                                  setResetPassword('');
                                  setConfirmDeleteId(null);
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                <KeyRound className="h-3 w-3 text-blue-700" />
                                Set Password
                              </button>
                              {!isSelf && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleUpdateUser(
                                        u.id,
                                        { isActive: !u.isActive },
                                        u.isActive
                                          ? `Disabled ${u.email}.`
                                          : `Re-enabled ${u.email}.`,
                                      )
                                    }
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    {u.isActive ? 'Disable' : 'Enable'}
                                  </button>
                                  {!isDeleting ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setConfirmDeleteId(u.id);
                                        setResetTargetId(null);
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Delete
                                    </button>
                                  ) : (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleDeleteUser(u.id, u.email)}
                                        className="rounded bg-red-700 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-800 disabled:opacity-50"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Managed via Google
                            </span>
                          )}
                        </td>
                      </tr>

                      {isResetting && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-medium text-slate-700">
                                New password for <span className="font-mono">{u.email}</span>:
                              </span>
                              <input
                                type="password"
                                minLength={8}
                                autoComplete="new-password"
                                placeholder="Min 8 characters"
                                value={resetPassword}
                                onChange={(e) => setResetPassword(e.target.value)}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busy || resetPassword.length < 8}
                                onClick={() =>
                                  void handleUpdateUser(
                                    u.id,
                                    { password: resetPassword },
                                    `Password updated for ${u.email}.`,
                                  )
                                }
                                className="rounded bg-blue-700 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                              >
                                {busy ? 'Saving...' : 'Save Password'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTargetId(null);
                                  setResetPassword('');
                                }}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
