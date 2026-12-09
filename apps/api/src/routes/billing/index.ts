import { Router } from "express";
import { auditLog, Db } from "@softrix/db";
import { getCurrentSupplier } from "../../services/current-supplier";

const PLANS = ["STARTER", "GROWTH", "ENTERPRISE"] as const;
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
