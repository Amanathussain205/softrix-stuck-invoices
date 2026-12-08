"use client";

import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ThemeSwitch } from "@/components/ui/Theme";

// Only go back to pages of this site after logging in (never to another website).
function nextPage(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/dashboard";
}

// The four stops an invoice passes on its way to being paid, drawn on the brand panel.
const ROUTE = [
  { label: "Found overdue", sub: "QuickBooks", color: "bg-[#8a96ab]" },
  { label: "Cause found", sub: "Ariba and Gmail", color: "bg-[#8fa9f6]" },
  { label: "Fix approved", sub: "By you", color: "bg-[#b99df1]" },
  { label: "Paid", sub: "Money in", color: "bg-[#56c995]" },
];

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/auth/session/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      window.location.href = nextPage();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in");
      setBusy(false);
    }
  }

  const inputClass =
    "mt-1.5 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-[15px] placeholder:text-ink-3 focus:border-focus focus:outline-none";

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-rail p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="8" fill="rgb(255 255 255 / 0.1)" />
            <path d="M9 8h10l4 4v12H9z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
            <path d="M12 16h8M12 20h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            <circle cx="23" cy="23" r="5" fill="#2a9a69" />
            <path d="M21 23l1.5 1.5L25 22" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="font-semibold">Stuck Invoice Assistant</span>
        </div>

        <div>
          <p className="max-w-md text-[34px] font-semibold leading-[1.15] tracking-[-0.02em]">
            Find out why an invoice isn't paid, and fix it before the buyer forgets it.
          </p>
          <ol className="mt-12 max-w-lg">
            {ROUTE.map((stop, i) => (
              <li key={stop.label} className="relative flex gap-4 pb-7 last:pb-0">
                {i < ROUTE.length - 1 && <span className="absolute left-[7px] top-5 h-full w-0.5 bg-white/15" aria-hidden="true" />}
                <span className={`relative mt-1 h-4 w-4 shrink-0 rounded-full ring-4 ring-rail ${stop.color}`} aria-hidden="true" />
                <span>
                  <span className="block font-medium">{stop.label}</span>
                  <span className="block text-sm text-rail-muted">{stop.sub}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <p className="text-sm text-rail-muted">QuickBooks Online and SAP Ariba, for suppliers who invoice large buyers.</p>
      </section>

      <section className="relative flex items-center justify-center px-5 py-12">
        <div className="absolute right-5 top-5">
          <ThemeSwitch />
        </div>
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <p className="text-lg font-semibold">Stuck Invoice Assistant</p>
            <p className="text-sm text-ink-2">QuickBooks and SAP Ariba</p>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.01em]">Log in</h1>
          <p className="mt-1 text-sm text-ink-2">Use the email and password your account was set up with.</p>

          <form onSubmit={submit} className="mt-8 space-y-5" noValidate={false}>
            <label className="block text-sm font-medium">
              Email
              <input
                type="email"
                autoComplete="email"
                required
                autoFocus
                className={inputClass}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Password
              <span className="relative block">
                <input
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  className={`${inputClass} pr-11`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-1.5 top-1/2 mt-[3px] flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 hover:bg-neutral-bg hover:text-ink"
                  aria-label={show ? "Hide password" : "Show password"}
                >
                  <Icon name={show ? "eyeOff" : "eye"} size={17} />
                </button>
              </span>
            </label>

            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-lg bg-bad-bg px-3 py-2.5 text-sm text-bad">
                <Icon name="alert" size={16} className="mt-0.5" />
                {error}
              </p>
            )}

            <Button type="submit" loading={busy} className="h-11 w-full text-[15px]">
              {busy ? "Logging in…" : "Log in"}
            </Button>
          </form>

          <p className="mt-8 text-sm text-ink-3">
            Forgot your password? Ask your administrator to set a new one with <code className="text-ink-2">npm run set-password</code>.
          </p>
        </div>
      </section>
    </main>
  );
}
