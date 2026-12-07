import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  FileText,
  HardDrive,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Share2,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { QrCodeModal, type QrTargetDocument } from '../components/QrCodeModal';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDateTime, formatShortDate, VAULT_QUOTA_BYTES } from '../lib/format';
import {
  formatUploadErrorMessage,
  retryFirestoreMetadataCommit,
  uploadEncryptedDocument,
  UploadPipelineError,
  type PendingMetadataRecovery,
  type UploadProgressStep,
} from '../services/vaultService';

export function DashboardPage() {
  const {
    firebaseUser,
    profile,
    keyMaterial,
    documents,
    outgoingShares,
    incomingShares,
    activityLogs,
    dataLoading,
  } = useAuth();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState<UploadProgressStep | null>(null);
  const [uploadError, setUploadError] = useState<{
    message: string;
    file: File;
    recovery?: PendingMetadataRecovery;
  } | null>(null);
  const [qrTarget, setQrTarget] = useState<QrTargetDocument | null>(null);

  const totalFiles = documents.length;
  const encryptedFiles = documents.filter((d) => d.algorithm === 'AES-256-GCM').length;
  const activeOutgoingShares = outgoingShares.filter((s) => s.status === 'active').length;
  const activeReceivedShares = incomingShares.filter((s) => s.status === 'active').length;

  const storageUsed = documents.reduce((acc, d) => acc + (d.encryptedSize || 0), 0);
  const storagePercent = Math.min(100, Math.round((storageUsed / VAULT_QUOTA_BYTES) * 100));

  const typeCounts = documents.reduce<Record<string, number>>((acc, doc) => {
    acc[doc.fileType] = (acc[doc.fileType] || 0) + 1;
    return acc;
  }, {});

  const handleUploadFile = async (file: File) => {
    if (!firebaseUser?.email || !profile || !keyMaterial) {
      const msg = 'Wait for your RSA vault key to unlock before uploading.';
      setUploadError({ message: msg, file });
      showToast({
        title: 'Encryption key unavailable',
        message: msg,
        variant: 'error',
      });
      return;
    }

    setUploadError(null);
    setUploading(true);
    try {
      const created = await uploadEncryptedDocument({
        file,
        uid: firebaseUser.uid,
        ownerName: profile.displayName,
        ownerEmail: firebaseUser.email,
        keyMaterial,
        currentStorageUsed: storageUsed,
        onProgress: setUploadStep,
      });
      showToast({
        title: 'Document encrypted & QR ready',
        message: `${file.name} sealed with AES-256-GCM and assigned a unique QR code.`,
        variant: 'success',
      });
      setQrTarget({
        docId: created.docId,
        fileName: created.fileName,
        fileType: created.fileType,
      });
    } catch (err) {
      const message = formatUploadErrorMessage(err);
      const recovery =
        err instanceof UploadPipelineError ? err.metadataRecovery : undefined;
      setUploadError({ message, file, recovery });
      showToast({
        title: 'Upload failed',
        message,
        variant: 'error',
      });
    } finally {
      setUploading(false);
      setUploadStep(null);
    }
  };

  const handleRetryMetadata = async () => {
    if (!uploadError?.recovery) return;
    const { file, recovery } = uploadError;
    setUploadError(null);
    setUploading(true);
    try {
      const created = await retryFirestoreMetadataCommit(recovery, setUploadStep);
      showToast({
        title: 'Document saved & QR ready',
        message: `${created.fileName} committed to Firestore with QR code.`,
        variant: 'success',
      });
      setQrTarget({
        docId: created.docId,
        fileName: created.fileName,
        fileType: created.fileType,
      });
    } catch (err) {
      const message = formatUploadErrorMessage(err);
      setUploadError({ message, file, recovery });
      showToast({
        title: 'Metadata retry failed',
        message,
        variant: 'error',
      });
    } finally {
      setUploading(false);
      setUploadStep(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">
            Welcome back, {profile?.displayName || firebaseUser?.displayName || 'Vault Member'}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage your AES-256-GCM encrypted cloud documents, QR access links, and sharing grants.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UploadCloud className="h-4 w-4" />
            )}
            <span>{uploading ? 'Encrypting...' : 'Upload Document'}</span>
          </button>
          <Link
            to="/share"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="h-3.5 w-3.5 text-blue-600" />
            <span>Share File</span>
          </Link>
        </div>
      </div>

      {/* 4 Clean Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Documents</span>
            <FileText className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {dataLoading ? '—' : totalFiles}
          </p>
          <p className="mt-1 text-xs text-slate-500">Owned in cloud vault</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Encrypted Files</span>
            <Lock className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {dataLoading ? '—' : encryptedFiles}
          </p>
          <p className="mt-1 text-xs text-slate-500">AES-256-GCM verified</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Shared Documents</span>
            <Share2 className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {dataLoading ? '—' : activeOutgoingShares + activeReceivedShares}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {activeOutgoingShares} sent · {activeReceivedShares} received
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Storage Usage</span>
            <HardDrive className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-3 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {formatBytes(storageUsed)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {storagePercent}% of {formatBytes(VAULT_QUOTA_BYTES)}
          </p>
        </div>
      </div>

      {/* Quick Upload + Storage Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Quick Encrypted Upload
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Supports PDF, DOC, DOCX, TXT, JPG, PNG up to 25 MB. Auto-generates a document QR code.
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-blue-600" />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const file = e.dataTransfer.files?.[0];
              if (file && !uploading) void handleUploadFile(file);
            }}
            onClick={() => !uploading && fileInputRef.current?.click()}
            className={`cursor-pointer rounded-xl border border-dashed p-8 text-center transition-colors ${
              dragActive
                ? 'border-blue-600 bg-blue-50'
                : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadFile(file);
                e.target.value = '';
              }}
            />

            {uploading ? (
              <div className="space-y-3 max-w-md mx-auto">
                <Loader2 className="h-7 w-7 text-blue-600 animate-spin mx-auto" />
                <p className="text-sm font-medium text-slate-900">
                  {uploadStep?.label || 'Preparing encrypted upload...'}
                </p>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${uploadStep?.percent ?? 0}%` }}
                  />
                </div>
                <p className="text-xs font-mono text-blue-700 tabular-nums">
                  {uploadStep?.percent ?? 0}% complete · Client-side Web Crypto pipeline
                </p>
                <div className="grid grid-cols-4 gap-1.5 pt-1 text-[11px] font-medium">
                  {(
                    [
                      { key: 'encrypt', label: '1. Encrypt', active: ['validating', 'reading', 'hashing', 'encrypting', 'wrapping'].includes(uploadStep?.stage || ''), done: ['uploading', 'recording', 'qr', 'done'].includes(uploadStep?.stage || '') },
                      { key: 'upload', label: '2. Storage', active: uploadStep?.stage === 'uploading', done: ['recording', 'qr', 'done'].includes(uploadStep?.stage || '') },
                      { key: 'metadata', label: '3. Metadata', active: uploadStep?.stage === 'recording', done: ['qr', 'done'].includes(uploadStep?.stage || '') },
                      { key: 'qr', label: '4. QR Code', active: uploadStep?.stage === 'qr', done: uploadStep?.stage === 'done' },
                    ] as const
                  ).map((step) => (
                    <span
                      key={step.key}
                      className={`rounded-md px-2 py-1 border ${
                        step.done
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : step.active
                            ? 'bg-blue-50 border-blue-200 text-blue-700'
                            : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      {step.label}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <UploadCloud className="h-8 w-8 text-blue-600 mx-auto" />
                <p className="text-sm font-medium text-slate-800">
                  Drop a document here or click to select
                </p>
                <p className="text-xs text-slate-500">
                  SHA-256 hashed and encrypted with AES-256-GCM before leaving your device
                </p>
              </div>
            )}
          </div>

          {uploadError && !uploading && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-2 min-w-0">
                  <p className="text-xs font-semibold text-rose-900">
                    Upload failed for &ldquo;{uploadError.file.name}&rdquo;
                  </p>
                  <p className="text-xs text-rose-800 leading-relaxed break-words">
                    {uploadError.message}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {uploadError.recovery ? (
                      <button
                        type="button"
                        onClick={() => void handleRetryMetadata()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition-colors"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Retry Saving Metadata</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleUploadFile(uploadError.file)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retry Upload</span>
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                className="p-1 text-rose-500 hover:text-rose-800"
                aria-label="Dismiss upload error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Storage Usage */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs flex flex-col justify-between space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Encrypted Storage Usage
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ciphertext footprint inside Firebase Storage
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatBytes(storageUsed)}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                of {formatBytes(VAULT_QUOTA_BYTES)} ({storagePercent}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{ width: `${Math.max(storageUsed > 0 ? 2 : 0, storagePercent)}%` }}
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-medium text-slate-700">Document Distribution</p>
            {Object.keys(typeCounts).length === 0 ? (
              <p className="text-xs text-slate-400">No encrypted documents uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-xs">
                {Object.entries(typeCounts).map(([ext, count]) => (
                  <div
                    key={ext}
                    className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between"
                  >
                    <span className="font-mono text-slate-700">{ext}</span>
                    <span className="font-mono font-semibold text-blue-600 tabular-nums">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Documents + Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Documents */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recent Documents
              </h3>
            </div>
            <Link
              to="/documents"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              <span>View All</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {documents.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No documents uploaded yet. Upload a file to generate its encrypted vault entry and QR code.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {documents.slice(0, 5).map((docItem) => (
                <div
                  key={docItem.docId}
                  className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/document/${docItem.docId}`}
                      className="text-sm font-medium text-slate-900 hover:text-blue-600 truncate block"
                    >
                      {docItem.fileName}
                    </Link>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {docItem.fileType} · {formatBytes(docItem.fileSize)} ·{' '}
                      {formatShortDate(docItem.createdAt)}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setQrTarget({
                        docId: docItem.docId,
                        fileName: docItem.fileName,
                        fileType: docItem.fileType,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-600 hover:border-blue-300 transition-colors shrink-0"
                    title="View QR Code"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activities */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Recent Activities
              </h3>
            </div>
            <Link
              to="/activity"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              <span>View Full Log</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {activityLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No security events recorded yet. Upload or share a document to generate audit entries.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activityLogs.slice(0, 5).map((log) => (
                <div
                  key={log.logId}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-mono text-xs uppercase text-blue-600 font-semibold">
                        {log.action}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-medium text-slate-900 truncate">{log.targetName}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{log.details}</p>
                  </div>
                  <span className="text-xs text-slate-400 font-mono shrink-0 tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <QrCodeModal target={qrTarget} onClose={() => setQrTarget(null)} />
    </div>
  );
}
