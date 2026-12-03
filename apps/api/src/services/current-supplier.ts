import { eq } from "drizzle-orm";
import { Db, suppliers } from "@softrix/db";
import { DEMO_SUPPLIER_EMAIL } from "../config/env";

// Stand-in for "the logged-in supplier" until we build login.
export async function getCurrentSupplier(db: Db) {
  const [supplier] = await db.select().from(suppliers).where(eq(suppliers.email, DEMO_SUPPLIER_EMAIL));
  if (!supplier) {
    throw new Error(`Demo supplier ${DEMO_SUPPLIER_EMAIL} not found. Run: npm run db:seed -w @softrix/db`);
  }
  return supplier;
}
