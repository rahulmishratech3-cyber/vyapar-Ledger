import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const DEFAULT_FIREBASE_PROJECT_ID = 'project-2eb078a8-db96-41a5-889';

function resolveProjectId(): string {
  const envProjectId =
    process.env['FIREBASE_PROJECT_ID']?.trim() ||
    process.env['VITE_FIREBASE_PROJECT_ID']?.trim();
  if (envProjectId) {
    return envProjectId;
  }

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
        projectId?: unknown;
      };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch (error) {
    console.warn('Could not read firebase-applet-config.json, using default projectId:', error);
  }

  return DEFAULT_FIREBASE_PROJECT_ID;
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolveProjectId(),
    });

export const adminAuth = getAuth(adminApp);

