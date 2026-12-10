// Changes a supplier's company name (shown in the dashboard greeting and sidebar).
// Usage, from the repo root:  npm run rename-supplier -- demo@supplier.test "Softrix Studios"
import "../config/env";
import { eq } from "drizzle-orm";
import { createDb, suppliers } from "@softrix/db";

async function main() {
  const [emailArg, nameArg] = process.argv.slice(2);
  const email = (emailArg ?? "").trim().toLowerCase();
  const name = (nameArg ?? "").trim();
  if (!email || !name) {
    console.error('Usage: npm run rename-supplier -- <email> "<company name>"');
    process.exit(1);
  }

  const db = createDb();
  try {
    const updated = await db
      .update(suppliers)
      .set({ name })
      .where(eq(suppliers.email, email))
      .returning({ name: suppliers.name });
    if (updated.length === 0) {
      console.error(`No supplier with the email ${email}.`);
      process.exitCode = 1;
    } else {
      console.log(`Renamed ${email} to "${updated[0].name}". Reload the dashboard to see it.`);
    }
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
