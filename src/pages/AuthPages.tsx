import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  QrCode,
  RefreshCw,
  Shield,
} from 'lucide-react';
import {
  consumePendingRedirect,
  Link,
  peekPendingRedirect,
  useRouter,
} from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.5 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"
      />
    </svg>
  );
}

export function RegisterPage() {
  const { registerWithEmail, loginWithGoogle, isDemoMode } = useAuth();
  const { queryParams, navigate } = useRouter();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pendingRedirect = peekPendingRedirect(queryParams);
  const loginLink = pendingRedirect
    ? `/login?redirect=${encodeURIComponent(pendingRedirect)}`
    : '/login';

  const passwordChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!passwordChecks.length || !passwordChecks.upper || !passwordChecks.number) {
      setError('Password must be at least 8 characters with 1 uppercase letter and 1 number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await registerWithEmail(name, email, password);
      showToast({
        title: isDemoMode ? 'Demo vault created' : 'Account created — verify your email',
        message: isDemoMode
          ? 'Signed into local Demo Mode.'
          : 'A verification link has been sent to your email address.',
        variant: 'success',
      });
      if (isDemoMode) {
        navigate(consumePendingRedirect(queryParams));
      } else {
        navigate(pendingRedirect || '/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
      showToast({
        title: 'Authenticated with Google',
        message: 'Your RSA-OAEP vault keypair is ready.',
        variant: 'success',
      });
      navigate(consumePendingRedirect(queryParams));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2 text-slate-900 font-display font-bold">
            <Shield className="h-4 w-4 text-blue-600" />
            <span>CipherVault</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Create Vault Account</h1>
            <p className="mt-1 text-sm text-slate-600">
              Register to generate your browser-based RSA-OAEP-2048 encryption identity.
            </p>
          </div>

          {pendingRedirect && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 flex items-start gap-2.5 text-xs text-blue-900">
              <QrCode className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Create your account to verify access and automatically open your scanned document.
              </span>
            </div>
          )}

          {isDemoMode && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              DEMO MODE active because Firebase config is missing.
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 flex items-start gap-2.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {!isDemoMode && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogle}
                className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                <GoogleMark />
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="mx-3 text-xs text-slate-400">or register with email</span>
                <div className="flex-grow border-t border-slate-200" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div>
              <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="reg-pass"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                <span className={passwordChecks.length ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                  8+ characters
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={passwordChecks.upper ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                  1 uppercase
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={passwordChecks.number ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                  1 number
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 mb-1.5">
                Confirm Password
              </label>
              <input
                id="reg-confirm"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Creating Account...' : 'Create Secure Account'}</span>
            </button>
          </form>

          <p className="text-center text-xs text-slate-600">
            Already registered?{' '}
            <Link to={loginLink} className="text-blue-600 hover:text-blue-700 font-semibold">
              Sign in to your vault
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { loginWithEmail, loginWithGoogle, sendPasswordReset, isDemoMode } = useAuth();
  const { queryParams, navigate } = useRouter();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const pendingRedirect = peekPendingRedirect(queryParams);
  const registerLink = pendingRedirect
    ? `/register?redirect=${encodeURIComponent(pendingRedirect)}`
    : '/register';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await loginWithEmail(email, password);
      showToast({
        title: 'Signed in',
        message: 'Vault session authenticated.',
        variant: 'success',
      });
      navigate(consumePendingRedirect(queryParams));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.includes('@')) {
      setError('Enter your registered email address.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(email);
      setResetSent(true);
      showToast({
        title: 'Password reset sent',
        message: `Check ${email} for reset instructions.`,
        variant: 'success',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginWithGoogle();
      showToast({
        title: 'Signed in with Google',
        message: 'Welcome back to CipherVault.',
        variant: 'success',
      });
      navigate(consumePendingRedirect(queryParams));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2 text-slate-900 font-display font-bold">
            <Shield className="h-4 w-4 text-blue-600" />
            <span>CipherVault</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'login' ? 'Sign In to CipherVault' : 'Reset Your Password'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {mode === 'login'
                ? 'Authenticate to access your encrypted documents and shared keys.'
                : 'Enter your account email to receive a Firebase password reset link.'}
            </p>
          </div>

          {pendingRedirect && mode === 'login' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 flex items-start gap-2.5 text-xs text-blue-900">
              <QrCode className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                Sign in to verify your permissions and automatically open your scanned document.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 flex items-start gap-2.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'login' ? (
            <>
              {!isDemoMode && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogle}
                    className="w-full flex items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-50"
                  >
                    <GoogleMark />
                    <span>Continue with Google</span>
                  </button>

                  <div className="relative flex items-center">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="mx-3 text-xs text-slate-400">or sign in with email</span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>
                </>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@university.edu"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-pass" className="text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setResetSent(false);
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="login-pass"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                      aria-label="Toggle password visibility"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{loading ? 'Authenticating...' : 'Sign In'}</span>
                </button>
              </form>

              <p className="text-center text-xs text-slate-600">
                New to CipherVault?{' '}
                <Link to={registerLink} className="text-blue-600 hover:text-blue-700 font-semibold">
                  Create an account
                </Link>
              </p>
            </>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4">
              {resetSent && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 flex items-start gap-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>Password reset instructions have been sent to {email}.</span>
                </div>
              )}

              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Account Email Address
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Send Reset Link</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('login');
                }}
                className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Return to Sign In
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmailVerificationGate() {
  const { firebaseUser, resendVerificationEmail, refreshVerificationState, logout } = useAuth();
  const { queryParams, navigate } = useRouter();
  const { showToast } = useToast();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);

  const handleCheck = async () => {
    setChecking(true);
    try {
      const ok = await refreshVerificationState();
      if (ok) {
        showToast({
          title: 'Email verified',
          message: 'Your cryptographic vault is now unlocked.',
          variant: 'success',
        });
        const pending = peekPendingRedirect(queryParams);
        if (pending) {
          navigate(consumePendingRedirect(queryParams));
        }
      } else {
        showToast({
          title: 'Not verified yet',
          message: 'Please click the verification link in your inbox, then check again.',
          variant: 'info',
        });
      }
    } catch (err) {
      showToast({
        title: 'Verification check failed',
        message: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      await resendVerificationEmail();
      showToast({
        title: 'Verification email sent',
        message: `Sent to ${firebaseUser?.email}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Failed to resend',
        message: err instanceof Error ? err.message : 'Please wait a moment.',
        variant: 'error',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 border border-blue-200 text-blue-600">
          <MailCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Verify Your Email Address
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            Security rules require verified email ownership before generating vault keys or
            opening encrypted documents. Check{' '}
            <span className="text-slate-900 font-semibold">{firebaseUser?.email}</span> and click
            the verification link.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheck}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span>I&apos;ve Verified My Email</span>
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={handleResend}
            className="w-full rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
          >
            {resending ? 'Sending...' : 'Resend Verification Email'}
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-800 pt-2"
          >
            Sign out and use a different account
          </button>
        </div>
      </div>
    </div>
  );
}
