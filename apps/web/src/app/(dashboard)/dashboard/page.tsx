"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { InvoiceStatus } from "@softrix/shared";
import { announceChange, useApi } from "@/hooks/useApi";
import {
  apiFetch,
  type FixRow,
  type InvoiceRow,
  type InvoiceSummary,
  type PipelineStep,
  type RecoveryNumbers,
} from "@/lib/api";
import { formatMoney, formatMoneyShort, plural } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { CauseBadge, causeInfo } from "@/components/ui/CauseBadge";
import { EmptyState, ErrorBox, PageHeader, SectionTitle, Skeleton } from "@/components/ui/States";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { useToast } from "@/components/ui/Toast";
import { CountUp, RiseText } from "@/components/ui/Motion";
import { EASE, flash, motionAllowed, useEntrance } from "@/lib/motion";
import type { Me } from "@/lib/api";

// The road every overdue invoice travels, from found to paid.
const STAGES: { key: string; label: string; hint: string; statuses: InvoiceStatus[]; color: string; text: string }[] = [
  {
    key: "found",
    label: "Not looked at yet",
    hint: "Found in QuickBooks, not diagnosed",
    statuses: ["OVERDUE", "INVESTIGATING"],
    color: "bg-ink-3",
    text: "text-ink-2",
  },
  {
    key: "human",
    label: "Needs a person",
    hint: "The assistant isn't sure, or you rejected its fix",
    statuses: ["NEEDS_HUMAN"],
    color: "bg-warn",
    text: "text-warn",
  },
  {
    key: "you",
    label: "Waiting for you",
    hint: "A fix is ready for your approval",
    statuses: ["DIAGNOSED", "AWAITING_APPROVAL"],
    color: "bg-info",
    text: "text-info",
  },
  {
    key: "underway",
    label: "Fix under way",
    hint: "Approved and being worked on",
    statuses: ["FIX_IN_PROGRESS"],
    color: "bg-violet",
    text: "text-violet",
  },
  { key: "paid", label: "Paid", hint: "QuickBooks shows the money arrived", statuses: ["RESOLVED"], color: "bg-ok", text: "text-ok" },
];

const stepIcon: Record<PipelineStep["status"], { icon: "check" | "alert" | "info"; className: string }> = {
  done: { icon: "check", className: "bg-ok-bg text-ok" },
  skipped: { icon: "info", className: "bg-neutral-bg text-ink-2" },
  failed: { icon: "alert", className: "bg-bad-bg text-bad" },
};

export interface Celebration {
  key: number; // changes every time, so the moment replays
  amount: number;
  count: number;
}

const moneyNoCents = (n: number) => formatMoney(Math.round(n * 100) / 100);
const invoices = (n: number) => plural(Math.round(n), "invoice");

