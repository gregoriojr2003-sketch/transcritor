import fs from 'fs';
import os from 'os';
import path from 'path';

const VIP_STORE_PATH = path.resolve(os.tmpdir(), 'gregorio_vip_grants_v1.json');

export interface UserVipGrant {
  email: string;
  isVip: boolean;
  dailyLimit: number; // Base daily limit (>= 5) when not VIP
  bonusUsesToday: number;
  bonusDate: string; // YYYY-MM-DD in America/Sao_Paulo
  note?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface KnownUserRecord {
  email: string;
  uid: string;
  lastSeenAt: string;
}

interface VipStoreFile {
  grants: Record<string, UserVipGrant>;
  knownUsers: Record<string, KnownUserRecord>;
}

export function getTodayDateBR(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

let cachedStore: VipStoreFile | null = null;

function loadStore(): VipStoreFile {
  if (cachedStore) return cachedStore;
  try {
    if (fs.existsSync(VIP_STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(VIP_STORE_PATH, 'utf8')) as Partial<VipStoreFile>;
      cachedStore = {
        grants: raw.grants && typeof raw.grants === 'object' ? raw.grants : {},
        knownUsers: raw.knownUsers && typeof raw.knownUsers === 'object' ? raw.knownUsers : {},
      };
      return cachedStore;
    }
  } catch {
    // Recreate clean store on parse failure
  }
  cachedStore = { grants: {}, knownUsers: {} };
  return cachedStore;
}

function saveStore(store: VipStoreFile): void {
  try {
    const tmpPath = `${VIP_STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, VIP_STORE_PATH);
  } catch {
    // Non-fatal; in-memory store stays active
  }
}

export function normalizeEmail(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return trimmed;
}

export function getVipGrantByEmail(email: string | null | undefined): UserVipGrant | null {
  if (!email) return null;
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const store = loadStore();
  const grant = store.grants[normalized];
  if (!grant) return null;

  const today = getTodayDateBR();
  return {
    ...grant,
    bonusUsesToday: grant.bonusDate === today ? grant.bonusUsesToday : 0,
    bonusDate: today,
  };
}

export function recordKnownUser(email: string | null | undefined, uid: string | null | undefined): void {
  if (!email || !uid) return;
  const normalized = normalizeEmail(email);
  if (!normalized) return;
  const store = loadStore();
  const existing = store.knownUsers[normalized];
  const nowIso = new Date().toISOString();
  if (!existing || existing.uid !== uid || Date.now() - Date.parse(existing.lastSeenAt) > 60_000) {
    store.knownUsers[normalized] = {
      email: normalized,
      uid,
      lastSeenAt: nowIso,
    };
    saveStore(store);
  }
}

export function upsertVipGrant(
  input: {
    email: string;
    isVip: boolean;
    dailyLimit?: number;
    bonusUsesToday?: number;
    note?: string;
  },
  updatedBy: string
): { ok: true; grant: UserVipGrant } | { ok: false; error: string } {
  const normalized = normalizeEmail(input.email);
  if (!normalized) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }

  const parsedLimit = Number.isFinite(input.dailyLimit)
    ? Math.floor(Number(input.dailyLimit))
    : 5;
  const dailyLimit = Math.max(5, Math.min(500, parsedLimit));

  const parsedBonus = Number.isFinite(input.bonusUsesToday)
    ? Math.floor(Number(input.bonusUsesToday))
    : 0;
  const bonusUsesToday = Math.max(0, Math.min(500, parsedBonus));

  const safeNote =
    typeof input.note === 'string' ? input.note.trim().slice(0, 80) : undefined;

  const today = getTodayDateBR();
  const store = loadStore();
  const grant: UserVipGrant = {
    email: normalized,
    isVip: Boolean(input.isVip),
    dailyLimit,
    bonusUsesToday,
    bonusDate: today,
    note: safeNote || undefined,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };

  store.grants[normalized] = grant;
  saveStore(store);
  return { ok: true, grant };
}

export function addBonusUsesToUser(
  rawEmail: string,
  extraUses: number,
  updatedBy: string
): { ok: true; grant: UserVipGrant } | { ok: false; error: string } {
  const normalized = normalizeEmail(rawEmail);
  if (!normalized) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  const delta = Math.floor(Number(extraUses));
  if (!Number.isFinite(delta) || delta < 1 || delta > 200) {
    return { ok: false, error: 'Informe entre 1 e 200 degustações extras.' };
  }

  const today = getTodayDateBR();
  const store = loadStore();
  const existing = store.grants[normalized];
  const currentBonus = existing && existing.bonusDate === today ? existing.bonusUsesToday : 0;

  const grant: UserVipGrant = {
    email: normalized,
    isVip: existing ? existing.isVip : false,
    dailyLimit: existing ? existing.dailyLimit : 5,
    bonusUsesToday: Math.min(500, currentBonus + delta),
    bonusDate: today,
    note: existing?.note,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };

  store.grants[normalized] = grant;
  saveStore(store);
  return { ok: true, grant };
}

export function removeVipGrant(rawEmail: string): boolean {
  const normalized = normalizeEmail(rawEmail);
  if (!normalized) return false;
  const store = loadStore();
  if (!store.grants[normalized]) return false;
  delete store.grants[normalized];
  saveStore(store);
  return true;
}

export function listAdminUsersOverview(getUsedTodayForUid: (uid: string) => number): {
  today: string;
  grants: Array<UserVipGrant & { usedToday: number }>;
  knownUsers: Array<KnownUserRecord & { usedToday: number; hasGrant: boolean }>;
} {
  const today = getTodayDateBR();
  const store = loadStore();

  const grants = Object.values(store.grants)
    .map((g) => {
      const known = store.knownUsers[g.email];
      const usedToday = known ? getUsedTodayForUid(known.uid) : 0;
      return {
        ...g,
        bonusUsesToday: g.bonusDate === today ? g.bonusUsesToday : 0,
        bonusDate: today,
        usedToday,
      };
    })
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const knownUsers = Object.values(store.knownUsers)
    .map((u) => ({
      ...u,
      usedToday: getUsedTodayForUid(u.uid),
      hasGrant: Boolean(store.grants[u.email]),
    }))
    .sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));

  return { today, grants, knownUsers };
}
