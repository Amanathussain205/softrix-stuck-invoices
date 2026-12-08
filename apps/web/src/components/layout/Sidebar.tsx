"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type InvoiceSummary, type Me } from "@/lib/api";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ThemeSwitch } from "@/components/ui/Theme";

const links: { href: string; label: string; icon: IconName; count?: "approvals" | "needsHuman" }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/invoices", label: "Invoices", icon: "invoice", count: "needsHuman" },
  { href: "/approvals", label: "Approvals", icon: "approve", count: "approvals" },
  { href: "/documents", label: "Documents", icon: "document" },
  { href: "/connections", label: "Connections", icon: "plug" },
  { href: "/audit-log", label: "Activity", icon: "history" },
];

function Logo() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 rounded-lg">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="rgb(255 255 255 / 0.1)" />
        <path d="M9 8h10l4 4v12H9z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 16h8M12 20h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="23" cy="23" r="5" fill="#2a9a69" />
        <path d="M21 23l1.5 1.5L25 22" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold text-white">Stuck Invoice Assistant</span>
        <span className="block text-xs text-rail-muted">QuickBooks and SAP Ariba</span>
      </span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const summary = useApi<InvoiceSummary>("/invoices/summary", { live: true });
  const counts = {
    approvals: summary.data?.byStatus.AWAITING_APPROVAL.count ?? 0,
    needsHuman: summary.data?.byStatus.NEEDS_HUMAN.count ?? 0,
  };

  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {links.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        const count = link.count ? counts[link.count] : 0;
        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active ? "bg-rail-active text-white" : "text-rail-fg hover:bg-rail-hover hover:text-white"
            }`}
          >
            <Icon name={link.icon} className={active ? "text-white" : "text-rail-muted group-hover:text-white"} />
            <span className="flex-1">{link.label}</span>
            {count > 0 && (
              <span
                className="num min-w-6 rounded-full bg-white/15 px-1.5 text-center text-xs font-semibold text-white"
                title={link.count === "approvals" ? "Invoices with a fix waiting for you" : "Invoices that need a person"}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function Account() {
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
    <div className="flex items-center gap-3 rounded-lg px-2 py-2">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
        {initials}
      </span>
      <div className="min-w-0 flex-1 text-xs">
        <p className="truncate font-medium text-white">{me.data.name}</p>
        <p className="truncate text-rail-muted">
          {me.data.loginDisabled ? "Login turned off (AUTH_DISABLED)" : me.data.email}
        </p>
      </div>
      {!me.data.loginDisabled && (
        <button
          onClick={logout}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-rail-fg hover:bg-rail-hover hover:text-white"
          title="Log out"
          aria-label="Log out"
        >
          <Icon name="logout" size={17} />
        </button>
      )}
    </div>
  );
}

function ThemeRow() {
  return (
    <div className="mb-2 flex items-center justify-between px-2">
      <span className="text-xs text-rail-muted">Theme</span>
      <ThemeSwitch tone="rail" />
    </div>
  );
}

// Fixed dark sidebar on wide screens; a top bar with a slide-in menu on phones.
export function Sidebar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* Phones and small tablets */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-rail px-4 lg:hidden">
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
          <button className="absolute inset-0 bg-[rgb(13_19_29/0.5)]" onClick={() => setOpen(false)} aria-label="Close menu" />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col gap-6 bg-rail p-4 shadow-pop">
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
            <div className="mt-auto border-t border-white/10 pt-3">
              <ThemeRow />
              <Account />
            </div>
          </div>
        </div>
      )}

      {/* Laptops and desktops */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-8 bg-rail px-3 py-5 lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <NavList />
        <div className="mt-auto border-t border-white/10 pt-3">
          <ThemeRow />
          <Account />
        </div>
      </aside>
    </>
  );
}
