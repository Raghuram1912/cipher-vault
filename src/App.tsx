/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  consumePendingRedirect,
  extractDocumentRouteId,
  peekPendingRedirect,
  RouterProvider,
  savePendingRedirect,
  useRouter,
} from './components/Router';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ActivityLogsPage } from './pages/ActivityLogsPage';
import { EmailVerificationGate, LoginPage, RegisterPage } from './pages/AuthPages';
import { CaseStudyPage } from './pages/CaseStudyPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentDetailsPage } from './pages/DocumentDetailsPage';
import { LandingPage } from './pages/LandingPage';
import { MyDocumentsPage } from './pages/MyDocumentsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SecurityCenterPage } from './pages/SecurityCenterPage';
import { SettingsPage } from './pages/SettingsPage';
import { ShareDocumentsPage } from './pages/ShareDocumentsPage';
import { SharedWithMePage } from './pages/SharedWithMePage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { firebaseUser, isDemoMode, profile, emailVerified, authLoading } = useAuth();
  const { path, navigate } = useRouter();

  const isAuthenticated = isDemoMode ? Boolean(profile) : Boolean(firebaseUser);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      if (path !== '/dashboard') {
        savePendingRedirect(path);
        navigate(`/login?redirect=${encodeURIComponent(path)}`);
      } else {
        navigate('/login');
      }
    }
  }, [authLoading, isAuthenticated, path, navigate]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="h-7 w-7 text-blue-600 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (!isDemoMode && !emailVerified) {
    return <EmailVerificationGate />;
  }

  return <AppShell>{children}</AppShell>;
}

function GuestOnlyRoute({ children }: { children: React.ReactNode }) {
  const { firebaseUser, isDemoMode, profile, emailVerified, authLoading } = useAuth();
  const { queryParams, navigate } = useRouter();

  const isVerifiedAuthed = isDemoMode
    ? Boolean(profile)
    : Boolean(firebaseUser && emailVerified);

  useEffect(() => {
    if (!authLoading && isVerifiedAuthed) {
      const target = consumePendingRedirect(queryParams);
      navigate(target);
    }
  }, [authLoading, isVerifiedAuthed, queryParams, navigate]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="h-7 w-7 text-blue-600 animate-spin" />
      </div>
    );
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { path, queryParams } = useRouter();

  // Keep query redirect synced in sessionStorage if present
  useEffect(() => {
    const target = peekPendingRedirect(queryParams);
    if (target) savePendingRedirect(target);
  }, [queryParams]);

  const docId = extractDocumentRouteId(path);
  if (docId) {
    return (
      <ProtectedRoute>
        <DocumentDetailsPage docId={docId} />
      </ProtectedRoute>
    );
  }

  switch (path) {
    case '/':
      return <LandingPage />;
    case '/register':
      return (
        <GuestOnlyRoute>
          <RegisterPage />
        </GuestOnlyRoute>
      );
    case '/login':
      return (
        <GuestOnlyRoute>
          <LoginPage />
        </GuestOnlyRoute>
      );
    case '/dashboard':
      return (
        <ProtectedRoute>
          <DashboardPage />
        </ProtectedRoute>
      );
    case '/documents':
      return (
        <ProtectedRoute>
          <MyDocumentsPage />
        </ProtectedRoute>
      );
    case '/shared-with-me':
      return (
        <ProtectedRoute>
          <SharedWithMePage />
        </ProtectedRoute>
      );
    case '/share':
      return (
        <ProtectedRoute>
          <ShareDocumentsPage />
        </ProtectedRoute>
      );
    case '/security':
      return (
        <ProtectedRoute>
          <SecurityCenterPage />
        </ProtectedRoute>
      );
    case '/activity':
      return (
        <ProtectedRoute>
          <ActivityLogsPage />
        </ProtectedRoute>
      );
    case '/profile':
      return (
        <ProtectedRoute>
          <ProfilePage />
        </ProtectedRoute>
      );
    case '/settings':
      return (
        <ProtectedRoute>
          <SettingsPage />
        </ProtectedRoute>
      );
    case '/case-study':
      return <CaseStudyRoute />;
    default:
      return <LandingPage />;
  }
}

function CaseStudyRoute() {
  const { firebaseUser, isDemoMode, profile, emailVerified } = useAuth();
  const isAuthed = isDemoMode ? Boolean(profile) : Boolean(firebaseUser && emailVerified);
  if (isAuthed) {
    return (
      <AppShell>
        <CaseStudyPage embeddedInShell />
      </AppShell>
    );
  }
  return <CaseStudyPage />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider>
            <AppRoutes />
          </RouterProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
