import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type StaticAppRoute =
  | '/'
  | '/register'
  | '/login'
  | '/dashboard'
  | '/documents'
  | '/shared-with-me'
  | '/share'
  | '/security'
  | '/activity'
  | '/profile'
  | '/settings'
  | '/case-study';

export type AppRoute = StaticAppRoute | `/document/${string}`;

const VALID_STATIC_ROUTES: StaticAppRoute[] = [
  '/',
  '/register',
  '/login',
  '/dashboard',
  '/documents',
  '/shared-with-me',
  '/share',
  '/security',
  '/activity',
  '/profile',
  '/settings',
  '/case-study',
];

const PENDING_REDIRECT_KEY = 'ciphervault_pending_redirect';

export function extractDocumentRouteId(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, '');
  const match = /^\/document\/([a-zA-Z0-9_-]+)$/.exec(clean);
  return match ? match[1] : null;
}

export function normalizePath(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (VALID_STATIC_ROUTES.includes(clean as StaticAppRoute)) {
    return clean as StaticAppRoute;
  }
  const docId = extractDocumentRouteId(clean);
  if (docId) {
    return `/document/${docId}`;
  }
  return '/';
}

export function isSafeInternalRedirect(target: string | null | undefined): target is string {
  if (!target) return false;
  if (!target.startsWith('/') || target.startsWith('//')) return false;
  if (target.startsWith('/login') || target.startsWith('/register')) return false;
  return true;
}

export function savePendingRedirect(target: string): void {
  if (!isSafeInternalRedirect(target)) return;
  try {
    window.sessionStorage.setItem(PENDING_REDIRECT_KEY, target);
  } catch {
    // ignore storage restriction
  }
}

export function peekPendingRedirect(queryParams?: URLSearchParams): string | null {
  const param = queryParams?.get('redirect');
  if (isSafeInternalRedirect(param)) {
    return param;
  }
  try {
    const stored = window.sessionStorage.getItem(PENDING_REDIRECT_KEY);
    if (isSafeInternalRedirect(stored)) {
      return stored;
    }
  } catch {
    // ignore
  }
  return null;
}

export function consumePendingRedirect(queryParams?: URLSearchParams): string {
  const target = peekPendingRedirect(queryParams);
  try {
    window.sessionStorage.removeItem(PENDING_REDIRECT_KEY);
  } catch {
    // ignore
  }
  return target || '/dashboard';
}

interface RouterContextValue {
  path: AppRoute;
  queryParams: URLSearchParams;
  navigate: (to: AppRoute | string) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [locationState, setLocationState] = useState<{
    path: AppRoute;
    search: string;
  }>(() => ({
    path: normalizePath(window.location.pathname),
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        path: normalizePath(window.location.pathname),
        search: window.location.search,
      });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((to: AppRoute | string) => {
    const url = new URL(to, window.location.origin);
    const nextPath = normalizePath(url.pathname);
    const nextSearch = url.search;
    window.history.pushState({}, '', `${nextPath}${nextSearch}`);
    setLocationState({ path: nextPath, search: nextSearch });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <RouterContext.Provider
      value={{
        path: locationState.path,
        queryParams: new URLSearchParams(locationState.search),
        navigate,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}

export function Link({
  to,
  className,
  children,
  onClick,
  title,
}: {
  to: AppRoute | string;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
  title?: string;
}) {
  const { navigate } = useRouter();
  return (
    <a
      href={to}
      title={title}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        onClick?.();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
