# Security Specification — CipherVault

## 1. Data Invariants
1. **Owner-Only Profile & Key Backup Isolation**: `/users/{userId}` and `/userKeyBackups/{userId}` contain PII or private key material and are readable and writable solely by `request.auth.uid == userId`. No collection listing is allowed.
2. **Zero-PII Public Key Directory**: `/userKeys/{emailHash}` is keyed by the SHA-256 hex digest of the user's lowercase email (`^[a-f0-9]{64}$`), contains zero plaintext email addresses, forbids `list` queries (preventing user enumeration), and restricts writes to `incoming().uid == request.auth.uid`.
3. **Email-Verified Write Gate**: All mutations require `request.auth != null && request.auth.token.email_verified == true`.
4. **Immutable Ownership & Timestamps**: Every created document binds `ownerId` / `userId` / `senderId` to `request.auth.uid` and `createdAt` / `sharedAt` to `request.time`. Updates forbid changing ownership or creation timestamps.
5. **Document-Backed Share Integrity**: A share in `/shares/{shareId}` can only be created if the referenced `/documents/{documentId}` exists and belongs to `request.auth.uid`. Once a share transitions to `status == 'revoked'`, it is terminal-state locked against any further updates.
6. **Immutable Security Audit Logs**: `/activityLogs/{logId}` entries are append-only (`allow update, delete: if false;`) and strictly scoped to `resource.data.userId == request.auth.uid`.
7. **Query Enforcement**: Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid` without `get()` or `exists()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Document Read**: Anonymous request reading `/documents/doc_1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create `/documents/doc_1`.
3. **Privilege Escalation on Profile Create**: User creating `/users/{uid}` with `role: "admin"` instead of `"user"`.
4. **Ghost Shadow Field Injection**: Creating `/documents/doc_1` with an unexpected `isApproved: true` field.
5. **Identity Spoofing on Document Create**: User A creating `/documents/doc_1` with `ownerId: "user_B"`.
6. **Path ID Poisoning**: Creating `/documents/invalid..id$$` or a 500-character ID violating `^[a-zA-Z0-9_\-]+$`.
7. **PII Blanket Enumeration**: User A running a `list` query on `/users` or `/userKeys`.
8. **Client-Forged Timestamp**: Creating `/documents/doc_1` with backdated `createdAt` not equal to `request.time`.
9. **Orphan / Hijacked Share Creation**: User B attempting to create `/shares/s1` pointing to a `documentId` owned by User A.
10. **Terminal State Unlock**: User A attempting to flip a `revoked` share back to `active`.
11. **Value Poisoning on Update**: User A renaming `/documents/doc_1` with a 10KB string or non-string `fileName: 12345`.
12. **Audit Log Tampering**: User A attempting to `update` or `delete` their own `/activityLogs/{logId}` entry.
