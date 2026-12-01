import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { isAdminEmail, verifyAdminSessionToken } from './adminPasswordAuth.ts';

let adminProjectId: string | null = null;

function getFirebaseProjectId(): string | null {
  if (adminProjectId) return adminProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      adminProjectId = raw.projectId;
      return adminProjectId;
    }
  } catch {
    return null;
  }
  return null;
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  // Verifying ID tokens with verifyIdToken(token) only requires projectId and works on every project without IAM.
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export interface VerifiedUserContext {
  authenticated: boolean;
  isAdmin: boolean;
  email: string | null;
  emailVerified: boolean;
  uid: string | null;
}

/**
 * Cryptographically verifies either:
 * 1) A server-signed Admin Bearer session token (`adm.<payload>.<sig>`), OR
 * 2) A Firebase ID token (`Authorization: Bearer <idToken>`).
 * Grants Admin unlimited access ONLY when cryptographically verified for the allowlisted admin account.
 */
export async function verifyUserFromRequest(req: Request): Promise<VerifiedUserContext> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { authenticated: false, isAdmin: false, email: null, emailVerified: false, uid: null };
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    return { authenticated: false, isAdmin: false, email: null, emailVerified: false, uid: null };
  }

  // 1. Server-issued Admin password session token (held in client JS memory only)
  if (token.startsWith('adm.')) {
    const verifiedAdmin = verifyAdminSessionToken(token);
    if (verifiedAdmin.valid) {
      return {
        authenticated: true,
        isAdmin: true,
        email: verifiedAdmin.email,
        emailVerified: true,
        uid: `admin:${verifiedAdmin.email}`,
      };
    }
    return { authenticated: false, isAdmin: false, email: null, emailVerified: false, uid: null };
  }

  // 2. Firebase Auth ID token (Google / Gmail or Firebase Email/Password)
  try {
    const adminAuth = getFirebaseAdminAuth();
    if (!adminAuth) {
      return { authenticated: false, isAdmin: false, email: null, emailVerified: false, uid: null };
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : null;
    const emailVerified = decoded.email_verified === true;
    const isAdmin = Boolean(email && emailVerified && isAdminEmail(email));

    return {
      authenticated: true,
      isAdmin,
      email,
      emailVerified,
      uid: decoded.uid || null,
    };
  } catch {
    // Fail closed on expired, malformed, or forged tokens
    return { authenticated: false, isAdmin: false, email: null, emailVerified: false, uid: null };
  }
}