// The signature element: where every overdue dollar is right now, as one bar.
// After a full check it morphs: segments glide to their new sizes and the amounts count to the new values.
function MoneyRoute({ summary, celebrate }: { summary: InvoiceSummary; celebrate: Celebration | null }) {
  const s = summary.byStatus;
  const stages = STAGES.map((st) => ({
    ...st,
    count: st.statuses.reduce((n, k) => n + s[k].count, 0),
    total: st.statuses.reduce((n, k) => n + s[k].total, 0),
  }));
  const all = stages.reduce((n, st) => n + st.total, 0);
  const stuck = stages.filter((st) => st.key !== "paid");
  const stuckTotal = stuck.reduce((n, st) => n + st.total, 0);
  const stuckCount = stuck.reduce((n, st) => n + st.count, 0);
  const paid = stages.find((st) => st.key === "paid")!;
  const widths = stages.map((st) => (all > 0 && st.total > 0 ? Math.max(1.5, (st.total / all) * 100) : 0));
  const lastVisible = widths.reduce((last, w, i) => (w > 0 ? i : last), -1);

  // Pointing at a stop (or a part of the bar) lights up that stage and dims the rest.
  const [focus, setFocus] = useState<string | null>(null);
  const dim = (key: string) => focus !== null && focus !== key;

  const barRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLDivElement>(null);
  const paidDotRef = useRef<HTMLSpanElement>(null);
  const paidAmountRef = useRef<HTMLSpanElement>(null);

  // The "paid" moment: a light runs along the route and lands on Paid, which glows and rings.
  useEffect(() => {
    if (!celebrate || !motionAllowed()) return;
    flash(
      sheenRef.current,
      [
        { opacity: 0, transform: "translateX(-110%)" },
        { opacity: 1, offset: 0.15 },
        { opacity: 1, offset: 0.8 },
        { opacity: 0, transform: "translateX(310%)" },
      ],
      { duration: 1100, easing: EASE.draw },
    );
    flash(
      barRef.current?.querySelector("[data-stage='paid']"),
      [{ filter: "brightness(1)" }, { filter: "brightness(1.6) saturate(1.25)" }, { filter: "brightness(1)" }],
      { delay: 850, duration: 700, iterations: 2, easing: "ease-in-out" },
    );
    flash(
      paidDotRef.current,
      [
        { transform: "scale(1)", opacity: 0.9 },
        { transform: "scale(3.6)", opacity: 0 },
      ],
      { delay: 900, duration: 900, iterations: 2, easing: EASE.quint },
    );
    flash(
      paidAmountRef.current,
      [{ color: "var(--ink)" }, { color: "var(--ok)" }, { color: "var(--ok)", offset: 0.7 }, { color: "var(--ink)" }],
      { delay: 900, duration: 2200, easing: "ease-in-out" },
    );
  }, [celebrate]);

  return (
    <section
      data-enter="route-card"
      aria-labelledby="route-title"
      className="spotlight relative isolate rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-8"
    >
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl" aria-hidden="true">
        <div className="route-aura absolute inset-0" />
      </div>
      <h2
        id="route-title"
        data-rise="route-title"
        className="max-w-3xl text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[34px]"
      >
        {stuckCount === 0 ? (
          <RiseText text="Nothing is stuck right now." />
        ) : (
          <>
            <span className="-mb-[0.14em] inline-block overflow-hidden pb-[0.14em] align-bottom">
              <span data-rise-word className="num inline-block">
                <CountUp value={stuckTotal} format={formatMoneyShort} delay={260} duration={1300} changeDuration={1100} />
              </span>
            </span>{" "}
            <RiseText text={`is still owed to you on ${plural(stuckCount, "invoice")}.`} />
          </>
        )}
      </h2>
      <p data-enter="route-sub" className="mt-2 text-ink-2">
        <span className="num font-medium text-ok">
          <CountUp value={paid.total} format={moneyNoCents} delay={420} duration={1100} changeDuration={1100} />
        </span>{" "}
        has been paid so far, out of <span className="num">{formatMoney(all)}</span> that was overdue.
      </p>

      {all > 0 && (
        <div
          ref={barRef}
          className="relative mt-7 flex h-4 w-full overflow-hidden rounded-full bg-neutral-bg"
          role="img"
          aria-label={stages.map((st) => `${st.label}: ${formatMoney(st.total)}`).join(", ")}
        >
          {stages.map((st, i) => (
            <div
              key={st.key}
              data-enter={widths[i] > 0 ? "route-seg" : undefined}
              data-stage={st.key}
              onPointerEnter={() => setFocus(st.key)}
              onPointerLeave={() => setFocus(null)}
              className={`${st.color} ${st.key !== "paid" && st.total > 0 ? "seg-flow" : ""} relative h-full overflow-hidden transition-[width,margin,opacity] ease-[cubic-bezier(.65,0,.35,1)] [transition-duration:1100ms,1100ms,250ms] ${
                dim(st.key) ? "opacity-30" : ""
              }`}
              style={{ width: `${widths[i]}%`, marginRight: widths[i] > 0 && i < lastVisible ? 3 : 0 }}
              title={`${st.label}: ${formatMoney(st.total)}`}
            />
          ))}
          <div
            ref={sheenRef}
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 opacity-0"
            style={{ background: "linear-gradient(90deg, transparent, rgb(255 255 255 / 0.75), transparent)" }}
            aria-hidden="true"
          />
        </div>
      )}

      <ol className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
        {stages.map((st, i) => {
          const isPaid = st.key === "paid";
          return (
            <li
              key={st.key}
              data-enter="route-stop"
              className={`relative transition-opacity duration-300 ${dim(st.key) ? "opacity-45" : ""}`}
              onPointerEnter={() => setFocus(st.key)}
              onPointerLeave={() => setFocus(null)}
              onFocus={() => setFocus(st.key)}
              onBlur={() => setFocus(null)}
            >
              {isPaid && celebrate && (
                <span
                  key={celebrate.key}
                  className="paid-chip num pointer-events-none absolute left-0 top-full z-10 mt-2 whitespace-nowrap rounded-full bg-ok px-2.5 py-1 text-xs font-semibold text-white shadow-pop"
                  aria-hidden="true"
                >
                  +{formatMoney(celebrate.amount)} paid
                </span>
              )}
              <Link href={`/invoices?stage=${st.key}`} className="group block rounded-lg outline-offset-4" title={st.hint}>
                <span className="flex items-center gap-2 text-sm text-ink-2 group-hover:text-ink">
                  <span className="relative h-2.5 w-2.5" aria-hidden="true">
                    <span
                      className={`absolute inset-0 rounded-full ${st.color} transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] ${
                        focus === st.key ? "scale-[1.6]" : ""
                      }`}
                    />
                    {isPaid && <span ref={paidDotRef} className="absolute inset-0 rounded-full bg-ok opacity-0" />}
                  </span>
                  {st.label}
                </span>
                <span
                  ref={isPaid ? paidAmountRef : undefined}
                  className={`num mt-1 block text-xl font-semibold transition-colors duration-700 ${st.total > 0 ? "text-ink" : "text-ink-3"}`}
                >
                  <CountUp value={st.total} format={moneyNoCents} delay={600 + i * 90} duration={1000} changeDuration={1100} />
                </span>
                <span className="num block text-xs text-ink-3">
                  <CountUp value={st.count} format={invoices} delay={600 + i * 90} duration={900} changeDuration={900} />
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function WaitingForYou({ fixes }: { fixes: FixRow[] }) {
  if (fixes.length === 0) {
    return (
      <EmptyState icon="check" title="You're all caught up">
        No fixes are waiting for your approval.
      </EmptyState>
    );
  }
  return (
    <Card className="p-0">
      <ul className="divide-y divide-line">
        {fixes.slice(0, 5).map((f) => (
          <li key={f.id} data-enter="side-item">
            <Link href="/approvals" className="group flex items-start gap-3 px-5 py-4 transition-colors hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num font-semibold">{f.invoiceNumber}</span>
                  <span className="truncate text-sm text-ink-2">{f.customerName}</span>
                  <CauseBadge cause={f.cause} />
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-ink-2">{f.summary}</p>
              </div>
              <span className="num shrink-0 text-sm font-semibold">{formatMoney(f.amount, f.currency)}</span>
              <Icon
                name="chevronRight"
                size={16}
                className="mt-0.5 -ml-1 -translate-x-1 text-ink-3 opacity-0 transition-[opacity,transform] duration-200 group-hover:translate-x-0 group-hover:opacity-100"
              />
            </Link>
          </li>
        ))}
      </ul>
      {fixes.length > 5 && (
        <Link href="/approvals" className="block border-t border-line px-5 py-3 text-sm font-medium text-ink-2 hover:text-ink">
          See all {fixes.length} fixes waiting
        </Link>
      )}
    </Card>
  );
}

function WhyStuck({ data }: { data: RecoveryNumbers }) {
  const biggest = Math.max(1, ...data.stuckByCause.map((c) => c.total));
  const percent = (n: number) => `${Math.round(n)}%`;
  return (
    <Card>
      {data.stuckByCause.length === 0 ? (
        <p className="text-sm text-ink-2">No money is stuck.</p>
      ) : (
        <ul className="space-y-3.5">
          {data.stuckByCause.map((c) => {
            const label = c.cause === "NOT_DIAGNOSED" ? "Not diagnosed yet" : causeInfo[c.cause].label;
            return (
              <li key={c.cause} data-enter="side-item" className="group/bar">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-ink-2">
                    {label} <span className="num text-ink-3">({c.count})</span>
                  </span>
                  <span className="num font-medium">{formatMoney(c.total)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-neutral-bg">
                  <div
                    data-enter="bar"
                    className="h-full rounded-full bg-warn transition-[width,filter] ease-[cubic-bezier(.65,0,.35,1)] [transition-duration:1100ms,200ms] group-hover/bar:brightness-125"
                    style={{ width: `${Math.max(2, (c.total / biggest) * 100)}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <dl data-enter="stats" className="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-5 text-sm">
        <div>
          <dt className="text-ink-3">Recovery rate</dt>
          <dd className="num mt-0.5 text-lg font-semibold">
            {data.recoveryRate === null ? "—" : <CountUp value={data.recoveryRate * 100} format={percent} delay={1300} duration={1000} />}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">Fix to payment</dt>
          <dd className="num mt-0.5 text-lg font-semibold">
            {data.avgDaysFixToPaid === null ? "—" : `${data.avgDaysFixToPaid} d`}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">Paid after a fix</dt>
          <dd className="num mt-0.5 text-lg font-semibold">{formatMoneyShort(data.recoveredAfterFix.total)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function greeting(hour: number) {
  if (hour < 5) return "Working late";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// "Good morning, Amanat · Wednesday 9 December" with a pulsing Live dot (the numbers refresh on their own).
function Greeting({ name }: { name?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <div className="h-5" />;
  const first = name?.split(/\s+/)[0];
  const day = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-2">
      <span>
        {greeting(now.getHours())}
        {first ? `, ${first}` : ""} <span className="text-ink-3">· {day}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ok shadow-card">
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          <span className="live-ping absolute inset-0 rounded-full bg-ok" />
          <span className="relative h-1.5 w-1.5 rounded-full bg-ok" />
        </span>
        Live
      </span>
    </p>
  );
}

// The spotlight cards follow the pointer: one listener for the whole page, which moves
// the light on whichever .spotlight card is under it.
function moveSpotlight(e: React.PointerEvent) {
  const card = (e.target as HTMLElement).closest<HTMLElement>(".spotlight");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${e.clientX - r.left}px`);
  card.style.setProperty("--my", `${e.clientY - r.top}px`);
}

export default function DashboardPage() {
  const summary = useApi<InvoiceSummary>("/invoices/summary");
  const all = useApi<InvoiceRow[]>("/invoices");
  const recovery = useApi<RecoveryNumbers>("/invoices/recovery");
  const waiting = useApi<FixRow[]>("/fixes?status=PENDING_APPROVAL");
  const toast = useToast();
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<PipelineStep[] | null>(null);

  // The "paid" moment. Invoices QuickBooks has marked paid since you last saw this dashboard
  // (after a full check, or since your last visit) get their moment: a light runs along the route,
  // Paid glows, "+$… paid" rises, and a message names them. Remembered per account in this browser.
  const me = useApi<Me>("/auth/session/me");
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const readyAt = useRef<number | null>(null);

  useEffect(() => {
    if (!all.data || !me.data) return;
    if (readyAt.current === null) readyAt.current = performance.now();
    const key = `sia-seen-paid:${me.data.email}`;
    const paidRows = all.data.filter((r) => r.status === "RESOLVED");
    const ids = paidRows.map((r) => r.id);
    const remember = () => {
      try {
        localStorage.setItem(key, JSON.stringify(ids));
      } catch {
        // storage blocked: the moment just won't be remembered
      }
    };
    let seen: string[] | null = null;
    try {
      const raw = localStorage.getItem(key);
      seen = raw ? (JSON.parse(raw) as string[]) : null;
    } catch {
      seen = null;
    }
    if (!seen) {
      remember(); // first visit on this browser: nothing to compare with yet
      return;
    }
    const fresh = paidRows.filter((r) => !seen!.includes(r.id));
    if (fresh.length === 0) {
      remember();
      return;
    }
    // Wait for the entrance to finish if the page just opened; otherwise go shortly after the route morphs.
    const firstLoad = performance.now() - readyAt.current < 1000;
    const wait = firstLoad ? Math.max(450, readyAt.current + 1900 - performance.now()) : 500;
    const timer = setTimeout(() => {
      remember();
      const amount = fresh.reduce((n, r) => n + r.amount, 0);
      setCelebration((c) => ({ key: (c?.key ?? 0) + 1, amount, count: fresh.length }));
      if (fresh.length === 1) {
        const r = fresh[0];
        toastRef.current.success(
          `Invoice ${r.invoiceNumber} was paid`,
          `${formatMoney(r.amount, r.currency)} from ${r.customerName}${firstLoad ? ", since your last visit" : ""}.`,
        );
      } else {
        toastRef.current.success(
          `${fresh.length} invoices were paid${firstLoad ? " since your last visit" : ""}`,
          `${formatMoney(amount)} in total. QuickBooks shows the money arrived.`,
        );
      }
    }, wait);
    return () => clearTimeout(timer);
  }, [all.data, me.data]);

  // Entrance, after the MotionSites "Autonomous Ops" triptych: the money route arrives first and
  // assembles itself, then the side cards lift in and uncover, then the quiet details.
  const ready = !!(summary.data && all.data && recovery.data && waiting.data);
  const { ref, entering } = useEntrance<HTMLDivElement>(ready, (tl, root) => {
    const $ = (s: string) => root.querySelector(s);
    const $$ = (s: string) => [...root.querySelectorAll(s)];

    tl.settle($("[data-enter='header']"), 0, 8, 560);

    // 1. the primary card: surface, statement, then the route fills left to right like money moving along it
    tl.lift($("[data-enter='route-card']"), 60, 18, 960);
    tl.rise($("[data-rise='route-title']"), 200, 900, 80);
    tl.settle($("[data-enter='route-sub']"), 420, 8, 600);
    $$("[data-enter='route-seg']").forEach((el, i) => tl.grow(el, 520 + i * 150, 680));
    $$("[data-enter='route-stop']").forEach((el, i) => tl.settle(el, 580 + i * 90, 10, 560));

    // 2. the side cards lift in beside it, their contents uncovered from the top
    $$("[data-enter='section-title']").forEach((el, i) => tl.presence(el, 720 + i * 60));
    $$("[data-enter='side-card']").forEach((el, i) => {
      tl.lift(el, 760 + i * 90, 22, 900);
      tl.wipe(el.firstElementChild, 900 + i * 90, 700);
    });
    $$("[data-enter='side-item']").forEach((el, i) => tl.settle(el, 960 + Math.min(i, 10) * 55, 8, 520));
    $$("[data-enter='bar']").forEach((el, i) => tl.grow(el, 1020 + i * 70, 760));
    tl.presence($("[data-enter='stats']"), 1260);

    // 3. the table settles last, row by row
    tl.lift($("[data-enter='table']"), 1080, 16, 820);
    $$("[data-enter='row']").forEach((el, i) => tl.presence(el, 1180 + i * 50, 420));
  });

  async function runFullCheck() {
    setRunning(true);
    setSteps(null);
    try {
      const r = await apiFetch<{ steps: PipelineStep[] }>("/pipeline/run", { method: "POST" });
      setSteps(r.steps);
      const failed = r.steps.filter((s) => s.status === "failed").length;
      if (failed > 0) toast.error("Full check finished with problems", `${plural(failed, "step")} failed. Details below.`);
      else toast.success("Full check finished", "Everything is up to date.");
      await Promise.all([summary.reload(), all.reload(), recovery.reload(), waiting.reload()]);
      announceChange();
    } catch (err) {
      toast.error("Full check failed", err instanceof Error ? err.message : undefined);
    } finally {
      setRunning(false);
    }
  }

  if (summary.error) return <ErrorBox message={summary.error} onRetry={summary.reload} />;

  const open = (all.data ?? []).filter((r) => r.status !== "RESOLVED");

  return (
    <div ref={ref} className={entering && ready ? "entering" : ""} onPointerMove={moveSpotlight}>
      {running && (
        <div
          className="scan-bar fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden bg-transparent"
          role="progressbar"
          aria-label="Running full check"
        />
      )}
      <div data-enter="header">
      <PageHeader
        eyebrow={<Greeting name={me.data?.name} />}
        title="Dashboard"
        subtitle="Where your overdue money is, and what needs you next."
        action={
          <Button onClick={runFullCheck} loading={running} icon="refresh">
            {running ? "Checking everything…" : "Run full check"}
          </Button>
        }
      />
      </div>

      {steps && (
        <Card className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">Full check</p>
            <button onClick={() => setSteps(null)} className="rounded-md p-1 text-ink-3 hover:bg-neutral-bg hover:text-ink" aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </div>
          <ol className="mt-3 space-y-2">
            {steps.map((st, i) => (
              <li key={st.step} className="step-in flex items-start gap-3 text-sm" style={{ animationDelay: `${i * 110}ms` }}>
                <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${stepIcon[st.status].className}`}>
                  <Icon name={stepIcon[st.status].icon} size={12} />
                </span>
                <span>
                  <span className="font-medium">{st.step}.</span> <span className="text-ink-2">{st.message}</span>
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {summary.data ? (
        <MoneyRoute summary={summary.data} celebrate={celebration} />
      ) : (
        <Skeleton className="h-64 rounded-2xl" />
      )}

      <div className="grid gap-x-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <SectionTitle
            enter
            action={
              (waiting.data?.length ?? 0) > 0 && (
                <Link href="/approvals" className="text-sm font-medium text-ink-2 hover:text-ink">
                  Open approvals
                </Link>
              )
            }
          >
            Waiting for your approval
          </SectionTitle>
          {waiting.data ? (
            <div data-enter="side-card" className="spotlight spotlight-lift rounded-2xl">
              <WaitingForYou fixes={waiting.data} />
            </div>
          ) : (
            <Skeleton className="h-56 rounded-2xl" />
          )}
        </div>
        <div className="lg:col-span-2">
          <SectionTitle enter>Why money is stuck</SectionTitle>
          {recovery.data ? (
            <div data-enter="side-card" className="spotlight spotlight-lift rounded-2xl">
              <WhyStuck data={recovery.data} />
            </div>
          ) : (
            <Skeleton className="h-56 rounded-2xl" />
          )}
        </div>
      </div>

      <SectionTitle
        enter
        action={
          <Link href="/invoices" className="text-sm font-medium text-ink-2 hover:text-ink">
            All invoices
          </Link>
        }
      >
        Most overdue
      </SectionTitle>
      {all.data ? (
        open.length > 0 ? (
          <div data-enter="table" className="spotlight rounded-2xl">
            <InvoiceTable enterRows rows={[...open].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 6)} />
          </div>
        ) : (
          <EmptyState
            icon="invoice"
            title="No overdue invoices"
            action={
              <Button variant="secondary" onClick={runFullCheck} loading={running}>
                Run full check
              </Button>
            }
          >
            Connect QuickBooks on the Connections page, then run a full check to find overdue invoices.
          </EmptyState>
        )
      ) : (
        <Skeleton className="h-64 rounded-2xl" />
      )}
    </div>
  );
}
