"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type InvoiceSummary, type Me, type PlanInfo } from "@/lib/api";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ThemeSwitch } from "@/components/ui/Theme";

const links: { href: string; label: string; icon: IconName; count?: "approvals" | "needsHuman" }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/invoices", label: "Invoices", icon: "invoice", count: "needsHuman" },
  { href: "/approvals", label: "Approvals", icon: "approve", count: "approvals" },
  { href: "/documents", label: "Documents", icon: "document" },
  { href: "/connections", label: "Connections", icon: "plug" },
  { href: "/audit-log", label: "Activity", icon: "history" },
  { href: "/pricing", label: "Plans", icon: "tag" },
];

/*
  Folding the sidebar on laptops and desktops.
  The choice lives on <html data-rail="open|collapsed"> (set before the page is drawn by the theme
  script, so a reload never flashes) and in localStorage. Every collapsed style is plain CSS
  (the rail-collapsed: variant), so React only flips the attribute.
*/
const RAIL_KEY = "sia-rail";

function readCollapsed() {
  return typeof document !== "undefined" && document.documentElement.dataset.rail === "collapsed";
}

function useRail() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(readCollapsed()), []);

  const toggle = useCallback(() => {
    const next = !readCollapsed();
    document.documentElement.dataset.rail = next ? "collapsed" : "open";
    try {
      localStorage.setItem(RAIL_KEY, next ? "collapsed" : "open");
    } catch {
      // storage blocked: it still folds for this visit
    }
    setCollapsed(next);
  }, []);

  // Ctrl+B (⌘B on a Mac) folds and unfolds it, like most editors.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") {
        const t = e.target as HTMLElement | null;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return { collapsed, toggle };
}

// Text that fades out (and stops taking space) when the rail folds.
const fadeText = "transition-opacity duration-200 rail-collapsed:pointer-events-none rail-collapsed:opacity-0";

// A label that appears beside an icon while the rail is folded, so you still know where it goes.
function RailTip({ children }: { children: React.ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none invisible absolute left-full top-1/2 z-50 ml-3 hidden -translate-x-1 -translate-y-1/2 whitespace-nowrap rounded-md bg-ink px-2.5 py-1.5 text-xs font-medium text-paper opacity-0 shadow-pop transition-[opacity,transform] duration-150 rail-collapsed:block rail-collapsed:group-hover/item:visible rail-collapsed:group-hover/item:translate-x-0 rail-collapsed:group-hover/item:opacity-100 rail-collapsed:group-focus-within/item:visible rail-collapsed:group-focus-within/item:translate-x-0 rail-collapsed:group-focus-within/item:opacity-100"
    >
      {children}
    </span>
  );
}

function Logo({ inRail = false }: { inRail?: boolean }) {
  return (
    <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 overflow-hidden rounded-lg" aria-label="Stuck Invoice Assistant, dashboard">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
        <rect width="32" height="32" rx="8" fill="rgb(255 255 255 / 0.1)" />
        <path d="M9 8h10l4 4v12H9z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 16h8M12 20h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="23" cy="23" r="5" fill="#2a9a69" />
        <path d="M21 23l1.5 1.5L25 22" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={`whitespace-nowrap leading-tight ${inRail ? fadeText : ""}`}>
        <span className="block text-[15px] font-semibold text-white">Stuck Invoice Assistant</span>
        <span className="block text-xs text-rail-muted">QuickBooks and SAP Ariba</span>
      </span>
    </Link>
  );
}

