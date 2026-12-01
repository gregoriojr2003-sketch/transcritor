import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const DEFAULT_ADMIN_EMAIL = 'gregoriojr2003@gmail.com';
const CRED_STORE_PATH = path.resolve(os.tmpdir(), 'gregorio_admin_cred_v1.json');
const SESSION_SIGNING_KEY =
  process.env.QUOTA_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Simple in-memory per-IP rate limiter for admin login attempts
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

interface StoredAdminCredential {
  email: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

export function getAdminEmails(): Set<string> {
  const configured = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set<string>([DEFAULT_ADMIN_EMAIL, ...configured]);
}

export function isAdminEmail(email: string): boolean {
  return getAdminEmails().has(email.trim().toLowerCase());
}

function getEnvAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || '').trim();
}

function loadClaimedCredential(): StoredAdminCredential | null {
  try {
    if (!fs.existsSync(CRED_STORE_PATH)) return null;
    const raw = JSON.parse(fs.readFileSync(CRED_STORE_PATH, 'utf8')) as Partial<StoredAdminCredential>;
    if (
      raw &&
      typeof raw.email === 'string' &&
      typeof raw.salt === 'string' &&
      typeof raw.hash === 'string' &&
      raw.salt.length >= 16 &&
      raw.hash.length >= 64
    ) {
      return {
        email: raw.email.toLowerCase(),
        salt: raw.salt,
        hash: raw.hash,
        claimedAt: raw.claimedAt || new Date().toISOString(),
      };
    }
  } catch {
    return null;
  }
  return null;
}

function saveClaimedCredentialAtomically(cred: StoredAdminCredential): boolean {
  try {
    // Exclusive create ('wx') guarantees atomic one-time claim race protection
    fs.writeFileSync(CRED_STORE_PATH, JSON.stringify(cred), {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
    });
    return true;
  } catch {
    return false;
  }
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getAdminAuthStatus(): {
  adminEmail: string;
  adminPasswordConfigured: boolean;
  usingEnvSecret: boolean;
} {
  const envConfigured = getEnvAdminPassword().length > 0;
  const claimed = !envConfigured && loadClaimedCredential() !== null;
  return {
    adminEmail: DEFAULT_ADMIN_EMAIL,
    adminPasswordConfigured: envConfigured || claimed,
    usingEnvSecret: envConfigured,
  };
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return { allowed: true };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return { allowed: true };
}

export function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttemptsByIp.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

export function claimInitialAdminPassword(
  email: string,
  password: string
): { ok: true; token: string; email: string } | { ok: false; status: number; error: string } {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isAdminEmail(normalizedEmail)) {
    return { ok: false, status: 403, error: 'Este e-mail não corresponde à conta de administrador.' };
  }
  if (getEnvAdminPassword().length > 0 || loadClaimedCredential() !== null) {
    return {
      ok: false,
      status: 409,
      error: 'A senha de administrador já foi configurada. Faça login normalmente.',
    };
  }
  if (password.length < 8 || password.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'A senha de administrador deve ter entre 8 e 128 caracteres.',
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPasswordScrypt(password, salt);
  const saved = saveClaimedCredentialAtomically({
    email: normalizedEmail,
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  });
  if (!saved) {
    return {
      ok: false,
      status: 409,
      error: 'A senha de administrador já foi configurada. Faça login normalmente.',
    };
  }

  return {
    ok: true,
    token: issueAdminSessionToken(normalizedEmail),
    email: normalizedEmail,
  };
}

export function verifyAdminPasswordLogin(
  email: string,
  password: string
): { ok: true; token: string; email: string } | { ok: false; status: number; error: string } {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isAdminEmail(normalizedEmail)) {
    return { ok: false, status: 401, error: 'E-mail ou senha inválidos.' };
  }

  // Configured process.env.ADMIN_PASSWORD always takes precedence over any claimed fallback hash
  const envPass = getEnvAdminPassword();
  if (envPass.length > 0) {
    if (safeEqualStrings(password, envPass)) {
      return {
        ok: true,
        token: issueAdminSessionToken(normalizedEmail),
        email: normalizedEmail,
      };
    }
    return { ok: false, status: 401, error: 'E-mail ou senha inválidos.' };
  }

  const stored = loadClaimedCredential();
  if (!stored) {
    return {
      ok: false,
      status: 409,
      error: 'Senha de administrador ainda não cadastrada. Defina sua senha inicial abaixo ou entre com sua conta Gmail.',
    };
  }

  const candidateHash = hashPasswordScrypt(password, stored.salt);
  const hashValid = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(stored.hash, 'hex')
  );

  if (!hashValid) {
    return { ok: false, status: 401, error: 'E-mail ou senha inválidos.' };
  }

  return {
    ok: true,
    token: issueAdminSessionToken(normalizedEmail),
    email: normalizedEmail,
  };
}

export function issueAdminSessionToken(email: string): string {
  const payloadObj = {
    email: email.trim().toLowerCase(),
    role: 'admin',
    exp: Date.now() + SESSION_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`adm.${payloadB64}`)
    .digest('base64url');
  return `adm.${payloadB64}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string
): { valid: true; email: string } | { valid: false } {
  if (!token.startsWith('adm.')) return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false };
  const [, payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(`adm.${payloadB64}`)
    .digest('base64url');

  try {
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: false };
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      email?: string;
      role?: string;
      exp?: number;
    };
    if (
      parsed.role !== 'admin' ||
      typeof parsed.email !== 'string' ||
      !isAdminEmail(parsed.email) ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return { valid: false };
    }
    return { valid: true, email: parsed.email };
  } catch {
    return { valid: false };
  }
}
