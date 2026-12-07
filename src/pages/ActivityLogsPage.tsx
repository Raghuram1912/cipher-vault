import React, { useMemo, useState } from 'react';
import { Activity, Download, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, truncateHash } from '../lib/format';
import type { ActivityAction } from '../types';

const ACTION_FILTERS: ('all' | ActivityAction)[] = [
  'all',
  'login',
  'upload',
  'encrypt',
  'share',
  'qr_access',
  'access_request',
  'download',
  'verify',
  'revoke',
  'delete',
  'rename',
];

export function ActivityLogsPage() {
  const { activityLogs, dataLoading } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | ActivityAction>('all');

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activityLogs
      .filter((l) => (actionFilter === 'all' ? true : l.action === actionFilter))
      .filter(
        (l) =>
          !q ||
          l.targetName.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
      );
  }, [activityLogs, searchQuery, actionFilter]);

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Action', 'Target', 'Status', 'Details', 'IntegrityHash'];
    const rows = filteredLogs.map((l) => [
      formatDateTime(l.createdAt),
      l.action,
      l.targetName,
      l.status,
      l.details.replace(/"/g, '""'),
      l.integrityHash || '',
    ]);
    const csv = [header, ...rows]
      .map((cols) => cols.map((c) => `"${c}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ciphervault-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Activity Logs</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Immutable chronological audit trail of authentication, encryption, QR access, sharing,
            and verification events.
          </p>
        </div>

        <button
          type="button"
          disabled={filteredLogs.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="relative max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by file name, event details, or action..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ACTION_FILTERS.map((act) => (
            <button
              key={act}
              type="button"
              onClick={() => setActionFilter(act)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                actionFilter === act
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
              }`}
            >
              {act.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Log Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
        {dataLoading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading audit logs...</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Activity className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">No matching activity logs</p>
            <p className="text-xs text-slate-500">
              Actions like upload, encryption, QR access, sharing, verification, and revocation are
              logged automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-4">Hash</th>
                  <th className="py-3 px-4">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLogs.map((log) => (
                  <tr key={log.logId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold uppercase text-blue-600 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 max-w-[180px] truncate">
                      {log.targetName}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-md">{log.details}</td>
                    <td className="py-3 px-4 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {log.integrityHash ? truncateHash(log.integrityHash, 6, 6) : '—'}
                    </td>
                    <td className="py-3 px-4 font-medium capitalize">
                      <span
                        className={
                          log.status === 'success'
                            ? 'text-emerald-600'
                            : log.status === 'warning'
                              ? 'text-amber-600'
                              : 'text-rose-600'
                        }
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
