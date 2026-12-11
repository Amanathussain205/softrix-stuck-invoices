import { Router } from "express";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { PLAN_IDS, PLAN_INVOICE_LIMITS } from "@softrix/shared";
import { auditLog, Db, invoices } from "@softrix/db";
import { getCurrentSupplier } from "../../services/current-supplier";

const PLANS = PLAN_IDS;
const BILLING = ["MONTHLY", "YEARLY"] as const;
const CURRENCIES = ["USD", "EUR"] as const;

class BadRequest extends Error {
  readonly status = 400;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], name: string): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  throw new BadRequest(`${name} must be one of: ${allowed.join(", ")}`);
}

// Plans and payment are not live yet: choosing a plan sends a request to the
// Softrix team (saved in the Activity log), and nobody is charged.
export function billingRouter(db: Db): Router {
  const router = Router();

  // The supplier's plan, trial and how much of the plan's invoice limit is used.
  // Open invoices = every invoice not yet paid (status other than RESOLVED).
  router.get("/plan", async (_req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const [{ open }] = await db
        .select({ open: sql<number>`count(*)::int` })
        .from(invoices)
        .where(and(eq(invoices.supplierId, supplier.id), ne(invoices.status, "RESOLVED"), isNull(invoices.archivedAt)));

      const trialEndsAt = supplier.trialEndsAt;
      const msLeft = trialEndsAt ? trialEndsAt.getTime() - Date.now() : null;
      res.json({
        plan: supplier.plan,
        trial: trialEndsAt
          ? { endsAt: trialEndsAt, daysLeft: Math.max(0, Math.ceil((msLeft ?? 0) / 86_400_000)), ended: (msLeft ?? 0) <= 0 }
          : null,
        usage: { openInvoices: open, limit: PLAN_INVOICE_LIMITS[supplier.plan] },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/plan-requests", async (req, res, next) => {
    try {
      const supplier = await getCurrentSupplier(db);
      const plan = pick(req.body?.plan, PLANS, "plan");
      const billing = pick(req.body?.billing ?? "MONTHLY", BILLING, "billing");
      const currency = pick(req.body?.currency ?? "USD", CURRENCIES, "currency");
      const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";

      await db.insert(auditLog).values({
        supplierId: supplier.id,
        actor: "SUPPLIER_USER",
        action: "PLAN_REQUESTED",
        details: { plan, billing, currency, ...(note ? { note } : {}) },
      });
      res.status(201).json({ plan, billing, currency, contactEmail: supplier.email });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
