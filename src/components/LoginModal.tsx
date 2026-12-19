import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Mail, X } from 'lucide-react';
import {
  DEFAULT_LOGIN_EMAIL,
  formatFirebaseAuthError,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase';

type AuthMode = 'signin' | 'setup';

interface LoginModalProps {
  initialEmail?: string;
  initialMode?: AuthMode;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  initialEmail = DEFAULT_LOGIN_EMAIL,
  initialMode = 'signin',
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [emailAlreadyExists, setEmailAlreadyExists] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setPassword('');
    setConfirmPassword('');
    setError(null);
    setInfo(null);
    setEmailAlreadyExists(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setEmailAlreadyExists(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'setup') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'setup') {
        await signUpWithEmail(trimmedEmail, password);
        setPassword('');
        setConfirmPassword('');
        onSuccess(`Password set and signed in as ${trimmedEmail}. Syncing ledger...`);
        onClose();
      } else {
        await signInWithEmail(trimmedEmail, password);
        setPassword('');
        onSuccess(`Signed in as ${trimmedEmail}. Syncing ledger...`);
        onClose();
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'auth/email-already-in-use') {
        setEmailAlreadyExists(true);
      }
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordReset = async () => {
    setError(null);
    setInfo(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter your email address first to receive a password setup/reset link.');
      return;
    }
    setSendingReset(true);
    try {
      await sendPasswordReset(trimmedEmail);
      setInfo(
        `Password setup/reset link sent to ${trimmedEmail}. Check your inbox (and spam folder) to set your password, then sign in here.`,
      );
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSendingReset(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onSuccess('Signed in with Google. Syncing your ledger...');
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 id="login-modal-title" className="text-sm font-semibold text-slate-900">
                Sign in to VyaparLedger
              </h2>
              <p className="text-[11px] text-slate-500">
                Cloud sync login with email &amp; password or Google
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close login panel"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`rounded-md py-1.5 transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('setup')}
              className={`rounded-md py-1.5 transition-colors ${
                mode === 'setup'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Set / Create Password
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-4 text-xs">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[11px] text-red-800 space-y-2">
              <p>{error}</p>
              {emailAlreadyExists && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={sendingReset}
                    onClick={() => void handlePasswordReset()}
                    className="rounded border border-red-300 bg-white px-2.5 py-1 font-medium text-red-800 hover:bg-red-100 disabled:opacity-50"
                  >
                    {sendingReset ? 'Sending...' : 'Send Password Setup Email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Switch to Sign In
                  </button>
                </div>
              )}
            </div>
          )}

          {info && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[11px] text-emerald-800">
              {info}
            </div>
          )}

          <div>
            <label htmlFor="login-email" className="block font-medium text-slate-700">
              Email Address
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={DEFAULT_LOGIN_EMAIL}
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>
            {email.trim().toLowerCase() !== DEFAULT_LOGIN_EMAIL && (
              <button
                type="button"
                onClick={() => setEmail(DEFAULT_LOGIN_EMAIL)}
                className="mt-1 text-[11px] font-medium text-blue-700 hover:underline"
              >
                Use {DEFAULT_LOGIN_EMAIL}
              </button>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block font-medium text-slate-700">
                {mode === 'setup' ? 'New Password (min 8 chars)' : 'Password'}
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  disabled={sendingReset}
                  onClick={() => void handlePasswordReset()}
                  className="text-[11px] font-medium text-blue-700 hover:underline disabled:opacity-50"
                >
                  {sendingReset ? 'Sending...' : 'Forgot / Set password via email'}
                </button>
              )}
            </div>
            <div className="relative mt-1">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'setup' ? 'Choose a strong password' : 'Enter your password'}
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-9 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {mode === 'setup' && (
            <div>
              <label htmlFor="login-confirm-password" className="block font-medium text-slate-700">
                Confirm New Password
              </label>
              <input
                id="login-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your password"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Creates your password-protected Firebase login for{' '}
                <span className="font-mono text-slate-700">{email.trim() || DEFAULT_LOGIN_EMAIL}</span>.
                If this email already uses Google sign-in, click &ldquo;Sign In&rdquo; with Google first and set a password in Sync &amp; Settings.
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting
              ? mode === 'setup'
                ? 'Setting password...'
                : 'Signing in...'
              : mode === 'setup'
                ? 'Set Password & Sign In'
                : 'Sign In with Email'}
          </button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2.5 text-[11px] text-slate-400">or</span>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleGoogleSignIn()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Continue with Google
          </button>
        </form>
      </div>
    </div>
  );
};
