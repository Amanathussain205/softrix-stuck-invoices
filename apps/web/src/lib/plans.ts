// Plans and prices shown on the Plans page. Prices exclude VAT / sales tax.
// Yearly billing = 10 months' price (2 months free).

import type { PlanId } from "@softrix/shared";

export type { PlanId };
export type Billing = "MONTHLY" | "YEARLY";
export type Currency = "USD" | "EUR";

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  monthly: Record<Currency, number> | null; // null = custom price
  highlights: string[];
  cta: string;
  popular?: boolean;
}

export const PLANS: Plan[] = [
  {
    id: "STARTER",
    name: "Starter",
    tagline: "For small suppliers with a few big buyers.",
    monthly: { USD: 49, EUR: 45 },
    highlights: [
      "Up to 50 open invoices tracked",
      "QuickBooks Online + Gmail",
      "Rules-based diagnosis of every stuck invoice",
      "Buyer email drafts and follow-ups",
      "Weekly automatic check",
      "Email support",
    ],
    cta: "Choose Starter",
  },
  {
    id: "GROWTH",
    name: "Growth",
    tagline: "For teams that sell through SAP Ariba every week.",
    monthly: { USD: 149, EUR: 139 },
    highlights: [
      "Up to 500 open invoices tracked",
      "Everything in Starter",
      "AI diagnosis when the rules aren't sure",
      "SAP Ariba portal status check",
      "Daily automatic check",
      "Priority support",
    ],
    cta: "Choose Growth",
    popular: true,
  },
  {
    id: "ENTERPRISE",
    name: "Enterprise",
    tagline: "For large suppliers and many buyer portals.",
    monthly: null,
    highlights: [
      "Unlimited invoices",
      "Everything in Growth",
      "More ERPs and buyer portals on request",
      "Custom check schedule",
      "Single sign-on and data-region choice (US or EU)",
      "Dedicated account manager",
    ],
    cta: "Talk to sales",
  },
];

// What each plan includes, for the comparison table. true/false show a tick or a dash.
export const COMPARISON: { label: string; values: [string | boolean, string | boolean, string | boolean] }[] = [
  { label: "Open invoices tracked", values: ["50", "500", "Unlimited"] },
  { label: "QuickBooks Online", values: [true, true, true] },
  { label: "Gmail evidence search + drafts", values: [true, true, true] },
  { label: "Rules-based diagnosis", values: [true, true, true] },
  { label: "AI diagnosis", values: [false, true, true] },
  { label: "SAP Ariba portal check", values: [false, true, true] },
  { label: "Approvals, to-do checklists, follow-ups", values: [true, true, true] },
  { label: "Document vault (W-9 and others)", values: [true, true, true] },
  { label: "Recovery metrics", values: [true, true, true] },
  { label: "Automatic check", values: ["Weekly", "Daily", "Custom"] },
  { label: "Other ERPs and buyer portals", values: [false, false, true] },
  { label: "Single sign-on", values: [false, false, true] },
  { label: "Support", values: ["Email", "Priority", "Dedicated manager"] },
];

// Common questions, shown on the public pricing page and the in-app Plans page.
export const FAQ: { q: string; a: string }[] = [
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

const SYMBOL: Record<Currency, string> = { USD: "$", EUR: "€" };

// The price per month to show: yearly billing shows the monthly equivalent.
export function pricePerMonth(plan: Plan, billing: Billing, currency: Currency): number | null {
  if (!plan.monthly) return null;
  const monthly = plan.monthly[currency];
  return billing === "YEARLY" ? Math.round((monthly * 10) / 12) : monthly;
}

export function yearlyTotal(plan: Plan, currency: Currency): number | null {
  return plan.monthly ? plan.monthly[currency] * 10 : null;
}

export function money(amount: number, currency: Currency): string {
  return `${SYMBOL[currency]}${amount.toLocaleString("en-US")}`;
}
