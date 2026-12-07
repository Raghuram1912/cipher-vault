import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Shield,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { firebaseProjectId } from '../lib/firebase';
import {
  createEncryptedKeyExportFile,
  hasKeyBackup,
  importEncryptedKeyExportFile,
  saveEncryptedKeyBackup,
  type EncryptedExportedKeyFile,
} from '../services/vaultService';

export function SettingsPage() {
  const {
    firebaseUser,
    keyMaterial,
    isDemoMode,
    sendPasswordReset,
    unlockBackupWithPassphrase,
    updateLocalKeyState,
  } = useAuth();
  const { showToast } = useToast();

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const [pendingImportFile, setPendingImportFile] = useState<EncryptedExportedKeyFile | null>(null);

  const [backupExists, setBackupExists] = useState(false);
  const [savingBackup, setSavingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [exportingFile, setExportingFile] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);

  useEffect(() => {
    if (!firebaseUser?.uid) return;
    void hasKeyBackup(firebaseUser.uid).then(setBackupExists);
  }, [firebaseUser?.uid]);

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.email || !keyMaterial) return;
    if (backupPassphrase.length < 8) {
      showToast({
        title: 'Passphrase too short',
        message: 'Use at least 8 characters to wrap your RSA private key.',
        variant: 'error',
      });
      return;
    }

    setSavingBackup(true);
    try {
      await saveEncryptedKeyBackup({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        keyMaterial,
        passphrase: backupPassphrase,
      });
      setBackupExists(true);
      setBackupPassphrase('');
      showToast({
        title: 'Encrypted cloud backup saved',
        message: 'Wrapped with PBKDF2-SHA256 (100,000 iterations) + AES-256-GCM.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Backup failed',
        message: err instanceof Error ? err.message : 'Unable to store key backup.',
        variant: 'error',
      });
    } finally {
      setSavingBackup(false);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restorePassphrase) return;
    setRestoringBackup(true);
    try {
      await unlockBackupWithPassphrase(restorePassphrase);
      setRestorePassphrase('');
      showToast({
        title: 'RSA keypair restored',
        message: 'Your private key is now unwrapped and active in IndexedDB.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Restore failed',
        message: err instanceof Error ? err.message : 'Incorrect passphrase.',
        variant: 'error',
      });
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleExportEncryptedFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyMaterial) return;
    if (exportPassphrase.length < 8) {
      showToast({
        title: 'Passphrase required',
        message: 'Enter at least 8 characters to encrypt your exported key file.',
        variant: 'error',
      });
      return;
    }

    setExportingFile(true);
    try {
      const payload = await createEncryptedKeyExportFile(keyMaterial, exportPassphrase);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ciphervault-encrypted-key-${keyMaterial.keyFingerprint}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportPassphrase('');
      showToast({
        title: 'Encrypted key file exported',
        message: 'Private key was wrapped with PBKDF2 + AES-256-GCM before export.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Export failed',
        message: err instanceof Error ? err.message : 'Unable to export key file.',
        variant: 'error',
      });
    } finally {
      setExportingFile(false);
    }
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as EncryptedExportedKeyFile;
      if (parsed.format !== 'ciphervault-pbkdf2-aes256gcm-v1') {
        throw new Error('Only passphrase-encrypted CipherVault key files are supported.');
      }
      setPendingImportFile(parsed);
    } catch (err) {
      showToast({
        title: 'Invalid backup file',
        message: err instanceof Error ? err.message : 'Could not read key file.',
        variant: 'error',
      });
    }
    e.target.value = '';
  };

  const handleConfirmImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingImportFile || !firebaseUser) return;
    setImportingFile(true);
    try {
      const restored = await importEncryptedKeyExportFile(
        firebaseUser.uid,
        pendingImportFile,
        importPassphrase
      );
      updateLocalKeyState(restored);
      setPendingImportFile(null);
      setImportPassphrase('');
      showToast({
        title: 'Encrypted key imported',
        message: `Loaded RSA key ${restored.keyFingerprint} into wrapped keystore.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Import failed',
        message: err instanceof Error ? err.message : 'Incorrect passphrase for backup file.',
        variant: 'error',
      });
    } finally {
      setImportingFile(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!firebaseUser?.email) return;
    setSendingReset(true);
    try {
      await sendPasswordReset(firebaseUser.email);
      showToast({
        title: 'Reset link sent',
        message: `Password reset email sent to ${firebaseUser.email}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Reset failed',
        message: err instanceof Error ? err.message : 'Unable to send reset email.',
        variant: 'error',
      });
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Security &amp; Settings</h2>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage passphrase-wrapped RSA key backups, encrypted key portability, and account security.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Cloud Passphrase Backup */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-blue-600" />
                <span>Cloud Passphrase Key Backup</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Wrap your private key in-browser using PBKDF2-SHA256 (100,000 rounds) and
                AES-256-GCM before storing the ciphertext in Cloud Firestore.
              </p>
            </div>
            {backupExists && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 shrink-0">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Backed up
              </span>
            )}
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
            <span className="text-slate-500">Active Key Fingerprint</span>
            <span className="font-mono text-blue-700 font-semibold tabular-nums">
              {keyMaterial?.keyFingerprint || 'Locked'}
            </span>
          </div>

          <form onSubmit={handleCreateBackup} className="space-y-2.5">
            <label htmlFor="backup-pass" className="block text-xs font-medium text-slate-700">
              {backupExists ? 'Update Encrypted Cloud Backup' : 'Create Encrypted Cloud Backup'}
            </label>
            <div className="flex gap-2">
              <input
                id="backup-pass"
                type="password"
                value={backupPassphrase}
                onChange={(e) => setBackupPassphrase(e.target.value)}
                placeholder="Min 8-character recovery passphrase"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="submit"
                disabled={savingBackup || !keyMaterial}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {savingBackup ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                <span>{savingBackup ? 'Saving...' : 'Back Up Key'}</span>
              </button>
            </div>
          </form>

          {backupExists && (
            <form onSubmit={handleRestoreBackup} className="space-y-2.5 border-t border-slate-200 pt-4">
              <label htmlFor="restore-pass" className="block text-xs font-medium text-slate-700">
                Restore Key From Cloud Backup
              </label>
              <div className="flex gap-2">
                <input
                  id="restore-pass"
                  type="password"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Enter recovery passphrase"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="submit"
                  disabled={restoringBackup}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {restoringBackup ? 'Restoring...' : 'Restore'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Encrypted File Export/Import & Account Security */}
        <div className="lg:col-span-6 space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Encrypted Key File Portability
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Export or import a passphrase-encrypted key bundle. Plaintext private keys are never
              exported or saved to localStorage.
            </p>

            <form onSubmit={handleExportEncryptedFile} className="flex gap-2">
              <input
                type="password"
                value={exportPassphrase}
                onChange={(e) => setExportPassphrase(e.target.value)}
                placeholder="Export encryption passphrase (8+ chars)"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
              <button
                type="submit"
                disabled={exportingFile || !keyMaterial}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportingFile ? 'Wrapping...' : 'Export Encrypted Key'}</span>
              </button>
            </form>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                <span>Select Encrypted Key File (.json)</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => void handleSelectImportFile(e)}
                />
              </label>

              {pendingImportFile && (
                <form onSubmit={handleConfirmImport} className="flex gap-2">
                  <input
                    type="password"
                    required
                    value={importPassphrase}
                    onChange={(e) => setImportPassphrase(e.target.value)}
                    placeholder={`Passphrase for ${pendingImportFile.keyFingerprint}`}
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                  <button
                    type="submit"
                    disabled={importingFile}
                    className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {importingFile ? 'Unwrapping...' : 'Import Key'}
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Authentication &amp; Backend
              </h3>
              <span className="font-mono text-xs text-blue-600 font-medium">
                {isDemoMode ? 'DEMO MODE' : firebaseProjectId}
              </span>
            </div>

            {!isDemoMode && (
              <button
                type="button"
                disabled={sendingReset}
                onClick={() => void handleSendPasswordReset()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>{sendingReset ? 'Sending...' : 'Send Password Reset Email'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Zero-Trust Notice */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs flex items-start gap-3">
        <Shield className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-600 leading-relaxed">
          <p className="font-semibold text-slate-900">Zero-Trust Key &amp; Database Enforcement</p>
          <p className="mt-1">
            All local RSA private keys are wrapped with a non-extractable AES-256-GCM device key
            inside IndexedDB. Cloud backups use PBKDF2-SHA256 + AES-256-GCM, and Firestore rules
            enforce strict owner/recipient authorization across every collection and QR access link.
          </p>
        </div>
      </div>
    </div>
  );
}
