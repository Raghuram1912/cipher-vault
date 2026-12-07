import React, { useState } from 'react';
import {
  Activity,
  Bell,
  FileDown,
  FileText,
  Inbox,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateTime } from '../lib/format';
import { markAllNotificationsRead, markNotificationRead } from '../services/vaultService';
import { extractDocumentRouteId, Link, useRouter, type AppRoute } from './Router';

const NAV_ITEMS: { to: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/documents', label: 'My Documents', icon: FileText },
  { to: '/shared-with-me', label: 'Shared With Me', icon: Inbox },
  { to: '/share', label: 'Share Documents', icon: Share2 },
  { to: '/security', label: 'Security Center', icon: ShieldCheck },
  { to: '/activity', label: 'Activity Logs', icon: Activity },
  { to: '/case-study', label: 'Case Study PDF', icon: FileDown },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const STATIC_ROUTE_TITLES: Record<string, string> = {
  '/': 'Home',
  '/register': 'Register',
  '/login': 'Login',
  '/dashboard': 'Dashboard',
  '/documents': 'My Documents',
  '/shared-with-me': 'Shared With Me',
  '/share': 'Share Documents',
  '/security': 'Security Center',
  '/activity': 'Activity Logs',
  '/case-study': 'Case Study Report (PDF)',
  '/profile': 'Profile',
  '/settings': 'Settings',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    profile,
    firebaseUser,
    isDemoMode,
    keyMaterial,
    needsBackupRestore,
    notifications,
    accessRequests,
    logout,
    unlockBackupWithPassphrase,
    resetKeypair,
  } = useAuth();
  const { path, navigate } = useRouter();
  const { showToast } = useToast();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [passphraseInput, setPassphraseInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const pendingRequestsCount = accessRequests.filter((r) => r.status === 'pending').length;
  const currentTitle = extractDocumentRouteId(path)
    ? 'Document Details'
    : STATIC_ROUTE_TITLES[path] || 'Workspace';

  const handleLogout = async () => {
    await logout();
    showToast({ title: 'Signed out', message: 'Your vault session has been closed.', variant: 'info' });
    navigate('/login');
  };

  const handleUnlockKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphraseInput.trim()) return;
    setUnlocking(true);
    try {
      await unlockBackupWithPassphrase(passphraseInput);
      setPassphraseInput('');
      showToast({
        title: 'Private key unlocked',
        message: 'Your RSA-OAEP-2048 private key is active in local memory.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Incorrect passphrase',
        message: err instanceof Error ? err.message : 'Unable to unwrap key backup.',
        variant: 'error',
      });
    } finally {
      setUnlocking(false);
    }
  };

  const handleGenerateFreshKey = async () => {
    setUnlocking(true);
    try {
      await resetKeypair();
      showToast({
        title: 'New RSA-OAEP keypair generated',
        message: 'You can now encrypt and share new documents from this browser.',
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Key generation failed',
        message: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setUnlocking(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 h-16 border-b border-slate-200">
        <Link to="/dashboard" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            <Shield className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900">
            CipherVault
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-2 text-slate-400 hover:text-slate-700 rounded-lg"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {isDemoMode && (
        <div className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          DEMO MODE: Firebase configuration unavailable.
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = path === item.to;
          const showRequestCount = item.to === '/share' && pendingRequestsCount > 0;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-blue-50 text-blue-600 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {showRequestCount && (
                <span className="text-xs font-mono font-semibold text-blue-600 tabular-nums">
                  {pendingRequestsCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">RSA Vault Key</span>
            <span className={keyMaterial ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
              {keyMaterial ? 'Active' : 'Locked'}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-700 truncate tabular-nums">
            {keyMaterial?.keyFingerprint || profile?.keyFingerprint || 'Initializing...'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        >
          <LogOut className="h-4 w-4 text-slate-500" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Vault</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display text-base font-semibold text-slate-900 truncate">
                {currentTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Notifications Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:border-blue-300 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount + pendingRequestsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount + pendingRequestsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 z-50 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
                      <span className="text-sm font-semibold text-slate-900">Notifications</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllNotificationsRead(notifications)}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    {pendingRequestsCount > 0 && (
                      <div
                        onClick={() => {
                          setNotifOpen(false);
                          navigate('/share');
                        }}
                        className="px-4 py-2.5 bg-blue-50 border-b border-blue-100 cursor-pointer hover:bg-blue-100/70 transition-colors flex items-center justify-between text-xs"
                      >
                        <span className="font-medium text-blue-900">
                          {pendingRequestsCount} pending QR access{' '}
                          {pendingRequestsCount === 1 ? 'request' : 'requests'}
                        </span>
                        <span className="font-semibold text-blue-600">Review</span>
                      </div>
                    )}

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          No share or revocation alerts yet.
                        </div>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <div
                            key={n.notificationId}
                            onClick={() => {
                              if (!n.read) void markNotificationRead(n.notificationId);
                              setNotifOpen(false);
                              navigate('/shared-with-me');
                            }}
                            className={`p-3.5 cursor-pointer hover:bg-slate-50 transition-colors ${
                              !n.read ? 'bg-blue-50/50' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-medium text-slate-800 leading-relaxed">
                                {n.message}
                              </p>
                              {!n.read && (
                                <span className="text-[11px] font-semibold text-blue-600 shrink-0">
                                  New
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                              {formatDateTime(n.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            <Link
              to="/profile"
              className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 hover:bg-slate-50 transition-colors"
            >
              <img
                src={
                  profile?.photoURL ||
                  firebaseUser?.photoURL ||
                  '/src/assets/images/avatar_security_analyst_1795104227890.jpg'
                }
                alt={profile?.displayName || 'User profile'}
                referrerPolicy="no-referrer"
                className="h-6 w-6 rounded-md object-cover bg-slate-100"
              />
              <span className="hidden sm:inline text-xs font-medium text-slate-700 max-w-[140px] truncate">
                {profile?.displayName || firebaseUser?.displayName || 'Vault Member'}
              </span>
            </Link>
          </div>
        </header>

        {/* Key Backup Unlock Prompt when signing in on a new browser */}
        {needsBackupRestore && (
          <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <KeyRound className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Unlock Your Cloud RSA Key Backup
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  You signed in on a browser without your local RSA private key. Enter your Vault Recovery Passphrase to decrypt your keypair, or generate a new keypair.
                </p>
              </div>
            </div>
            <form onSubmit={handleUnlockKey} className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="password"
                value={passphraseInput}
                onChange={(e) => setPassphraseInput(e.target.value)}
                placeholder="Vault passphrase"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={unlocking}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Lock className="h-3.5 w-3.5" />
                {unlocking ? 'Unlocking...' : 'Unlock Key'}
              </button>
              <button
                type="button"
                disabled={unlocking}
                onClick={handleGenerateFreshKey}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                New Keypair
              </button>
            </form>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
