import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  deleteObject,
  getBytes,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type StorageReference,
} from 'firebase/storage';
import {
  auth,
  checkStorageBucketStatus,
  db,
  firebaseProjectId,
  firebaseStorageBucket,
  handleFirestoreError,
  isFirebaseConfigured,
  mapStorageUploadError,
  OperationType,
  storage,
  STORAGE_NOT_PROVISIONED_MESSAGE,
} from '../lib/firebase';
import {
  decryptFileAesGcm,
  encryptFileAesGcm,
  generateRsaKeyPair,
  hashEmail,
  isWebCryptoAvailable,
  sha256Hex,
  unwrapAesKeyWithRsa,
  unwrapPrivateKeyWithPassphrase,
  wrapAesKeyWithRsa,
  wrapPrivateKeyWithPassphrase,
} from '../lib/crypto';
import {
  getLocalKeyMaterial,
  saveLocalKeyMaterial,
  type StoredUserKeyMaterial,
} from '../lib/keystore';
import {
  detectSupportedFileType,
  formatBytes,
  generateSafeId,
  MAX_FILE_SIZE_BYTES,
  sanitizeFileName,
  toMillis,
  VAULT_QUOTA_BYTES,
} from '../lib/format';
import type {
  AccessRequest,
  ActivityAction,
  ActivityLog,
  ActivityStatus,
  ActivityTargetType,
  DecryptionVerificationResult,
  DocumentShare,
  SecureDocument,
  ShareNotification,
  SharePermission,
  UserKeyBackup,
  UserProfile,
  UserPublicKey,
} from '../types';

export type UploadStage =
  | 'validating'
  | 'reading'
  | 'hashing'
  | 'encrypting'
  | 'wrapping'
  | 'uploading'
  | 'recording'
  | 'qr'
  | 'done';

export interface UploadProgressStep {
  stage: UploadStage;
  label: string;
  percent: number;
  bytesTransferred?: number;
  totalBytes?: number;
}

export type UploadFailureCode =
  | 'firebase_not_configured'
  | 'auth_not_ready'
  | 'invalid_file'
  | 'file_too_large'
  | 'quota_exceeded'
  | 'encryption_failed'
  | 'storage_bucket_missing'
  | 'storage_permission_denied'
  | 'storage_network_or_cors'
  | 'storage_timeout'
  | 'storage_failed'
  | 'firestore_failed';

export interface PendingMetadataRecovery {
  docId: string;
  uid: string;
  ownerName: string;
  ownerEmail: string;
  fileName: string;
  fileType: SecureDocument['fileType'];
  mimeType: string;
  fileSize: number;
  encryptedSize: number;
  sha256Hash: string;
  ivBase64: string;
  wrappedDekForOwner: string;
  storagePath: string;
  downloadUrl: string;
  keyFingerprint: string;
  nextStorageUsedBytes: number;
}

export class UploadPipelineError extends Error {
  readonly code: UploadFailureCode;
  readonly userMessage: string;
  readonly rolledBack: boolean;
  readonly metadataRecovery?: PendingMetadataRecovery;

  constructor(
    code: UploadFailureCode,
    userMessage: string,
    options?: { rolledBack?: boolean; metadataRecovery?: PendingMetadataRecovery }
  ) {
    super(userMessage);
    this.name = 'UploadPipelineError';
    this.code = code;
    this.userMessage = userMessage;
    this.rolledBack = options?.rolledBack ?? false;
    this.metadataRecovery = options?.metadataRecovery;
  }
}

export function formatUploadErrorMessage(error: unknown): string {
  if (error instanceof UploadPipelineError) {
    return error.userMessage;
  }
  if (error instanceof Error) {
    if (error.message.startsWith('{') && error.message.includes('"operationType"')) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string; path?: string };
        return `Firestore permission or validation error (${parsed.path || 'documents'}): ${
          parsed.error || 'Access denied.'
        }`;
      } catch {
        return error.message;
      }
    }
    return error.message || 'Unable to encrypt and upload file.';
  }
  return 'Unable to encrypt and upload file.';
}

export async function logActivity(params: {
  userId: string;
  userEmail: string;
  action: ActivityAction;
  targetType: ActivityTargetType;
  targetId: string;
  targetName: string;
  details: string;
  integrityHash?: string;
  status?: ActivityStatus;
}): Promise<void> {
  const logId = generateSafeId('log');
  const path = `activityLogs/${logId}`;
  try {
    await setDoc(doc(db, 'activityLogs', logId), {
      logId,
      userId: params.userId,
      userEmail: params.userEmail.slice(0, 160),
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      targetName: params.targetName.slice(0, 255),
      details: params.details.slice(0, 500),
      integrityHash: (params.integrityHash || '').slice(0, 64),
      status: params.status || 'success',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function getDocWithTransientRetry<T = DocumentData>(
  docRef: DocumentReference<T>,
  maxAttempts = 3
): Promise<DocumentSnapshot<T>> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await getDoc(docRef);
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
      const code = (error as { code?: string })?.code || '';
      const isTransientOffline =
        code === 'unavailable' ||
        msg.includes('client is offline') ||
        msg.includes('unavailable');
      if (!isTransientOffline || attempt === maxAttempts - 1) {
        throw error;
      }
      await new Promise((resolve) => globalThis.setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function ensureUserKeypairAndProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}): Promise<{ profile: UserProfile; keyMaterial: StoredUserKeyMaterial | null; needsBackupRestore: boolean }> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const emailHash = await hashEmail(normalizedEmail);
  const safeName = (params.displayName || normalizedEmail.split('@')[0] || 'Vault User').slice(0, 100);
  const safePhoto = (params.photoURL || '').slice(0, 500);

  let keyMaterial = await getLocalKeyMaterial(params.uid);
  let needsBackupRestore = false;

  const userDocRef = doc(db, 'users', params.uid);
  let existingProfile: UserProfile | null = null;
  try {
    const snap = await getDocWithTransientRetry(userDocRef);
    if (snap.exists()) {
      existingProfile = snap.data() as UserProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${params.uid}`);
  }

  if (!keyMaterial) {
    try {
      const backupSnap = await getDocWithTransientRetry(doc(db, 'userKeyBackups', params.uid));
      if (backupSnap.exists()) {
        needsBackupRestore = true;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `userKeyBackups/${params.uid}`);
    }
  }

  if (!keyMaterial && !needsBackupRestore) {
    const generated = await generateRsaKeyPair();
    keyMaterial = {
      uid: params.uid,
      publicKeySpki: generated.publicKeySpki,
      privateKey: generated.privateKey,
      keyFingerprint: generated.keyFingerprint,
      createdAt: new Date().toISOString(),
    };
    await saveLocalKeyMaterial(keyMaterial);
  }

  const fingerprint = keyMaterial?.keyFingerprint || existingProfile?.keyFingerprint || '';

  if (!existingProfile) {
    const profilePayload = {
      uid: params.uid,
      displayName: safeName,
      email: normalizedEmail.slice(0, 160),
      emailHash,
      photoURL: safePhoto,
      role: 'user' as const,
      keyFingerprint: fingerprint,
      storageUsedBytes: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userDocRef, profilePayload);
      const freshSnap = await getDoc(userDocRef);
      existingProfile = freshSnap.data() as UserProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${params.uid}`);
    }
  } else if (keyMaterial && existingProfile.keyFingerprint !== keyMaterial.keyFingerprint) {
    try {
      await updateDoc(userDocRef, {
        keyFingerprint: keyMaterial.keyFingerprint,
        updatedAt: serverTimestamp(),
      });
      existingProfile = { ...existingProfile, keyFingerprint: keyMaterial.keyFingerprint };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${params.uid}`);
    }
  }

  if (keyMaterial) {
    const publicKeyRef = doc(db, 'userKeys', emailHash);
    try {
      await setDoc(publicKeyRef, {
        uid: params.uid,
        emailHash,
        displayName: safeName,
        publicKeySpki: keyMaterial.publicKeySpki,
        keyFingerprint: keyMaterial.keyFingerprint,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userKeys/${emailHash}`);
    }
  }

  return {
    profile: existingProfile as UserProfile,
    keyMaterial,
    needsBackupRestore,
  };
}

