import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Printer, ShieldCheck, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useToast } from '../context/ToastContext';
import { buildDocumentQrUrl, downloadQrPng, QrCodeGraphic } from './QrCodeGraphic';
import { Link } from './Router';

export interface QrTargetDocument {
  docId: string;
  fileName: string;
  fileType?: string;
}

export function QrCodeModal({
  target,
  onClose,
}: {
  target: QrTargetDocument | null;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  if (!target) return null;

  const qrUrl = buildDocumentQrUrl(target.docId);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      showToast({
        title: 'Document link copied',
        message: 'Recipients still require authentication and explicit access permission.',
        variant: 'success',
      });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast({
        title: 'Clipboard unavailable',
        message: 'Copy the URL manually from the link preview.',
        variant: 'error',
      });
    }
  };

  const handleDownloadPng = async () => {
    setDownloading(true);
    try {
      await downloadQrPng(qrUrl, target.fileName);
      showToast({
        title: 'QR code downloaded',
        message: `Saved PNG for ${target.fileName}.`,
        variant: 'success',
      });
    } catch (err) {
      showToast({
        title: 'Download failed',
        message: err instanceof Error ? err.message : 'Unable to generate PNG.',
        variant: 'error',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Document QR Code
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Authenticated route access only — keys are never embedded
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              aria-label="Close QR dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-6 flex flex-col items-center text-center space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <QrCodeGraphic
                url={qrUrl}
                size={216}
                alt={`QR code for ${target.fileName}`}
              />
            </div>

            <div className="space-y-1 max-w-full">
              <p className="font-display text-sm font-semibold text-slate-900 break-words px-2">
                {target.fileName}
              </p>
              <p className="text-xs text-slate-600">
                Scan this code to open this document in CipherVault.
              </p>
            </div>

            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between gap-2 text-left">
              <span className="font-mono text-[11px] text-slate-600 truncate">
                {qrUrl}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>

            <div className="w-full grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownloadPng()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloading ? 'Saving PNG...' : 'Download QR Code'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print QR Code</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between px-5 py-3.5 border-t border-slate-200 bg-slate-50">
            <Link
              to={`/document/${target.docId}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Document Page</span>
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Hidden on screen, visible during window.print() */}
      {createPortal(
        <div className="qr-print-sheet hidden">
          <div className="max-w-md w-full border border-slate-300 rounded-2xl p-8 text-center space-y-5 bg-white">
            <div className="flex items-center justify-center gap-2 text-blue-600 font-display font-bold text-lg">
              <ShieldCheck className="h-5 w-5" />
              <span>CipherVault</span>
            </div>
            <div className="flex justify-center">
              <QrCodeGraphic url={qrUrl} size={260} alt={`Printable QR for ${target.fileName}`} />
            </div>
            <div className="space-y-1">
              <p className="font-display text-lg font-bold text-slate-900 break-words">
                {target.fileName}
              </p>
              <p className="text-sm text-slate-600">
                Scan this code to open this document in CipherVault.
              </p>
            </div>
            <p className="font-mono text-xs text-slate-500 break-all">{qrUrl}</p>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
