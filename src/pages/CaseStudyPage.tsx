import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink, FileDown, FileText, Shield } from 'lucide-react';
import { Link } from '../components/Router';
import { useAuth } from '../context/AuthContext';
import { createCaseStudyPdfDoc, downloadCaseStudyReportPdf } from '../lib/caseStudyPdf';

export function CaseStudyPage({ embeddedInShell = false }: { embeddedInShell?: boolean }) {
  const { firebaseUser, keyMaterial, documents, outgoingShares, incomingShares, activityLogs } =
    useAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const encryptedDocuments = documents.filter((d) => d.algorithm === 'AES-256-GCM').length;
    return {
      userEmail: firebaseUser?.email,
      totalDocuments: documents.length,
      encryptedDocuments,
      totalShares: outgoingShares.length + incomingShares.length,
      auditEvents: activityLogs.length,
      keyFingerprint: keyMaterial?.keyFingerprint,
    };
  }, [
    firebaseUser?.email,
    documents,
    outgoingShares.length,
    incomingShares.length,
    activityLogs.length,
    keyMaterial?.keyFingerprint,
  ]);

  useEffect(() => {
    const pdfDoc = createCaseStudyPdfDoc(metrics);
    const pdfBlob = pdfDoc.output('blob');
    const url = URL.createObjectURL(pdfBlob);
    setBlobUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [metrics]);

  return (
    <div className={embeddedInShell ? 'space-y-4' : 'min-h-screen bg-[#F8FAFC] text-slate-900'}>
      {!embeddedInShell && (
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <Link
              to="/"
              className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Shield className="h-4 w-4" />
              </div>
              <span>CipherVault</span>
            </Link>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Home</span>
            </Link>
          </div>
        </header>
      )}

      <div className={embeddedInShell ? 'space-y-4' : 'max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4'}>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-200 shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">
                CipherVault Case Study Report (12 Pages · PDF)
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Complete academic cybersecurity report covering STRIDE threat model, AES-256-GCM &amp;
                RSA-OAEP cryptography, Firestore security rules, QR access, and cloud deployment diagnostics.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="/CipherVault_Case_Study_Report.pdf"
              download="CipherVault_Case_Study_Report.pdf"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Static PDF File</span>
            </a>
            <button
              type="button"
              onClick={() => downloadCaseStudyReportPdf(metrics)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors shadow-xs"
            >
              <FileDown className="h-4 w-4" />
              <span>Download PDF (12 Pages)</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          {blobUrl ? (
            <iframe
              src={blobUrl}
              title="CipherVault 12-Page Case Study Report PDF"
              className="w-full h-[78vh] min-h-[680px] border-0 bg-slate-100"
            />
          ) : (
            <div className="p-12 text-center text-sm text-slate-500">
              Generating 12-page PDF preview...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
