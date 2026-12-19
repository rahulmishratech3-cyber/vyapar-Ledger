import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  linkWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { SessionUser } from '../types/ledger';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

// In-memory session token for administrator-created accounts (never persisted to localStorage/sessionStorage)
let managedToken: string | null = null;
let managedUser: SessionUser | null = null;
const managedListeners = new Set<(user: SessionUser | null) => void>();

function notifyManagedListeners() {
  for (const listener of managedListeners) {
    listener(managedUser);
  }
}

export function setManagedSession(token: string, user: SessionUser): void {
  managedToken = token;
  managedUser = user;
  notifyManagedListeners();
}

export function getManagedSessionUser(): SessionUser | null {
  return managedUser;
}

export function clearManagedSession(): void {
  if (managedToken !== null || managedUser !== null) {
    managedToken = null;
    managedUser = null;
    notifyManagedListeners();
  }
}

export function subscribeManagedSession(listener: (user: SessionUser | null) => void): () => void {
  managedListeners.add(listener);
  return () => {
    managedListeners.delete(listener);
  };
}

export function toSessionUser(fbUser: User): SessionUser {
  return {
    uid: fbUser.uid,
    email: fbUser.email ?? '',
    displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
    authSource: 'firebase',
  };
}

export const signInWithGoogle = async () => {
  clearManagedSession();
  return signInWithPopup(auth, googleAuthProvider);
};

export const signInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email.trim(), password);

export const sendPasswordReset = (email: string) =>
  sendPasswordResetEmail(auth, email.trim());

export const logOut = async () => {
  clearManagedSession();
  if (auth.currentUser) {
    await signOut(auth);
  }
};

export function hasPasswordProvider(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export async function setOrUpdateAccountPassword(
  user: User,
  newPassword: string,
): Promise<'linked' | 'updated'> {
  if (!user.email) {
    throw new Error('Your account does not have an email address attached.');
  }
  if (hasPasswordProvider(user)) {
    await updatePassword(user, newPassword);
    return 'updated';
  }
  const credential = EmailAuthProvider.credential(user.email, newPassword);
  await linkWithCredential(user, credential);
  return 'linked';
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/missing-password':
      return 'Please enter your password.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Contact your administrator if you need account access or a password reset.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 8 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Authentication yet.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign in again before changing your password.';
    case 'auth/provider-already-linked':
      return 'A password is already linked to this account. Use Change Password instead.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing sign-in.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (managedToken) {
    headers.set('Authorization', `Bearer ${managedToken}`);
  } else {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Sign in before syncing with Cloud SQL.');
    }
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
