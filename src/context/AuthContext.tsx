import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../lib/firebase';
import { generateRsaKeyPair, hashEmail } from '../lib/crypto';
import { saveLocalKeyMaterial, type StoredUserKeyMaterial } from '../lib/keystore';
import {
  ensureUserKeypairAndProfile,
  generateNewLocalKeypairForUser,
  logActivity,
  restoreEncryptedKeyBackup,
  subscribeActivityLogs,
  subscribeIncomingAccessRequests,
  subscribeIncomingShares,
  subscribeNotifications,
  subscribeOutgoingShares,
  subscribeOwnedDocuments,
} from '../services/vaultService';
import type {
  AccessRequest,
  ActivityLog,
  DocumentShare,
  SecureDocument,
  ShareNotification,
  UserProfile,
} from '../types';

export interface AuthContextValue {
  firebaseReady: boolean;
  isDemoMode: boolean;
  authLoading: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  keyMaterial: StoredUserKeyMaterial | null;
  needsBackupRestore: boolean;
  emailVerified: boolean;
  documents: SecureDocument[];
  outgoingShares: DocumentShare[];
  incomingShares: DocumentShare[];
  notifications: ShareNotification[];
  activityLogs: ActivityLog[];
  accessRequests: AccessRequest[];
  dataLoading: boolean;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationState: () => Promise<boolean>;
  unlockBackupWithPassphrase: (passphrase: string) => Promise<void>;
  resetKeypair: () => Promise<void>;
  updateLocalKeyState: (km: StoredUserKeyMaterial) => void;
  updateLocalProfileState: (next: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Authentication Console. Use "Continue with Google" or enable Email/Password under Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completion.';
    default:
      return error instanceof Error ? error.message : 'Authentication request failed.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const firebaseReady = isFirebaseConfigured();
  const [isDemoMode, setIsDemoMode] = useState<boolean>(!firebaseReady);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [keyMaterial, setKeyMaterial] = useState<StoredUserKeyMaterial | null>(null);
  const [needsBackupRestore, setNeedsBackupRestore] = useState<boolean>(false);

  const [documents, setDocuments] = useState<SecureDocument[]>([]);
  const [outgoingShares, setOutgoingShares] = useState<DocumentShare[]>([]);
  const [incomingShares, setIncomingShares] = useState<DocumentShare[]>([]);
  const [notifications, setNotifications] = useState<ShareNotification[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [dataLoading, setDataLoading] = useState<boolean>(false);

  const initializeAuthenticatedUser = useCallback(async (user: User) => {
    if (!user.email) return;
    if (!user.emailVerified) {
      setProfile(null);
      setKeyMaterial(null);
      setNeedsBackupRestore(false);
      return;
    }
    const res = await ensureUserKeypairAndProfile({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || user.email.split('@')[0],
      photoURL: user.photoURL || '',
    });
    setProfile(res.profile);
    setKeyMaterial(res.keyMaterial);
    setNeedsBackupRestore(res.needsBackupRestore);
  }, []);

  useEffect(() => {
    if (!firebaseReady || !auth) {
      setIsDemoMode(true);
      setAuthLoading(false);
      return;
    }

    let retryTimer: number | undefined;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (retryTimer) {
        window.clearTimeout(retryTimer);
        retryTimer = undefined;
      }
      setFirebaseUser(user);
      if (user) {
        try {
          await initializeAuthenticatedUser(user);
        } catch (err) {
          console.error('Failed to initialize user vault:', err);
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('client is offline') || msg.includes('unavailable')) {
            retryTimer = window.setTimeout(() => {
              if (auth.currentUser?.uid === user.uid) {
                void initializeAuthenticatedUser(auth.currentUser).catch(() => {
                  // Will retry when user refreshes or connectivity returns
                });
              }
            }, 3000);
          }
        }
      } else {
        setProfile(null);
        setKeyMaterial(null);
        setNeedsBackupRestore(false);
        setDocuments([]);
        setOutgoingShares([]);
        setIncomingShares([]);
        setNotifications([]);
        setActivityLogs([]);
        setAccessRequests([]);
      }
      setAuthLoading(false);
    });

    return () => {
      if (retryTimer) window.clearTimeout(retryTimer);
      unsubscribe();
    };
  }, [firebaseReady, initializeAuthenticatedUser]);

  // Attach real-time Firestore listeners only when authenticated & email verified
  useEffect(() => {
    if (!firebaseReady || !firebaseUser || !firebaseUser.emailVerified) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const uid = firebaseUser.uid;
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 5) setDataLoading(false);
    };

    const unsubDocs = subscribeOwnedDocuments(uid, (items) => {
      setDocuments(items);
      const totalEncrypted = items.reduce((sum, d) => sum + (d.encryptedSize || 0), 0);
      setProfile((prev) => (prev ? { ...prev, storageUsedBytes: totalEncrypted } : prev));
      markSettled();
    });
    const unsubOutShares = subscribeOutgoingShares(uid, (items) => {
      setOutgoingShares(items);
      markSettled();
    });
    const unsubInShares = subscribeIncomingShares(uid, (items) => {
      setIncomingShares(items);
      markSettled();
    });
    const unsubNotifs = subscribeNotifications(uid, (items) => {
      setNotifications(items);
      markSettled();
    });
    const unsubLogs = subscribeActivityLogs(uid, (items) => {
      setActivityLogs(items);
      markSettled();
    });
    const unsubRequests = subscribeIncomingAccessRequests(uid, (items) => {
      setAccessRequests(items);
    });

    return () => {
      unsubDocs();
      unsubOutShares();
      unsubInShares();
      unsubNotifs();
      unsubLogs();
      unsubRequests();
    };
  }, [firebaseReady, firebaseUser, firebaseUser?.emailVerified]);

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!firebaseReady) {
      // Explicit Demo Mode fallback ONLY when Firebase is not configured
      const generated = await generateRsaKeyPair();
      const uid = `demo_${Date.now()}`;
      const emailHash = await hashEmail(cleanEmail);
      const km: StoredUserKeyMaterial = {
        uid,
        publicKeySpki: generated.publicKeySpki,
        privateKey: generated.privateKey,
        keyFingerprint: generated.keyFingerprint,
        createdAt: new Date().toISOString(),
      };
      await saveLocalKeyMaterial(km);
      setKeyMaterial(km);
      setProfile({
        uid,
        displayName: cleanName,
        email: cleanEmail,
        emailHash,
        photoURL: '',
        role: 'user',
        keyFingerprint: generated.keyFingerprint,
        storageUsedBytes: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      setIsDemoMode(true);
      return;
    }

    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user);
      setFirebaseUser({ ...cred.user, displayName: cleanName } as User);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!firebaseReady) {
      throw new Error('Firebase is not configured. Use Demo registration to preview locally.');
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (cred.user.emailVerified) {
        await initializeAuthenticatedUser(cred.user);
        await logActivity({
          userId: cred.user.uid,
          userEmail: cred.user.email || cleanEmail,
          action: 'login',
          targetType: 'auth',
          targetId: cred.user.uid,
          targetName: cred.user.email || cleanEmail,
          details: 'Authenticated session via Email & Password.',
        });
      }
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  };

  const loginWithGoogle = async () => {
    if (!firebaseReady) {
      throw new Error('Firebase is not configured for Google OAuth.');
    }
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      await initializeAuthenticatedUser(cred.user);
      if (cred.user.emailVerified && cred.user.email) {
        await logActivity({
          userId: cred.user.uid,
          userEmail: cred.user.email,
          action: 'login',
          targetType: 'auth',
          targetId: cred.user.uid,
          targetName: cred.user.email,
          details: 'Authenticated session via Google Identity Provider.',
        });
      }
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  };

  const logout = async () => {
    if (firebaseReady && auth) {
      await signOut(auth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setKeyMaterial(null);
    setNeedsBackupRestore(false);
  };

  const sendPasswordReset = async (email: string) => {
    if (!firebaseReady) {
      throw new Error('Password reset requires live Firebase Authentication.');
    }
    try {
      await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  };

  const resendVerificationEmail = async () => {
    if (!firebaseReady || !auth.currentUser) {
      throw new Error('No authenticated session found.');
    }
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (error) {
      throw new Error(mapFirebaseAuthError(error));
    }
  };

  const refreshVerificationState = async (): Promise<boolean> => {
    if (!firebaseReady || !auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const updatedUser = auth.currentUser;
    setFirebaseUser(updatedUser);
    if (updatedUser.emailVerified) {
      await initializeAuthenticatedUser(updatedUser);
      if (updatedUser.email) {
        await logActivity({
          userId: updatedUser.uid,
          userEmail: updatedUser.email,
          action: 'register',
          targetType: 'auth',
          targetId: updatedUser.uid,
          targetName: updatedUser.email,
          details: 'Completed email verification and initialized RSA-OAEP-2048 vault keypair.',
        });
      }
      return true;
    }
    return false;
  };

  const unlockBackupWithPassphrase = async (passphrase: string) => {
    if (!firebaseUser?.email) throw new Error('User session required.');
    const restored = await restoreEncryptedKeyBackup({
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      passphrase,
    });
    setKeyMaterial(restored);
    setNeedsBackupRestore(false);
  };

  const resetKeypair = async () => {
    if (!firebaseUser?.email || !profile) throw new Error('User session required.');
    const nextKeys = await generateNewLocalKeypairForUser({
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: profile.displayName,
    });
    setKeyMaterial(nextKeys);
    setNeedsBackupRestore(false);
    setProfile((prev) => (prev ? { ...prev, keyFingerprint: nextKeys.keyFingerprint } : prev));
  };

  const updateLocalKeyState = (km: StoredUserKeyMaterial) => {
    setKeyMaterial(km);
    setNeedsBackupRestore(false);
  };

  const updateLocalProfileState = (next: Partial<UserProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...next } : prev));
  };

  const emailVerified = isDemoMode ? Boolean(profile) : Boolean(firebaseUser?.emailVerified);

  return (
    <AuthContext.Provider
      value={{
        firebaseReady,
        isDemoMode,
        authLoading,
        firebaseUser,
        profile,
        keyMaterial,
        needsBackupRestore,
        emailVerified,
        documents,
        outgoingShares,
        incomingShares,
        notifications,
        activityLogs,
        accessRequests,
        dataLoading,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        logout,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationState,
        unlockBackupWithPassphrase,
        resetKeypair,
        updateLocalKeyState,
        updateLocalProfileState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
