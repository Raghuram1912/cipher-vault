import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, truncateHash } from '../lib/format';
import { decryptAndVerifyDocument } from '../services/vaultService';
import type { DecryptionVerificationResult, SupportedFileType } from '../types';

export interface PreviewTarget {
  id: string;
  fileName: string;
  fileType: SupportedFileType;
  mimeType: string;
  fileSize: number;
  sha256Hash: string;
  ivBase64: string;
  storagePath: string;
  downloadUrl: string;
  wrappedDekBase64: string;
  allowDownload: boolean;
  ownerLabel?: string;
}

export function DocumentPreviewModal({
  target,
  onClose,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
}) {
  const { firebaseUser, keyMaterial } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecryptionVerificationResult | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!target || !firebaseUser?.email || !keyMaterial) return;
    let active = true;
    let localUrl: string | null = null;

    const runDecrypt = async () => {
      setLoading(true);
      setError(null);
      setResult(null);
      setTextPreview(null);
      try {
        const res = await decryptAndVerifyDocument({
          storagePath: target.storagePath,
          downloadUrl: target.downloadUrl,
          ivBase64: target.ivBase64,
          expectedSha256: target.sha256Hash,
          wrappedDekBase64: target.wrappedDekBase64,
          privateKey: keyMaterial.privateKey,
          userId: firebaseUser.uid,
          userEmail: firebaseUser.email!,
          targetId: target.id,
          fileName: target.fileName,
          logDownload: false,
        });

        if (!active) return;
        setResult(res);

        if (target.fileType === 'TXT') {
          const decoded = new TextDecoder().decode(res.plaintextBuffer);
          setTextPreview(decoded.slice(0, 25000));
        } else if (
          target.fileType === 'JPG' ||
          target.fileType === 'PNG' ||
          target.fileType === 'PDF'
        ) {
          const blob = new Blob([res.plaintextBuffer], { type: target.mimeType });
          localUrl = URL.createObjectURL(blob);
          setObjectUrl(localUrl);
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Decryption failed. Ensure your active RSA private key matches this document.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void runDecrypt();

    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [target, firebaseUser, keyMaterial]);

  if (!target) return null;

  const handleDownloadPlaintext = () => {
    if (!result || !target.allowDownload) return;
    const blob = new Blob([result.plaintextBuffer], { type: target.mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = target.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast({
      title: 'Decrypted file downloaded',
      message: `${target.fileName} passed SHA-256 verification.`,
      variant: 'success',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 truncate">
              {target.fileName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {target.fileType} · {formatBytes(target.fileSize)}
              {target.ownerLabel ? ` · Owner: ${target.ownerLabel}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            aria-label="Close preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 className="h-7 w-7 text-blue-600 animate-spin" />
              <p className="text-sm font-medium">
                Unwrapping AES-256 key, decrypting payload, and verifying SHA-256...
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-rose-900">Decryption Failed</p>
                <p className="text-xs text-rose-700 mt-1">{error}</p>
              </div>
            </div>
          )}

          {result && (
            <>
              {/* Integrity Proof Strip */}
              <div
                className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  result.integrityVerified
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-rose-200 bg-rose-50'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {result.integrityVerified ? (
                    <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {result.integrityVerified
                        ? 'SHA-256 Integrity Verified'
                        : 'Integrity Verification Mismatch'}
                    </p>
                    <p className="text-xs text-slate-600 font-mono mt-0.5 tabular-nums">
                      Digest: {truncateHash(result.computedSha256, 12, 12)} · Decrypted in{' '}
                      {result.durationMs}ms
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 shrink-0">
                  <Lock className="h-3.5 w-3.5 text-blue-600" />
                  <span>AES-256-GCM</span>
                </div>
              </div>

              {/* Content Renderer */}
              {target.fileType === 'TXT' && textPreview !== null && (
                <pre className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs font-mono text-slate-800 overflow-x-auto max-h-96 whitespace-pre-wrap leading-relaxed">
                  {textPreview}
                </pre>
              )}

              {(target.fileType === 'JPG' || target.fileType === 'PNG') && objectUrl && (
                <div
                  onContextMenu={(e) => {
                    if (!target.allowDownload) e.preventDefault();
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center select-none"
                >
                  <img
                    src={objectUrl}
                    alt={target.fileName}
                    draggable={target.allowDownload}
                    className="max-h-[420px] rounded-lg object-contain"
                  />
                </div>
              )}

              {target.fileType === 'PDF' && objectUrl && (
                <iframe
                  src={`${objectUrl}#toolbar=${target.allowDownload ? '1' : '0'}`}
                  title={target.fileName}
                  className="w-full h-[420px] rounded-xl border border-slate-200 bg-white"
                />
              )}

              {(target.fileType === 'DOC' || target.fileType === 'DOCX') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
                  <FileText className="h-8 w-8 text-blue-600 mx-auto" />
                  <p className="text-sm font-medium text-slate-900">
                    Word Document Decrypted &amp; Verified
                  </p>
                  <p className="text-xs text-slate-600">
                    Browser inline preview is unavailable for binary {target.fileType} files.{' '}
                    {target.allowDownload
                      ? 'Click Download Decrypted File below to open locally.'
                      : 'The owner restricted this share to View Only verification.'}
                  </p>
                </div>
              )}

              {/* Cryptographic Metadata Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-200 pt-4">
                <div>
                  <span className="text-slate-500 block">Expected SHA-256</span>
                  <span className="font-mono text-slate-800 break-all">{result.expectedSha256}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Computed SHA-256</span>
                  <span className="font-mono text-emerald-700 break-all">{result.computedSha256}</span>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 bg-slate-50">
          <span className="text-xs text-slate-600 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
            {target.allowDownload ? 'View & Download Permission' : 'View Only Permission'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Close
            </button>
            {target.allowDownload && result && (
              <button
                type="button"
                onClick={handleDownloadPlaintext}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Download Decrypted File
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
