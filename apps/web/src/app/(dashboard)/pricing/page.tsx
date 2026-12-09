"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, type PlanInfo } from "@/lib/api";
import { announceChange, useApi } from "@/hooks/useApi";
import {
  type Billing,
  COMPARISON,
  type Currency,
  money,
  PLANS,
  type Plan,
  pricePerMonth,
  yearlyTotal,
} from "@/lib/plans";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Icon } from "@/components/ui/Icon";
import { PageHeader } from "@/components/ui/States";
import { errorText, useToast } from "@/components/ui/Toast";

// A two-way switch, like "Monthly | Yearly".
function Segmented<T extends string>({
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
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-surface-2 p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors ${
              active ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function PlanCard({
  plan,
  billing,
  currency,
  current,
  onTrial,
  onChoose,
}: {
  plan: Plan;
  billing: Billing;
  currency: Currency;
  current: boolean;
  onTrial: boolean;
  onChoose: (plan: Plan) => void;
}) {
  const price = pricePerMonth(plan, billing, currency);
  const total = yearlyTotal(plan, currency);

  return (
    <Card
      as="article"
      className={`relative flex flex-col p-6 ${plan.popular ? "border-ink ring-1 ring-ink lg:-my-2 lg:py-8" : ""}`}
    >
      {plan.popular && (
        <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-paper">Most popular</span>
      )}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{plan.name}</h2>
        {current && (
          <Badge tone="ok" dot>
            {onTrial ? "Your trial" : "Your plan"}
          </Badge>
        )}
      </div>
      <p className="mt-1 min-h-10 text-sm text-ink-2">{plan.tagline}</p>

      <div className="mt-5 min-h-[72px]">
        {price === null ? (
          <>
            <p className="text-[34px] font-semibold leading-none tracking-[-0.02em]">Custom</p>
            <p className="mt-2 text-xs text-ink-3">Priced by invoice volume and portals</p>
          </>
        ) : (
          <>
            <p className="flex items-baseline gap-1">
              <span className="num text-[34px] font-semibold leading-none tracking-[-0.02em]">{money(price, currency)}</span>
              <span className="text-sm text-ink-2">/ month</span>
            </p>
            <p className="mt-2 text-xs text-ink-3">
              {billing === "YEARLY" && total !== null
                ? `${money(total, currency)} billed yearly · 2 months free`
                : "Billed monthly · cancel any time"}
            </p>
          </>
        )}
      </div>

      <Button
        className="mt-5 w-full"
        variant={plan.popular && !current ? "primary" : "secondary"}
        onClick={() => onChoose(plan)}
        disabled={current && !onTrial}
      >
        {current ? (onTrial ? `Keep ${plan.name} after the trial` : "Current plan") : plan.cta}
      </Button>

      <ul className="mt-6 flex flex-col gap-2.5 border-t border-line pt-5 text-sm">
        {plan.highlights.map((h) => (
          <li key={h} className="flex gap-2.5">
            <Icon name="check" size={17} className="mt-0.5 text-ok" />
            <span>{h}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// "Choose a plan" sends a request to the Softrix team; payment is not live yet, so nobody is charged.
function RequestDialog({
  plan,
  billing,
  currency,
  onClose,
}: {
  plan: Plan | null;
  billing: Billing;
  currency: Currency;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (plan && !d.open) {
      setNote("");
      d.showModal();
    }
    if (!plan && d.open) d.close();
  }, [plan]);

  async function send() {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await apiFetch<{ contactEmail: string }>("/billing/plan-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.id, billing, currency, note }),
      });
      announceChange();
      toast.success(`${plan.name} plan requested`, `We'll get in touch at ${r.contactEmail} to set it up.`);
      onClose();
    } catch (err) {
      toast.error("Couldn't send the request", errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const price = plan ? pricePerMonth(plan, billing, currency) : null;
  const enterprise = plan?.monthly === null;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && !busy && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-[rgb(13_19_29/0.45)]"
    >
      {plan && (
        <div className="p-6">
          <h2 className="text-lg font-semibold">{enterprise ? "Talk to sales" : `Request the ${plan.name} plan`}</h2>
          <p className="mt-2 text-sm text-ink-2">
            {enterprise
              ? "Tell us roughly how many invoices and which buyer portals you use, and we'll send a quote."
              : "We'll confirm your plan and send a secure payment link by email. Nothing is charged now."}
          </p>

          {!enterprise && price !== null && (
            <div className="mt-4 flex items-center justify-between rounded-lg bg-surface-2 px-4 py-3 text-sm">
              <span className="font-medium">{plan.name}</span>
              <span className="num">
                {money(price, currency)} / month · {billing === "YEARLY" ? "yearly" : "monthly"}
              </span>
            </div>
          )}

          <label htmlFor="plan-note" className="mt-4 block text-sm font-medium">
            Anything we should know? <span className="font-normal text-ink-3">(optional)</span>
          </label>
          <textarea
            id="plan-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder={enterprise ? "e.g. 2,000 invoices a month, SAP Ariba and Coupa" : "e.g. we'd like an invoice in our company name"}
            className="mt-1.5 w-full resize-none rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm placeholder:text-ink-3 focus:border-focus focus:outline-none"
          />

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={send} loading={busy} autoFocus>
              {enterprise ? "Send to sales" : "Send request"}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}

function Cell({ value }: { value: string | boolean }) {
  if (value === true) return <Icon name="check" size={18} className="mx-auto text-ok" />;
  if (value === false) return <span className="text-ink-3" aria-label="Not included">—</span>;
  return <span>{value}</span>;
}

const FAQ = [
  {
    q: "Is there a free trial?",
    a: "Yes. Every plan starts with 14 days free, no card needed. You keep your connections and data when the trial ends.",
  },
  {
    q: "Do prices include VAT or sales tax?",
    a: "No. EU businesses with a valid VAT number are billed without VAT (reverse charge); others pay their country's VAT. US sales tax is added where it applies.",
  },
  {
    q: "Where is my data stored?",
    a: "In a managed Postgres database. Enterprise customers can choose a US or EU data region. QuickBooks and Gmail access keys are encrypted (AES-256).",
  },
  {
    q: "Does the tool ever send emails or change invoices without me?",
    a: "No. Every fix waits for your approval, and buyer emails are saved as Gmail drafts for you to send.",
  },
  {
    q: "Can I change or cancel my plan?",
    a: "Any time. Upgrades start right away; downgrades and cancellations take effect at the end of the billing period.",
  },
];

export default function PricingPage() {
  const [billing, setBilling] = useState<Billing>("MONTHLY");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [chosen, setChosen] = useState<Plan | null>(null);
  const mine = useApi<PlanInfo>("/billing/plan", { live: true }).data;
  const myPlan = mine ? PLANS.find((p) => p.id === mine.plan) : undefined;

  return (
    <>
      <PageHeader
        title="Plans and pricing"
        subtitle="One stuck invoice paid usually covers a year of the tool. Start with 14 days free, then pick the plan that fits your invoice volume."
      />

      {mine && myPlan && (
        <Card className="mb-6 flex flex-col gap-1 px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>
            You're on <span className="font-semibold">{myPlan.name}</span>
            {mine.trial
              ? mine.trial.ended
                ? " — your free trial has ended. Choose a plan to keep your checks running."
                : ` — free trial, ${mine.trial.daysLeft} ${mine.trial.daysLeft === 1 ? "day" : "days"} left.`
              : "."}
          </p>
          <p className="num text-ink-2">
            {mine.usage.limit
              ? `${mine.usage.openInvoices} of ${mine.usage.limit} open invoices used`
              : `${mine.usage.openInvoices} open invoices · no limit`}
          </p>
        </Card>
      )}

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Segmented
          label="Billing period"
          value={billing}
          onChange={setBilling}
          options={[
            { value: "MONTHLY", label: "Monthly" },
            {
              value: "YEARLY",
              label: (
                <>
                  Yearly <Badge tone="ok">2 months free</Badge>
                </>
              ),
            },
          ]}
        />
        <Segmented
          label="Currency"
          value={currency}
          onChange={setCurrency}
          options={[
            { value: "USD", label: "USD $" },
            { value: "EUR", label: "EUR €" },
          ]}
        />
        <span className="text-xs text-ink-3">Prices exclude VAT / sales tax.</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-3 lg:items-center">
        {PLANS.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            billing={billing}
            currency={currency}
            current={mine?.plan === plan.id}
            onTrial={!!mine?.trial}
            onChoose={setChosen}
          />
        ))}
      </div>

      {/* Pay on results: an option for pilots who'd rather not commit to a monthly fee */}
      <Card className="mt-8 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ok-bg text-ok">
            <Icon name="sparkle" size={20} />
          </span>
          <div>
            <h2 className="font-semibold">Prefer to pay only for results?</h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Pilot customers can choose a success fee instead: no monthly price, just 1% of each stuck invoice we help get paid.
              Your dashboard's recovery numbers show exactly what that is.
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={() => setChosen(PLANS[2])}>
          Ask about a pilot
        </Button>
      </Card>

      <section className="mt-12" aria-labelledby="compare-title">
        <h2 id="compare-title" className="mb-4 text-lg font-semibold">
          Compare plans
        </h2>
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="px-5 py-3 font-medium text-ink-2">Feature</th>
                {PLANS.map((p) => (
                  <th key={p.id} className="w-[20%] px-5 py-3 text-center font-semibold">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map((row) => (
                <tr key={row.label} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 text-ink-2">{row.label}</td>
                  {row.values.map((v, i) => (
                    <td key={i} className={`px-5 py-3 text-center ${i === 1 ? "bg-surface-2" : ""}`}>
                      <Cell value={v} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section className="mt-12" aria-labelledby="faq-title">
        <h2 id="faq-title" className="mb-4 text-lg font-semibold">
          Questions
        </h2>
        <Card className="divide-y divide-line p-0">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                {f.q}
                <Icon name="chevronDown" size={17} className="text-ink-3 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-sm text-ink-2">{f.a}</p>
            </details>
          ))}
        </Card>
      </section>

      <RequestDialog plan={chosen} billing={billing} currency={currency} onClose={() => setChosen(null)} />
    </>
  );
}
