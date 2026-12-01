# Security Specification — Gregório Forense Firestore Rules

## 1. Data Invariants
1. **Default-Deny Catch-All:** Any collection or path not explicitly declared (`/admins/{adminId}`) is denied for all reads and writes.
2. **Verified Bootstrapped Admin Only:** Only the verified bootstrapped administrator (`gregoriojr2003@gmail.com` with `email_verified == true`) or an existing verified admin document in `/admins/{uid}` can read or write `/admins/{adminId}`.
3. **Zero Self-Privilege Escalation:** Standard authenticated users cannot create, read, list, update, or delete `/admins/{adminId}` documents, nor can they elevate their role.
4. **Strict Schema & Immutability:** Every write to `/admins/{adminId}` must match the exact allowed keys (`uid`, `email`, `role`, `displayName`, `createdAt`, `updatedAt`), enforce `uid == adminId`, enforce `role == 'admin'`, enforce string `.size()` bounds, keep `uid` and `createdAt` immutable on update, and enforce server timestamps (`request.time`).
5. **PII Isolation:** Admin email addresses are never readable by non-admins; `list` queries are restricted to verified admins and enforce `resource.data.uid == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Get:** `get /admins/uid1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Non-Admin Self-Escalation Create:** Regular user (`user@example.com`) tries `create /admins/userUid` with `role: 'admin'` -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoofing:** Caller with `email = 'gregoriojr2003@gmail.com'` and `email_verified = false` tries `get` or `create` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (Create):** Verified admin attempts `create /admins/adm1` with extra ghost field `isSuperRoot: true` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection (Update):** Verified admin attempts `update /admins/adm1` adding `bypassKey: 'abc'` -> `PERMISSION_DENIED`.
6. **Path ID Poisoning:** Verified admin attempts `create /admins/bad$id!with/symbols` or 200-char ID -> `PERMISSION_DENIED`.
7. **UID Mismatch Identity Spoofing:** Verified admin attempts `create /admins/adm1` with `uid: 'otherUid'` -> `PERMISSION_DENIED`.
8. **Role Tampering:** Verified admin attempts `create` or `update` with `role: 'superadmin'` -> `PERMISSION_DENIED`.
9. **String Size Exhaustion (Value Poisoning):** Verified admin attempts `update` setting `displayName` to a 500-character string -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation (`createdAt` / `uid`):** Verified admin attempts `update` changing `createdAt` or `uid` -> `PERMISSION_DENIED`.
11. **Client Timestamp Forgery:** Verified admin attempts `create` with a backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
12. **PII Blanket Read / Unscoped Collection Scraping:** Non-admin user attempts `get /admins/adm1` or `list /admins` -> `PERMISSION_DENIED`.
