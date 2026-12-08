"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ConnectionProvider } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import {
  apiFetch,
  type AribaCheckResult,
  type ConnectionRow,
  GMAIL_CONNECT_URL,
  type GmailSearchResult,
  QUICKBOOKS_CONNECT_URL,
  type SyncResult,
} from "@/lib/api";
import { formatRelative, plural } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button, LinkButton } from "@/components/ui/Button";
import { Badge, type Tone } from "@/components/ui/Badge";
import { ErrorBox, Loading, PageHeader } from "@/components/ui/States";
import { errorText, useToast } from "@/components/ui/Toast";

interface ProviderInfo {
  provider: ConnectionProvider;
  name: string;
  role: string;
  description: string;
  accountLabel: string;
  mark: React.ReactNode;
  connectUrl?: string;
  connectText: string;
  demo?: boolean; // works without connecting, with made-up data
  action: { label: string; run: () => Promise<string> };
}

// Simple brand-neutral marks: a letter on the provider's colour, so the cards are easy to tell apart.
function Mark({ letter, bg }: { letter: string; bg: string }) {
  return (
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-semibold text-white ${bg}`} aria-hidden="true">
      {letter}
    </span>
  );
}

const PROVIDERS: ProviderInfo[] = [
  {
    provider: "QUICKBOOKS",
    name: "QuickBooks Online",
    role: "Finds overdue invoices",
    description: "Reads your invoices and customers. When an invoice is paid in QuickBooks, it's marked paid here.",
    accountLabel: "Company ID",
    mark: <Mark letter="Q" bg="bg-[#2ca01c]" />,
    connectUrl: QUICKBOOKS_CONNECT_URL,
    connectText: "Connect QuickBooks",
    action: {
      label: "Sync now",
      run: async () => {
        const r = await apiFetch<SyncResult>("/connections/quickbooks/sync", { method: "POST" });
        return `${plural(r.overdueFound, "overdue invoice")} found, ${r.newlyAdded} new, ${r.markedResolved} now paid.`;
      },
    },
  },
  {
    provider: "GOOGLE",
    name: "Gmail",
    role: "Reads buyer emails, saves drafts",
    description: "Searches for buyer emails about each invoice and saves ready-made replies as drafts. It never sends or deletes; you press Send.",
    accountLabel: "Inbox",
    mark: <Mark letter="G" bg="bg-[#c5221f]" />,
    connectUrl: GMAIL_CONNECT_URL,
    connectText: "Connect Gmail",
    action: {
      label: "Search now",
      run: async () => {
        const r = await apiFetch<GmailSearchResult>("/connections/gmail/search", { method: "POST" });
        return `${plural(r.invoicesSearched, "invoice")} searched, ${plural(r.emailsFound, "email")} found, ${r.newEvidence} new.`;
      },
    },
  },
  {
    provider: "ARIBA",
    name: "SAP Ariba",
    role: "Checks invoice status at the buyer",
    description: "Looks up each invoice in the buyer's Ariba portal. Uses made-up demo data until an Ariba account with real invoices is available.",
    accountLabel: "User",
    mark: <Mark letter="A" bg="bg-[#0a6ed1]" />,
    connectText: "Connect Ariba",
    demo: true,
    action: {
      label: "Check now",
      run: async () => {
        const r = await apiFetch<AribaCheckResult>("/connections/ariba/check", { method: "POST" });
        return `${plural(r.invoicesChecked, "invoice")} checked (${r.mode} data): ${r.found} found, ${r.notFound} not found.`;
      },
    },
  },
];

function statusBadge(info: ProviderInfo, conn?: ConnectionRow): { label: string; tone: Tone } {
  if (info.demo) return { label: "Demo data", tone: "warn" };
  if (!conn) return { label: "Not connected", tone: "neutral" };
  const map: Record<string, { label: string; tone: Tone }> = {
    ACTIVE: { label: "Connected", tone: "ok" },
    EXPIRED: { label: "Needs reconnecting", tone: "warn" },
    REVOKED: { label: "Disconnected", tone: "neutral" },
    ERROR: { label: "Last check failed", tone: "bad" },
  };
  return map[conn.status];
}

// Shows the result once after coming back from the QuickBooks or Google login, then tidies the address bar.
function ConnectResult() {
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const shown = useRef(false);

  useEffect(() => {
    const result = params.get("result");
    if (!result || shown.current) return;
    shown.current = true;
    const provider = params.get("provider") === "gmail" ? "Gmail" : "QuickBooks";
    if (result === "connected") toast.success(`${provider} connected`);
    else toast.error(`${provider} wasn't connected`, params.get("message") ?? undefined);
    announceChange();
    router.replace("/connections", { scroll: false });
  }, [params, router, toast]);

  return null;
}

function ProviderCard({ info, conn, onDone }: { info: ProviderInfo; conn?: ConnectionRow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const connected = conn?.status === "ACTIVE";
  const badge = statusBadge(info, conn);

  async function runAction() {
    setBusy(true);
    try {
      toast.success(`${info.name}: done`, await info.action.run());
      onDone();
      announceChange();
    } catch (err) {
      toast.error(`${info.name}: that didn't work`, errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="article" className="flex flex-col">
      <div className="flex items-start gap-3">
        {info.mark}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{info.name}</h2>
          <p className="text-sm text-ink-2">{info.role}</p>
          <div className="mt-2">
            <Badge tone={badge.tone} dot>
              {badge.label}
            </Badge>
          </div>
        </div>
      </div>
      <p className="mt-4 text-sm text-ink-2">{info.description}</p>

      {conn && (
        <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-ink-3">{info.accountLabel}</dt>
            <dd className="truncate font-medium" title={conn.accountLabel ?? ""}>
              {conn.accountLabel ?? "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-3">Last checked</dt>
            <dd>{formatRelative(conn.lastCheckedAt)}</dd>
          </div>
        </dl>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {(info.demo || connected) && (
          <Button size="sm" icon="refresh" onClick={runAction} loading={busy}>
            {info.action.label}
          </Button>
        )}
        {info.connectUrl && (
          <LinkButton size="sm" href={info.connectUrl} variant={connected ? "secondary" : "primary"} icon="plug">
            {conn ? "Reconnect" : info.connectText}
          </LinkButton>
        )}
      </div>
    </Card>
  );
}

export default function ConnectionsPage() {
  const { data, error, loading, reload } = useApi<ConnectionRow[]>("/connections");

  return (
    <>
      <PageHeader title="Connections" subtitle="The accounts the assistant reads to find out why invoices are stuck." />
      <Suspense>
        <ConnectResult />
      </Suspense>

      {loading && !data && <Loading rows={2} />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {PROVIDERS.map((info) => (
            <ProviderCard key={info.provider} info={info} conn={data.find((c) => c.provider === info.provider)} onDone={reload} />
          ))}
        </div>
      )}
    </>
  );
}
