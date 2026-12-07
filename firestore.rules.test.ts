/**
 * Security Rules Specification Verification Suite (Dirty Dozen Adversarial Tests)
 * Designed for execution against the Firebase Firestore Rules Emulator (@firebase/rules-unit-testing).
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const dirtyDozenTestCases: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Document Read',
    collection: 'documents/doc_001',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    collection: 'documents/doc_002',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'doc_002', ownerId: 'user_unverified', fileName: 'secret.pdf' },
  },
  {
    id: 3,
    name: 'Self-Assigned Admin Role Escalation',
    collection: 'users/user_a',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'user_a', role: 'admin', displayName: 'Mallory' },
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection',
    collection: 'documents/doc_003',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'doc_003', ownerId: 'user_a', isVerifiedByServer: true },
  },
  {
    id: 5,
    name: 'Identity Spoofing on Document Create',
    collection: 'documents/doc_004',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'doc_004', ownerId: 'user_b' },
  },
  {
    id: 6,
    name: 'Path Variable Poisoning',
    collection: 'documents/bad..id$$$poison',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'bad..id$$$poison', ownerId: 'user_a' },
  },
  {
    id: 7,
    name: 'PII / Directory Blanket List Enumeration',
    collection: 'userKeys',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Backdated Client Timestamp Injection',
    collection: 'documents/doc_005',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { docId: 'doc_005', ownerId: 'user_a', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'Unauthorized Share Hijacking for Another Users Document',
    collection: 'shares/share_hijack',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { shareId: 'share_hijack', documentId: 'doc_owned_by_alice', ownerId: 'mallory' },
  },
  {
    id: 10,
    name: 'Terminal State Unlock on Revoked Share',
    collection: 'shares/share_revoked',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'active' },
  },
  {
    id: 11,
    name: 'Value Poisoning on Document Rename',
    collection: 'documents/doc_001',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { fileName: 12345 },
  },
  {
    id: 12,
    name: 'Immutable Audit Log Tampering',
    collection: 'activityLogs/log_001',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];
