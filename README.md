# CipherVault — Cloud-Based Secure Document Sharing System

## 1. Project Abstract
**CipherVault** is a full-stack cloud-based secure document sharing web application designed to protect sensitive files against unauthorized cloud access, tampering, and privilege escalation. Unlike conventional cloud storage systems that rely solely on server-side encryption, CipherVault performs **client-side AES-256-GCM authenticated encryption**, **SHA-256 integrity hashing**, and **RSA-OAEP-2048 asymmetric key wrapping** inside the user's browser using the native **Web Crypto API** before any ciphertext reaches **Firebase Storage**. Metadata, wrapped keys, share grants, notifications, and immutable audit trails are managed in **Cloud Firestore** under strict owner/recipient security rules.

---

## 2. Introduction
Cloud collaboration has become essential for academic, enterprise, and personal document workflows. However, uploading unencrypted or server-key-managed files exposes sensitive data to credential leaks, misconfigured storage buckets, and insider access. CipherVault demonstrates a practical **zero-trust, client-side encrypted document sharing architecture** built with modern web cryptography and Firebase cloud services.

---

## 3. Problem Statement
Traditional file-sharing portals suffer from three common security weaknesses:
1. **Plaintext Cloud Exposure**: Files are uploaded unencrypted or encrypted with keys held by the storage provider.
2. **Broken Key Sharing**: Sharing encrypted files often resorts to sharing raw symmetric keys out-of-band or storing keys in plaintext.
3. **Lack of Integrity & Auditability**: Recipients cannot cryptographically verify whether a downloaded file was altered in transit or at rest, and owners lack tamper-resistant audit logs.

---

## 4. Objectives
- Encrypt documents locally in the browser using **AES-256-GCM** with a fresh 256-bit key and unique 96-bit Initialization Vector (IV) per file.
- Compute and verify **SHA-256** cryptographic digests before upload and after decryption.
- Implement **hybrid envelope key sharing** using **RSA-OAEP-2048** public/private keypairs so authorized recipients can decrypt shared files without exposing plaintext keys.
- Enforce backend authorization using **Firebase Authentication**, **Firestore Security Rules**, and **Firebase Storage Rules**.
- Provide real-time document management, granular **View Only** / **View & Download** permissions, instant access revocation, notifications, and immutable security audit logs.

---

## 5. Proposed System
CipherVault separates **encrypted binary storage** (Firebase Storage) from **access control & cryptographic metadata** (Cloud Firestore) and keeps **all plaintext file bytes and unencrypted symmetric keys strictly in browser memory**:
- **Upload**: Browser computes SHA-256 -> generates random AES-256-GCM DEK & 96-bit IV -> encrypts locally -> wraps DEK with owner's RSA-OAEP public key -> uploads `.enc` ciphertext to Firebase Storage -> records metadata & audit logs in Firestore.
- **Share**: Owner looks up recipient's public key by SHA-256 email hash -> unwraps DEK locally -> re-wraps DEK with recipient's RSA-OAEP public key -> atomically writes share grant & notification.
- **Revoke**: Owner marks share `revoked` and wipes `wrappedDekForRecipient` in Firestore; terminal-state rules prevent reactivation.
- **Decrypt & Verify**: Authorized user fetches `.enc` blob -> unwraps DEK with their RSA private key -> decrypts via AES-256-GCM -> recomputes SHA-256 and verifies match.

---

## 6. System Architecture

```text
+-------------------------------------------------------------------+
|                     Browser Client (React + TS)                   |
|                                                                   |
|  [File Input] -> [SHA-256 Digest] -> [AES-256-GCM + 96-bit IV]    |
|                        |                        |                 |
|                        v                        v                 |
|              [RSA-OAEP Key Wrap]       [Encrypted .enc Blob]      |
|              (Wrapped IndexedDB)                |                 |
+------------------------+------------------------+-----------------+
                         |                        |
                         v                        v
+----------------------------------+  +-----------------------------+
|         Cloud Firestore          |  |      Firebase Storage       |
|  - /users/{uid}                  |  |  /encrypted_documents/      |
|  - /userKeys/{emailHash}         |  |    /{uid}/{docId}.enc       |
|  - /userKeyBackups/{uid}         |  +-----------------------------+
|  - /documents/{docId}            |
|  - /shares/{shareId}             |
|  - /notifications/{notifId}      |
|  - /activityLogs/{logId}         |
+----------------------------------+
```

---

