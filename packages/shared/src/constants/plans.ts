// The plans a supplier can be on. Prices live in the dashboard (apps/web/src/lib/plans.ts).
export const PLAN_IDS = ["STARTER", "GROWTH", "ENTERPRISE"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

// How many open (not yet paid) invoices each plan tracks. null = no limit.
export const PLAN_INVOICE_LIMITS: Record<PlanId, number | null> = {
  STARTER: 50,
  GROWTH: 500,
  ENTERPRISE: null,
};

// New suppliers start with a free trial of this many days.
export const TRIAL_DAYS = 14;
