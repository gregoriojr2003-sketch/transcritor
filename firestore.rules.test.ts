/**
 * Security Rules Verification Spec (Dirty Dozen Adversarial Suite)
 * Validates that every unauthorized, spoofed, oversized, or schema-violating
 * request against /admins/{adminId} is denied by firestore.rules.
 */

export interface RulesTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_CASES: RulesTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on /admins',
    operation: 'get',
    path: '/admins/adm_01',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Non-admin self-escalation create',
    operation: 'create',
    path: '/admins/user_01',
    auth: { uid: 'user_01', email: 'intruder@example.com', email_verified: true },
    payload: {
      uid: 'user_01',
      email: 'intruder@example.com',
      role: 'admin',
      displayName: 'Intruder',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified admin email spoof attack',
    operation: 'get',
    path: '/admins/adm_01',
    auth: { uid: 'spoof_01', email: 'gregoriojr2003@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on create',
    operation: 'create',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      uid: 'adm_01',
      email: 'gregoriojr2003@gmail.com',
      role: 'admin',
      isSuperRoot: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow field injection on update',
    operation: 'update',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      displayName: 'Gregorio',
      ghostFlag: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID poisoning (>128 chars or illegal chars)',
    operation: 'create',
    path: `/admins/${'a'.repeat(160)}`,
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      uid: 'adm_01',
      email: 'gregoriojr2003@gmail.com',
      role: 'admin',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'UID mismatch identity spoofing',
    operation: 'create',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      uid: 'other_uid',
      email: 'gregoriojr2003@gmail.com',
      role: 'admin',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Invalid role enum tampering',
    operation: 'create',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      uid: 'adm_01',
      email: 'gregoriojr2003@gmail.com',
      role: 'superadmin',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Oversized displayName value poisoning',
    operation: 'update',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      displayName: 'X'.repeat(500),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable createdAt mutation on update',
    operation: 'update',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged createdAt timestamp on create',
    operation: 'create',
    path: '/admins/adm_01',
    auth: { uid: 'adm_01', email: 'gregoriojr2003@gmail.com', email_verified: true },
    payload: {
      uid: 'adm_01',
      email: 'gregoriojr2003@gmail.com',
      role: 'admin',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Non-admin PII blanket read / list scraping',
    operation: 'list',
    path: '/admins',
    auth: { uid: 'user_02', email: 'regular@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
