import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request, Response } from 'express';
import { getVipGrantByEmail, recordKnownUser } from './vipStore.ts';

export const DAILY_TRIAL_LIMIT = 5;
export const MAX_MEDIA_RAW_BYTES = 12 * 1024 * 1024; // 12 MB raw audio/video cap for trial users
export const MAX_MEDIA_BASE64_CHARS = Math.ceil(MAX_MEDIA_RAW_BYTES * 1.4);
export const MAX_ADMIN_MEDIA_RAW_BYTES = 30 * 1024 * 1024; // 30 MB cap for verified Admin
export const MAX_ADMIN_MEDIA_BASE64_CHARS = Math.ceil(MAX_ADMIN_MEDIA_RAW_BYTES * 1.4);
export const MAX_USER_PROMPT_CHARS = 4000;

const parsedGlobalCap = Number.parseInt(process.env.MAX_DAILY_GLOBAL_USES || '150', 10);
export const GLOBAL_DAILY_COST_CAP =
  Number.isFinite(parsedGlobalCap) && parsedGlobalCap > 0 ? parsedGlobalCap : 150;

const COOKIE_NAME = 'gregorio_dev_id';
const SIGNING_KEY = process.env.QUOTA_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');
const LEDGER_DIR = os.tmpdir();
const LEDGER_PATH = path.resolve(LEDGER_DIR, 'gregorio_daily_quota_v1.json');

interface DailyQuotaLedger {
  date: string;
  globalTotal: number;
  byMac: Record<string, number>;
  byToken: Record<string, number>;
  byUid: Record<string, number>;
  byIp: Record<string, number>;
  byNetwork: Record<string, number>;
  devicesByNetwork: Record<string, string[]>;
}

export interface ClientQuotaIdentity {
  macKey: string;
  macDisplay: string;
  tokenKey: string;
  ipKey: string;
  networkKey: string;
  deviceCompositeKey: string;
  isRealMacHeader: boolean;
}

export interface QuotaSnapshot {
  date: string;
  limit: number;
  used: number;
  remaining: number;
  blocked: boolean;
  blockReason: 'none' | 'device_limit' | 'same_network_limit' | 'global_cost_cap';
  message: string;
  resetsAt: string;
  sameNetworkOtherDevice: boolean;
  devicesOnNetwork: number;
  deviceIdShort: string;
  usedByDevice: number;
  usedByNetwork: number;
  isAdmin?: boolean;
  isVip?: boolean;
  unlimited?: boolean;
  adminEmail?: string;
  bonusUsesToday?: number;
  baseDailyLimit?: number;
}

