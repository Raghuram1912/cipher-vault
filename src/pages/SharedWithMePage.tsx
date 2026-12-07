import React, { useMemo, useState } from 'react';
import { Download, Eye, Inbox, Loader2, QrCode, Search, ShieldCheck } from 'lucide-react';
import { DocumentPreviewModal, type PreviewTarget } from '../components/DocumentPreviewModal';
import { QrCodeModal, type QrTargetDocument } from '../components/QrCodeModal';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatShortDate, truncateHash } from '../lib/format';
import { decryptAndVerifyDocument } from '../services/vaultService';
import type { DocumentShare } from '../types';

export function SharedWithMePage() {
  const { firebaseUser, keyMaterial, incomingShares, dataLoading } = useAuth();
  const { showToast } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [qrTarget, setQrTarget] = useState<QrTargetDocument | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const visibleShares = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incomingShares
      .filter((s) => (statusFilter === 'active' ? s.status === 'active' : true))
      .filter(
        (s) =>
          !q ||
          s.fileName.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q) ||
          s.ownerEmail.toLowerCase().includes(q)
      );
  }, [incomingShares, searchQuery, statusFilter]);

  const handleDownload = async (share: DocumentShare) => {
    if (share.status !== 'active' || share.permission !== 'download') return;
    if (!firebaseUser?.email || !keyMaterial) {
      showToast({
        title: 'RSA keypair required',
        message: 'Unlock your private key before decrypting shared files.',
        variant: 'error',
      });
      return;
    }

    setDownloadingId(share.shareId);
    try {
      const res = await decryptAndVerifyDocument({
        storagePath: share.storagePath,
        downloadUrl: share.downloadUrl,
        ivBase64: share.ivBase64,
        expectedSha256: share.sha256Hash,
        wrappedDekBase64: share.wrappedDekForRecipient,
        privateKey: keyMaterial.privateKey,
        userId: firebaseUser.uid,
        userEmail: firebaseUser.email,
        targetId: share.documentId,
        fileName: share.fileName,
        logDownload: true,
      });

      const blob = new Blob([res.plaintextBuffer], { type: share.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = share.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      showToast({
        title: res.integrityVerified ? 'Decrypted & Verified' : 'Integrity Mismatch',
        message: `${share.fileName} downloaded and checked against SHA-256.`,
        variant: res.integrityVerified ? 'success' : 'error',
      });
    } catch (err) {
      showToast({
        title: 'Decryption failed',
        message: err instanceof Error ? err.message : 'Unable to unwrap shared key.',
        variant: 'error',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Shared With Me</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Encrypted documents shared with your account via RSA-OAEP recipient key wrapping.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by document name or owner..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              statusFilter === 'active'
                ? 'bg-white text-blue-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active Access
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              statusFilter === 'all'
                ? 'bg-white text-blue-600 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Include Revoked
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {dataLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading received shares...</div>
        ) : visibleShares.length === 0 ? (
          <div className="p-12 text-center space-y-2.5">
            <Inbox className="h-9 w-9 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">No shared documents found</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              When another registered user shares an encrypted document with your email, it will
              appear here with owner verification and permission controls.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Document</th>
                  <th className="py-3 px-4">Owner</th>
                  <th className="py-3 px-4">Permission</th>
                  <th className="py-3 px-4">Shared Date</th>
                  <th className="py-3 px-4 text-right">Size</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {visibleShares.map((share) => {
                  const isActive = share.status === 'active';
                  const canDownload = isActive && share.permission === 'download';
                  return (
                    <tr key={share.shareId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          {isActive ? (
                            <Link
                              to={`/document/${share.documentId}`}
                              className="font-semibold text-slate-900 hover:text-blue-600 max-w-[200px] truncate"
                            >
                              {share.fileName}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-500 max-w-[200px] truncate">
                              {share.fileName}
                            </span>
                          )}
                          {isActive && (
                            <QrCode
                              className="h-3.5 w-3.5 text-blue-600 shrink-0"
                              aria-label="QR link available"
                            />
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                          {share.fileType} · {truncateHash(share.sha256Hash, 6, 6)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-sm font-medium text-slate-800">{share.ownerName}</p>
                        <p className="text-xs text-slate-500">{share.ownerEmail}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {share.permission === 'download' ? 'View & Download' : 'View Only'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatShortDate(share.sharedAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {formatBytes(share.fileSize)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            Active
                          </span>
                        ) : (
                          <span className="text-rose-600">Revoked</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={!isActive}
                            onClick={() =>
                              setPreviewTarget({
                                id: share.documentId,
                                fileName: share.fileName,
                                fileType: share.fileType,
                                mimeType: share.mimeType,
                                fileSize: share.fileSize,
                                sha256Hash: share.sha256Hash,
                                ivBase64: share.ivBase64,
                                storagePath: share.storagePath,
                                downloadUrl: share.downloadUrl,
                                wrappedDekBase64: share.wrappedDekForRecipient,
                                allowDownload: share.permission === 'download',
                                ownerLabel: `${share.ownerName} (${share.ownerEmail})`,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </button>

                          {isActive && (
                            <button
                              type="button"
                              onClick={() =>
                                setQrTarget({
                                  docId: share.documentId,
                                  fileName: share.fileName,
                                  fileType: share.fileType,
                                })
                              }
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:border-blue-300 transition-colors"
                              title="View QR Code"
                              aria-label={`QR code for ${share.fileName}`}
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {canDownload && (
                            <button
                              type="button"
                              disabled={downloadingId === share.shareId}
                              onClick={() => void handleDownload(share)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                              {downloadingId === share.shareId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              <span>Download</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DocumentPreviewModal target={previewTarget} onClose={() => setPreviewTarget(null)} />
      <QrCodeModal target={qrTarget} onClose={() => setQrTarget(null)} />
    </div>
  );
}