function NavList({ onNavigate, inRail = false }: { onNavigate?: () => void; inRail?: boolean }) {
  const pathname = usePathname();
  const summary = useApi<InvoiceSummary>("/invoices/summary", { live: true });
  const counts = {
    approvals: summary.data?.byStatus.AWAITING_APPROVAL.count ?? 0,
    needsHuman: summary.data?.byStatus.NEEDS_HUMAN.count ?? 0,
  };

  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      <p className={`mb-1 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-rail-muted/80 ${inRail ? fadeText : ""}`}>Workspace</p>
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        const count = link.count ? counts[link.count] : 0;
        const countTitle = link.count === "approvals" ? "Invoices with a fix waiting for you" : "Invoices that need a person";
        return (
          <div key={link.href} className="group/item relative">
            <Link
              href={link.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`group relative flex items-center gap-3 overflow-hidden rounded-xl px-3 py-[9px] text-sm font-medium transition-[background-color,color,box-shadow] duration-200 ${
                active
                  ? "bg-rail-active text-white shadow-[inset_0_0_0_1px_var(--rail-edge),0_1px_2px_rgb(0_0_0/0.2)]"
                  : "text-rail-fg hover:bg-rail-hover hover:text-white"
              }`}
            >
              <span className="relative">
                <Icon name={link.icon} className={active ? "text-[#56c995]" : "text-rail-muted transition-colors group-hover:text-white"} />
                {inRail && count > 0 && (
                  <span
                    className="absolute -right-1.5 -top-1.5 hidden h-2.5 w-2.5 rounded-full bg-[#f0a560] ring-2 ring-rail rail-collapsed:block"
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className={`flex-1 whitespace-nowrap ${inRail ? fadeText : ""}`}>{link.label}</span>
              {count > 0 && (
                <span
                  className={`num min-w-6 rounded-full bg-white/10 px-1.5 text-center text-[11px] font-semibold leading-5 text-white ring-1 ring-inset ring-white/10 ${inRail ? fadeText : ""}`}
                  title={countTitle}
                >
                  {count}
                </span>
              )}
            </Link>
            {inRail && <RailTip>{count > 0 ? `${link.label} · ${count}` : link.label}</RailTip>}
          </div>
        );
      })}
    </nav>
  );
}

function Account({ inRail = false }: { inRail?: boolean }) {
  const me = useApi<Me>("/auth/session/me");

  async function logout() {
    await apiFetch("/auth/session/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/login";
  }

  if (!me.data) return <div className="h-12" />;
  const initials = me.data.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <div className={`flex items-center gap-3 rounded-lg px-2 py-2 ${inRail ? "rail-collapsed:flex-col rail-collapsed:gap-1.5 rail-collapsed:px-0" : ""}`}>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white"
        title={inRail ? `${me.data.name} · ${me.data.email}` : undefined}
      >
        {initials}
      </span>
      <div className={`min-w-0 flex-1 text-xs ${inRail ? "rail-collapsed:hidden" : ""}`}>
        <p className="truncate font-medium text-white">{me.data.name}</p>
        <p className="truncate text-rail-muted">
          {me.data.loginDisabled ? "Login turned off (AUTH_DISABLED)" : me.data.email}
        </p>
      </div>
      {!me.data.loginDisabled && (
        <button
          onClick={logout}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-rail-fg hover:bg-rail-hover hover:text-white"
          title="Log out"
          aria-label="Log out"
        >
          <Icon name="logout" size={17} />
        </button>
      )}
    </div>
  );
}

const PLAN_NAMES = { STARTER: "Starter", GROWTH: "Growth", ENTERPRISE: "Enterprise" } as const;

// The supplier's plan and how much of its invoice limit is used, above the account row.
function PlanUsage({ onNavigate, inRail = false }: { onNavigate?: () => void; inRail?: boolean }) {
  const info = useApi<PlanInfo>("/billing/plan", { live: true });
  if (!info.data) return null;
  const { plan, trial, usage } = info.data;
  const share = usage.limit ? usage.openInvoices / usage.limit : 0;
  const bar = share >= 1 ? "bg-[#f08a7e]" : share >= 0.8 ? "bg-[#f0a560]" : "bg-[#56c995]";
  const status = trial ? (trial.ended ? "Trial ended" : `Trial · ${trial.daysLeft} ${trial.daysLeft === 1 ? "day" : "days"} left`) : "Active";
  const usageText = usage.limit
    ? `${usage.openInvoices.toLocaleString("en-US")} of ${usage.limit.toLocaleString("en-US")} open invoices`
    : `${usage.openInvoices.toLocaleString("en-US")} open invoices · no limit`;

  return (
    <div className={`mb-3 ${inRail ? "rail-collapsed:hidden" : ""}`}>
      <Link
        href="/pricing"
        onClick={onNavigate}
        className="block rounded-xl bg-white/[0.04] px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--rail-edge)] transition-colors hover:bg-rail-hover"
      >
        <span className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-white">{PLAN_NAMES[plan]} plan</span>
          <span className={trial?.ended ? "text-[#f0a560]" : "text-rail-muted"}>{status}</span>
        </span>
        {usage.limit !== null && (
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
            <span className={`block h-full rounded-full ${bar}`} style={{ width: `${Math.min(100, Math.max(2, share * 100))}%` }} />
          </span>
        )}
        <span className="mt-1.5 block text-[11px] text-rail-muted">
          {usageText}
          {share >= 1 && " · upgrade to track more"}
        </span>
      </Link>
    </div>
  );
}

