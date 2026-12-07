import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';
import { sanitizeFileName } from '../lib/format';

export function buildDocumentQrUrl(docId: string): string {
  return `${window.location.origin}/document/${encodeURIComponent(docId)}`;
}

export async function generateQrDataUrl(url: string, pixelWidth = 512): Promise<string> {
  return QRCode.toDataURL(url, {
    width: pixelWidth,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export async function downloadQrPng(url: string, fileName: string): Promise<void> {
  const qrDataUrl = await generateQrDataUrl(url, 560);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to render QR code image.'));
    img.src = qrDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = 680;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // White card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer border
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  // Header brand
  ctx.fillStyle = '#2563EB';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CipherVault Secure Document', canvas.width / 2, 70);

  // Draw crisp QR code centered
  ctx.drawImage(img, 90, 100, 500, 500);

  // Document title underneath
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  const displayName =
    fileName.length > 42 ? `${fileName.slice(0, 26)}...${fileName.slice(-12)}` : fileName;
  ctx.fillText(displayName, canvas.width / 2, 650);

  // Security caption
  ctx.fillStyle = '#64748B';
  ctx.font = '400 16px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Scan to authenticate and open document securely', canvas.width / 2, 692);

  // Footer note
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText('AES-256-GCM Protected · Access Permissions Enforced', canvas.width / 2, 738);

  const pngUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = pngUrl;
  link.download = `ciphervault-qr-${sanitizeFileName(fileName)}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function QrCodeGraphic({
  url,
  size = 200,
  alt = 'Document QR code',
  className = '',
}: {
  url: string;
  size?: number;
  alt?: string;
  className?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    void generateQrDataUrl(url, Math.max(256, size * 2))
      .then((res) => {
        if (mounted) setDataUrl(res);
      })
      .catch(() => {
        if (mounted) setDataUrl('');
      });
    return () => {
      mounted = false;
    };
  }, [url, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400 ${className}`}
      >
        <QrCode className="h-8 w-8 animate-pulse" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      className={`rounded-lg bg-white p-1.5 border border-slate-200 ${className}`}
    />
  );
}
