"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApi } from "@/hooks/useApi";
import { apiFetch, type Me } from "@/lib/api";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/invoices", label: "Invoices" },
  { href: "/approvals", label: "Approvals" },
  { href: "/documents", label: "Documents" },
  { href: "/connections", label: "Connections" },
  { href: "/audit-log", label: "Audit log" },
];

export function Sidebar() {
  const pathname = usePathname();
  const me = useApi<Me>("/auth/session/me");

  async function logout() {
    await apiFetch("/auth/session/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/login";
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="px-5 py-5">
        <p className="text-base font-semibold">Stuck Invoice Assistant</p>
        <p className="text-xs text-slate-500">QuickBooks ↔ SAP Ariba</p>
      </div>
      <nav className="flex flex-col gap-1 px-3">
        {links.map((link) => {
          const active = pathname.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto border-t border-slate-100 px-5 py-4 text-xs">
        {me.data && (
          <>
            <p className="truncate font-medium text-slate-700">{me.data.name}</p>
            <p className="truncate text-slate-400">{me.data.email}</p>
            {me.data.loginDisabled ? (
              <p className="mt-2 text-amber-600">Login is turned off (AUTH_DISABLED)</p>
            ) : (
              <button onClick={logout} className="mt-2 font-medium text-blue-600 hover:underline">
                Log out
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