## 7. Technologies Used
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Cryptography**: Native Browser Web Crypto API (`AES-256-GCM`, `SHA-256`, `RSA-OAEP-2048`, `PBKDF2-SHA256`)
- **Local Key Storage**: IndexedDB wrapped with a non-extractable (`extractable: false`) AES-256-GCM device key
- **Backend & Cloud**: Firebase Authentication, Cloud Firestore, Firebase Storage
- **Security Tooling**: `@firebase/eslint-plugin-security-rules`, `firestore.rules`, `storage.rules`

---

## 8. Modules
1. **Authentication & Verification Module** (`src/context/AuthContext.tsx`, `src/pages/AuthPages.tsx`)
2. **Web Crypto Engine & Wrapped Keystore** (`src/lib/crypto.ts`, `src/lib/keystore.ts`)
3. **Vault Cloud Service Layer** (`src/services/vaultService.ts`)
4. **Document Management & Preview Verifier** (`src/pages/MyDocumentsPage.tsx`, `src/components/DocumentPreviewModal.tsx`)
5. **Hybrid Key Sharing & Revocation Module** (`src/pages/ShareDocumentsPage.tsx`, `src/pages/SharedWithMePage.tsx`)
6. **Security Center & Audit Logs** (`src/pages/SecurityCenterPage.tsx`, `src/pages/ActivityLogsPage.tsx`)
7. **Profile & Key Backup Module** (`src/pages/ProfilePage.tsx`, `src/pages/SettingsPage.tsx`)

---

## 9. Features
- **Authentication**: Email/Password registration & login, Google OAuth sign-in, email verification gate, password reset, and protected routes.
- **Document Operations**: Upload (`PDF`, `DOC`, `DOCX`, `TXT`, `JPG`, `PNG`, max 25 MB), live upload percentage bar, Grid & List views, search, file-type filter, sorting, inline preview, download, rename, and delete.
- **Unique Document QR Codes**: Automatic QR code generation on upload encoding `/document/:docId`, View QR Modal, Copy Link, Download PNG with filename caption, Print QR sheet, and `/document/:docId` details page.
- **Secure Sharing & QR Requests**: Share by registered email, `View Only` or `View & Download` permissions, live permission updates, confirmation-guarded revocation, real-time notifications, and owner approval/denial for incoming QR access requests.
- **Security Center**: Live cryptographic posture, on-demand end-to-end decryption + SHA-256 integrity audit, and educational documentation.
- **Activity Logs**: Immutable audit trail (`login`, `upload`, `encrypt`, `share`, `qr_access`, `access_request`, `download`, `verify`, `revoke`, `delete`, `rename`) with CSV export.

---

## 10. Cybersecurity Implementation
- **Confidentiality**: AES-256-GCM authenticated encryption before upload.
- **Nonce Uniqueness**: Fresh 12-byte (`96-bit`) random IV per encryption via `crypto.getRandomValues`.
- **Integrity & Authenticity**: 128-bit GCM authentication tag + SHA-256 plaintext verification.
- **Zero Plaintext Keys**:
  - No hardcoded keys in source code.
  - No plaintext keys in Firestore, Storage, or `localStorage`.
  - IndexedDB stores the user's RSA private key wrapped by a non-extractable AES-256-GCM device `CryptoKey`.
  - Cross-device cloud backups use `PBKDF2` (`100,000` SHA-256 iterations) + `AES-256-GCM`.
- **Zero-PII Public Key Lookup**: `/userKeys/{emailHash}` indexes public keys by `SHA-256(lowercaseEmail)` and forbids collection `list` queries.
- **Backend Enforcement**: `firestore.rules` enforces `email_verified == true`, strict schema validation (`hasAll`/`hasOnly`), field size limits, `request.time` timestamp integrity, terminal state locking on revoked shares, and immutable audit logs.

---

