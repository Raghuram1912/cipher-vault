/**
 * Wrapped IndexedDB Keystore
 * - Never writes plaintext private keys to localStorage, Firestore, or Storage.
 * - Uses a non-extractable (extractable: false) AES-256-GCM device key stored natively
 *   in IndexedDB to wrap the user's RSA-OAEP private key before persisting it.
 */

import { arrayBufferToBase64, base64ToArrayBuffer, generateUniqueIv } from './crypto';

export interface StoredUserKeyMaterial {
  uid: string;
  publicKeySpki: string;
  privateKey: CryptoKey;
  keyFingerprint: string;
  createdAt: string;
}

interface PersistedWrappedKeyRecord {
  uid: string;
  publicKeySpki: string;
  wrappedPrivateKeyBase64: string;
  ivBase64: string;
  keyFingerprint: string;
  createdAt: string;
}

const DB_NAME = 'ciphervault_keystore_v2';
const KEY_STORE = 'wrapped_rsa_keys';
const DEVICE_KEY_STORE = 'device_wrapping_keys';
const DEVICE_KEY_ID = 'local_device_kek';
const DB_VERSION = 1;

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE, { keyPath: 'uid' });
      }
      if (!db.objectStoreNames.contains(DEVICE_KEY_STORE)) {
        db.createObjectStore(DEVICE_KEY_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getOrCreateDeviceWrappingKey(db: IDBDatabase): Promise<CryptoKey> {
  const existing = await new Promise<CryptoKey | null>((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEY_STORE, 'readonly');
    const req = tx.objectStore(DEVICE_KEY_STORE).get(DEVICE_KEY_ID);
    req.onsuccess = () => resolve((req.result as { id: string; key: CryptoKey } | undefined)?.key || null);
    req.onerror = () => reject(req.error);
  });

  if (existing) return existing;

  // Non-extractable device AES-256-GCM key: raw bytes cannot be read via JS
  const deviceKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  );

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEY_STORE, 'readwrite');
    tx.objectStore(DEVICE_KEY_STORE).put({ id: DEVICE_KEY_ID, key: deviceKey });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return deviceKey;
}

export async function saveLocalKeyMaterial(record: StoredUserKeyMaterial): Promise<void> {
  const db = await openKeystoreDb();
  try {
    const deviceKey = await getOrCreateDeviceWrappingKey(db);
    const iv = generateUniqueIv();
    const wrappedBuffer = await window.crypto.subtle.wrapKey('pkcs8', record.privateKey, deviceKey, {
      name: 'AES-GCM',
      iv: new Uint8Array(iv),
    });

    const persisted: PersistedWrappedKeyRecord = {
      uid: record.uid,
      publicKeySpki: record.publicKeySpki,
      wrappedPrivateKeyBase64: arrayBufferToBase64(wrappedBuffer),
      ivBase64: arrayBufferToBase64(iv),
      keyFingerprint: record.keyFingerprint,
      createdAt: record.createdAt,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE, 'readwrite');
      tx.objectStore(KEY_STORE).put(persisted);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function getLocalKeyMaterial(uid: string): Promise<StoredUserKeyMaterial | null> {
  const db = await openKeystoreDb();
  try {
    const record = await new Promise<PersistedWrappedKeyRecord | null>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE, 'readonly');
      const req = tx.objectStore(KEY_STORE).get(uid);
      req.onsuccess = () => resolve((req.result as PersistedWrappedKeyRecord) || null);
      req.onerror = () => reject(req.error);
    });

    if (!record) return null;

    const deviceKey = await getOrCreateDeviceWrappingKey(db);
    const privateKey = await window.crypto.subtle.unwrapKey(
      'pkcs8',
      base64ToArrayBuffer(record.wrappedPrivateKeyBase64),
      deviceKey,
      { name: 'AES-GCM', iv: new Uint8Array(base64ToArrayBuffer(record.ivBase64)) },
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      true,
      ['unwrapKey']
    );

    return {
      uid: record.uid,
      publicKeySpki: record.publicKeySpki,
      privateKey,
      keyFingerprint: record.keyFingerprint,
      createdAt: record.createdAt,
    };
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function deleteLocalKeyMaterial(uid: string): Promise<void> {
  const db = await openKeystoreDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEY_STORE, 'readwrite');
      tx.objectStore(KEY_STORE).delete(uid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
