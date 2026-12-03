import { config } from "dotenv";
config({ path: "../../.env" });

import { eq } from "drizzle-orm";
import { createDb, suppliers, customers, purchaseOrders, invoices, auditLog } from "../src";

// Adds one demo supplier with one overdue invoice, for local development.
async function main() {
  const db = createDb();

  const existing = await db.select().from(suppliers).where(eq(suppliers.email, "demo@supplier.test"));
  if (existing.length > 0) {
    console.log("Already seeded, nothing to do.");
    await db.$client.end();
    return;
  }

  const [supplier] = await db
    .insert(suppliers)
    .values({ name: "Demo Supplier LLC", email: "demo@supplier.test" })
    .returning();

  const [customer] = await db
    .insert(customers)
    .values({
      supplierId: supplier.id,
      quickbooksCustomerId: "QBO-CUST-1",
      name: "Acme Manufacturing",
      email: "ap@acme.test",
    })
    .returning();

  const [po] = await db
    .insert(purchaseOrders)
    .values({
      supplierId: supplier.id,
      customerId: customer.id,
      poNumber: "PO-1001",
      amount: "4500.00",
      status: "Ordered",
    })
    .returning();

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [invoice] = await db
    .insert(invoices)
    .values({
      supplierId: supplier.id,
      customerId: customer.id,
      purchaseOrderId: po.id,
      quickbooksInvoiceId: "QBO-INV-1",
      invoiceNumber: "INV-1001",
      amount: "4500.00",
      dueDate: thirtyDaysAgo,
    })
    .returning();

  await db.insert(auditLog).values({
    supplierId: supplier.id,
    invoiceId: invoice.id,
    actor: "SYSTEM",
    action: "SEED_DATA_CREATED",
  });

  console.log(`Seeded supplier ${supplier.name} with overdue invoice ${invoice.invoiceNumber}.`);
  await db.$client.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
