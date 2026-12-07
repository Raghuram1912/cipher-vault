/**
 * Client-Side Web Crypto API Cryptography Engine
 * Implements:
 * - AES-256-GCM authenticated symmetric file encryption with unique 96-bit IV per operation
 * - SHA-256 cryptographic hashing for end-to-end file integrity verification
 * - RSA-OAEP-2048 asymmetric key wrapping for zero-knowledge multi-user sharing
 * - PBKDF2-SHA256 + AES-256-GCM passphrase wrapping for encrypted private key backup
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function formatCryptoError(error: unknown, fallback = 'Cryptographic operation failed.'): string {
  if (error instanceof DOMException && error.name === 'OperationError') {
    return 'Cryptographic authentication failed: decryption key mismatch, modified IV, or corrupted ciphertext.';
  }
  if (error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

export async function sha256Hex(input: ArrayBuffer | string): Promise<string> {
  const data = typeof input === 'string' ? textEncoder.encode(input) : input;
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return bufferToHex(digest);
}

export async function hashEmail(email: string): Promise<string> {
  return sha256Hex(email.trim().toLowerCase());
}

export function isWebCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto && window.crypto.subtle);
}

// Generate a random 256-bit AES-GCM Data Encryption Key (DEK)
export async function generateAesGcmKey(): Promise<CryptoKey> {
  return window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

// Generate a unique 96-bit (12-byte) Initialization Vector per encryption operation
export function generateUniqueIv(): Uint8Array {
  return window.crypto.getRandomValues(new Uint8Array(12));
}

export interface EncryptedFilePayload {
  ciphertextBuffer: ArrayBuffer;
  ivBase64: string;
  sha256Hash: string;
  dek: CryptoKey;
}

export async function encryptFileAesGcm(plaintextBuffer: ArrayBuffer): Promise<EncryptedFilePayload> {
  const sha256Hash = await sha256Hex(plaintextBuffer);
  const dek = await generateAesGcmKey();
  const iv = generateUniqueIv();

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: new Uint8Array(iv),
      tagLength: 128,
    },
    dek,
    plaintextBuffer
  );

  return {
    ciphertextBuffer,
    ivBase64: arrayBufferToBase64(iv),
    sha256Hash,
    dek,
  };
}

export async function decryptFileAesGcm(
  ciphertextBuffer: ArrayBuffer,
  ivBase64: string,
  dek: CryptoKey
): Promise<ArrayBuffer> {
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  try {
    return await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        tagLength: 128,
      },
      dek,
      ciphertextBuffer
    );
  } catch (err) {
    throw new Error(formatCryptoError(err, 'AES-256-GCM decryption failed.'));
  }
}

export interface GeneratedRsaKeyPair {
  publicKeySpki: string;
  privateKey: CryptoKey;
  keyFingerprint: string;
}

export async function generateRsaKeyPair(): Promise<GeneratedRsaKeyPair> {
  const keyPair = await window.crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['wrapKey', 'unwrapKey']
  );

  const spkiBuffer = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeySpki = arrayBufferToBase64(spkiBuffer);
  const spkiDigest = await sha256Hex(spkiBuffer);
  const keyFingerprint = spkiDigest.slice(0, 16).toUpperCase();

  return {
    publicKeySpki,
    privateKey: keyPair.privateKey,
    keyFingerprint,
  };
}

export async function importPublicKeySpki(publicKeySpki: string): Promise<CryptoKey> {
  const spkiBuffer = base64ToArrayBuffer(publicKeySpki);
  return window.crypto.subtle.importKey(
    'spki',
    spkiBuffer,
    {
      name: 'RSA-OAEP',
      hash: 'SHA-256',
    },
    true,
    ['wrapKey']
  );
}

export async function wrapAesKeyWithRsa(
  dek: CryptoKey,
  recipientPublicKeySpki: string
): Promise<string> {
  const publicKey = await importPublicKeySpki(recipientPublicKeySpki);
  const wrappedBuffer = await window.crypto.subtle.wrapKey('raw', dek, publicKey, {
    name: 'RSA-OAEP',
  });
  return arrayBufferToBase64(wrappedBuffer);
}

export async function unwrapAesKeyWithRsa(
  wrappedKeyBase64: string,
  privateKey: CryptoKey
): Promise<CryptoKey> {
  const wrappedBuffer = base64ToArrayBuffer(wrappedKeyBase64);
  try {
    return await window.crypto.subtle.unwrapKey(
      'raw',
      wrappedBuffer,
      privateKey,
      { name: 'RSA-OAEP' },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  } catch (err) {
    throw new Error(
      formatCryptoError(err, 'Unable to unwrap AES-256 document key with your RSA private key.')
    );
  }
}

// Passphrase-based key wrapping using PBKDF2 (100,000 iterations) + AES-256-GCM
export async function wrapPrivateKeyWithPassphrase(
  privateKey: CryptoKey,
  passphrase: string
): Promise<{
  wrappedPrivateKeyBase64: string;
  saltBase64: string;
  ivBase64: string;
  iterations: number;
}> {
  const iterations = 100000;
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = generateUniqueIv();

  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const wrappingKey = await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey']
  );

  const wrappedBuffer = await window.crypto.subtle.wrapKey('pkcs8', privateKey, wrappingKey, {
    name: 'AES-GCM',
    iv: new Uint8Array(iv),
  });

  return {
    wrappedPrivateKeyBase64: arrayBufferToBase64(wrappedBuffer),
    saltBase64: arrayBufferToBase64(salt),
    ivBase64: arrayBufferToBase64(iv),
    iterations,
  };
}

export async function unwrapPrivateKeyWithPassphrase(
  wrappedPrivateKeyBase64: string,
  saltBase64: string,
  ivBase64: string,
  iterations: number,
  passphrase: string
): Promise<CryptoKey> {
  const salt = new Uint8Array(base64ToArrayBuffer(saltBase64));
  const iv = new Uint8Array(base64ToArrayBuffer(ivBase64));
  const wrappedBuffer = base64ToArrayBuffer(wrappedPrivateKeyBase64);

  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const unwrappingKey = await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['unwrapKey']
  );

  try {
    return await window.crypto.subtle.unwrapKey(
      'pkcs8',
      wrappedBuffer,
      unwrappingKey,
      { name: 'AES-GCM', iv },
      { name: 'RSA-OAEP', hash: 'SHA-256' },
      true,
      ['unwrapKey']
    );
  } catch (err) {
    throw new Error(formatCryptoError(err, 'Incorrect recovery passphrase.'));
  }
}

export function utf8Encode(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function utf8Decode(buffer: ArrayBuffer): string {
  return textDecoder.decode(buffer);
}
