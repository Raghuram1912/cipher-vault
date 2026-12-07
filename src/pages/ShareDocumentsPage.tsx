import React, { useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  KeyRound,
  Loader2,
  QrCode,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime, formatShortDate } from '../lib/format';
import {
  respondToAccessRequest,
  revokeShareAccess,
  shareDocumentWithEmail,
  updateSharePermission,
} from '../services/vaultService';
import type { AccessRequest, DocumentShare, SharePermission } from '../types';

export function ShareDocumentsPage() {
  const {
    firebaseUser,
    profile,
    keyMaterial,
    documents,
    outgoingShares,
    accessRequests,
    dataLoading,
  } = useAuth();
  const { showToast } = useToast();

  const [selectedDocId, setSelectedDocId] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState<SharePermission>('view');
  const [submitting, setSubmitting] = useState(false);
  const [busyShareId, setBusyShareId] = useState<string | null>(null);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DocumentShare | null>(null);

  const effectiveDocId = selectedDocId || documents[0]?.docId || '';
  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const docItem = documents.find((d) => d.docId === effectiveDocId);
    if (!docItem) {
      showToast({
        title: 'Select a document',
        message: 'Upload a document first before sharing.',
        variant: 'error',
      });
      return;
    }
    if (!keyMaterial || !firebaseUser?.email || !profile) {
      showToast({
        title: 'RSA key unavailable',
        message: 'Unlock your private key to wrap the document key for the recipient.',
        variant: 'error',
      });
      return;
    }

    setSubmitting(true);
    try {
      await shareDocumentWithEmail({
        docItem,
        recipientEmail,
        permission,
        ownerPrivateKey: keyMaterial.privateKey,
        ownerEmail: firebaseUser.email,
        ownerName: profile.displayName,
      });
      showToast({
        title: 'Share grant created',
        message: `${docItem.fileName} securely shared with ${recipientEmail}.`,
        variant: 'success',
      });
      setRecipientEmail('');
    } catch (err) {
      showToast({
        title: 'Unable to share document',
        message: err instanceof Error ? err.message : 'Share failed.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespondToRequest = async (
    request: AccessRequest,
    decision: 'approved' | 'denied',
    grantPermission?: SharePermission
  ) => {
    if (!firebaseUser?.email || !profile) return;
    const docItem = documents.find((d) => d.docId === request.documentId);
    if (decision === 'approved' && (!docItem || !keyMaterial)) {
      showToast({
        title: 'Cannot approve request',
        message: 'Document or your unlocked RSA vault key is unavailable.',
        variant: 'error',
      });
      return;
    }

    setBusyRequestId(request.requestId);
    try {
      await respondToAccessRequest({
        request,
        decision,
        permission: grantPermission,
        docItem,
        ownerPrivateKey: keyMaterial?.privateKey,
        ownerEmail: firebaseUser.email,
        ownerName: profile.displayName,
      });
      showToast({
        title: decision === 'approved' ? 'Access granted' : 'Access request denied',
        message:
          decision === 'approved'
            ? `Wrapped AES-256 key for ${request.requesterEmail} (${grantPermission === 'download' ? 'View & Download' : 'View Only'}).`
            : `Denied QR access request from ${request.requesterEmail}.`,
        variant: decision === 'approved' ? 'success' : 'info',
      });
    } catch (err) {
      showToast({
        title: 'Action failed',
        message: err instanceof Error ? err.message : 'Unable to process request.',
        variant: 'error',
      });
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleTogglePermission = async (share: DocumentShare) => {
    if (!firebaseUser?.email || share.status !== 'active') return;
    const nextPerm: SharePermission = share.permission === 'view' ? 'download' : 'view';
    setBusyShareId(share.shareId);
    try {
      await updateSharePermission({
        share,
        permission: nextPerm,
        ownerEmail: firebaseUser.email,
      });
      showToast({
        title: 'Permission updated',
        message: `${share.recipientEmail} now has ${nextPerm === 'download' ? 'View & Download' : 'View Only'} access.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Unable to update permission.',
        variant: 'error',
      });
    } finally {
      setBusyShareId(null);
    }
  };

  const handleRevoke = async (share: DocumentShare) => {
    if (!firebaseUser?.email || !profile || share.status === 'revoked') return;
    setBusyShareId(share.shareId);
    try {
      await revokeShareAccess({
        share,
        ownerEmail: firebaseUser.email,
        ownerName: profile.displayName,
      });
      showToast({
        title: 'Access revoked',
        message: `Wrapped key wiped and ${share.recipientEmail} notified.`,
        variant: 'info',
      });
      setRevokeTarget(null);
    } catch (err) {
      showToast({
        title: 'Revocation failed',
        message: err instanceof Error ? err.message : 'Unable to revoke share.',
        variant: 'error',
      });
    } finally {
      setBusyShareId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Share Documents</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Grant and revoke cryptographic access by wrapping the AES-256 key with the recipient&apos;s
          RSA-OAEP public key, or approve incoming QR access requests.
        </p>
      </div>

      {/* Pending QR Access Requests */}
      {pendingRequests.length > 0 && (
        <div className="rounded-2xl border border-blue-200 bg-white shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-blue-100 bg-blue-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-blue-600" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Pending QR Access Requests
              </h3>
            </div>
            <span className="text-xs font-mono font-semibold text-blue-700 tabular-nums">
              {pendingRequests.length} pending
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {pendingRequests.map((req) => {
              const targetDoc = documents.find((d) => d.docId === req.documentId);
              const isBusy = busyRequestId === req.requestId;
              return (
                <div
                  key={req.requestId}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-slate-900">{req.requesterName}</span>
                      <span className="text-xs text-slate-500">({req.requesterEmail})</span>
                      <span className="text-xs text-slate-400">requested access to</span>
                      <Link
                        to={`/document/${req.documentId}`}
                        className="font-semibold text-blue-600 hover:text-blue-700 truncate"
                      >
                        {targetDoc?.fileName || req.documentId}
                      </Link>
                    </div>
                    <p className="text-xs text-slate-600">{req.message}</p>
                    <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Requested {formatDateTime(req.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRespondToRequest(req, 'approved', 'view')}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve (View Only)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRespondToRequest(req, 'approved', 'download')}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve (Download)</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRespondToRequest(req, 'denied')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Deny</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Share Grant Form */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5 self-start">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-blue-600" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              New Secure Share Grant
            </h3>
          </div>

          <form onSubmit={handleCreateShare} className="space-y-4">
            <div>
              <label htmlFor="share-doc" className="block text-xs font-medium text-slate-700 mb-1.5">
                Select Encrypted Document
              </label>
              <select
                id="share-doc"
                value={effectiveDocId}
                onChange={(e) => setSelectedDocId(e.target.value)}
                disabled={documents.length === 0}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:opacity-50"
              >
                {documents.length === 0 ? (
                  <option value="">No documents available — upload one first</option>
                ) : (
                  documents.map((d) => (
                    <option key={d.docId} value={d.docId}>
                      {d.fileName} ({d.fileType})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="share-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Recipient Registered Email
              </label>
              <input
                id="share-email"
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="recipient@university.edu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                Recipient must have signed in at least once so their SHA-256 email hash and RSA
                public key exist in the key directory.
              </p>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-1.5">
                Access Permission
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPermission('view')}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                    permission === 'view'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  View Only
                </button>
                <button
                  type="button"
                  onClick={() => setPermission('download')}
                  className={`rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                    permission === 'download'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  View &amp; Download
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || documents.length === 0}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="h-4 w-4" />
              )}
              <span>{submitting ? 'Wrapping Key...' : 'Encrypt Key & Share'}</span>
            </button>
          </form>
        </div>

        {/* Outgoing Share Management Table */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Shared Document Management
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {outgoingShares.filter((s) => s.status === 'active').length} active
            </span>
          </div>

          {dataLoading ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading share grants...</div>
          ) : outgoingShares.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Share2 className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900">No outbound shares yet</p>
              <p className="text-xs text-slate-500">
                Use the form to share an encrypted document with a registered user.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                    <th className="py-3 px-4">Document &amp; Recipient</th>
                    <th className="py-3 px-4">Permission</th>
                    <th className="py-3 px-4">Shared Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {outgoingShares.map((share) => {
                    const isActive = share.status === 'active';
                    const isBusy = busyShareId === share.shareId;
                    return (
                      <tr key={share.shareId} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <Link
                            to={`/document/${share.documentId}`}
                            className="font-semibold text-slate-900 hover:text-blue-600 max-w-[200px] truncate block"
                          >
                            {share.fileName}
                          </Link>
                          <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[200px]">
                            {share.recipientEmail}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          {isActive ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTogglePermission(share)}
                              className="text-xs font-medium text-blue-600 hover:text-blue-700 underline underline-offset-4 disabled:opacity-50"
                              title="Click to switch permission"
                            >
                              {share.permission === 'download' ? 'View & Download' : 'View Only'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {share.permission === 'download' ? 'View & Download' : 'View Only'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {formatShortDate(share.sharedAt)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-600">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Revoked
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {isActive ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setRevokeTarget(share)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Ban className="h-3.5 w-3.5" />
                              )}
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Key wiped</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Revoke Confirmation Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Revoke Document Access?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Revoking access for{' '}
              <span className="text-slate-900 font-semibold">{revokeTarget.recipientEmail}</span> on{' '}
              <span className="text-slate-900 font-semibold">{revokeTarget.fileName}</span> will
              immediately wipe their wrapped AES-256 decryption key, lock the share state, and send
              them a revocation alert.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyShareId === revokeTarget.shareId}
                onClick={() => void handleRevoke(revokeTarget)}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busyShareId === revokeTarget.shareId ? 'Revoking...' : 'Confirm Revoke'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
