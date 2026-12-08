"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ConnectionProvider } from "@softrix/shared";
import { useApi } from "@/hooks/useApi";
import {
  apiFetch,
  AribaCheckResult,
  ConnectionRow,
  GMAIL_CONNECT_URL,
  GmailSearchResult,
  QUICKBOOKS_CONNECT_URL,
  SyncResult,
} from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button, LinkButton } from "@/components/ui/Button";
import { ErrorBox, Loading, PageHeader } from "@/components/ui/States";

interface ProviderInfo {
  provider: ConnectionProvider;
  name: string;
  description: string;
  accountLabel: string;
  connectUrl?: string; // missing = not built yet
  connectText: string;
  demo?: boolean; // works without connecting, with made-up data
  action?: { label: string; busyLabel: string; run: () => Promise<string> };
}

const PROVIDERS: ProviderInfo[] = [
  {
    provider: "QUICKBOOKS",
    name: "QuickBooks Online",
    description: "Finds your overdue invoices.",
    accountLabel: "Company ID",
    connectUrl: QUICKBOOKS_CONNECT_URL,
    connectText: "Connect QuickBooks",
    action: {
      label: "Sync now",
      busyLabel: "Syncing…",
      run: async () => {
        const r = await apiFetch<SyncResult>("/connections/quickbooks/sync", { method: "POST" });
        return `Found ${r.overdueFound} overdue invoices (${r.newlyAdded} new, ${r.markedResolved} now paid).`;
      },
    },
  },
  {
    provider: "GOOGLE",
    name: "Gmail",
    description: "Reads emails from buyers about rejected or delayed invoices, and saves ready-made replies as drafts. It never sends or deletes: you press Send in Gmail.",
    accountLabel: "Inbox",
    connectUrl: GMAIL_CONNECT_URL,
    connectText: "Connect Gmail",
    action: {
      label: "Search now",
      busyLabel: "Searching…",
      run: async () => {
        const r = await apiFetch<GmailSearchResult>("/connections/gmail/search", { method: "POST" });
        return `Searched ${r.invoicesSearched} invoices: ${r.emailsFound} emails found, ${r.newEvidence} new.`;
      },
    },
  },
  {
    provider: "ARIBA",
    name: "SAP Ariba",
    description:
      "Checks each invoice's status in the buyer's Ariba portal. Demo mode: uses made-up portal data until an Ariba test account is available.",
    accountLabel: "User",
    connectText: "Connect Ariba",
    demo: true,
    action: {
      label: "Check now",
      busyLabel: "Checking…",
      run: async () => {
        const r = await apiFetch<AribaCheckResult>("/connections/ariba/check", { method: "POST" });
        return `Checked ${r.invoicesChecked} invoices (${r.mode} data): ${r.found} found, ${r.notFound} not found, ${r.newEvidence} new.`;
      },
    },
  },
];

// Green/red message after coming back from a QuickBooks or Google login.
function ConnectResultBanner() {
  const params = useSearchParams();
  const result = params.get("result");
  const provider = params.get("provider") === "gmail" ? "Gmail" : "QuickBooks";
  if (!result) return null;
  const ok = result === "connected";
  return (
    <div
      className={`mb-6 rounded-lg border p-4 text-sm ${
        ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {ok ? `${provider} connected.` : params.get("message") ?? `${provider} connection failed.`}
    </div>
  );
}

function ProviderCard({ info, conn, onDone }: { info: ProviderInfo; conn?: ConnectionRow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const available = !!info.connectUrl;
  const connected = conn?.status === "ACTIVE";

  async function runAction() {
    if (!info.action) return;
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await info.action.run() });
      onDone();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{info.name}</h2>
        {info.demo ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">Demo mode</span>
        ) : !available ? (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Coming soon</span>
        ) : conn ? (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              connected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
            }`}
          >
            {humanize(conn.status)}
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Not connected</span>
        )}
      </div>
      <p className="mt-2 text-sm text-slate-500">{info.description}</p>

      {conn && (
        <dl className="mt-4 space-y-1 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">{info.accountLabel}</dt>
            <dd className="truncate font-mono text-xs">{conn.accountLabel ?? "—"}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Last run</dt>
            <dd>{formatDateTime(conn.lastCheckedAt)}</dd>
          </div>
        </dl>
      )}

      {info.demo && info.action && (
        <div className="mt-auto flex flex-wrap gap-2 pt-5">
          <Button onClick={runAction} disabled={busy}>
            {busy ? info.action.busyLabel : info.action.label}
          </Button>
        </div>
      )}
      {available && (
        <div className="mt-auto flex flex-wrap gap-2 pt-5">
          {connected && info.action && (
            <Button onClick={runAction} disabled={busy}>
              {busy ? info.action.busyLabel : info.action.label}
            </Button>
          )}
          <LinkButton href={info.connectUrl} variant={connected ? "secondary" : "primary"}>
            {conn ? "Reconnect" : info.connectText}
          </LinkButton>
        </div>
      )}
      {message && <p className={`mt-3 text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
    </Card>
  );
}

export default function ConnectionsPage() {
  const { data, error, loading, reload } = useApi<ConnectionRow[]>("/connections");

  return (
    <>
      <PageHeader title="Connections" subtitle="The accounts the assistant uses to find and fix stuck invoices" />
      <Suspense>
        <ConnectResultBanner />
      </Suspense>

      {loading && !data && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}

      {data && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PROVIDERS.map((info) => (
            <ProviderCard
              key={info.provider}
              info={info}
              conn={data.find((c) => c.provider === info.provider)}
              onDone={reload}
            />
          ))}
        </div>
      )}
    </>
  );
}