function ThemeRow({ inRail = false }: { inRail?: boolean }) {
  return (
    <div className={`mb-2 flex items-center justify-between px-2 ${inRail ? "rail-collapsed:justify-center rail-collapsed:px-0" : ""}`}>
      <span className={`text-xs text-rail-muted ${inRail ? "rail-collapsed:hidden" : ""}`}>Theme</span>
      <ThemeSwitch tone="rail" />
    </div>
  );
}

// Fixed dark sidebar on wide screens (it folds into an icon rail); a top bar with a slide-in menu on phones.
export function Sidebar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const rail = useRail();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const toggleLabel = rail.collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)";

  return (
    <>
      {/* Phones and small tablets */}
      <header className="rail-panel sticky top-0 z-30 flex h-14 items-center justify-between border-b border-rail-edge px-4 lg:hidden">
        <Logo />
        <button
          onClick={() => setOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-rail-hover"
          aria-label="Open menu"
          aria-expanded={open}
        >
          <Icon name="menu" size={20} />
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="menu-backdrop absolute inset-0 bg-[rgb(13_19_29/0.5)]" onClick={() => setOpen(false)} aria-label="Close menu" />
          <div className="menu-panel rail-panel absolute inset-y-0 left-0 flex w-72 flex-col gap-6 p-4 shadow-pop">
            <div className="flex items-center justify-between">
              <Logo />
              <button
                onClick={() => setOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-rail-hover"
                aria-label="Close menu"
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <NavList onNavigate={() => setOpen(false)} />
            <div className="mt-auto border-t border-rail-edge pt-3">
              <PlanUsage onNavigate={() => setOpen(false)} />
              <ThemeRow />
              <Account />
            </div>
          </div>
        </div>
      )}

      {/* Laptops and desktops */}
      <aside
        id="app-sidebar"
        className="rail rail-panel sticky top-3 z-20 my-3 ml-3 hidden h-[calc(100vh-1.5rem)] w-64 shrink-0 flex-col gap-7 rounded-2xl border border-rail-edge px-3 py-5 transition-[width] duration-300 ease-[cubic-bezier(.22,1,.36,1)] lg:flex rail-collapsed:w-[68px]"
      >
        <div className="px-2 rail-collapsed:px-[7px]">
          <Logo inRail />
        </div>

        {/* The slider button on the sidebar's edge */}
        <button
          onClick={rail.toggle}
          aria-controls="app-sidebar"
          aria-expanded={!rail.collapsed}
          aria-label={toggleLabel}
          title={toggleLabel}
          className="rail-toggle absolute -right-3.5 top-[26px] z-30 flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface text-ink-2 shadow-pop transition-[transform,color,background-color] duration-200 hover:scale-110 hover:bg-surface-2 hover:text-ink"
        >
          <Icon
            name="chevronLeft"
            size={15}
            className="transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)] rail-collapsed:rotate-180"
          />
        </button>

        <NavList inRail />

        <div className="mt-auto border-t border-rail-edge pt-3">
          <PlanUsage inRail />
          <ThemeRow inRail />
          <Account inRail />
        </div>
      </aside>
    </>
  );
}
