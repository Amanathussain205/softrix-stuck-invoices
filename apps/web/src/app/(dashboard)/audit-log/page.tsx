"use client";

import { useApi } from "@/hooks/useApi";
import type { AuditRow } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { EmptyState, ErrorBox, Loading, PageHeader } from "@/components/ui/States";

export default function AuditLogPage() {
  const { data, error, loading, reload } = useApi<AuditRow[]>("/audit");

  return (
    <>
      <PageHeader title="Audit log" subtitle="Every action the assistant takes in your accounts" />
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && data.length === 0 && <EmptyState title="No activity yet" />}
      {data && data.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap px-4 py-3">{formatDateTime(row.createdAt)}</td>
                  <td className="px-4 py-3">{row.actor === "SYSTEM" ? "Assistant" : "You"}</td>
                  <td className="px-4 py-3 font-medium">{humanize(row.action)}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {row.details ? JSON.stringify(row.details) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
