"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IMPORT_BASES, IMPORT_PRESETS, type ConnectionProvider, type ImportBasis, type ImportPreset } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import {
  apiFetch,
  type AribaCheckResult,
  type ConnectionRow,
  GMAIL_CONNECT_URL,
  type GmailSearchResult,
  type ImportRangeInfo,
  type ImportRangePreview,
  QUICKBOOKS_CONNECT_URL,
  type SyncResult,
} from "@/lib/api";
import { formatDateTime, formatRelative, plural } from "@/lib/format";
import { basisLabel, browserTimeZone, describeImportRange, presetLabel } from "@/lib/import-range";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Button, LinkButton } from "@/components/ui/Button";
import { Badge, type Tone } from "@/components/ui/Badge";
import { ErrorBox, Loading, PageHeader, SectionTitle } from "@/components/ui/States";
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

function syncText(r: SyncResult): string {
  const hidden = r.hidden > 0 ? `, ${r.hidden} hidden (outside your time range)` : "";
  return `${plural(r.overdueFound, "overdue invoice")} found, ${r.newlyAdded} new, ${r.markedResolved} now paid${hidden}.`;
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
        return syncText(r);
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


const fieldClass =
  "mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm focus:border-focus focus:outline-none";

// The supplier picks which QuickBooks invoices the app brings in. Only unpaid, overdue invoices
// ever come in; this narrows them to a time range. Invoices that fall outside are hidden, not deleted.
function ImportRangePanel() {
  const { data, error, loading, reload } = useApi<ImportRangeInfo>("/connections/quickbooks/import-range");
  const toast = useToast();
  const [preset, setPreset] = useState<ImportPreset>("ALL");
  const [basis, setBasis] = useState<ImportBasis>("INVOICE_DATE");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [preview, setPreview] = useState<ImportRangePreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const filled = useRef(false);

  // Start the form from what is saved (once).
  useEffect(() => {
    if (!data || filled.current) return;
    filled.current = true;
    if (data.range) {
      setPreset(data.range.preset);
      setBasis(data.range.basis);
      setFrom(data.range.from ?? "");
      setTo(data.range.to ?? "");
    }
  }, [data]);

  // Any change makes an earlier preview out of date.
  useEffect(() => {
    setPreview(null);
    setFormError(null);
  }, [preset, basis, from, to]);

  const body = () => JSON.stringify({ preset, basis, from: from || null, to: to || null, timeZone: browserTimeZone() });
  const customIncomplete = preset === "CUSTOM" && !from && !to;

  async function runPreview() {
    setBusy("preview");
    try {
      setPreview(
        await apiFetch<ImportRangePreview>("/connections/quickbooks/import-range/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body(),
        }),
      );
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy("save");
    try {
      const r = await apiFetch<SyncResult>("/connections/quickbooks/import-range", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: body(),
      });
      toast.success("Time range saved, invoices fetched", syncText(r));
      setPreview(null);
      reload();
      announceChange();
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  if (loading && !data) return <Loading rows={1} />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  const current = data.range
    ? describeImportRange(data.range)
    : data.serverDefault
      ? `Invoices added to QuickBooks since ${formatDateTime(data.serverDefault)} (default)`
      : "All overdue invoices (default)";

  return (
    <Card as="section">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <p className="text-sm text-ink-2">
          Bringing in now: <span className="font-medium text-ink">{current}</span>
        </p>
      </div>

      <fieldset className="mt-5">
        <legend className="text-sm font-medium">Time range</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {IMPORT_PRESETS.map((p) => (
            <label
              key={p}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                preset === p ? "border-focus bg-info-bg" : "border-line hover:bg-surface-2"
              }`}
            >
              <input type="radio" name="import-preset" className="accent-[var(--focus)]" checked={preset === p} onChange={() => setPreset(p)} />
              <span className="font-medium">{presetLabel[p]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {preset !== "ALL" && (
        <fieldset className="mt-5">
          <legend className="text-sm font-medium">Go by</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {IMPORT_BASES.map((b) => (
              <label
                key={b}
                className={`flex cursor-pointer gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                  basis === b ? "border-focus bg-info-bg" : "border-line hover:bg-surface-2"
                }`}
              >
                <input type="radio" name="import-basis" className="mt-0.5 accent-[var(--focus)]" checked={basis === b} onChange={() => setBasis(b)} />
                <span>
                  <span className="block font-medium">{basisLabel[b].label}</span>
                  <span className="block text-ink-2">{basisLabel[b].hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {preset === "CUSTOM" && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">From</span> <span className="text-ink-3">(optional)</span>
            <input type="date" className={fieldClass} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">To</span> <span className="text-ink-3">(optional)</span>
            <input type="date" className={fieldClass} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      )}

      <p className="mt-5 flex items-start gap-2 text-sm text-ink-2">
        <Icon name="info" size={16} className="mt-0.5 shrink-0" />
        <span>
          Only unpaid invoices that are past their due date are brought in. Invoices outside the range are hidden, not
          deleted: widen the range and they come back with their emails, causes and fixes.
        </span>
      </p>

      {preview && (
        <div role="status" className="mt-4 rounded-lg bg-info-bg px-3 py-2.5 text-sm text-ink">
          QuickBooks has <strong>{plural(preview.inRange, "overdue invoice")}</strong> in this range
          {preview.inRange > 0 && <> ({preview.newToApp} new to the app)</>}.
          {preview.leaving > 0 && (
            <>
              {" "}
              {plural(preview.leaving, "invoice")} in the app now {preview.leaving === 1 ? "is" : "are"} outside it and will be
              hidden (or marked paid, if paid in QuickBooks).
            </>
          )}
        </div>
      )}
      {formError && (
        <p role="alert" className="mt-4 text-sm text-bad">
          {formError}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon="eye" onClick={runPreview} loading={busy === "preview"} disabled={busy === "save" || customIncomplete}>
          Preview
        </Button>
        <Button size="sm" icon="download" onClick={save} loading={busy === "save"} disabled={busy === "preview" || customIncomplete}>
          Save and fetch invoices
        </Button>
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
      {data?.some((c) => c.provider === "QUICKBOOKS" && c.status === "ACTIVE") && (
        <>
          <SectionTitle>Which QuickBooks invoices to bring in</SectionTitle>
          <ImportRangePanel />
        </>
      )}
    </>
  );
}
