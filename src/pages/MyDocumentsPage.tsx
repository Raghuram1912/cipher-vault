import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  MoreHorizontal,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DocumentPreviewModal, type PreviewTarget } from '../components/DocumentPreviewModal';
import { QrCodeModal, type QrTargetDocument } from '../components/QrCodeModal';
import { Link } from '../components/Router';
import { ShareModal } from '../components/ShareModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatShortDate, truncateHash } from '../lib/format';
import {
  decryptAndVerifyDocument,
  deleteDocument,
  formatUploadErrorMessage,
  renameDocument,
  retryFirestoreMetadataCommit,
  uploadEncryptedDocument,
  UploadPipelineError,
  type PendingMetadataRecovery,
  type UploadProgressStep,
} from '../services/vaultService';
import type { SecureDocument, SupportedFileType } from '../types';

type SortField = 'date_desc' | 'date_asc' | 'name_asc' | 'size_desc';
type ViewMode = 'list' | 'grid';

function DocumentTypeIcon({ type }: { type: SupportedFileType }) {
  if (type === 'JPG' || type === 'PNG') {
    return (
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600 border border-violet-200 shrink-0">
        <FileImage className="h-4 w-4" />
      </div>
    );
  }
  if (type === 'TXT') {
    return (
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
        <FileCode2 className="h-4 w-4" />
      </div>
    );
  }
  if (type === 'DOC' || type === 'DOCX') {
    return (
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-200 shrink-0">
        <FileSpreadsheet className="h-4 w-4" />
      </div>
    );
  }
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600 border border-rose-200 shrink-0">
      <FileText className="h-4 w-4" />
    </div>
  );
}

