import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isUserAdmin, verifyManagedSession } from '../db/adminUsers.ts';
import type { AppUserRole } from '../types/ledger.ts';

export interface AuthUser {
  uid: string;
  email?: string;
  name?: string;
  role?: AppUserRole;
  authSource: 'firebase' | 'managed';
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  if (token.startsWith('n3r.')) {
    try {
      const managed = await verifyManagedSession(token);
      if (!managed) {
        res.status(401).json({ error: 'Unauthorized: Session expired or revoked' });
        return;
      }
      req.user = {
        uid: managed.uid,
        email: managed.email,
        name: managed.name,
        role: managed.role,
        authSource: 'managed',
      };
      next();
      return;
    } catch (error) {
      console.error('Error verifying managed session token:', error);
      res.status(401).json({ error: 'Unauthorized: Invalid session' });
      return;
    }
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      authSource: 'firebase',
    };
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
    return;
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  try {
    const ok = await isUserAdmin(req.user.uid, req.user.email ?? '');
    if (!ok) {
      res.status(403).json({ error: 'Administrator access is required for this action.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Admin role check failed:', error);
    res.status(500).json({ error: 'Unable to verify administrator privileges.' });
  }
};
