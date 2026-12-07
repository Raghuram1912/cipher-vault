import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig &&
      firebaseConfig.apiKey &&
      firebaseConfig.projectId &&
      firebaseConfig.projectId !== 'remixed-project-id'
  );
}

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

export const firebaseProjectId = (firebaseConfig?.projectId ?? '').trim();
export const firebaseStorageBucket = (firebaseConfig?.storageBucket ?? '')
  .replace(/^gs:\/\//i, '')
  .trim();

if (isFirebaseConfigured()) {
  app = initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  try {
    dbInstance = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  storageInstance = firebaseStorageBucket
    ? getStorage(app, `gs://${firebaseStorageBucket}`)
    : getStorage(app);
  // Fail fast instead of stalling uploads at 42% for Firebase SDK's default 10-minute backoff.
  storageInstance.maxUploadRetryTime = 15000;
  storageInstance.maxOperationRetryTime = 15000;
}

export const firebaseApp = app;
export const auth = authInstance as Auth;
export const db = dbInstance as Firestore;
export const storage = storageInstance as FirebaseStorage;

export const STORAGE_NOT_PROVISIONED_MESSAGE =
  'Firebase Storage is not configured or the bucket does not exist. Open Firebase Console → Build → Storage → Get started, create your storage bucket, and verify your Firebase configuration.';

export function getFirebaseStorageConfigInfo(): {
  projectId: string;
  storageBucket: string;
  firestoreDatabaseId: string;
  configured: boolean;
} {
  return {
    projectId: firebaseProjectId,
    storageBucket: firebaseStorageBucket,
    firestoreDatabaseId: firebaseConfig?.firestoreDatabaseId ?? '(default)',
    configured: Boolean(isFirebaseConfigured() && firebaseStorageBucket && storageInstance),
  };
}

export async function checkStorageBucketStatus(): Promise<{
  reachable: boolean;
  status?: number;
  reason?: 'bucket-not-provisioned' | 'network' | 'unconfigured';
  alternateBucketFound?: string;
}> {
  if (!storageInstance || !firebaseStorageBucket) {
    return { reachable: false, reason: 'unconfigured' };
  }
  // Only run REST preflight against production Firebase Storage host.
  const storageHost = (storageInstance as unknown as { host?: string }).host;
  if (storageHost && storageHost !== 'firebasestorage.googleapis.com') {
    return { reachable: true };
  }

  const probeBucket = async (bucketName: string, signal: AbortSignal): Promise<number> => {
    const url = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucketName
    )}/o?maxResults=1`;
    const response = await fetch(url, { method: 'GET', signal });
    return response.status;
  };

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 5000);
  try {
    const status = await probeBucket(firebaseStorageBucket, controller.signal);
    if (status === 404) {
      let alternateBucketFound: string | undefined;
      if (firebaseProjectId && firebaseStorageBucket.endsWith('.firebasestorage.app')) {
        const legacyBucket = `${firebaseProjectId}.appspot.com`;
        try {
          const legacyStatus = await probeBucket(legacyBucket, controller.signal);
          if (legacyStatus !== 404) {
            alternateBucketFound = legacyBucket;
          }
        } catch {
          // ignore secondary probe failures
        }
      }
      return {
        reachable: false,
        status: 404,
        reason: 'bucket-not-provisioned',
        alternateBucketFound,
      };
    }
    // 200, 401, or 403 all confirm the bucket exists and is actively serving requests.
    return { reachable: true, status };
  } catch {
    return { reachable: false, reason: 'network' };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function mapStorageUploadError(error: unknown, bucket = firebaseStorageBucket): {
  code:
    | 'storage_bucket_missing'
    | 'storage_permission_denied'
    | 'storage_network_or_cors'
    | 'storage_timeout'
    | 'storage_failed';
  message: string;
} {
  const errCode = (error as { code?: string })?.code || '';
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (
    errCode === 'storage/bucket-not-found' ||
    errCode === 'storage/project-not-found' ||
    rawMessage.includes('404')
  ) {
    return {
      code: 'storage_bucket_missing',
      message: `${STORAGE_NOT_PROVISIONED_MESSAGE} (Project: "${firebaseProjectId}", Bucket: "${bucket}")`,
    };
  }
  if (errCode === 'storage/unauthorized') {
    return {
      code: 'storage_permission_denied',
      message: `Permission denied by Firebase Storage security rules (${rawMessage}). Verify your email is verified and deploy storage.rules allowing authenticated verified writes to /encrypted_documents/{userId}/{fileName} (request.auth.uid == userId, contentType == "application/octet-stream", size <= 25 MB).`,
    };
  }
  if (errCode === 'storage/unauthenticated') {
    return {
      code: 'storage_permission_denied',
      message: `Authentication required by Firebase Storage (${rawMessage}). Your session token may have expired — sign in again and retry.`,
    };
  }
  if (errCode === 'storage/retry-limit-exceeded') {
    return {
      code: 'storage_network_or_cors',
      message: `Upload could not reach Firebase Storage bucket "${bucket}" (network, CORS preflight failure, or Storage is not enabled in Firebase Console → Build → Storage → Get started).`,
    };
  }
  if (errCode === 'storage/quota-exceeded') {
    return {
      code: 'storage_failed',
      message: `Firebase Storage quota has been exceeded (${rawMessage}).`,
    };
  }
  if (errCode === 'storage/canceled') {
    return {
      code: 'storage_timeout',
      message: 'Firebase Storage upload was canceled before completion.',
    };
  }
  if (errCode === 'storage/invalid-checksum') {
    return {
      code: 'storage_failed',
      message: 'Upload checksum verification failed in transit. Please retry the upload.',
    };
  }

  return {
    code: 'storage_failed',
    message: `Firebase Storage upload failed: ${rawMessage}`,
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<{ online: boolean; error?: string }> {
  if (!dbInstance) {
    return { online: false, error: 'Firebase is not configured.' };
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await getDocFromServer(doc(dbInstance, 'test', 'connection'));
      return { online: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const isOffline = msg.includes('the client is offline') || msg.includes('unavailable');
      if (isOffline && attempt === 0) {
        // Give auto-detect long polling a brief moment on initial page boot before logging an error.
        await new Promise((resolve) => globalThis.setTimeout(resolve, 1200));
        continue;
      }
      if (isOffline) {
        console.error('Please check your Firebase configuration.');
        return { online: false, error: 'Firestore client is offline. Verify Firebase configuration.' };
      }
      // A permission-denied response on the locked test document confirms server connectivity.
      return { online: true };
    }
  }
  return { online: true };
}

void testConnection();
