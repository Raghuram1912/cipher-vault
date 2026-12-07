import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Fingerprint,
  HardDrive,
  Loader2,
  Mail,
  Save,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatShortDate, VAULT_QUOTA_BYTES } from '../lib/format';
import { updateUserProfileName } from '../services/vaultService';

export function ProfilePage() {
  const {
    firebaseUser,
    profile,
    keyMaterial,
    documents,
    outgoingShares,
    incomingShares,
    updateLocalProfileState,
  } = useAuth();
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile?.displayName) setDisplayName(profile.displayName);
  }, [profile?.displayName]);

  const storageUsed = documents.reduce((acc, d) => acc + (d.encryptedSize || 0), 0);
  const storagePct = Math.min(100, Math.round((storageUsed / VAULT_QUOTA_BYTES) * 100));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.email || !profile) return;
    setSaving(true);
    try {
      await updateUserProfileName({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName,
        photoURL: profile.photoURL || firebaseUser.photoURL || '',
        keyFingerprint: keyMaterial?.keyFingerprint || profile.keyFingerprint || '',
      });
      updateLocalProfileState({ displayName: displayName.trim() });
      showToast({
        title: 'Profile updated',
        message: 'Your display name has been updated across Firestore and your key directory.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">User Profile</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Verified vault identity, cryptographic fingerprint, and storage allocation.
          </p>
        </div>
        <Link
          to="/settings"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Key &amp; Security Settings</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-6">
          <div className="flex items-center gap-4">
            <img
              src={
                profile?.photoURL ||
                firebaseUser?.photoURL ||
                '/src/assets/images/avatar_security_analyst_1795104227890.jpg'
              }
              alt={profile?.displayName || 'Vault user'}
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-xl object-cover border border-slate-200 bg-slate-100"
            />
            <div className="min-w-0">
              <h3 className="font-display text-lg font-semibold text-slate-900 truncate">
                {profile?.displayName || 'Vault Member'}
              </h3>
              <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5 truncate">
                <Mail className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                <span>{firebaseUser?.email}</span>
              </p>
              <p className="text-xs text-emerald-700 flex items-center gap-1.5 mt-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>Verified Identity · Member since {formatShortDate(profile?.createdAt)}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4 border-t border-slate-200 pt-5">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Display Name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <span className="text-slate-500 block">Firebase Auth UID</span>
                <span className="font-mono text-slate-800 mt-1 block break-all">
                  {firebaseUser?.uid || profile?.uid}
                </span>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5">
                <span className="text-slate-500 block">Account Role</span>
                <span className="font-mono text-blue-700 font-semibold mt-1 block uppercase">
                  {profile?.role || 'user'}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Save Profile Changes</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <HardDrive className="h-4 w-4 text-blue-600" />
              <span>Vault Storage Allocation</span>
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                  {formatBytes(storageUsed)}
                </span>
                <span className="text-slate-500 tabular-nums">
                  of {formatBytes(VAULT_QUOTA_BYTES)} ({storagePct}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-blue-600"
                  style={{ width: `${Math.max(storageUsed > 0 ? 2 : 0, storagePct)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 text-center">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {documents.length}
                </p>
                <p className="text-[11px] text-slate-500">Owned</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {outgoingShares.filter((s) => s.status === 'active').length}
                </p>
                <p className="text-[11px] text-slate-500">Shared</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {incomingShares.filter((s) => s.status === 'active').length}
                </p>
                <p className="text-[11px] text-slate-500">Received</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Fingerprint className="h-4 w-4 text-blue-600" />
              <span>Cryptographic Identity</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your RSA-OAEP-2048 public key is published under your SHA-256 email hash so peers
              can wrap AES-256 keys exclusively for you.
            </p>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
              <span className="text-slate-500">Key Fingerprint</span>
              <span className="font-mono text-blue-700 font-semibold tabular-nums">
                {keyMaterial?.keyFingerprint || profile?.keyFingerprint || 'Not generated'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 pt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span>Wrapped with non-extractable device AES-GCM key</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