## 11. Firebase Database Design
| Collection | Document ID | Purpose & Access Control |
| :--- | :--- | :--- |
| `/users/{userId}` | Auth `uid` | Private user profile & storage accounting. Owner-only read/write (`list` disabled). |
| `/userKeys/{emailHash}` | `sha256(email)` | Zero-PII RSA-OAEP public key directory. `get` only by exact hash (`list` disabled). |
| `/userKeyBackups/{userId}` | Auth `uid` | PBKDF2 + AES-GCM passphrase-wrapped private key. Owner-only (`list` disabled). |
| `/documents/{docId}` | `doc_*` | Document metadata, IV, SHA-256 hash, owner-wrapped DEK, Storage URL, `qrPath`. Owner-only. |
| `/documentOwners/{docId}` | `doc_*` | Zero-PII pointer (`docId`, `ownerId`) used for unauthorized QR access-request routing (`list` disabled). |
| `/accessRequests/{requestId}` | `req_*` | QR access requests from unauthorized users; readable/updatable by owner to approve or deny. |
| `/shares/{shareId}` | `share_*` | Recipient-wrapped DEK, `permission` (`view`/`download`), `status` (`active`/`revoked`). |
| `/notifications/{notificationId}` | `notif_*` | Share & revocation alerts readable/markable by recipient only. |
| `/activityLogs/{logId}` | `log_*` | Append-only audit events (`update` and `delete` forbidden). |

---

## 12. Installation Steps (Windows)
Ensure **Node.js 20+** and **npm** are installed, then run in Command Prompt or PowerShell:
```powershell
git clone <your-repo-url>
cd <project-folder>
npm install
```

---

## 13. Configuration Steps
1. **Firebase Project Config**: `firebase-applet-config.json` contains your Firebase web app credentials (`projectId`, `apiKey`, `authDomain`, `firestoreDatabaseId`, `storageBucket`).
2. **Environment Variables**: Copy `.env.example` to `.env` if needed for custom URLs (`APP_URL`). Firebase client config is loaded from `firebase-applet-config.json`.
3. **Enable Email/Password Auth**:
   - Open Firebase Console -> **Authentication** -> **Sign-in method** -> enable **Email/Password** (Google Sign-In is already active).
4. **Enable Firebase Storage & Rules**:
   - Open Firebase Console -> **Storage** -> click **Get started**.
   - Paste the contents of `storage.rules` into **Storage -> Rules** and click **Publish**.
5. **Firestore Rules**:
   - Rules in `firestore.rules` can be verified with `npx eslint firestore.rules` and deployed via Firebase CLI (`firebase deploy --only firestore:rules`) or AI Studio.

---

## 14. Execution Steps (Windows Commands)
```powershell
# 1. Type-check TypeScript
npm run lint

# 2. Lint Firestore Security Rules
npx eslint firestore.rules

# 3. Start development server on port 3000
npm run dev

# 4. Build production bundle
npm run build
```
Open `http://localhost:3000` in your browser.

---

## 15. Testing
- **Static & Build Verification**: `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build`), and `npx eslint firestore.rules`.
- **Security Rules Test Cases**: Documented in `security_spec.md` and `firestore.rules.test.ts` covering the "Dirty Dozen" adversarial payloads (unauthenticated reads, unverified writes, role escalation, shadow fields, ID poisoning, audit log tampering, etc.).
- **End-to-End Manual Workflow**:
  1. Register two verified accounts (or sign in with Google in two browser profiles).
  2. Upload a PDF/TXT/PNG file -> verify encryption progress & SHA-256 hash display.
  3. Run **Live End-to-End Integrity Audit** in **Security Center**.
  4. Share the document with the second user's email (`View Only`, then toggle to `View & Download`).
  5. Log in as the recipient -> open **Shared With Me** -> preview/verify integrity and download.
  6. Revoke access as owner -> confirm wrapped key is wiped, recipient sees `Revoked`, and audit logs record every event.

---

## 16. Limitations
- **Recipient Key Prerequisite**: Because RSA-OAEP public keys are generated client-side, a recipient must sign in at least once so their `/userKeys/{emailHash}` entry exists before files can be shared with them.
- **Browser File Size Ceiling**: Encrypting files entirely in browser memory works reliably for documents up to 25 MB; streaming chunked encryption would be required for multi-hundred-megabyte files.
- **View-Only Browser Boundary**: While `View Only` hides download controls and disables PDF toolbars, a determined user with OS screenshot tools can always capture rendered screen pixels.

---

## 17. Future Scope
- Streaming chunked AES-256-GCM encryption for large (>100 MB) media archives.
- Expiring time-bounded shares (TTL auto-revocation via Cloud Functions).
- Hardware WebAuthn/FIDO2 key wrapping and multi-factor authentication (MFA).
- Folder hierarchy and encrypted full-text search index.

---

## 18. Conclusion
CipherVault demonstrates how modern browser cryptography (`AES-256-GCM`, `SHA-256`, `RSA-OAEP`, `PBKDF2`) combined with zero-trust Firebase security rules can deliver a practical, verifiable, and user-friendly **Cloud-Based Secure Document Sharing System**.
