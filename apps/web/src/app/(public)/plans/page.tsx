"use client";

import { useState } from "react";
import { useEntrance } from "@/lib/motion";
import {
  type Billing,
  COMPARISON,
  type Currency,
  FAQ,
  money,
  PLANS,
  type Plan,
  pricePerMonth,
  yearlyTotal,
} from "@/lib/plans";
import { Icon, type IconName } from "@/components/ui/Icon";
import { LogoMark } from "@/components/ui/Logo";
import { RiseText } from "@/components/ui/Motion";
import { ThemeSwitch } from "@/components/ui/Theme";

// Public pricing page: anyone can open it without logging in. It uses no API calls.
// Choosing a plan leads to login; inside the app, the Plans page (/pricing) sends the plan request.
const START = "/login?next=/pricing";

const HEADLINE = "One stuck invoice paid covers a year of the tool.";

const PROMISES: { icon: IconName; title: string; text: string }[] = [
  { icon: "clock", title: "14 days free", text: "No card needed. Keep your data when the trial ends." },
  { icon: "approve", title: "You stay in control", text: "Every fix waits for your approval. Nothing is sent without you." },
  { icon: "tag", title: "USD or EUR", text: "Built for suppliers in the US and Europe. Cancel any time." },
];

function Switch<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-line bg-surface p-1 shadow-card">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors ${
              active ? "bg-brand text-brand-fg" : "text-ink-2 hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function PlanCard({ plan, billing, currency }: { plan: Plan; billing: Billing; currency: Currency }) {
  const price = pricePerMonth(plan, billing, currency);
  const total = yearlyTotal(plan, currency);
  const dark = !!plan.popular; // the recommended plan stands out as a dark card

  return (
    <article
      data-enter="card"
      className={`relative flex flex-col rounded-3xl p-7 ${
        dark
          ? "brand-glow overflow-hidden bg-rail text-white shadow-pop lg:-my-4 lg:py-11"
          : "border border-line bg-surface shadow-card"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        {dark && (
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#8ee0b8] ring-1 ring-white/15">
            Most popular
          </span>
        )}
      </div>
      <p className={`mt-1.5 min-h-10 text-sm ${dark ? "text-rail-fg" : "text-ink-2"}`}>{plan.tagline}</p>

      <div className="mt-6 min-h-[76px]">
        {price === null ? (
          <>
            <p className="text-[40px] font-semibold leading-none tracking-[-0.025em]">Custom</p>
            <p className={`mt-2.5 text-xs ${dark ? "text-rail-muted" : "text-ink-3"}`}>Priced by invoice volume and portals</p>
          </>
        ) : (
          <>
            <p className="flex items-baseline gap-1.5">
              {/* key: the number fades in again when billing or currency changes */}
              <span key={`${price}${currency}`} className="num text-[40px] font-semibold leading-none tracking-[-0.025em] [animation:toast-in_220ms_ease-out]">
                {money(price, currency)}
              </span>
              <span className={`text-sm ${dark ? "text-rail-fg" : "text-ink-2"}`}>/ month</span>
            </p>
            <p className={`mt-2.5 text-xs ${dark ? "text-rail-muted" : "text-ink-3"}`}>
              {billing === "YEARLY" && total !== null
                ? `${money(total, currency)} billed yearly · 2 months free`
                : "Billed monthly · cancel any time"}
            </p>
          </>
        )}
      </div>

      <a
        href={START}
        className={`mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors ${
          dark
            ? "bg-white text-[#16233a] hover:bg-[#e8f7ef]"
            : "border border-line-strong bg-surface text-ink shadow-card hover:bg-surface-2"
        }`}
      >
        {price === null ? "Talk to sales" : "Start 14-day free trial"}
        <Icon name="chevronRight" size={16} />
      </a>

      <ul className={`mt-7 flex flex-col gap-3 border-t pt-6 text-sm ${dark ? "border-white/10" : "border-line"}`}>
        {plan.highlights.map((h) => (
          <li key={h} className="flex gap-2.5">
            <Icon name="check" size={17} className={`mt-0.5 ${dark ? "text-[#56c995]" : "text-ok"}`} />
            <span className={dark ? "text-[#dfe5ef]" : ""}>{h}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Icon name="check" size={18} className="mx-auto text-ok" />;
  if (value === false) return <span className="text-ink-3" aria-label="Not included">—</span>;
  return <span className="font-medium">{value}</span>;
}

export default function PublicPricingPage() {
  const [billing, setBilling] = useState<Billing>("MONTHLY");
  const [currency, setCurrency] = useState<Currency>("USD");

  const { ref, entering } = useEntrance<HTMLDivElement>(true, (tl, root) => {
    const $ = (s: string) => root.querySelector(s);
    const $$ = (s: string) => [...root.querySelectorAll(s)];
    tl.presence($("[data-enter='nav']"), 0);
    tl.settle($("[data-enter='eyebrow']"), 80, 8, 600);
    tl.rise($("[data-rise='headline']"), 140);
    tl.settle($("[data-enter='lead']"), 380, 10, 640);
    tl.settle($("[data-enter='switches']"), 480, 10, 640);
    $$("[data-enter='card']").forEach((el, i) => tl.lift(el, 560 + i * 110));
    tl.presence($("[data-enter='promises']"), 1000);
  });

  return (
    <div ref={ref} className={`min-h-screen ${entering ? "entering" : ""}`}>
      <header data-enter="nav" className="sticky top-0 z-20 border-b border-line/70 bg-paper/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a href="/plans" className="flex items-center gap-2.5">
            <span className="rounded-lg bg-rail">
              <LogoMark size={30} />
            </span>
            <span className="font-semibold">Stuck Invoice Assistant</span>
          </a>
          <nav className="flex items-center gap-3">
            <ThemeSwitch />
            <a
              href="/login"
              className="inline-flex h-9 items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg shadow-card transition-colors hover:bg-brand-hover"
            >
              Log in
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 sm:px-8">
        {/* Hero */}
        <section className="mx-auto max-w-3xl pt-16 text-center sm:pt-20">
          <p data-enter="eyebrow" className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-2 shadow-card">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" aria-hidden="true" />
            Pricing for suppliers on QuickBooks and SAP Ariba
          </p>
          <h1 data-rise="headline" className="mt-6 text-[36px] font-semibold leading-[1.1] tracking-[-0.025em] sm:text-[52px]">
            <RiseText text={HEADLINE} />
          </h1>
          <p data-enter="lead" className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2">
            Find out why each overdue invoice isn&apos;t paid, get the fix ready for your approval, and watch the money come in.
            Start with 14 days free.
          </p>
          <div data-enter="switches" className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Switch
              label="Billing period"
              value={billing}
              onChange={setBilling}
              options={[
                { value: "MONTHLY", label: "Monthly" },
                {
                  value: "YEARLY",
                  label: (
                    <>
                      Yearly
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${billing === "YEARLY" ? "bg-white/15" : "bg-ok-bg text-ok"}`}>
                        −17%
                      </span>
                    </>
                  ),
                },
              ]}
            />
            <Switch
              label="Currency"
              value={currency}
              onChange={setCurrency}
              options={[
                { value: "USD", label: "USD $" },
                { value: "EUR", label: "EUR €" },
              ]}
            />
          </div>
        </section>

        {/* Plans */}
        <section aria-label="Plans" className="mt-14 grid gap-6 lg:grid-cols-3 lg:items-center">
          {PLANS.map((plan) => (
            <PlanCard key={plan.id} plan={plan} billing={billing} currency={currency} />
          ))}
        </section>
        <p className="mt-6 text-center text-xs text-ink-3">Prices exclude VAT / sales tax.</p>

        {/* Promises */}
        <section data-enter="promises" className="mt-14 grid gap-4 sm:grid-cols-3">
          {PROMISES.map((p) => (
            <div key={p.title} className="flex gap-3.5 rounded-2xl border border-line bg-surface/60 p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ok-bg text-ok">
                <Icon name={p.icon} size={19} />
              </span>
              <div>
                <p className="font-semibold">{p.title}</p>
                <p className="mt-1 text-sm text-ink-2">{p.text}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Pay on results */}
        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-dashed border-line-strong p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-bg text-violet">
              <Icon name="sparkle" size={20} />
            </span>
            <div>
              <h2 className="font-semibold">Prefer to pay only for results?</h2>
              <p className="mt-1 max-w-2xl text-sm text-ink-2">
                Pilot customers can choose a success fee instead: no monthly price, just 1% of each stuck invoice we help get paid.
              </p>
            </div>
          </div>
          <a href={START} className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium shadow-card hover:bg-surface-2">
            Ask about a pilot
          </a>
        </section>

        {/* Compare */}
        <section className="mt-20" aria-labelledby="compare-title">
          <h2 id="compare-title" className="text-center text-[28px] font-semibold tracking-[-0.02em]">
            Compare plans
          </h2>
          <p className="mt-2 text-center text-sm text-ink-2">Every plan includes approvals, follow-ups and the document vault.</p>
          <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-surface shadow-card">
            <table className="w-full min-w-[600px] text-sm">
              <thead>
                <tr className="border-b border-line text-left">
                  <th className="px-6 py-4 font-medium text-ink-2">Feature</th>
                  {PLANS.map((p) => (
                    <th key={p.id} className={`w-[20%] px-6 py-4 text-center font-semibold ${p.popular ? "bg-surface-2" : ""}`}>
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-b border-line last:border-0">
                    <td className="px-6 py-3.5 text-ink-2">{row.label}</td>
                    {row.values.map((v, i) => (
                      <td key={i} className={`px-6 py-3.5 text-center ${PLANS[i]?.popular ? "bg-surface-2" : ""}`}>
                        <Cell value={v} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section className="mx-auto mt-20 max-w-3xl" aria-labelledby="faq-title">
          <h2 id="faq-title" className="text-center text-[28px] font-semibold tracking-[-0.02em]">
            Questions
          </h2>
          <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface shadow-card">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {f.q}
                  <Icon name="chevronDown" size={18} className="text-ink-3 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Closing call to action */}
        <section className="brand-glow relative mt-20 overflow-hidden rounded-3xl bg-rail px-6 py-14 text-center text-white sm:px-12">
          <h2 className="mx-auto max-w-2xl text-[28px] font-semibold leading-tight tracking-[-0.02em] sm:text-[34px]">
            Your overdue invoices already know why they&apos;re stuck.
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-rail-fg">Connect QuickBooks and Gmail, run one check, and see the reasons in minutes.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href={START} className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#16233a] transition-colors hover:bg-[#e8f7ef]">
              Start 14-day free trial
              <Icon name="chevronRight" size={16} />
            </a>
            <a href="/login" className="inline-flex h-11 items-center rounded-xl px-5 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/10">
              Log in
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-ink-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>© {new Date().getFullYear()} Stuck Invoice Assistant · Softrix Technologies</p>
          <p>QuickBooks Online · SAP Ariba · Gmail</p>
        </div>
      </footer>
    </div>
  );
}
