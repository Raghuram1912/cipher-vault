import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { downloadCaseStudyReportPdf } from '../lib/caseStudyPdf';
import { isWebCryptoAvailable } from '../lib/crypto';
import { formatDateTime, truncateHash } from '../lib/format';
import { decryptAndVerifyDocument } from '../services/vaultService';
import type { DecryptionVerificationResult } from '../types';

export function SecurityCenterPage() {
  const { firebaseUser, emailVerified, keyMaterial, documents, outgoingShares, incomingShares, activityLogs } =
    useAuth();

  const [selectedDocId, setSelectedDocId] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<{
    fileName: string;
    ivBase64: string;
    result: DecryptionVerificationResult;
  } | null>(null);

  const webCryptoReady = isWebCryptoAvailable();
  const encryptedCount = documents.filter((d) => d.algorithm === 'AES-256-GCM').length;
  const hashedCount = documents.filter((d) => d.sha256Hash.length === 64).length;
  const securityEvents = activityLogs.filter((l) =>
    ['encrypt', 'verify', 'revoke', 'key_setup', 'login', 'register', 'qr_access', 'access_request'].includes(
      l.action
    )
  );

  const activeDocId = selectedDocId || documents[0]?.docId || '';

  const handleRunLiveVerification = async () => {
    const docItem = documents.find((d) => d.docId === activeDocId);
    if (!docItem || !firebaseUser?.email || !keyMaterial) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await decryptAndVerifyDocument({
        storagePath: docItem.storagePath,
        downloadUrl: docItem.downloadUrl,
        ivBase64: docItem.ivBase64,
        expectedSha256: docItem.sha256Hash,
        wrappedDekBase64: docItem.wrappedDekForOwner,
        privateKey: keyMaterial.privateKey,
        userId: firebaseUser.uid,
        userEmail: firebaseUser.email,
        targetId: docItem.docId,
        fileName: docItem.fileName,
        logDownload: false,
      });
      setVerifyResult({
        fileName: docItem.fileName,
        ivBase64: docItem.ivBase64,
        result: res,
      });
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Integrity verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Security Center</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Live cryptographic posture, SHA-256 integrity verifier, and security architecture overview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/CipherVault_Case_Study_Report.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open 12p PDF</span>
          </a>
          <button
            type="button"
            onClick={() =>
              downloadCaseStudyReportPdf({
                userEmail: firebaseUser?.email,
                totalDocuments: documents.length,
                encryptedDocuments: encryptedCount,
                totalShares: outgoingShares.length + incomingShares.length,
                auditEvents: activityLogs.length,
                keyFingerprint: keyMaterial?.keyFingerprint,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 shadow-2xs transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="h-4 w-4 text-blue-600" />
            <span>Download Case Study PDF</span>
          </button>
        </div>
      </div>

      {/* Real Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Encryption Engine</span>
            <Lock className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2.5 text-base font-semibold text-slate-900">
            {webCryptoReady ? 'AES-256-GCM Active' : 'Unavailable'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {encryptedCount} of {documents.length} files encrypted
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>File Integrity</span>
            <Fingerprint className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2.5 text-base font-semibold text-slate-900 tabular-nums">
            {hashedCount} / {documents.length} Digests
          </p>
          <p className="mt-1 text-xs text-slate-500">SHA-256 checksums recorded</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Authentication</span>
            <UserCheck className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2.5 text-base font-semibold text-slate-900">
            {emailVerified ? 'Verified Session' : 'Unverified'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {firebaseUser?.email || 'No active user'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Asymmetric Keypair</span>
            <KeyRound className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2.5 text-base font-semibold text-slate-900">
            {keyMaterial ? 'RSA-OAEP-2048 Ready' : 'Locked'}
          </p>
          <p className="mt-1 text-xs font-mono text-slate-500 truncate tabular-nums">
            {keyMaterial?.keyFingerprint || 'No local key'}
          </p>
        </div>
      </div>

      {/* Live On-Demand Integrity Verifier */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Live End-to-End Integrity Audit
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Downloads ciphertext from Firebase Storage, unwraps the DEK, decrypts via AES-256-GCM,
              and verifies the SHA-256 digest in real time.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={activeDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={documents.length === 0}
              aria-label="Select document to verify"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-600 focus:outline-none max-w-[240px]"
            >
              {documents.length === 0 ? (
                <option value="">No documents uploaded</option>
              ) : (
                documents.map((d) => (
                  <option key={d.docId} value={d.docId}>
                    {d.fileName}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={verifying || documents.length === 0 || !keyMaterial}
              onClick={() => void handleRunLiveVerification()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {verifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              <span>{verifying ? 'Verifying...' : 'Run Integrity Check'}</span>
            </button>
          </div>
        </div>

        {verifyError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>{verifyError}</span>
          </div>
        )}

        {verifyResult && (
          <div
            className={`rounded-xl border p-4 space-y-2.5 text-xs ${
              verifyResult.result.integrityVerified
                ? 'border-emerald-200 bg-emerald-50'
                : 'border-rose-200 bg-rose-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2
                  className={`h-4 w-4 ${
                    verifyResult.result.integrityVerified ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                />
                {verifyResult.result.integrityVerified
                  ? `Integrity Passed for "${verifyResult.fileName}"`
                  : `Tampering Detected on "${verifyResult.fileName}"`}
              </span>
              <span className="font-mono text-slate-600 tabular-nums">
                {verifyResult.result.durationMs}ms
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 font-mono text-[11px]">
              <div>
                <span className="text-slate-500 block">96-bit IV (Base64)</span>
                <span className="text-slate-800 break-all">{verifyResult.ivBase64}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Stored SHA-256</span>
                <span className="text-slate-800 break-all">
                  {truncateHash(verifyResult.result.expectedSha256, 14, 14)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Recomputed SHA-256</span>
                <span className="text-emerald-700 break-all">
                  {truncateHash(verifyResult.result.computedSha256, 14, 14)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Security Event History + Technologies Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Security Event History
            </h3>
          </div>
          {securityEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No cryptographic or authentication events recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {securityEvents.slice(0, 10).map((ev) => (
                <div key={ev.logId} className="px-6 py-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-blue-600 uppercase">
                      {ev.action}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {formatDateTime(ev.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-900 font-medium truncate">{ev.targetName}</p>
                  <p className="text-xs text-slate-500 leading-relaxed">{ev.details}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Cryptographic Architecture Explained
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-3">
              <p className="font-semibold text-blue-700">01. AES-256-GCM Client-Side Encryption</p>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Uses the browser&apos;s Web Crypto API to generate a random 256-bit symmetric Data
                Encryption Key (DEK) per file and encrypts with Galois/Counter Mode, providing both
                confidentiality and a 128-bit authentication tag.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-blue-700">02. Unique 96-Bit Initialization Vector</p>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Every encryption operation draws 12 fresh random bytes from{' '}
                <code className="font-mono text-slate-800">crypto.getRandomValues</code>, ensuring
                identical files produce completely distinct ciphertexts and preventing nonce reuse.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-blue-700">03. SHA-256 Integrity Verification</p>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Computes a 256-bit cryptographic digest of the original plaintext prior to upload
                and re-computes it after decryption to detect any bit-level corruption or tampering.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-blue-700">04. Authenticated QR Routing &amp; RSA-OAEP</p>
              <p className="mt-1 text-slate-600 leading-relaxed">
                QR codes encode only the application route (`/document/:docId`)—never encryption
                keys or storage URLs. Scanning triggers Firebase authentication, checks owner or
                share grants in Firestore, and unwraps the DEK only for authorized users.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