export function MyDocumentsPage() {
  const { firebaseUser, profile, keyMaterial, documents, dataLoading } = useAuth();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState<UploadProgressStep | null>(null);
  const [uploadError, setUploadError] = useState<{
    message: string;
    file: File;
    recovery?: PendingMetadataRecovery;
  } | null>(null);
  const [justUploadedDoc, setJustUploadedDoc] = useState<SecureDocument | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | SupportedFileType>('ALL');
  const [sortBy, setSortBy] = useState<SortField>('date_desc');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [qrTarget, setQrTarget] = useState<QrTargetDocument | null>(null);
  const [shareTarget, setShareTarget] = useState<SecureDocument | null>(null);
  const [renameTarget, setRenameTarget] = useState<SecureDocument | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SecureDocument | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const storageUsed = documents.reduce((acc, d) => acc + (d.encryptedSize || 0), 0);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents
      .filter((d) => (typeFilter === 'ALL' ? true : d.fileType === typeFilter))
      .filter(
        (d) =>
          !q ||
          d.fileName.toLowerCase().includes(q) ||
          d.sha256Hash.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        if (sortBy === 'name_asc') return a.fileName.localeCompare(b.fileName);
        if (sortBy === 'size_desc') return b.fileSize - a.fileSize;
        const tA =
          a.createdAt instanceof Date
            ? a.createdAt.getTime()
            : (a.createdAt as { toMillis?: () => number })?.toMillis?.() || 0;
        const tB =
          b.createdAt instanceof Date
            ? b.createdAt.getTime()
            : (b.createdAt as { toMillis?: () => number })?.toMillis?.() || 0;
        return sortBy === 'date_asc' ? tA - tB : tB - tA;
      });
  }, [documents, searchQuery, typeFilter, sortBy]);

  const handleUpload = async (file: File) => {
    if (!firebaseUser?.email || !profile || !keyMaterial) {
      const msg = 'Unlock your RSA private key before uploading.';
      setUploadError({ message: msg, file });
      showToast({
        title: 'Keypair required',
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
      setJustUploadedDoc(created);
      showToast({
        title: 'Document encrypted & QR code generated',
        message: `${file.name} uploaded with AES-256-GCM.`,
        variant: 'success',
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
      setJustUploadedDoc(created);
      showToast({
        title: 'Document saved & QR code generated',
        message: `${created.fileName} committed to Firestore.`,
        variant: 'success',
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

  const handleDirectDownload = async (docItem: SecureDocument) => {
    if (!firebaseUser?.email || !keyMaterial) {
      showToast({
        title: 'Private key missing',
        message: 'Unlock your RSA keypair first.',
        variant: 'error',
      });
      return;
    }
    setBusyActionId(docItem.docId);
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
        logDownload: true,
      });

      const blob = new Blob([res.plaintextBuffer], { type: docItem.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = docItem.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast({
        title: res.integrityVerified ? 'Downloaded & SHA-256 Verified' : 'Integrity Warning',
        message: `${docItem.fileName} decrypted in ${res.durationMs}ms.`,
        variant: res.integrityVerified ? 'success' : 'error',
      });
    } catch (err) {
      showToast({
        title: 'Decryption failed',
        message: err instanceof Error ? err.message : 'Unable to decrypt file.',
        variant: 'error',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !firebaseUser?.email) return;
    setBusyActionId(renameTarget.docId);
    try {
      await renameDocument({
        docItem: renameTarget,
        newName: renameInput,
        userEmail: firebaseUser.email,
      });
      showToast({
        title: 'Document renamed',
        message: `Updated to ${renameInput.trim()}.`,
        variant: 'success',
      });
      setRenameTarget(null);
    } catch (err) {
      showToast({
        title: 'Rename failed',
        message: err instanceof Error ? err.message : 'Unable to rename file.',
        variant: 'error',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !firebaseUser?.email) return;
    setBusyActionId(deleteTarget.docId);
    try {
      await deleteDocument({
        docItem: deleteTarget,
        userEmail: firebaseUser.email,
        currentStorageUsed: storageUsed,
      });
      showToast({
        title: 'Document deleted',
        message: `${deleteTarget.fileName} purged from Firebase Storage and Firestore.`,
        variant: 'info',
      });
      if (justUploadedDoc?.docId === deleteTarget.docId) {
        setJustUploadedDoc(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast({
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Unable to delete document.',
        variant: 'error',
      });
    } finally {
      setBusyActionId(null);
    }
  };

  const copyHash = (docId: string, hash: string) => {
    void navigator.clipboard.writeText(hash);
    setCopiedId(docId);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const openPreview = (docItem: SecureDocument) => {
    setPreviewTarget({
      id: docItem.docId,
      fileName: docItem.fileName,
      fileType: docItem.fileType,
      mimeType: docItem.mimeType,
      fileSize: docItem.fileSize,
      sha256Hash: docItem.sha256Hash,
      ivBase64: docItem.ivBase64,
      storagePath: docItem.storagePath,
      downloadUrl: docItem.downloadUrl,
      wrappedDekBase64: docItem.wrappedDekForOwner,
      allowDownload: true,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">My Documents</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Upload, preview, share, and access unique QR codes for your AES-256-GCM protected files.
          </p>
        </div>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUpload(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UploadCloud className="h-4 w-4" />
            )}
            <span>{uploading ? uploadStep?.label || 'Encrypting...' : 'Upload Document'}</span>
          </button>
        </div>
      </div>

      {uploading && (
        <div className="rounded-xl border border-blue-200 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-900">
              {uploadStep?.label || 'Preparing encrypted upload...'}
            </span>
            <span className="font-mono text-blue-600 font-semibold tabular-nums">
              {uploadStep?.percent ?? 0}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-150"
              style={{ width: `${uploadStep?.percent ?? 0}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-medium">
            {(
              [
                { key: 'encrypt', label: '1. AES-256-GCM & SHA-256', active: ['validating', 'reading', 'hashing', 'encrypting', 'wrapping'].includes(uploadStep?.stage || ''), done: ['uploading', 'recording', 'qr', 'done'].includes(uploadStep?.stage || '') },
                { key: 'upload', label: '2. Firebase Storage Upload', active: uploadStep?.stage === 'uploading', done: ['recording', 'qr', 'done'].includes(uploadStep?.stage || '') },
                { key: 'metadata', label: '3. Firestore Metadata', active: uploadStep?.stage === 'recording', done: ['qr', 'done'].includes(uploadStep?.stage || '') },
                { key: 'qr', label: '4. QR Code Generation', active: uploadStep?.stage === 'qr', done: uploadStep?.stage === 'done' },
              ] as const
            ).map((step) => (
              <span
                key={step.key}
                className={`rounded-md px-2.5 py-1 border text-center ${
                  step.done
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : step.active
                      ? 'bg-blue-50 border-blue-200 text-blue-700'
                      : 'bg-slate-50 border-slate-200 text-slate-400'
                }`}
              >
                {step.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {uploadError && !uploading && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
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
                  onClick={() => void handleUpload(uploadError.file)}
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
            className="p-1.5 text-rose-600 hover:text-rose-900"
            aria-label="Dismiss upload error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {justUploadedDoc && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <QrCode className="h-5 w-5 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-950 truncate">
                QR code automatically generated for &ldquo;{justUploadedDoc.fileName}&rdquo;
              </p>
              <p className="text-xs text-emerald-800">
                Ready to share, download as PNG, or print with authentication protection.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                setQrTarget({
                  docId: justUploadedDoc.docId,
                  fileName: justUploadedDoc.fileName,
                  fileType: justUploadedDoc.fileType,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>View QR Code</span>
            </button>
            <button
              type="button"
              onClick={() => setJustUploadedDoc(null)}
              className="p-1.5 text-emerald-700 hover:text-emerald-900"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Search, Filter, Sort & Grid/List Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by file name or SHA-256 hash..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 overflow-x-auto">
            {(['ALL', 'PDF', 'DOC', 'DOCX', 'TXT', 'JPG', 'PNG'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === t
                    ? 'bg-white text-blue-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-4 w-4 text-slate-400 shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              aria-label="Sort documents"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="date_desc">Newest First</option>
              <option value="date_asc">Oldest First</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="size_desc">Largest First</option>
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              aria-label="List view"
              title="List View"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white text-blue-600 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              aria-label="Grid view"
              title="Grid View"
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Area: Empty / List View / Grid View */}
      {dataLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading encrypted vault...
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-3 shadow-2xs">
          <FileText className="h-9 w-9 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            {documents.length === 0
              ? 'Your encrypted vault is empty'
              : 'No documents match your search or filter'}
          </p>
          <p className="text-xs text-slate-500">
            {documents.length === 0
              ? 'Upload a PDF, Word document, text file, or image to encrypt it locally and generate its QR code.'
              : 'Adjust your search query or selected file type filter.'}
          </p>
          {documents.length === 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              <UploadCloud className="h-4 w-4" />
              <span>Upload First Document</span>
            </button>
          )}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredDocuments.map((docItem) => {
            const isBusy = busyActionId === docItem.docId;
            return (
              <div
                key={docItem.docId}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <DocumentTypeIcon type={docItem.fileType} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/document/${docItem.docId}`}
                          className="font-semibold text-sm text-slate-900 hover:text-blue-600 truncate"
                        >
                          {docItem.fileName}
                        </Link>
                        <QrCode
                          className="h-3.5 w-3.5 text-blue-600 shrink-0"
                          aria-label="QR code available"
                        />
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {docItem.fileType} · {formatBytes(docItem.fileSize)} ·{' '}
                        {formatShortDate(docItem.createdAt)}
                      </p>
                    </div>
                  </div>

                  {/* More Actions Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuId((prev) => (prev === docItem.docId ? null : docItem.docId))
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      aria-label={`More actions for ${docItem.fileName}`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {openMenuId === docItem.docId && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setOpenMenuId(null)} />
                        <div className="absolute right-0 mt-1 w-44 z-30 rounded-xl border border-slate-200 bg-white shadow-lg py-1 text-xs">
                          <Link
                            to={`/document/${docItem.docId}`}
                            onClick={() => setOpenMenuId(null)}
                            className="flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                            <span>Open Details</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              openPreview(docItem);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 text-left"
                          >
                            <Eye className="h-3.5 w-3.5 text-slate-400" />
                            <span>Preview &amp; Verify</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRenameTarget(docItem);
                              setRenameInput(docItem.fileName);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 text-left"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteTarget(docItem);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 text-left"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                    {docItem.algorithm}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyHash(docItem.docId, docItem.sha256Hash)}
                    className="inline-flex items-center gap-1 font-mono text-slate-600 hover:text-blue-600 tabular-nums"
                    title={docItem.sha256Hash}
                  >
                    <span>{truncateHash(docItem.sha256Hash, 6, 4)}</span>
                    {copiedId === docItem.docId ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setQrTarget({
                        docId: docItem.docId,
                        fileName: docItem.fileName,
                        fileType: docItem.fileType,
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 transition-colors"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>QR Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareTarget(docItem)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDirectDownload(docItem)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>Download</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-visible">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-4">Encryption &amp; Hash</th>
                  <th className="py-3 px-4">Uploaded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredDocuments.map((docItem) => {
                  const isBusy = busyActionId === docItem.docId;
                  return (
                    <tr
                      key={docItem.docId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <DocumentTypeIcon type={docItem.fileType} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Link
                                to={`/document/${docItem.docId}`}
                                className="font-semibold text-slate-900 hover:text-blue-600 max-w-[220px] truncate"
                              >
                                {docItem.fileName}
                              </Link>
                              <QrCode
                                className="h-3.5 w-3.5 text-blue-600 shrink-0"
                                aria-label="QR code enabled"
                              />
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[220px]">
                              {docItem.ownerName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        {docItem.fileType}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatBytes(docItem.fileSize)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <Lock className="h-3 w-3 text-emerald-600" />
                            {docItem.algorithm}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyHash(docItem.docId, docItem.sha256Hash)}
                            className="flex items-center gap-1.5 font-mono text-xs text-slate-500 hover:text-blue-600 tabular-nums"
                            title={docItem.sha256Hash}
                          >
                            <span>{truncateHash(docItem.sha256Hash, 8, 6)}</span>
                            {copiedId === docItem.docId ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-slate-400" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatShortDate(docItem.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setQrTarget({
                                docId: docItem.docId,
                                fileName: docItem.fileName,
                                fileType: docItem.fileType,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
                            title="View QR Code"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">QR Code</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShareTarget(docItem)}
                            className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition-colors"
                            title="Share Document"
                            aria-label={`Share ${docItem.fileName}`}
                          >
                            <Share2 className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDirectDownload(docItem)}
                            className="p-2 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
                            title="Decrypt & Download"
                            aria-label={`Download ${docItem.fileName}`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuId((prev) =>
                                  prev === docItem.docId ? null : docItem.docId
                                )
                              }
                              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
                              title="More actions"
                              aria-label={`More actions for ${docItem.fileName}`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>

                            {openMenuId === docItem.docId && (
                              <>
                                <div
                                  className="fixed inset-0 z-20"
                                  onClick={() => setOpenMenuId(null)}
                                />
                                <div className="absolute right-0 mt-1 w-48 z-30 rounded-xl border border-slate-200 bg-white shadow-lg py-1 text-xs">
                                  <Link
                                    to={`/document/${docItem.docId}`}
                                    onClick={() => setOpenMenuId(null)}
                                    className="flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                                    <span>Open Details</span>
                                  </Link>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setQrTarget({
                                        docId: docItem.docId,
                                        fileName: docItem.fileName,
                                        fileType: docItem.fileType,
                                      });
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 text-left"
                                  >
                                    <QrCode className="h-3.5 w-3.5 text-slate-400" />
                                    <span>View QR Code</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openPreview(docItem);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 text-left"
                                  >
                                    <Eye className="h-3.5 w-3.5 text-slate-400" />
                                    <span>Preview &amp; Verify</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setRenameTarget(docItem);
                                      setRenameInput(docItem.fileName);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50 text-left"
                                  >
                                    <Edit3 className="h-3.5 w-3.5 text-slate-400" />
                                    <span>Rename</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeleteTarget(docItem);
                                    }}
                                    className="w-full flex items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50 text-left"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Preview / Decrypt Modal */}
      <DocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />

      {/* QR Code Modal */}
      <QrCodeModal target={qrTarget} onClose={() => setQrTarget(null)} />

      {/* Share Modal */}
      <ShareModal docItem={shareTarget} onClose={() => setShareTarget(null)} />

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Rename Document
              </h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmRename} className="space-y-4">
              <input
                type="text"
                required
                value={renameInput}
                onChange={(e) => setRenameInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyActionId === renameTarget.docId}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Permanently Delete Document?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will delete the encrypted ciphertext for{' '}
              <span className="text-slate-900 font-semibold">{deleteTarget.fileName}</span> from
              Firebase Storage and revoke all associated share grants and QR links. This action
              cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyActionId === deleteTarget.docId}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busyActionId === deleteTarget.docId ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
