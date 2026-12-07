import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Loader2,
  Lock,
  Printer,
  QrCode,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { buildDocumentQrUrl, downloadQrPng, QrCodeGraphic } from '../components/QrCodeGraphic';
import { QrCodeModal } from '../components/QrCodeModal';
import { Link } from '../components/Router';
import { ShareModal } from '../components/ShareModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime, truncateHash } from '../lib/format';
import {
  decryptAndVerifyDocument,
  logActivity,
  requestDocumentAccess,
  resolveDocumentAccessByQr,
  type QrAccessResolution,
} from '../services/vaultService';
import type { DecryptionVerificationResult, SecureDocument } from '../types';

export function DocumentDetailsPage({ docId }: { docId: string }) {
  const { firebaseUser, profile, keyMaterial, isDemoMode, documents } = useAuth();
  const { showToast } = useToast();

  const [resolution, setResolution] = useState<QrAccessResolution | null>(null);
  const [resolving, setResolving] = useState(true);

  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<DecryptionVerificationResult | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [shareModalTarget, setShareModalTarget] = useState<SecureDocument | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState(false);

  // Access request form for unauthorized users
  const [requestMessage, setRequestMessage] = useState('');
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestSent, setRequestSent] = useState(false);

  const loggedAccessDocRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadAccess = async () => {
      if (!firebaseUser) {
        if (isDemoMode) {
          const localDoc = documents.find((d) => d.docId === docId);
          setResolution(localDoc ? { state: 'owner', document: localDoc } : { state: 'invalid' });
          setResolving(false);
        }
        return;
      }

      setResolving(true);
      setVerifyResult(null);
      setDecryptError(null);
      setTextPreview(null);
      setObjectUrl(null);
      setRequestSent(false);

      try {
        const res = await resolveDocumentAccessByQr(docId, firebaseUser.uid);
        if (!active) return;
        setResolution(res);

        if (
          (res.state === 'owner' || res.state === 'shared') &&
          firebaseUser.email &&
          loggedAccessDocRef.current !== docId
        ) {
          loggedAccessDocRef.current = docId;
          const fileName = res.state === 'owner' ? res.document.fileName : res.share.fileName;
          const sha256Hash = res.state === 'owner' ? res.document.sha256Hash : res.share.sha256Hash;
          void logActivity({
            userId: firebaseUser.uid,
            userEmail: firebaseUser.email,
            action: 'qr_access',
            targetType: 'document',
            targetId: docId,
            targetName: fileName,
            details: `Opened document securely via QR link (${res.state === 'owner' ? 'Owner' : res.share.permission}).`,
            integrityHash: sha256Hash,
          });
        }
      } catch (err) {
        if (!active) return;
        setResolution({ state: 'unauthorized', canRequestAccess: false });
        showToast({
          title: 'Access check failed',
          message: err instanceof Error ? err.message : 'Could not verify document permissions.',
          variant: 'error',
        });
      } finally {
        if (active) setResolving(false);
      }
    };

    void loadAccess();

    return () => {
      active = false;
    };
  }, [docId, firebaseUser, isDemoMode, documents, showToast]);

  // Automatically decrypt & verify SHA-256 for preview when authorized & keyMaterial is unlocked
  useEffect(() => {
    if (!resolution || (resolution.state !== 'owner' && resolution.state !== 'shared')) return;
    if (!firebaseUser?.email || !keyMaterial) return;

    let active = true;
    let localUrl: string | null = null;

    const meta =
      resolution.state === 'owner'
        ? {
            id: resolution.document.docId,
            fileName: resolution.document.fileName,
            fileType: resolution.document.fileType,
            mimeType: resolution.document.mimeType,
            sha256Hash: resolution.document.sha256Hash,
            ivBase64: resolution.document.ivBase64,
            storagePath: resolution.document.storagePath,
            downloadUrl: resolution.document.downloadUrl,
            wrappedDekBase64: resolution.document.wrappedDekForOwner,
          }
        : {
            id: resolution.share.documentId,
            fileName: resolution.share.fileName,
            fileType: resolution.share.fileType,
            mimeType: resolution.share.mimeType,
            sha256Hash: resolution.share.sha256Hash,
            ivBase64: resolution.share.ivBase64,
            storagePath: resolution.share.storagePath,
            downloadUrl: resolution.share.downloadUrl,
            wrappedDekBase64: resolution.share.wrappedDekForRecipient,
          };

    const runVerifyAndPreview = async () => {
      setDecrypting(true);
      setDecryptError(null);
      try {
        const res = await decryptAndVerifyDocument({
          storagePath: meta.storagePath,
          downloadUrl: meta.downloadUrl,
          ivBase64: meta.ivBase64,
          expectedSha256: meta.sha256Hash,
          wrappedDekBase64: meta.wrappedDekBase64,
          privateKey: keyMaterial.privateKey,
          userId: firebaseUser.uid,
          userEmail: firebaseUser.email!,
          targetId: meta.id,
          fileName: meta.fileName,
          logDownload: false,
        });

        if (!active) return;
        setVerifyResult(res);

        if (meta.fileType === 'TXT') {
          const decoded = new TextDecoder().decode(res.plaintextBuffer);
          setTextPreview(decoded.slice(0, 30000));
        } else if (meta.fileType === 'JPG' || meta.fileType === 'PNG' || meta.fileType === 'PDF') {
          const blob = new Blob([res.plaintextBuffer], { type: meta.mimeType });
          localUrl = URL.createObjectURL(blob);
          setObjectUrl(localUrl);
        }
      } catch (err) {
        if (!active) return;
        setDecryptError(
          err instanceof Error
            ? err.message
            : 'Unable to decrypt document with your active RSA private key.'
        );
      } finally {
        if (active) setDecrypting(false);
      }
    };

    void runVerifyAndPreview();

    return () => {
      active = false;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [resolution, firebaseUser, keyMaterial]);

  if (resolving) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 flex flex-col items-center justify-center gap-3 shadow-xs">
        <Loader2 className="h-7 w-7 text-blue-600 animate-spin" />
        <p className="text-sm font-medium text-slate-700">
          Verifying authentication and document permissions...
        </p>
      </div>
    );
  }

  // Unauthorized / Revoked / Invalid States — ZERO private metadata exposed
  if (
    !resolution ||
    resolution.state === 'unauthorized' ||
    resolution.state === 'revoked' ||
    resolution.state === 'invalid'
  ) {
    const canRequest =
      (resolution?.state === 'unauthorized' || resolution?.state === 'revoked') &&
      resolution.canRequestAccess;

    const handleSubmitRequest = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!firebaseUser?.email || !profile) return;
      setSubmittingRequest(true);
      try {
        await requestDocumentAccess({
          docId,
          requesterId: firebaseUser.uid,
          requesterName: profile.displayName,
          requesterEmail: firebaseUser.email,
          message: requestMessage,
        });
        setRequestSent(true);
        showToast({
          title: 'Access request sent',
          message: 'The document owner has been notified and can approve access in Share Documents.',
          variant: 'success',
        });
      } catch (err) {
        showToast({
          title: 'Request could not be sent',
          message: err instanceof Error ? err.message : 'Unable to send access request.',
          variant: 'error',
        });
      } finally {
        setSubmittingRequest(false);
      }
    };

    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 border border-rose-200 text-rose-600 shrink-0">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {resolution?.state === 'revoked'
                  ? 'Document Access Revoked'
                  : resolution?.state === 'invalid'
                    ? 'Document Not Found'
                    : 'Access Denied'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                {resolution?.state === 'revoked'
                  ? 'The owner has revoked your access to this document and wiped your wrapped decryption key.'
                  : resolution?.state === 'invalid'
                    ? 'This QR document link does not match an active document in CipherVault or has been deleted.'
                    : 'Your authenticated account does not have permission to view or decrypt this document. QR links never bypass access controls.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 font-mono">
            Document ID: {docId}
          </div>

          {canRequest && !requestSent && (
            <form onSubmit={handleSubmitRequest} className="space-y-3 border-t border-slate-200 pt-5">
              <label
                htmlFor="access-req-msg"
                className="block text-xs font-semibold text-slate-800"
              >
                Request Access from Owner
              </label>
              <textarea
                id="access-req-msg"
                rows={3}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder="Optional note explaining why you need access to this document..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="submit"
                disabled={submittingRequest}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {submittingRequest ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>{submittingRequest ? 'Sending Request...' : 'Request Access from Owner'}</span>
              </button>
            </form>
          )}

          {requestSent && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Your access request has been submitted. Once the owner approves and wraps the AES-256
                key for your account, this QR link will unlock automatically.
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
            <Link
              to="/documents"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to My Documents</span>
            </Link>
            <Link
              to="/shared-with-me"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <span>Shared With Me</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Authorized (Owner or Active Share)
  const isOwner = resolution.state === 'owner';
  const ownedDoc = isOwner ? resolution.document : null;
  const sharedDoc = !isOwner ? resolution.share : null;

  const docMeta = isOwner
    ? {
        docId: ownedDoc!.docId,
        fileName: ownedDoc!.fileName,
        fileType: ownedDoc!.fileType,
        mimeType: ownedDoc!.mimeType,
        fileSize: ownedDoc!.fileSize,
        ownerName: ownedDoc!.ownerName,
        ownerEmail: ownedDoc!.ownerEmail,
        dateLabel: 'Uploaded Date',
        dateValue: ownedDoc!.createdAt,
        sha256Hash: ownedDoc!.sha256Hash,
        ivBase64: ownedDoc!.ivBase64,
        algorithm: ownedDoc!.algorithm,
        storagePath: ownedDoc!.storagePath,
        downloadUrl: ownedDoc!.downloadUrl,
        wrappedDek: ownedDoc!.wrappedDekForOwner,
        allowDownload: true,
        permissionLabel: 'Owner (Full Access)',
      }
    : {
        docId: sharedDoc!.documentId,
        fileName: sharedDoc!.fileName,
        fileType: sharedDoc!.fileType,
        mimeType: sharedDoc!.mimeType,
        fileSize: sharedDoc!.fileSize,
        ownerName: sharedDoc!.ownerName,
        ownerEmail: sharedDoc!.ownerEmail,
        dateLabel: 'Shared Date',
        dateValue: sharedDoc!.sharedAt,
        sha256Hash: sharedDoc!.sha256Hash,
        ivBase64: sharedDoc!.ivBase64,
        algorithm: sharedDoc!.algorithm,
        storagePath: sharedDoc!.storagePath,
        downloadUrl: sharedDoc!.downloadUrl,
        wrappedDek: sharedDoc!.wrappedDekForRecipient,
        allowDownload: sharedDoc!.permission === 'download',
        permissionLabel:
          sharedDoc!.permission === 'download' ? 'View & Download' : 'View Only',
      };

  const qrUrl = buildDocumentQrUrl(docMeta.docId);

  const handleDownloadDocument = async () => {
    if (!docMeta.allowDownload || !firebaseUser?.email || !keyMaterial) return;
    setDownloadingFile(true);
    try {
      const activeRes =
        verifyResult ||
        (await decryptAndVerifyDocument({
          storagePath: docMeta.storagePath,
          downloadUrl: docMeta.downloadUrl,
          ivBase64: docMeta.ivBase64,
          expectedSha256: docMeta.sha256Hash,
          wrappedDekBase64: docMeta.wrappedDek,
          privateKey: keyMaterial.privateKey,
          userId: firebaseUser.uid,
          userEmail: firebaseUser.email,
          targetId: docMeta.docId,
          fileName: docMeta.fileName,
          logDownload: true,
        }));

      const blob = new Blob([activeRes.plaintextBuffer], { type: docMeta.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docMeta.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast({
        title: activeRes.integrityVerified
          ? 'Downloaded & SHA-256 Verified'
          : 'Integrity Warning',
        message: `${docMeta.fileName} passed decryption verification.`,
        variant: activeRes.integrityVerified ? 'success' : 'error',
      });
    } catch (err) {
      showToast({
        title: 'Download failed',
        message: err instanceof Error ? err.message : 'Unable to decrypt document.',
        variant: 'error',
      });
    } finally {
      setDownloadingFile(false);
    }
  };

  const handleCopyQrLink = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopiedLink(true);
      showToast({
        title: 'Document link copied',
        message: 'Only authenticated, authorized users can open this route.',
        variant: 'success',
      });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      showToast({
        title: 'Copy failed',
        message: 'Could not access clipboard.',
        variant: 'error',
      });
    }
  };

  const handleDownloadQrPng = async () => {
    setDownloadingQr(true);
    try {
      await downloadQrPng(qrUrl, docMeta.fileName);
      showToast({
        title: 'QR PNG downloaded',
        message: `Saved QR code for ${docMeta.fileName}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Download failed',
        message: err instanceof Error ? err.message : 'Unable to generate PNG.',
        variant: 'error',
      });
    } finally {
      setDownloadingQr(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={isOwner ? '/documents' : '/shared-with-me'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to {isOwner ? 'My Documents' : 'Shared With Me'}</span>
          </Link>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-slate-900 truncate">
              {docMeta.fileName}
            </h2>
            <p className="text-xs text-slate-500 truncate">
              Document ID: <span className="font-mono">{docMeta.docId}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <QrCode className="h-3.5 w-3.5 text-blue-600" />
            <span>View QR Code</span>
          </button>

          {isOwner && ownedDoc && (
            <button
              type="button"
              onClick={() => setShareModalTarget(ownedDoc)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Share2 className="h-3.5 w-3.5 text-blue-600" />
              <span>Share</span>
            </button>
          )}

          {docMeta.allowDownload && (
            <button
              type="button"
              disabled={downloadingFile || !keyMaterial}
              onClick={() => void handleDownloadDocument()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {downloadingFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Download Decrypted</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Document Metadata + Preview (Left 8) and QR Access Card (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Document Details Grid */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Document &amp; Security Metadata
              </h3>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Lock className="h-3.5 w-3.5 text-emerald-600" />
                <span>{docMeta.algorithm} Encrypted</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">File Type</span>
                <span className="font-mono font-semibold text-slate-900 mt-1 block">
                  {docMeta.fileType}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">File Size</span>
                <span className="font-mono font-semibold text-slate-900 mt-1 block tabular-nums">
                  {formatBytes(docMeta.fileSize)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">{docMeta.dateLabel}</span>
                <span className="font-medium text-slate-900 mt-1 block tabular-nums">
                  {formatDateTime(docMeta.dateValue)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Owner</span>
                <span className="font-medium text-slate-900 mt-1 block truncate">
                  {docMeta.ownerName}
                </span>
                <span className="text-[11px] text-slate-500 block truncate">
                  {docMeta.ownerEmail}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Access Permission</span>
                <span className="font-semibold text-blue-700 mt-1 block">
                  {docMeta.permissionLabel}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Integrity Status</span>
                <span className="mt-1 block font-semibold">
                  {decrypting ? (
                    <span className="text-blue-600">Verifying SHA-256...</span>
                  ) : verifyResult ? (
                    verifyResult.integrityVerified ? (
                      <span className="text-emerald-600">Verified Match</span>
                    ) : (
                      <span className="text-rose-600">Digest Mismatch</span>
                    )
                  ) : decryptError ? (
                    <span className="text-rose-600">Verification Failed</span>
                  ) : (
                    <span className="text-amber-600">Unlock Vault Key</span>
                  )}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500">Stored SHA-256 Digest</span>
                <span className="font-mono text-slate-800 break-all tabular-nums">
                  {truncateHash(docMeta.sha256Hash, 14, 14)}
                </span>
              </div>
              {verifyResult && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-500">Recomputed SHA-256 ({verifyResult.durationMs}ms)</span>
                  <span
                    className={`font-mono break-all tabular-nums ${
                      verifyResult.integrityVerified ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {truncateHash(verifyResult.computedSha256, 14, 14)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Decrypted Document Preview Panel */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Decrypted Document Preview
              </h3>
              {verifyResult?.integrityVerified && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Verified</span>
                </span>
              )}
            </div>

            {!keyMaterial && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                Your local RSA private key is currently locked. Unlock your key backup in the banner
                above or in Settings to decrypt and preview this document.
              </div>
            )}

            {decrypting && (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-600">
                <Loader2 className="h-7 w-7 text-blue-600 animate-spin" />
                <p className="text-sm font-medium">
                  Decrypting ciphertext and verifying SHA-256 digest...
                </p>
              </div>
            )}

            {decryptError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-rose-900">Decryption Failed</p>
                  <p className="text-xs text-rose-700 mt-1">{decryptError}</p>
                </div>
              </div>
            )}

            {verifyResult && (
              <>
                {docMeta.fileType === 'TXT' && textPreview !== null && (
                  <pre className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs font-mono text-slate-800 overflow-x-auto max-h-[460px] whitespace-pre-wrap leading-relaxed">
                    {textPreview}
                  </pre>
                )}

                {(docMeta.fileType === 'JPG' || docMeta.fileType === 'PNG') && objectUrl && (
                  <div
                    onContextMenu={(e) => {
                      if (!docMeta.allowDownload) e.preventDefault();
                    }}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-center select-none"
                  >
                    <img
                      src={objectUrl}
                      alt={docMeta.fileName}
                      draggable={docMeta.allowDownload}
                      className="max-h-[480px] rounded-lg object-contain"
                    />
                  </div>
                )}

                {docMeta.fileType === 'PDF' && objectUrl && (
                  <iframe
                    src={`${objectUrl}#toolbar=${docMeta.allowDownload ? '1' : '0'}`}
                    title={docMeta.fileName}
                    className="w-full h-[520px] rounded-xl border border-slate-200 bg-white"
                  />
                )}

                {(docMeta.fileType === 'DOC' || docMeta.fileType === 'DOCX') && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center space-y-2.5">
                    <FileText className="h-9 w-9 text-blue-600 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">
                      Word Document Verified &amp; Ready
                    </p>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      Inline browser rendering is not supported for binary {docMeta.fileType} files.{' '}
                      {docMeta.allowDownload
                        ? 'Use the Download Decrypted button above to open locally.'
                        : 'The owner set this permission to View Only.'}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right Column: Embedded QR Access Card */}
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col items-center text-center space-y-4">
            <div className="w-full flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-display text-sm font-semibold text-slate-900">
                QR Document Access
              </span>
              <QrCode className="h-4 w-4 text-blue-600" />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <QrCodeGraphic url={qrUrl} size={188} alt={`QR code for ${docMeta.fileName}`} />
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900 break-words">{docMeta.fileName}</p>
              <p className="text-xs text-slate-500">
                Scan this code to open this document in CipherVault.
              </p>
            </div>

            <div className="w-full grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyQrLink()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Link Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Document Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={downloadingQr}
                onClick={() => void handleDownloadQrPng()}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadingQr ? 'Generating PNG...' : 'Download QR Code'}</span>
              </button>

              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>View Larger / Print QR</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <QrCodeModal
        target={
          qrModalOpen
            ? { docId: docMeta.docId, fileName: docMeta.fileName, fileType: docMeta.fileType }
            : null
        }
        onClose={() => setQrModalOpen(false)}
      />

      <ShareModal docItem={shareModalTarget} onClose={() => setShareModalTarget(null)} />
    </div>
  );
}
