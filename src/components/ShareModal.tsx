import React, { useState } from 'react';
import { Loader2, Share2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { shareDocumentWithEmail } from '../services/vaultService';
import type { SecureDocument, SharePermission } from '../types';

export function ShareModal({
  docItem,
  onClose,
}: {
  docItem: SecureDocument | null;
  onClose: () => void;
}) {
  const { firebaseUser, profile, keyMaterial } = useAuth();
  const { showToast } = useToast();

  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState<SharePermission>('view');
  const [submitting, setSubmitting] = useState(false);

  if (!docItem) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyMaterial || !firebaseUser?.email || !profile) {
      showToast({
        title: 'Keypair required',
        message: 'Unlock or generate your RSA vault key before sharing.',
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
        title: 'Document securely shared',
        message: `Wrapped AES-256 key with ${recipientEmail}'s RSA public key.`,
        variant: 'success',
      });
      setRecipientEmail('');
      onClose();
    } catch (err) {
      showToast({
        title: 'Share failed',
        message: err instanceof Error ? err.message : 'Unable to share document.',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Share Encrypted Document
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[280px]">
              {docItem.fileName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close share dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="modal-share-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Registered Recipient Email
            </label>
            <input
              id="modal-share-email"
              type="email"
              required
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="colleague@university.edu"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Access Permission</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPermission('view')}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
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
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  permission === 'download'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                View &amp; Download
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
              {submitting ? 'Wrapping Key...' : 'Encrypt Key & Share'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