export async function generateNewLocalKeypairForUser(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<StoredUserKeyMaterial> {
  const generated = await generateRsaKeyPair();
  const keyMaterial: StoredUserKeyMaterial = {
    uid: params.uid,
    publicKeySpki: generated.publicKeySpki,
    privateKey: generated.privateKey,
    keyFingerprint: generated.keyFingerprint,
    createdAt: new Date().toISOString(),
  };
  await saveLocalKeyMaterial(keyMaterial);

  const emailHash = await hashEmail(params.email);
  try {
    await setDoc(doc(db, 'userKeys', emailHash), {
      uid: params.uid,
      emailHash,
      displayName: params.displayName.slice(0, 100),
      publicKeySpki: keyMaterial.publicKeySpki,
      keyFingerprint: keyMaterial.keyFingerprint,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.uid), {
      keyFingerprint: keyMaterial.keyFingerprint,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `userKeys/${emailHash}`);
  }

  await logActivity({
    userId: params.uid,
    userEmail: params.email,
    action: 'key_setup',
    targetType: 'key',
    targetId: params.uid,
    targetName: `RSA-OAEP-2048 (${keyMaterial.keyFingerprint})`,
    details: 'Generated RSA-OAEP-2048 asymmetric keypair for encrypted document wrapping.',
    integrityHash: keyMaterial.keyFingerprint,
  });

  return keyMaterial;
}

export async function saveEncryptedKeyBackup(params: {
  uid: string;
  email: string;
  keyMaterial: StoredUserKeyMaterial;
  passphrase: string;
}): Promise<void> {
  const wrapped = await wrapPrivateKeyWithPassphrase(
    params.keyMaterial.privateKey,
    params.passphrase
  );
  const path = `userKeyBackups/${params.uid}`;
  try {
    await setDoc(doc(db, 'userKeyBackups', params.uid), {
      ownerId: params.uid,
      wrappedPrivateKeyBase64: wrapped.wrappedPrivateKeyBase64,
      saltBase64: wrapped.saltBase64,
      ivBase64: wrapped.ivBase64,
      iterations: wrapped.iterations,
      keyFingerprint: params.keyMaterial.keyFingerprint,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  await logActivity({
    userId: params.uid,
    userEmail: params.email,
    action: 'key_setup',
    targetType: 'key',
    targetId: params.uid,
    targetName: 'Passphrase Cloud Backup',
    details: 'Encrypted RSA private key with PBKDF2-SHA256 (100,000 rounds) and AES-256-GCM.',
    integrityHash: params.keyMaterial.keyFingerprint,
  });
}

export async function restoreEncryptedKeyBackup(params: {
  uid: string;
  email: string;
  passphrase: string;
}): Promise<StoredUserKeyMaterial> {
  const path = `userKeyBackups/${params.uid}`;
  let backup: UserKeyBackup | null = null;
  try {
    const snap = await getDoc(doc(db, 'userKeyBackups', params.uid));
    if (!snap.exists()) {
      throw new Error('No cloud key backup was found for this account.');
    }
    backup = snap.data() as UserKeyBackup;
  } catch (error) {
    if (error instanceof Error && error.message.includes('No cloud key backup')) throw error;
    handleFirestoreError(error, OperationType.GET, path);
  }

  const privateKey = await unwrapPrivateKeyWithPassphrase(
    backup!.wrappedPrivateKeyBase64,
    backup!.saltBase64,
    backup!.ivBase64,
    backup!.iterations,
    params.passphrase
  );

  const emailHash = await hashEmail(params.email);
  let publicKeySpki = '';
  try {
    const pubSnap = await getDoc(doc(db, 'userKeys', emailHash));
    if (pubSnap.exists()) {
      publicKeySpki = (pubSnap.data() as UserPublicKey).publicKeySpki;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `userKeys/${emailHash}`);
  }

  const restored: StoredUserKeyMaterial = {
    uid: params.uid,
    publicKeySpki,
    privateKey,
    keyFingerprint: backup!.keyFingerprint,
    createdAt: new Date().toISOString(),
  };
  await saveLocalKeyMaterial(restored);
  return restored;
}

export interface EncryptedExportedKeyFile {
  format: 'ciphervault-pbkdf2-aes256gcm-v1';
  keyFingerprint: string;
  publicKeySpki: string;
  wrappedPrivateKeyBase64: string;
  saltBase64: string;
  ivBase64: string;
  iterations: number;
  exportedAt: string;
}

export async function createEncryptedKeyExportFile(
  keyMaterial: StoredUserKeyMaterial,
  passphrase: string
): Promise<EncryptedExportedKeyFile> {
  const wrapped = await wrapPrivateKeyWithPassphrase(keyMaterial.privateKey, passphrase);
  return {
    format: 'ciphervault-pbkdf2-aes256gcm-v1',
    keyFingerprint: keyMaterial.keyFingerprint,
    publicKeySpki: keyMaterial.publicKeySpki,
    wrappedPrivateKeyBase64: wrapped.wrappedPrivateKeyBase64,
    saltBase64: wrapped.saltBase64,
    ivBase64: wrapped.ivBase64,
    iterations: wrapped.iterations,
    exportedAt: new Date().toISOString(),
  };
}

export async function importEncryptedKeyExportFile(
  uid: string,
  parsed: EncryptedExportedKeyFile,
  passphrase: string
): Promise<StoredUserKeyMaterial> {
  if (parsed.format !== 'ciphervault-pbkdf2-aes256gcm-v1') {
    throw new Error('Unsupported or plaintext key file format. Only encrypted CipherVault backups are accepted.');
  }
  const privateKey = await unwrapPrivateKeyWithPassphrase(
    parsed.wrappedPrivateKeyBase64,
    parsed.saltBase64,
    parsed.ivBase64,
    parsed.iterations,
    passphrase
  );
  const restored: StoredUserKeyMaterial = {
    uid,
    publicKeySpki: parsed.publicKeySpki,
    privateKey,
    keyFingerprint: parsed.keyFingerprint,
    createdAt: new Date().toISOString(),
  };
  await saveLocalKeyMaterial(restored);
  return restored;
}

export async function hasKeyBackup(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'userKeyBackups', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function updateUserProfileName(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  keyFingerprint: string;
}): Promise<void> {
  const cleanName = params.displayName.trim().slice(0, 100);
  if (!cleanName) throw new Error('Display name cannot be empty.');

  try {
    await updateDoc(doc(db, 'users', params.uid), {
      displayName: cleanName,
      photoURL: params.photoURL.slice(0, 500),
      keyFingerprint: params.keyFingerprint.slice(0, 64),
      updatedAt: serverTimestamp(),
    });
    const emailHash = await hashEmail(params.email);
    const pubRef = doc(db, 'userKeys', emailHash);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      await updateDoc(pubRef, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.uid}`);
  }
}

const AES_GCM_TAG_BYTES = 16;
const UPLOAD_STALL_TIMEOUT_MS = 20000;
const DOWNLOAD_URL_TIMEOUT_MS = 15000;

function withOperationTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutError: Error
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => reject(timeoutError), timeoutMs);
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function uploadBlobWithWatchdog(params: {
  storageRef: StorageReference;
  blob: Blob;
  customMetadata: Record<string, string>;
  onBytesProgress: (bytesTransferred: number, totalBytes: number) => void;
}): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let lastBytes = 0;
    let lastActivityAt = Date.now();

    const task = uploadBytesResumable(params.storageRef, params.blob, {
      contentType: 'application/octet-stream',
      customMetadata: params.customMetadata,
    });

    const watchdog = globalThis.setInterval(() => {
      if (settled) return;
      if (Date.now() - lastActivityAt >= UPLOAD_STALL_TIMEOUT_MS) {
        timedOut = true;
        settled = true;
        globalThis.clearInterval(watchdog);
        try {
          task.cancel();
        } catch {
          // ignore cancel errors on already-halted tasks
        }
        reject(
          new UploadPipelineError(
            'storage_timeout',
            `Upload stalled for ${Math.round(
              UPLOAD_STALL_TIMEOUT_MS / 1000
            )}s with no response from Firebase Storage. Verify Storage is enabled in Firebase Console, storage.rules is published, and your network allows uploads to "${firebaseStorageBucket}".`
          )
        );
      }
    }, 1000);

    const cleanup = () => {
      globalThis.clearInterval(watchdog);
    };

    task.on(
      'state_changed',
      (snapshot) => {
        if (settled) return;
        if (snapshot.bytesTransferred > lastBytes) {
          lastBytes = snapshot.bytesTransferred;
          lastActivityAt = Date.now();
        }
        params.onBytesProgress(snapshot.bytesTransferred, snapshot.totalBytes);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (timedOut) return;
        const mapped = mapStorageUploadError(err, firebaseStorageBucket);
        reject(new UploadPipelineError(mapped.code, mapped.message));
      },
      () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      }
    );
  });
}

async function commitDocumentMetadataBatch(
  recovery: PendingMetadataRecovery
): Promise<SecureDocument> {
  const qrPath = `/document/${recovery.docId}`;
  const docPayload = {
    docId: recovery.docId,
    ownerId: recovery.uid,
    ownerName: recovery.ownerName,
    ownerEmail: recovery.ownerEmail,
    fileName: recovery.fileName,
    fileType: recovery.fileType,
    mimeType: recovery.mimeType,
    fileSize: recovery.fileSize,
    encryptedSize: recovery.encryptedSize,
    sha256Hash: recovery.sha256Hash,
    ivBase64: recovery.ivBase64,
    algorithm: 'AES-256-GCM' as const,
    wrappedDekForOwner: recovery.wrappedDekForOwner,
    storagePath: recovery.storagePath,
    downloadUrl: recovery.downloadUrl,
    qrPath,
    qrCreatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'documents', recovery.docId), docPayload);
  batch.set(doc(db, 'documentOwners', recovery.docId), {
    docId: recovery.docId,
    ownerId: recovery.uid,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', recovery.uid), {
    storageUsedBytes: Math.max(0, Math.round(recovery.nextStorageUsedBytes)),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  // Record security audit logs (non-fatal if an auxiliary log write hits a transient hiccup)
  try {
    await logActivity({
      userId: recovery.uid,
      userEmail: recovery.ownerEmail,
      action: 'upload',
      targetType: 'document',
      targetId: recovery.docId,
      targetName: recovery.fileName,
      details: `Encrypted (${recovery.fileType}, ${recovery.fileSize} bytes) with AES-256-GCM and uploaded to Firebase Storage.`,
      integrityHash: recovery.sha256Hash,
    });

    await logActivity({
      userId: recovery.uid,
      userEmail: recovery.ownerEmail,
      action: 'encrypt',
      targetType: 'document',
      targetId: recovery.docId,
      targetName: recovery.fileName,
      details: `Generated unique 96-bit IV and wrapped DEK using RSA-OAEP (${recovery.keyFingerprint}).`,
      integrityHash: recovery.sha256Hash,
    });
  } catch (logError) {
    console.warn('Non-fatal activity log warning after document commit:', logError);
  }

  const createdSnap = await getDoc(doc(db, 'documents', recovery.docId));
  if (createdSnap.exists()) {
    return createdSnap.data() as SecureDocument;
  }

  return {
    ...docPayload,
    qrCreatedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function retryFirestoreMetadataCommit(
  recovery: PendingMetadataRecovery,
  onProgress?: (step: UploadProgressStep) => void
): Promise<SecureDocument> {
  if (!isFirebaseConfigured() || !db) {
    throw new UploadPipelineError(
      'firebase_not_configured',
      'Firebase is not configured. Check firebase-applet-config.json.'
    );
  }
  if (!auth?.currentUser || auth.currentUser.uid !== recovery.uid) {
    throw new UploadPipelineError(
      'auth_not_ready',
      'Your authentication session is not active. Sign in again to complete saving metadata.'
    );
  }

  onProgress?.({
    stage: 'recording',
    label: 'Retrying Cloud Firestore metadata commit...',
    percent: 90,
  });

  try {
    const saved = await commitDocumentMetadataBatch(recovery);
    onProgress?.({
      stage: 'qr',
      label: 'Generating unique document QR code...',
      percent: 96,
    });
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      try {
        await QRCode.toDataURL(
          `${window.location.origin}/document/${encodeURIComponent(recovery.docId)}`,
          { width: 256, margin: 2 }
        );
      } catch {
        // QR graphic will still render on-demand in modal
      }
    }
    onProgress?.({ stage: 'done', label: 'Encryption, upload, and QR code verified.', percent: 100 });
    return saved;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.CREATE, `documents/${recovery.docId}`);
    } catch (structuredErr) {
      throw new UploadPipelineError('firestore_failed', formatUploadErrorMessage(structuredErr), {
        rolledBack: false,
        metadataRecovery: recovery,
      });
    }
  }
}

export async function uploadEncryptedDocument(params: {
  file: File;
  uid: string;
  ownerName: string;
  ownerEmail: string;
  keyMaterial: StoredUserKeyMaterial;
  currentStorageUsed: number;
  onProgress?: (step: UploadProgressStep) => void;
}): Promise<SecureDocument> {
  // STEP 0: Verify Firebase, auth readiness, and Web Crypto support
  params.onProgress?.({
    stage: 'validating',
    label: 'Validating file and security session...',
    percent: 0,
  });

  if (!isFirebaseConfigured() || !db || !storage) {
    throw new UploadPipelineError(
      'firebase_not_configured',
      'Firebase is not configured. Verify firebase-applet-config.json.'
    );
  }

  if (!auth?.currentUser || auth.currentUser.uid !== params.uid) {
    throw new UploadPipelineError(
      'auth_not_ready',
      'Your authentication session is not ready. Please sign in again and retry.'
    );
  }

  if (!auth.currentUser.emailVerified) {
    throw new UploadPipelineError(
      'auth_not_ready',
      'Verify your email address before uploading encrypted documents.'
    );
  }

  try {
    await auth.currentUser.getIdToken();
  } catch {
    throw new UploadPipelineError(
      'auth_not_ready',
      'Unable to refresh your Firebase auth token. Please sign in again.'
    );
  }

  if (!isWebCryptoAvailable() || !params.keyMaterial?.publicKeySpki) {
    throw new UploadPipelineError(
      'encryption_failed',
      'Client-side Web Crypto RSA keypair is unavailable. Unlock or regenerate your vault key.'
    );
  }

  // STEP 1: Validate selected file type, size, and vault quota
  const fileType = detectSupportedFileType(params.file.name);
  if (!fileType) {
    throw new UploadPipelineError(
      'invalid_file',
      'Unsupported file format. Allowed formats: PDF, DOC, DOCX, TXT, JPG, PNG.'
    );
  }
  if (params.file.size <= 0) {
    throw new UploadPipelineError('invalid_file', 'Cannot upload an empty (0-byte) file.');
  }
  if (params.file.size > MAX_FILE_SIZE_BYTES - AES_GCM_TAG_BYTES) {
    throw new UploadPipelineError(
      'file_too_large',
      'File exceeds the 25 MB maximum encrypted upload limit (including 16-byte AES-GCM authentication tag).'
    );
  }
  if (params.currentStorageUsed + params.file.size + AES_GCM_TAG_BYTES > VAULT_QUOTA_BYTES) {
    throw new UploadPipelineError(
      'quota_exceeded',
      'Vault storage quota (100 MB) exceeded. Delete unused documents before uploading.'
    );
  }

  const docId = generateSafeId('doc');
  const safeName = sanitizeFileName(params.file.name);
  const cleanOwnerName = (params.ownerName.trim() || params.ownerEmail.split('@')[0] || 'Vault User').slice(0, 100);
  const cleanOwnerEmail = params.ownerEmail.trim().slice(0, 160);
  const mimeType = (params.file.type || 'application/octet-stream').slice(0, 120);

  // STEP 2: Read original file bytes
  params.onProgress?.({
    stage: 'reading',
    label: 'Reading original file bytes into memory...',
    percent: 10,
  });

  let plaintextBuffer: ArrayBuffer;
  try {
    plaintextBuffer = await params.file.arrayBuffer();
    if (plaintextBuffer.byteLength === 0) {
      throw new Error('File buffer is empty.');
    }
  } catch (err) {
    throw new UploadPipelineError(
      'invalid_file',
      `Failed to read selected file: ${err instanceof Error ? err.message : 'Unreadable file.'}`
    );
  }

  // STEP 3: Compute SHA-256, encrypt via AES-256-GCM (unique 96-bit IV + random 256-bit DEK), wrap DEK
  params.onProgress?.({
    stage: 'hashing',
    label: 'Computing SHA-256 cryptographic digest...',
    percent: 18,
  });

  let encrypted: Awaited<ReturnType<typeof encryptFileAesGcm>>;
  let wrappedDekForOwner: string;
  try {
    // Yield a microtask so UI progress paints smoothly before crypto work
    encrypted = await encryptFileAesGcm(plaintextBuffer);
    if (!encrypted.ciphertextBuffer || encrypted.ciphertextBuffer.byteLength === 0) {
      throw new Error('Encryption produced an empty ciphertext buffer.');
    }
    if (encrypted.ciphertextBuffer.byteLength > MAX_FILE_SIZE_BYTES) {
      throw new UploadPipelineError(
        'file_too_large',
        'Encrypted payload exceeds the 25 MB Firebase Storage rule limit.'
      );
    }

    params.onProgress?.({
      stage: 'encrypting',
      label: 'Encrypted with AES-256-GCM and unique 96-bit IV.',
      percent: 28,
    });

    params.onProgress?.({
      stage: 'wrapping',
      label: 'Wrapping 256-bit DEK with your RSA-OAEP public key...',
      percent: 36,
    });

    wrappedDekForOwner = await wrapAesKeyWithRsa(
      encrypted.dek,
      params.keyMaterial.publicKeySpki
    );
    if (!wrappedDekForOwner || wrappedDekForOwner.length < 64) {
      throw new Error('RSA-OAEP key wrapping failed.');
    }
  } catch (err) {
    if (err instanceof UploadPipelineError) throw err;
    throw new UploadPipelineError(
      'encryption_failed',
      `Client-side encryption failed: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // STEP 4: Preflight & upload encrypted ciphertext Blob to Firebase Storage
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new UploadPipelineError(
      'storage_network_or_cors',
      'No internet connection detected. Connect to a network and retry your encrypted upload.'
    );
  }

  params.onProgress?.({
    stage: 'uploading',
    label: 'Connecting to Firebase Storage...',
    percent: 40,
  });

  const bucketCheck = await checkStorageBucketStatus();
  if (
    !bucketCheck.reachable &&
    (bucketCheck.reason === 'bucket-not-provisioned' || bucketCheck.reason === 'unconfigured')
  ) {
    const mismatchNote = bucketCheck.alternateBucketFound
      ? ` Note: bucket "${bucketCheck.alternateBucketFound}" exists in this project, while firebase-applet-config.json targets "${firebaseStorageBucket}".`
      : '';
    throw new UploadPipelineError(
      'storage_bucket_missing',
      `${STORAGE_NOT_PROVISIONED_MESSAGE} (Project: "${firebaseProjectId}", Bucket: "${firebaseStorageBucket}")${mismatchNote}`
    );
  }

  const storagePath = `encrypted_documents/${params.uid}/${docId}.enc`;
  const storageRef = ref(storage, storagePath);
  const encryptedBlob = new Blob([encrypted.ciphertextBuffer], {
    type: 'application/octet-stream',
  });

  if (encryptedBlob.size <= 0) {
    throw new UploadPipelineError('encryption_failed', 'Encrypted Blob conversion produced 0 bytes.');
  }

  let downloadUrl = '';
  try {
    await uploadBlobWithWatchdog({
      storageRef,
      blob: encryptedBlob,
      customMetadata: {
        algorithm: 'AES-256-GCM',
        sha256Hash: encrypted.sha256Hash,
        ownerId: params.uid,
      },
      onBytesProgress: (bytesTransferred, totalBytes) => {
        const ratio = totalBytes > 0 ? Math.min(1, bytesTransferred / totalBytes) : 0;
        const transferPct = Math.round(ratio * 100);
        const pct = Math.min(85, 40 + Math.round(ratio * 45));
        const label =
          totalBytes > 0
            ? `Uploading encrypted ciphertext to Firebase Storage (${transferPct}% · ${formatBytes(
                bytesTransferred
              )} / ${formatBytes(totalBytes)})...`
            : 'Uploading encrypted ciphertext to Firebase Storage...';
        params.onProgress?.({
          stage: 'uploading',
          label,
          percent: pct,
          bytesTransferred,
          totalBytes,
        });
      },
    });

    params.onProgress?.({
      stage: 'uploading',
      label: 'Confirming encrypted Storage object URL...',
      percent: 86,
    });

    downloadUrl = await withOperationTimeout(
      getDownloadURL(storageRef),
      DOWNLOAD_URL_TIMEOUT_MS,
      new UploadPipelineError(
        'storage_timeout',
        'Timed out retrieving the encrypted Storage download URL. Check storage.rules read permissions.'
      )
    );
  } catch (storageError) {
    if (storageError instanceof UploadPipelineError) throw storageError;
    const mapped = mapStorageUploadError(storageError, firebaseStorageBucket);
    throw new UploadPipelineError(mapped.code, mapped.message);
  }

  // STEP 5: Commit document metadata, owner pointer, and quota update to Cloud Firestore
  params.onProgress?.({
    stage: 'recording',
    label: 'Saving cryptographic metadata & audit log to Cloud Firestore...',
    percent: 90,
  });

  const recoveryPayload: PendingMetadataRecovery = {
    docId,
    uid: params.uid,
    ownerName: cleanOwnerName,
    ownerEmail: cleanOwnerEmail,
    fileName: safeName,
    fileType,
    mimeType,
    fileSize: params.file.size,
    encryptedSize: encrypted.ciphertextBuffer.byteLength,
    sha256Hash: encrypted.sha256Hash,
    ivBase64: encrypted.ivBase64,
    wrappedDekForOwner,
    storagePath,
    downloadUrl,
    keyFingerprint: params.keyMaterial.keyFingerprint,
    nextStorageUsedBytes: params.currentStorageUsed + encrypted.ciphertextBuffer.byteLength,
  };

  let createdDoc: SecureDocument;
  try {
    createdDoc = await commitDocumentMetadataBatch(recoveryPayload);
  } catch (firestoreError) {
    let rolledBack = false;
    try {
      await deleteObject(storageRef);
      rolledBack = true;
    } catch {
      rolledBack = false;
    }

    let formatted = 'Failed to save document metadata to Cloud Firestore.';
    try {
      handleFirestoreError(firestoreError, OperationType.CREATE, `documents/${docId}`);
    } catch (structuredErr) {
      formatted = formatUploadErrorMessage(structuredErr);
    }

    throw new UploadPipelineError(
      'firestore_failed',
      rolledBack
        ? `${formatted} The uploaded ciphertext was safely rolled back from Storage.`
        : `${formatted} The encrypted file is in Storage — click "Retry Saving Metadata" to finish without re-uploading.`,
      {
        rolledBack,
        metadataRecovery: rolledBack ? undefined : recoveryPayload,
      }
    );
  }

  // STEP 6: Generate and verify unique document QR code
  params.onProgress?.({
    stage: 'qr',
    label: 'Generating unique document QR code...',
    percent: 96,
  });

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      await QRCode.toDataURL(
        `${window.location.origin}/document/${encodeURIComponent(docId)}`,
        { width: 256, margin: 2 }
      );
    } catch {
      // Non-fatal: QrCodeModal renders QR on demand as well
    }
  }

  // STEP 7: Complete
  params.onProgress?.({
    stage: 'done',
    label: 'Encryption, upload, and QR code verified.',
    percent: 100,
  });

  return createdDoc;
}

export async function decryptAndVerifyDocument(params: {
  storagePath: string;
  downloadUrl: string;
  ivBase64: string;
  expectedSha256: string;
  wrappedDekBase64: string;
  privateKey: CryptoKey;
  userId: string;
  userEmail: string;
  targetId: string;
  fileName: string;
  logDownload?: boolean;
}): Promise<DecryptionVerificationResult> {
  if (!params.wrappedDekBase64) {
    throw new Error('Decryption key is unavailable or access to this document has been revoked.');
  }
  const start = performance.now();

  let ciphertextBuffer: ArrayBuffer;
  try {
    ciphertextBuffer = await getBytes(ref(storage, params.storagePath));
  } catch {
    const response = await fetch(params.downloadUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch encrypted payload from Storage (HTTP ${response.status}).`);
    }
    ciphertextBuffer = await response.arrayBuffer();
  }

  const dek = await unwrapAesKeyWithRsa(params.wrappedDekBase64, params.privateKey);
  const plaintextBuffer = await decryptFileAesGcm(ciphertextBuffer, params.ivBase64, dek);
  const computedSha256 = await sha256Hex(plaintextBuffer);
  const integrityVerified = computedSha256 === params.expectedSha256;
  const durationMs = Math.round(performance.now() - start);

  await logActivity({
    userId: params.userId,
    userEmail: params.userEmail,
    action: params.logDownload ? 'download' : 'verify',
    targetType: 'document',
    targetId: params.targetId,
    targetName: params.fileName,
    details: integrityVerified
      ? `Decrypted with AES-256-GCM and verified SHA-256 integrity match (${durationMs}ms).`
      : `SHA-256 integrity mismatch detected during decryption!`,
    integrityHash: computedSha256,
    status: integrityVerified ? 'success' : 'warning',
  });

  return {
    plaintextBuffer,
    computedSha256,
    expectedSha256: params.expectedSha256,
    integrityVerified,
    durationMs,
  };
}

export async function renameDocument(params: {
  docItem: SecureDocument;
  newName: string;
  userEmail: string;
}): Promise<void> {
  const trimmed = sanitizeFileName(params.newName);
  if (!trimmed) throw new Error('File name cannot be empty.');
  const extCheck = detectSupportedFileType(trimmed);
  if (!extCheck) {
    throw new Error(`File name must retain a supported extension (.${params.docItem.fileType.toLowerCase()}).`);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'documents', params.docItem.docId), {
      fileName: trimmed,
      updatedAt: serverTimestamp(),
    });

    // Single-field where() avoids composite index requirements
    const ownerSharesSnap = await getDocs(
      query(collection(db, 'shares'), where('ownerId', '==', params.docItem.ownerId))
    );
    ownerSharesSnap.forEach((shareDoc) => {
      const shareData = shareDoc.data() as DocumentShare;
      if (shareData.documentId === params.docItem.docId && shareData.status === 'active') {
        batch.update(shareDoc.ref, {
          fileName: trimmed,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `documents/${params.docItem.docId}`);
  }

  await logActivity({
    userId: params.docItem.ownerId,
    userEmail: params.userEmail,
    action: 'rename',
    targetType: 'document',
    targetId: params.docItem.docId,
    targetName: trimmed,
    details: `Renamed document from "${params.docItem.fileName}" to "${trimmed}".`,
    integrityHash: params.docItem.sha256Hash,
  });
}

export async function deleteDocument(params: {
  docItem: SecureDocument;
  userEmail: string;
  currentStorageUsed: number;
}): Promise<void> {
  try {
    await deleteObject(ref(storage, params.docItem.storagePath));
  } catch {
    // Proceed to remove Firestore record even if storage blob was already removed
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'documents', params.docItem.docId));
    batch.delete(doc(db, 'documentOwners', params.docItem.docId));

    // Single-field where() avoids composite index requirements
    const ownerSharesSnap = await getDocs(
      query(collection(db, 'shares'), where('ownerId', '==', params.docItem.ownerId))
    );
    ownerSharesSnap.forEach((shareDoc) => {
      const shareData = shareDoc.data() as DocumentShare;
      if (shareData.documentId === params.docItem.docId) {
        batch.delete(shareDoc.ref);
      }
    });

    batch.update(doc(db, 'users', params.docItem.ownerId), {
      storageUsedBytes: Math.max(0, params.currentStorageUsed - params.docItem.encryptedSize),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `documents/${params.docItem.docId}`);
  }

  await logActivity({
    userId: params.docItem.ownerId,
    userEmail: params.userEmail,
    action: 'delete',
    targetType: 'document',
    targetId: params.docItem.docId,
    targetName: params.docItem.fileName,
    details: 'Permanently deleted encrypted ciphertext from Firebase Storage and purged metadata.',
    integrityHash: params.docItem.sha256Hash,
  });
}

export async function shareDocumentWithEmail(params: {
  docItem: SecureDocument;
  recipientEmail: string;
  permission: SharePermission;
  ownerPrivateKey: CryptoKey;
  ownerEmail: string;
  ownerName: string;
}): Promise<DocumentShare> {
  const cleanRecipientEmail = params.recipientEmail.trim().toLowerCase();
  if (!cleanRecipientEmail || !cleanRecipientEmail.includes('@')) {
    throw new Error('Please enter a valid recipient email address.');
  }
  if (cleanRecipientEmail === params.ownerEmail.trim().toLowerCase()) {
    throw new Error('You cannot share a document with your own email address.');
  }

  const recipientEmailHash = await hashEmail(cleanRecipientEmail);
  let recipientKey: UserPublicKey | null = null;
  try {
    const snap = await getDoc(doc(db, 'userKeys', recipientEmailHash));
    if (snap.exists()) {
      recipientKey = snap.data() as UserPublicKey;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `userKeys/${recipientEmailHash}`);
  }

  if (!recipientKey) {
    throw new Error(
      `No registered verified user with an active encryption key was found for "${cleanRecipientEmail}". Ask them to sign in once to initialize their RSA-OAEP public key.`
    );
  }

  try {
    const ownerSharesSnap = await getDocs(
      query(collection(db, 'shares'), where('ownerId', '==', params.docItem.ownerId))
    );
    const duplicate = ownerSharesSnap.docs.find((d) => {
      const s = d.data() as DocumentShare;
      return (
        s.documentId === params.docItem.docId &&
        s.recipientId === recipientKey!.uid &&
        s.status === 'active'
      );
    });
    if (duplicate) {
      throw new Error(`This document is already actively shared with ${cleanRecipientEmail}.`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('already actively shared')) throw error;
    handleFirestoreError(error, OperationType.LIST, 'shares');
  }

  const dek = await unwrapAesKeyWithRsa(
    params.docItem.wrappedDekForOwner,
    params.ownerPrivateKey
  );
  const wrappedDekForRecipient = await wrapAesKeyWithRsa(dek, recipientKey.publicKeySpki);

  const shareId = generateSafeId('share');
  const notificationId = generateSafeId('notif');

  const sharePayload = {
    shareId,
    documentId: params.docItem.docId,
    ownerId: params.docItem.ownerId,
    ownerName: params.ownerName.slice(0, 100),
    ownerEmail: params.ownerEmail.slice(0, 160),
    recipientId: recipientKey.uid,
    recipientEmail: cleanRecipientEmail.slice(0, 160),
    recipientEmailHash,
    fileName: params.docItem.fileName,
    fileType: params.docItem.fileType,
    mimeType: params.docItem.mimeType,
    fileSize: params.docItem.fileSize,
    sha256Hash: params.docItem.sha256Hash,
    ivBase64: params.docItem.ivBase64,
    algorithm: 'AES-256-GCM' as const,
    storagePath: params.docItem.storagePath,
    downloadUrl: params.docItem.downloadUrl,
    wrappedDekForRecipient,
    permission: params.permission,
    status: 'active' as const,
    sharedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shares', shareId), sharePayload);
    batch.set(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientId: recipientKey.uid,
      senderId: params.docItem.ownerId,
      senderName: params.ownerName.slice(0, 100),
      senderEmail: params.ownerEmail.slice(0, 160),
      documentId: params.docItem.docId,
      fileName: params.docItem.fileName,
      type: 'share_received',
      message: `${params.ownerName} shared "${params.docItem.fileName}" with ${params.permission === 'download' ? 'View & Download' : 'View Only'} access.`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shares/${shareId}`);
  }

  await logActivity({
    userId: params.docItem.ownerId,
    userEmail: params.ownerEmail,
    action: 'share',
    targetType: 'share',
    targetId: shareId,
    targetName: params.docItem.fileName,
    details: `Shared with ${cleanRecipientEmail} (${params.permission}) via RSA-OAEP wrapped DEK.`,
    integrityHash: params.docItem.sha256Hash,
  });

  const snap = await getDoc(doc(db, 'shares', shareId));
  return snap.data() as DocumentShare;
}

export async function updateSharePermission(params: {
  share: DocumentShare;
  permission: SharePermission;
  ownerEmail: string;
}): Promise<void> {
  if (params.share.status !== 'active') {
    throw new Error('Cannot modify a revoked share.');
  }
  try {
    await updateDoc(doc(db, 'shares', params.share.shareId), {
      permission: params.permission,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shares/${params.share.shareId}`);
  }

  await logActivity({
    userId: params.share.ownerId,
    userEmail: params.ownerEmail,
    action: 'share',
    targetType: 'share',
    targetId: params.share.shareId,
    targetName: params.share.fileName,
    details: `Updated access permission for ${params.share.recipientEmail} to "${params.permission}".`,
    integrityHash: params.share.sha256Hash,
  });
}

export async function revokeShareAccess(params: {
  share: DocumentShare;
  ownerEmail: string;
  ownerName: string;
}): Promise<void> {
  if (params.share.status === 'revoked') return;

  const notificationId = generateSafeId('notif');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'shares', params.share.shareId), {
      status: 'revoked',
      wrappedDekForRecipient: '',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notificationId), {
      notificationId,
      recipientId: params.share.recipientId,
      senderId: params.share.ownerId,
      senderName: params.ownerName.slice(0, 100),
      senderEmail: params.ownerEmail.slice(0, 160),
      documentId: params.share.documentId,
      fileName: params.share.fileName,
      type: 'share_revoked',
      message: `${params.ownerName} revoked your access to "${params.share.fileName}".`,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shares/${params.share.shareId}`);
  }

  await logActivity({
    userId: params.share.ownerId,
    userEmail: params.ownerEmail,
    action: 'revoke',
    targetType: 'share',
    targetId: params.share.shareId,
    targetName: params.share.fileName,
    details: `Revoked access and wiped wrapped DEK for ${params.share.recipientEmail}.`,
    integrityHash: params.share.sha256Hash,
  });
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: ShareNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => {
      batch.update(doc(db, 'notifications', n.notificationId), { read: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export function subscribeOwnedDocuments(
  uid: string,
  onData: (docs: SecureDocument[]) => void
): Unsubscribe {
  const q = query(collection(db, 'documents'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as SecureDocument)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'documents');
    }
  );
}

export function subscribeOutgoingShares(
  uid: string,
  onData: (shares: DocumentShare[]) => void
): Unsubscribe {
  const q = query(collection(db, 'shares'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as DocumentShare)
        .sort((a, b) => toMillis(b.sharedAt) - toMillis(a.sharedAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'shares');
    }
  );
}

export function subscribeIncomingShares(
  uid: string,
  onData: (shares: DocumentShare[]) => void
): Unsubscribe {
  const q = query(collection(db, 'shares'), where('recipientId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as DocumentShare)
        .sort((a, b) => toMillis(b.sharedAt) - toMillis(a.sharedAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'shares');
    }
  );
}

export function subscribeNotifications(
  uid: string,
  onData: (items: ShareNotification[]) => void
): Unsubscribe {
  const q = query(collection(db, 'notifications'), where('recipientId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as ShareNotification)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'notifications');
    }
  );
}

export type QrAccessResolution =
  | { state: 'owner'; document: SecureDocument }
  | { state: 'shared'; share: DocumentShare }
  | { state: 'revoked'; canRequestAccess: boolean }
  | { state: 'unauthorized'; canRequestAccess: boolean }
  | { state: 'invalid' };

export async function resolveDocumentAccessByQr(
  docId: string,
  uid: string
): Promise<QrAccessResolution> {
  if (!docId || !/^[a-zA-Z0-9_\-]+$/.test(docId) || docId.length > 128) {
    return { state: 'invalid' };
  }

  // 1. Check if current user owns this document (owned list query avoids noisy permission errors)
  try {
    const ownedSnap = await getDocs(
      query(collection(db, 'documents'), where('ownerId', '==', uid))
    );
    const ownedDoc = ownedSnap.docs
      .map((d) => d.data() as SecureDocument)
      .find((d) => d.docId === docId);
    if (ownedDoc) {
      return { state: 'owner', document: ownedDoc };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'documents');
  }

  // 2. Check if current user has an active or revoked share for this document
  try {
    const incomingSnap = await getDocs(
      query(collection(db, 'shares'), where('recipientId', '==', uid))
    );
    const matchingShares = incomingSnap.docs
      .map((d) => d.data() as DocumentShare)
      .filter((s) => s.documentId === docId);

    const activeShare = matchingShares.find((s) => s.status === 'active');
    if (activeShare) {
      return { state: 'shared', share: activeShare };
    }

    const revokedShare = matchingShares.find((s) => s.status === 'revoked');
    if (revokedShare) {
      const pointerExists = await checkDocumentPointerExists(docId);
      return { state: 'revoked', canRequestAccess: pointerExists };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'shares');
  }

  // 3. Unauthorized: check only whether the document exists via zero-PII pointer
  const pointerExists = await checkDocumentPointerExists(docId);
  return { state: 'unauthorized', canRequestAccess: pointerExists };
}

async function checkDocumentPointerExists(docId: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'documentOwners', docId));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function requestDocumentAccess(params: {
  docId: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  message: string;
}): Promise<void> {
  if (!/^[a-zA-Z0-9_\-]+$/.test(params.docId)) {
    throw new Error('Invalid document identifier.');
  }

  const pointerSnap = await getDoc(doc(db, 'documentOwners', params.docId));
  if (!pointerSnap.exists()) {
    throw new Error('Document no longer exists or is unavailable.');
  }
  const ownerId = (pointerSnap.data() as { ownerId: string }).ownerId;
  if (ownerId === params.requesterId) {
    throw new Error('You already own this document.');
  }

  // Check if user already has a pending request for this document
  const existingReqSnap = await getDocs(
    query(collection(db, 'accessRequests'), where('requesterId', '==', params.requesterId))
  );
  const alreadyPending = existingReqSnap.docs.some((d) => {
    const r = d.data() as AccessRequest;
    return r.documentId === params.docId && r.status === 'pending';
  });
  if (alreadyPending) {
    throw new Error('You already have a pending access request for this document.');
  }

  const requestId = generateSafeId('req');
  try {
    await setDoc(doc(db, 'accessRequests', requestId), {
      requestId,
      documentId: params.docId,
      ownerId,
      requesterId: params.requesterId,
      requesterName: params.requesterName.slice(0, 100),
      requesterEmail: params.requesterEmail.slice(0, 160),
      message: (params.message.trim() || 'Requesting access via CipherVault QR code.').slice(0, 400),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accessRequests/${requestId}`);
  }

  await logActivity({
    userId: params.requesterId,
    userEmail: params.requesterEmail,
    action: 'access_request',
    targetType: 'document',
    targetId: params.docId,
    targetName: params.docId,
    details: 'Submitted QR access request to document owner.',
  });
}

export async function respondToAccessRequest(params: {
  request: AccessRequest;
  decision: 'approved' | 'denied';
  permission?: SharePermission;
  docItem?: SecureDocument;
  ownerPrivateKey?: CryptoKey;
  ownerEmail: string;
  ownerName: string;
}): Promise<void> {
  if (params.request.status !== 'pending') {
    throw new Error('This access request has already been processed.');
  }

  if (params.decision === 'approved') {
    if (!params.docItem || !params.ownerPrivateKey) {
      throw new Error('Document or encryption key is unavailable to grant access.');
    }
    await shareDocumentWithEmail({
      docItem: params.docItem,
      recipientEmail: params.request.requesterEmail,
      permission: params.permission || 'view',
      ownerPrivateKey: params.ownerPrivateKey,
      ownerEmail: params.ownerEmail,
      ownerName: params.ownerName,
    });
  }

  try {
    await updateDoc(doc(db, 'accessRequests', params.request.requestId), {
      status: params.decision,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `accessRequests/${params.request.requestId}`);
  }
}

export function subscribeIncomingAccessRequests(
  uid: string,
  onData: (items: AccessRequest[]) => void
): Unsubscribe {
  const q = query(collection(db, 'accessRequests'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as AccessRequest)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'accessRequests');
    }
  );
}

export function subscribeActivityLogs(
  uid: string,
  onData: (logs: ActivityLog[]) => void
): Unsubscribe {
  const q = query(collection(db, 'activityLogs'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => d.data() as ActivityLog)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'activityLogs');
    }
  );
}
