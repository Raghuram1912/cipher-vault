import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileDown,
  FileKey2,
  Lock,
  QrCode,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';

export function LandingPage() {
  const { firebaseUser, emailVerified } = useAuth();
  const isAuthed = Boolean(firebaseUser && emailVerified);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Shield className="h-4 w-4" />
            </div>
            <span>CipherVault</span>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#architecture"
              className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#cryptography"
              className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Cryptography
            </a>
            <a
              href="#access-control"
              className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              Access Control
            </a>
            <Link
              to={isAuthed ? '/dashboard' : '/login'}
              className="hover:text-blue-600 transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthed ? 'Dashboard' : 'Sign In'}
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              to={isAuthed ? '/dashboard' : '/register'}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthed ? 'Open Vault' : 'Create Vault'}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-12 lg:pt-20 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-xs font-semibold tracking-wide text-blue-600 uppercase">
                Cloud-Based Secure Document Sharing System
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.12]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Encrypt documents in your browser before they reach the cloud.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                Every uploaded file is sealed locally using AES-256-GCM with a unique 96-bit
                initialization vector, verified with SHA-256, and shared via RSA-OAEP wrapped keys
                and authenticated QR access links.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  to={isAuthed ? '/dashboard' : '/register'}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 shadow-xs transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{isAuthed ? 'Go to Dashboard' : 'Get Started'}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Sign In</span>
                </Link>
                <Link
                  to="/case-study"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="h-4 w-4 text-blue-600" />
                  <span>Case Study PDF (12p)</span>
                </Link>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span>Web Crypto API</span>
                <span aria-hidden="true">·</span>
                <span>Firebase Auth &amp; Firestore</span>
                <span aria-hidden="true">·</span>
                <span>Authenticated QR Links</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <img
                  src="/src/assets/images/hero_vault_architecture_1795104227328.jpg"
                  alt="Cloud document security vault architecture"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-slate-900/15 to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-white">
                  <span className="font-mono">AES-256-GCM · RSA-OAEP-2048</span>
                  <span className="font-mono text-blue-200">Client-Side Encryption</span>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Cryptographic Specification Strip */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="font-mono text-lg font-semibold text-blue-600 tabular-nums">
                AES-256-GCM
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Authenticated Encryption</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                256-bit symmetric cipher with built-in authentication tag executed in browser memory.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="font-mono text-lg font-semibold text-blue-600 tabular-nums">96-Bit IV</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Unique Per Operation</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Cryptographically random 12-byte nonce generated via CSPRNG for every file upload.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="font-mono text-lg font-semibold text-blue-600 tabular-nums">SHA-256</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Integrity Verification</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Bit-for-bit digest comparison before upload and after decryption detects tampering.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="font-mono text-lg font-semibold text-blue-600 tabular-nums">
                QR Access Gate
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Permission-Checked QR</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Every file gets a unique route QR code that enforces sign-in and owner authorization.
              </p>
            </div>
          </div>
        </section>

        {/* Mechanism Section */}
        <section
          id="architecture"
          className="border-t border-slate-200 bg-white py-16 lg:py-20"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
                  Zero-Trust Sharing Workflow
                </h2>
                <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
                  CipherVault separates encrypted binary storage from access metadata and enforces
                  strict identity rules across every collection and QR scan.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                <div className="py-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-blue-600 shrink-0 tabular-nums">
                    01.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Digest &amp; Local Encryption
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      The browser computes the SHA-256 hash of your PDF, Word, text, or image file,
                      generates a random 256-bit DEK and 96-bit IV, and encrypts locally.
                    </p>
                  </div>
                </div>
                <div className="py-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-blue-600 shrink-0 tabular-nums">
                    02.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Encrypted Cloud Storage &amp; Automatic QR Code
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Only opaque AES-256-GCM ciphertext is stored in Firebase Storage while
                      Firestore records the IV, SHA-256 digest, wrapped key, and unique QR route.
                    </p>
                  </div>
                </div>
                <div className="py-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-blue-600 shrink-0 tabular-nums">
                    03.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Recipient Key Wrapping &amp; QR Verification
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      When sharing by email or QR request, your browser wraps the file key with the
                      recipient&apos;s RSA-OAEP public key alongside View or Download permissions.
                    </p>
                  </div>
                </div>
                <div className="py-4 flex gap-4">
                  <span className="font-mono text-sm font-semibold text-blue-600 shrink-0 tabular-nums">
                    04.
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Instant Revocation &amp; Audit Trail
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Revoking a share wipes the recipient&apos;s wrapped key, locks QR and dashboard
                      access, notifies the recipient, and appends an audit record.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div id="cryptography" className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden shadow-xs">
                <img
                  src="/src/assets/images/security_cryptography_visual_1795104228224.jpg"
                  alt="Hardware cryptographic security module and sapphire glass prism"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-4/3 object-cover"
                />
                <div className="p-5 space-y-2 border-t border-slate-200 bg-white">
                  <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
                    <FileKey2 className="h-4 w-4" />
                    <span>Passphrase Key Recovery</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Back up your RSA private key across devices using PBKDF2-SHA256 (100,000
                    iterations) and AES-256-GCM passphrase wrapping.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Access Control & Supported Capabilities */}
        <section id="access-control" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
                <ShieldCheck className="h-4 w-4" />
                <span>Verified Access &amp; Immutable Logs</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                Modern cloud document vault with cryptographic verification
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Supports PDF, DOC, DOCX, TXT, JPG, and PNG documents with full search, filtering,
                Grid/List views, automatic QR codes, permission toggles, and a live Security Center.
              </p>
              <div className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-xs text-slate-700">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Firebase Security Rules Enforced
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-blue-600" />
                  Zero Hardcoded Secrets
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-blue-600" />
                  Authenticated QR Access
                </span>
              </div>
            </div>
            <Link
              to={isAuthed ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{isAuthed ? 'Enter Vault Workspace' : 'Create Free Account'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 text-slate-800 font-medium">
            <Shield className="h-4 w-4 text-blue-600" />
            <span>CipherVault — Cloud-Based Secure Document Sharing System</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-slate-900 transition-colors">
              Login
            </Link>
            <Link to="/register" className="hover:text-slate-900 transition-colors">
              Register
            </Link>
            <Link to="/security" className="hover:text-slate-900 transition-colors">
              Security Center
            </Link>
            <a
              href="/CipherVault_Case_Study_Report.pdf"
              download="CipherVault_Case_Study_Report.pdf"
              className="hover:text-slate-900 transition-colors"
            >
              Case Study Report (PDF)
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
