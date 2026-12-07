import type { Timestamp } from 'firebase/firestore';

export type SupportedFileType = 'PDF' | 'DOC' | 'DOCX' | 'TXT' | 'JPG' | 'PNG';

export type SharePermission = 'view' | 'download';
export type ShareStatus = 'active' | 'revoked';
export type AccessRequestStatus = 'pending' | 'approved' | 'denied';

export type ActivityAction =
  | 'login'
  | 'register'
  | 'upload'
  | 'encrypt'
  | 'share'
  | 'download'
  | 'verify'
  | 'revoke'
  | 'delete'
  | 'rename'
  | 'key_setup'
  | 'qr_access'
  | 'access_request';

export type ActivityTargetType = 'document' | 'share' | 'auth' | 'key';
export type ActivityStatus = 'success' | 'warning' | 'denied';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  emailHash: string;
  photoURL: string;
  role: 'user';
  keyFingerprint: string;
  storageUsedBytes: number;
  createdAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
}

export interface UserPublicKey {
  uid: string;
  emailHash: string;
  displayName: string;
  publicKeySpki: string;
  keyFingerprint: string;
  updatedAt: Timestamp | Date;
}

export interface UserKeyBackup {
  ownerId: string;
  wrappedPrivateKeyBase64: string;
  saltBase64: string;
  ivBase64: string;
  iterations: number;
  keyFingerprint: string;
  updatedAt: Timestamp | Date;
}

export interface SecureDocument {
  docId: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  fileName: string;
  fileType: SupportedFileType;
  mimeType: string;
  fileSize: number;
  encryptedSize: number;
  sha256Hash: string;
  ivBase64: string;
  algorithm: 'AES-256-GCM';
  wrappedDekForOwner: string;
  storagePath: string;
  downloadUrl: string;
  qrPath?: string;
  qrCreatedAt?: Timestamp | Date;
  createdAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
}

export interface AccessRequest {
  requestId: string;
  documentId: string;
  ownerId: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  message: string;
  status: AccessRequestStatus;
  createdAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
}

export interface DocumentShare {
  shareId: string;
  documentId: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  recipientId: string;
  recipientEmail: string;
  recipientEmailHash: string;
  fileName: string;
  fileType: SupportedFileType;
  mimeType: string;
  fileSize: number;
  sha256Hash: string;
  ivBase64: string;
  algorithm: 'AES-256-GCM';
  storagePath: string;
  downloadUrl: string;
  wrappedDekForRecipient: string;
  permission: SharePermission;
  status: ShareStatus;
  sharedAt: Timestamp | Date;
  updatedAt: Timestamp | Date;
}

export interface ShareNotification {
  notificationId: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  senderEmail: string;
  documentId: string;
  fileName: string;
  type: 'share_received' | 'share_revoked';
  message: string;
  read: boolean;
  createdAt: Timestamp | Date;
}

export interface ActivityLog {
  logId: string;
  userId: string;
  userEmail: string;
  action: ActivityAction;
  targetType: ActivityTargetType;
  targetId: string;
  targetName: string;
  details: string;
  integrityHash: string;
  status: ActivityStatus;
  createdAt: Timestamp | Date;
}

export interface DecryptionVerificationResult {
  plaintextBuffer: ArrayBuffer;
  computedSha256: string;
  expectedSha256: string;
  integrityVerified: boolean;
  durationMs: number;
}