function getTodayDateBR(): string {
  // Always evaluate daily reset in America/Sao_Paulo timezone (YYYY-MM-DD)
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function createEmptyLedger(date: string): DailyQuotaLedger {
  return {
    date,
    globalTotal: 0,
    byMac: {},
    byToken: {},
    byUid: {},
    byIp: {},
    byNetwork: {},
    devicesByNetwork: {},
  };
}

let cachedLedger: DailyQuotaLedger | null = null;

function loadLedger(): DailyQuotaLedger {
  const today = getTodayDateBR();
  if (cachedLedger && cachedLedger.date === today) {
    return cachedLedger;
  }

  try {
    if (fs.existsSync(LEDGER_PATH)) {
      const raw = fs.readFileSync(LEDGER_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DailyQuotaLedger>;
      if (parsed && parsed.date === today) {
        cachedLedger = {
          date: today,
          globalTotal: typeof parsed.globalTotal === 'number' ? parsed.globalTotal : 0,
          byMac: parsed.byMac && typeof parsed.byMac === 'object' ? parsed.byMac : {},
          byToken: parsed.byToken && typeof parsed.byToken === 'object' ? parsed.byToken : {},
          byUid: parsed.byUid && typeof parsed.byUid === 'object' ? parsed.byUid : {},
          byIp: parsed.byIp && typeof parsed.byIp === 'object' ? parsed.byIp : {},
          byNetwork: parsed.byNetwork && typeof parsed.byNetwork === 'object' ? parsed.byNetwork : {},
          devicesByNetwork:
            parsed.devicesByNetwork && typeof parsed.devicesByNetwork === 'object'
              ? parsed.devicesByNetwork
              : {},
        };
        return cachedLedger;
      }
    }
  } catch {
    // Recreate fresh ledger on parse/read issue
  }

  cachedLedger = createEmptyLedger(today);
  saveLedger(cachedLedger);
  return cachedLedger;
}

function saveLedger(ledger: DailyQuotaLedger): void {
  try {
    const tmpPath = `${LEDGER_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(ledger), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, LEDGER_PATH);
  } catch {
    // Non-fatal if temp directory is read-only; in-memory ledger remains active
  }
}

function hmacKey(namespace: string, raw: string): string {
  return crypto
    .createHmac('sha256', SIGNING_KEY)
    .update(`${namespace}:${raw}`)
    .digest('hex')
    .slice(0, 32);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key && val) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function signCookieValue(id: string): string {
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(id).digest('hex').slice(0, 20);
  return `${id}.${sig}`;
}

function verifySignedCookie(cookieVal: string | undefined): string | null {
  if (!cookieVal) return null;
  const parts = cookieVal.split('.');
  if (parts.length !== 2) return null;
  const [id, sig] = parts;
  if (!id || !sig || !/^[A-Z0-9-]{8,48}$/i.test(id)) return null;
  const expected = crypto.createHmac('sha256', SIGNING_KEY).update(id).digest('hex').slice(0, 20);
  try {
    if (crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      return id;
    }
  } catch {
    return null;
  }
  return null;
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  let ip = '';
  if (typeof xff === 'string' && xff.trim()) {
    ip = xff.split(',')[0].trim();
  } else if (Array.isArray(xff) && xff.length > 0) {
    ip = xff[0].split(',')[0].trim();
  } else {
    ip = req.ip || req.socket.remoteAddress || 'unknown';
  }

  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip || 'unknown';
}

function deriveNetworkSubnet(ip: string): string {
  // IPv4 /24 subnet (groups devices behind the same local network/ISP gateway block)
  const ipv4Match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return `net4:${ipv4Match[1]}.${ipv4Match[2]}.${ipv4Match[3]}.0/24`;
  }
  // IPv6 /48 prefix
  if (ip.includes(':')) {
    const segments = ip.split(':').filter(Boolean);
    if (segments.length >= 3) {
      return `net6:${segments.slice(0, 3).join(':')}::/48`;
    }
    return `net6:${ip}`;
  }
  return `net:${ip}`;
}

export function resolveClientIdentity(req: Request, res: Response): ClientQuotaIdentity {
  const ip = extractClientIp(req);
  const networkPrefix = deriveNetworkSubnet(ip);

  // 1. Check for real MAC header (if forwarded by an intranet/corporate gateway) or client hardware virtual MAC signature
  const rawMacHeader = String(req.headers['x-client-mac'] || '').trim();
  const isRealMacHeader = /^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/.test(rawMacHeader);

  const rawDeviceSig = String(req.headers['x-device-signature'] || '').trim();
  const validDeviceSig = /^[0-9A-F:]{17}(?:-[0-9A-F]{4,16})?$/i.test(rawDeviceSig)
    ? rawDeviceSig.toUpperCase()
    : '';

  const uaFallback = `${req.headers['user-agent'] || ''}|${req.headers['accept-language'] || ''}`;
  const macSource = isRealMacHeader
    ? rawMacHeader.toUpperCase().replace(/-/g, ':')
    : validDeviceSig || `UA-${hmacKey('ua', uaFallback).slice(0, 12).toUpperCase()}`;

  const macDisplay = macSource.slice(0, 17);

  // 2. Persistent server-signed HttpOnly cookie + client device token
  const cookies = parseCookies(req.headers.cookie);
  let serverCookieId = verifySignedCookie(cookies[COOKIE_NAME]);

  const rawClientToken = String(req.headers['x-device-token'] || '').trim();
  const validClientToken = /^[A-Z0-9-]{12,48}$/i.test(rawClientToken) ? rawClientToken.toUpperCase() : '';

  if (!serverCookieId) {
    serverCookieId = validClientToken || `DEV-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    const isSecure =
      req.secure ||
      String(req.headers['x-forwarded-proto'] || '').includes('https') ||
      process.env.NODE_ENV === 'production';

    const signed = signCookieValue(serverCookieId);
    const cookieParts = [
      `${COOKIE_NAME}=${encodeURIComponent(signed)}`,
      'Path=/',
      'HttpOnly',
      'Max-Age=2592000',
    ];
    if (isSecure) {
      cookieParts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      cookieParts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));
  }

  const tokenSource = serverCookieId || validClientToken || macSource;
  const macKey = hmacKey('mac', macSource);
  const tokenKey = hmacKey('tok', tokenSource);
  const ipKey = hmacKey('ip', ip);
  const networkKey = hmacKey('net', networkPrefix);
  const deviceCompositeKey = hmacKey('dev', `${macSource}|${tokenSource}`);

  return {
    macKey,
    macDisplay,
    tokenKey,
    ipKey,
    networkKey,
    deviceCompositeKey,
    isRealMacHeader,
  };
}

function registerDeviceOnNetwork(ledger: DailyQuotaLedger, identity: ClientQuotaIdentity): number {
  const existing = ledger.devicesByNetwork[identity.networkKey] || [];
  if (!existing.includes(identity.deviceCompositeKey)) {
    existing.push(identity.deviceCompositeKey);
    ledger.devicesByNetwork[identity.networkKey] = existing;
    saveLedger(ledger);
  }
  return existing.length;
}

export function getUsedTodayForUid(uid: string): number {
  const ledger = loadLedger();
  const uidKey = hmacKey('uid', uid);
  return ledger.byUid[uidKey] || 0;
}

export function evaluateQuota(
  identity: ClientQuotaIdentity,
  userContext?: { isAdmin: boolean; email: string | null; uid?: string | null }
): QuotaSnapshot {
  const ledger = loadLedger();

  // Verified Admin bypasses all daily limits and does not pollute shared-network trial counters
  if (userContext?.isAdmin) {
    return {
      date: ledger.date,
      limit: DAILY_TRIAL_LIMIT,
      used: 0,
      remaining: 999999,
      blocked: false,
      blockReason: 'none',
      message: `Acesso Livre Administrador (${userContext.email || 'ADM'}) — Sem limite de uso.`,
      resetsAt: 'Sem limite (ADM)',
      sameNetworkOtherDevice: false,
      devicesOnNetwork: 1,
      deviceIdShort: identity.macDisplay,
      usedByDevice: 0,
      usedByNetwork: 0,
      isAdmin: true,
      unlimited: true,
      adminEmail: userContext.email || undefined,
    };
  }

  // Track authenticated non-admin user so Admin can easily find and promote/boost them
  if (userContext?.email && userContext?.uid) {
    recordKnownUser(userContext.email, userContext.uid);
  }

  const vipGrant = getVipGrantByEmail(userContext?.email);
  const uidKey = userContext?.uid ? hmacKey('uid', userContext.uid) : '';
  const uidCount = uidKey ? ledger.byUid[uidKey] || 0 : 0;

  // VIP user granted by Admin: unlimited daily access
  if (vipGrant?.isVip) {
    return {
      date: ledger.date,
      limit: DAILY_TRIAL_LIMIT,
      used: uidCount,
      remaining: 999999,
      blocked: false,
      blockReason: 'none',
      message: `Conta VIP (${vipGrant.email}) — Uso ilimitado liberado pelo Administrador.`,
      resetsAt: 'Sem limite (VIP)',
      sameNetworkOtherDevice: false,
      devicesOnNetwork: 1,
      deviceIdShort: identity.macDisplay,
      usedByDevice: uidCount,
      usedByNetwork: 0,
      isVip: true,
      unlimited: true,
    };
  }

  const baseDailyLimit = vipGrant ? Math.max(DAILY_TRIAL_LIMIT, vipGrant.dailyLimit) : DAILY_TRIAL_LIMIT;
  const bonusUsesToday = vipGrant ? vipGrant.bonusUsesToday : 0;
  const effectiveLimit = baseDailyLimit + bonusUsesToday;
  const hasCustomQuota = effectiveLimit > DAILY_TRIAL_LIMIT;

  const devicesOnNetwork = registerDeviceOnNetwork(ledger, identity);
  const sameNetworkOtherDevice = devicesOnNetwork > 1;

  const macCount = ledger.byMac[identity.macKey] || 0;
  const tokenCount = ledger.byToken[identity.tokenKey] || 0;
  const ipCount = ledger.byIp[identity.ipKey] || 0;
  const networkCount = ledger.byNetwork[identity.networkKey] || 0;

  const usedByDevice = Math.max(macCount, tokenCount, uidCount);
  const usedByNetwork = Math.max(ipCount, networkCount);
  // If Admin explicitly granted extra daily uses to this account, honor the account's own usage count even on shared Wi-Fi
  const effectiveUsed = hasCustomQuota ? uidCount : Math.max(usedByDevice, usedByNetwork);
  const remaining = Math.max(0, effectiveLimit - effectiveUsed);

  let blocked = false;
  let blockReason: QuotaSnapshot['blockReason'] = 'none';
  let message = '';

  if (ledger.globalTotal >= GLOBAL_DAILY_COST_CAP) {
    blocked = true;
    blockReason = 'global_cost_cap';
    message =
      'Limite diário global da degustação gratuita atingido para proteção de custos. Por favor, volte amanhã após as 00h00 (horário de Brasília).';
  } else if (effectiveUsed >= effectiveLimit) {
    blocked = true;
    if (!hasCustomQuota && usedByNetwork >= effectiveLimit && usedByDevice < effectiveLimit) {
      blockReason = 'same_network_limit';
      message =
        'Detectamos outro dispositivo utilizando a mesma rede hoje e o limite diário de 05 usos da degustação (por MAC, IP e rede) já foi atingido. Por favor, volte amanhã após as 00h00.';
    } else if (!hasCustomQuota && sameNetworkOtherDevice) {
      blockReason = 'same_network_limit';
      message =
        'Limite diário de 05 usos atingido nesta rede/dispositivo (múltiplos dispositivos detectados na mesma rede). Por favor, volte amanhã após as 00h00 para continuar.';
    } else {
      blockReason = 'device_limit';
      message = `Você atingiu o seu limite diário (${effectiveLimit} de ${effectiveLimit} usos). Por favor, volte amanhã após as 00h00 para novas transcrições.`;
    }
  } else if (hasCustomQuota) {
    message = `Cota ampliada pelo Administrador: ${effectiveUsed} de ${effectiveLimit} usos diários realizados${bonusUsesToday > 0 ? ` (inclui +${bonusUsesToday} extras hoje)` : ''}.`;
  } else if (sameNetworkOtherDevice) {
    message = `Rede compartilhada detectada (${devicesOnNetwork} dispositivos na mesma rede). Restam ${remaining} de ${effectiveLimit} usos hoje.`;
  } else {
    message = `Degustação ativa: ${effectiveUsed} de ${effectiveLimit} usos diários realizados.`;
  }

  return {
    date: ledger.date,
    limit: effectiveLimit,
    used: Math.min(effectiveUsed, effectiveLimit),
    remaining,
    blocked,
    blockReason,
    message,
    resetsAt: 'Amanhã às 00h00 (Brasília)',
    sameNetworkOtherDevice: hasCustomQuota ? false : sameNetworkOtherDevice,
    devicesOnNetwork,
    deviceIdShort: identity.macDisplay,
    usedByDevice,
    usedByNetwork,
    bonusUsesToday,
    baseDailyLimit,
  };
}

export function consumeQuotaUse(
  identity: ClientQuotaIdentity,
  userContext?: { isAdmin: boolean; email: string | null; uid?: string | null }
): QuotaSnapshot {
  const ledger = loadLedger();
  const vipGrant = getVipGrantByEmail(userContext?.email);

  ledger.globalTotal += 1;
  if (userContext?.uid) {
    const uidKey = hmacKey('uid', userContext.uid);
    ledger.byUid[uidKey] = (ledger.byUid[uidKey] || 0) + 1;
  }

  // VIP users don't consume shared-network trial slots for other users on the same Wi-Fi
  if (!vipGrant?.isVip) {
    registerDeviceOnNetwork(ledger, identity);
    ledger.byMac[identity.macKey] = (ledger.byMac[identity.macKey] || 0) + 1;
    ledger.byToken[identity.tokenKey] = (ledger.byToken[identity.tokenKey] || 0) + 1;
    ledger.byIp[identity.ipKey] = (ledger.byIp[identity.ipKey] || 0) + 1;
    ledger.byNetwork[identity.networkKey] = (ledger.byNetwork[identity.networkKey] || 0) + 1;
  }

  saveLedger(ledger);
  return evaluateQuota(identity, userContext);
}
