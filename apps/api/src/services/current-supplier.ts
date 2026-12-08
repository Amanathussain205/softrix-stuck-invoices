import { eq } from "drizzle-orm";
import { Db, suppliers } from "@softrix/db";
import { AUTH_DISABLED, DEMO_SUPPLIER_EMAIL } from "../config/env";
import { currentSessionSupplierId } from "./session";

class NotLoggedInError extends Error {
  readonly status = 401;
}

// The supplier who is logged in for this request.
// With AUTH_DISABLED=true (local testing only) it is the demo supplier from the seed.
export async function getCurrentSupplier(db: Db) {
  const supplierId = currentSessionSupplierId();
  if (supplierId) {
    const [supplier] = await db.select().from(suppliers).where(eq(suppliers.id, supplierId));
    if (!supplier) throw new NotLoggedInError("Your account was not found. Please log in again.");
    return supplier;
  }
  if (!AUTH_DISABLED) throw new NotLoggedInError("Please log in.");

  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.email, DEMO_SUPPLIER_EMAIL));
  if (!supplier) {
    throw new Error(`Demo supplier ${DEMO_SUPPLIER_EMAIL} not found. Run: npm run db:seed -w @softrix/db`);
  }
  return supplier;
}
