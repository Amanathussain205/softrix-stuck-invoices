"use client";

import { FormEvent, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useEntrance } from "@/lib/motion";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { RiseText } from "@/components/ui/Motion";
import { ThemeSwitch } from "@/components/ui/Theme";

// Only go back to pages of this site after logging in (never to another website).
function nextPage(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/dashboard";
}

// The four stops an invoice passes on its way to being paid.
const ROUTE = [
  { label: "Found overdue", sub: "QuickBooks", color: "bg-[#8a96ab]" },
  { label: "Cause found", sub: "Ariba and Gmail", color: "bg-[#8fa9f6]" },
  { label: "Fix approved", sub: "By you", color: "bg-[#b99df1]" },
  { label: "Paid", sub: "Money in", color: "bg-[#56c995]" },
];

const HEADLINE = "Find out why an invoice isn't paid, and fix it before the buyer forgets it.";

function LogoMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="rgb(255 255 255 / 0.1)" />
      <path d="M9 8h10l4 4v12H9z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 16h8M12 20h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="23" cy="23" r="5" fill="#2a9a69" />
      <path d="M21 23l1.5 1.5L25 22" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Entrance, after the MotionSites "Keylight" sign-in: the brand mark settles, the statement
  // rises line by line, the route draws itself, and the form resolves top to bottom.
  const { ref, entering } = useEntrance<HTMLElement>(true, (tl, root) => {
    const $ = (s: string) => root.querySelector(s);
    const $$ = (s: string) => [...root.querySelectorAll(s)];

    // 1. brand signature
    $$("[data-enter='logo']").forEach((el) => tl.settle(el, 0, 0, 760, 0.86));
    // 2. the statement rises first, it's the loudest type on the page
    tl.rise($("[data-rise='statement']"), 160);
    // 3. the greeting answers it on the right, same movement, quieter
    tl.rise($("[data-rise='greeting']"), 320, 860);
    tl.settle($("[data-enter='intro']"), 430, 8, 600);
    tl.draw($("[data-enter='rule']"), 520, "x", "left center", 900);
    tl.presence($("[data-enter='theme']"), 300);
    // 4. the form resolves top to bottom; the button lands with a hair of scale
    $$("[data-enter='field']").forEach((el, i) => tl.settle(el, 620 + i * 80, 10, 620));
    tl.settle($("[data-enter='submit']"), 820, 10, 680, 0.985);
    tl.presence($("[data-enter='help']"), 1040);
    // 5. the route draws downward and each stop lights up in turn
    tl.draw($("[data-enter='route-line']"), 560, "y", "center top", 1000);
    $$("[data-enter='route-dot']").forEach((el, i) => tl.pop(el, 600 + i * 190));
    $$("[data-enter='route-text']").forEach((el, i) => tl.settle(el, 640 + i * 190, 8, 560));
    // 6. quiet details close the composition
    tl.presence($("[data-enter='footnote']"), 1240);
  });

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
    "mt-1.5 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-[15px] placeholder:text-ink-3 transition-[border-color,box-shadow] focus:border-focus focus:shadow-[0_0_0_3px_var(--info-bg)] focus:outline-none";

  return (
    <main ref={ref} className={`grid min-h-screen lg:grid-cols-[1.05fr_1fr] ${entering ? "entering" : ""}`}>
      <section className="brand-glow relative hidden flex-col justify-between overflow-hidden bg-rail p-12 text-white lg:flex">
        <div data-enter="logo" className="flex items-center gap-2.5">
          <LogoMark />
          <span className="font-semibold">Stuck Invoice Assistant</span>
        </div>

        <div>
          <p className="max-w-md text-[34px] font-semibold leading-[1.15] tracking-[-0.02em]" data-rise="statement">
            <RiseText text={HEADLINE} />
          </p>

          <ol className="relative mt-12 max-w-lg" aria-label="How an invoice gets paid">
            {/* One continuous line from the first stop to "Paid", with an invoice travelling along it. */}
            <div
              data-enter="route-line"
              className="absolute left-[7px] top-[12px] bottom-[32px] w-0.5 bg-gradient-to-b from-white/10 via-white/20 to-[#56c995]/50"
              aria-hidden="true"
            >
              <span className="route-traveller absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_14px_4px_rgb(201_212_255/0.45)]" />
            </div>
            {ROUTE.map((stop, i) => {
              const last = i === ROUTE.length - 1;
              return (
                <li key={stop.label} className={`relative flex gap-4 ${last ? "h-11" : "h-[76px]"}`}>
                  <span data-enter="route-dot" className="relative mt-1 h-4 w-4 shrink-0" aria-hidden="true">
                    <span className={`absolute inset-0 rounded-full ring-4 ring-rail ${stop.color}`} />
                    {last && <span className="route-ring absolute inset-0 rounded-full border-2 border-[#56c995]" />}
                  </span>
                  <span data-enter="route-text">
                    <span className="block font-medium">{stop.label}</span>
                    <span className="block text-sm text-rail-muted">{stop.sub}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <p data-enter="footnote" className="text-sm text-rail-muted">
          QuickBooks Online and SAP Ariba, for suppliers who invoice large buyers.
        </p>
      </section>

      <section className="relative flex items-center justify-center px-5 py-12">
        <div data-enter="theme" className="absolute right-5 top-5">
          <ThemeSwitch />
        </div>
        <div className="w-full max-w-sm">
          <div data-enter="logo" className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="rounded-lg bg-rail">
              <LogoMark />
            </span>
            <span>
              <span className="block font-semibold">Stuck Invoice Assistant</span>
              <span className="block text-sm text-ink-2">QuickBooks and SAP Ariba</span>
            </span>
          </div>
          <h1 className="text-[28px] font-semibold tracking-[-0.015em]" data-rise="greeting">
            <RiseText text="Welcome back" />
          </h1>
          <p data-enter="intro" className="mt-1 text-sm text-ink-2">
            Log in with the email and password your account was set up with.
          </p>
          <div data-enter="rule" className="mt-7 h-px bg-line" aria-hidden="true" />

          <form onSubmit={submit} className="mt-7 space-y-5">
            <label data-enter="field" className="block text-sm font-medium">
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
            <label data-enter="field" className="block text-sm font-medium">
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
              <p role="alert" className="flex items-start gap-2 rounded-lg bg-bad-bg px-3 py-2.5 text-sm text-bad [animation:toast-in_200ms_ease-out]">
                <Icon name="alert" size={16} className="mt-0.5" />
                {error}
              </p>
            )}

            <div data-enter="submit">
              <Button type="submit" loading={busy} className="h-11 w-full text-[15px]">
                {busy ? "Logging in…" : "Log in"}
              </Button>
            </div>
          </form>

          <p data-enter="help" className="mt-8 text-sm text-ink-3">
            Forgot your password? Ask your administrator to set a new one with{" "}
            <code className="text-ink-2">npm run set-password</code>.
          </p>
        </div>
      </section>
    </main>
  );
}
