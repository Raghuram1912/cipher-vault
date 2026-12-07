import type { Timestamp } from 'firebase/firestore';
import type { SupportedFileType } from '../types';

export const ALLOWED_EXTENSIONS: Record<string, SupportedFileType> = {
  pdf: 'PDF',
  doc: 'DOC',
  docx: 'DOCX',
  txt: 'TXT',
  jpg: 'JPG',
  jpeg: 'JPG',
  png: 'PNG',
};

export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const VAULT_QUOTA_BYTES = 100 * 1024 * 1024; // 100 MB academic vault quota

export function generateSafeId(prefix: string): string {
  const raw =
    typeof window !== 'undefined' && window.crypto?.randomUUID
      ? window.crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${raw}`.slice(0, 64);
}

export function detectSupportedFileType(fileName: string): SupportedFileType | null {
  const parts = fileName.trim().toLowerCase().split('.');
  if (parts.length < 2) return null;
  const ext = parts[parts.length - 1];
  return ALLOWED_EXTENSIONS[ext] || null;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function toMillis(ts: Timestamp | Date | string | number | null | undefined): number {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') return new Date(ts).getTime() || 0;
  if (typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return 0;
}

export function formatDateTime(ts: Timestamp | Date | string | number | null | undefined): string {
  const ms = toMillis(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatShortDate(ts: Timestamp | Date | string | number | null | undefined): string {
  const ms = toMillis(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
}

export function truncateHash(hash: string, start = 8, end = 8): string {
  if (!hash) return '';
  if (hash.length <= start + end + 3) return hash;
  return `${hash.slice(0, start)}...${hash.slice(-end)}`;
}

export function sanitizeFileName(name: string): string {
  return name.trim().slice(0, 255);
}
