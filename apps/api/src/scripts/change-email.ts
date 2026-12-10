// Changes a supplier's login email. The password and all data stay the same.
// Usage, from the repo root:  npm run change-email -- demo@supplier.test new@softrix.com
import "../config/env";
import { eq } from "drizzle-orm";
import { createDb, suppliers } from "@softrix/db";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function main() {
  const [oldArg, newArg] = process.argv.slice(2);
  const oldEmail = (oldArg ?? "").trim().toLowerCase();
  const newEmail = (newArg ?? "").trim().toLowerCase();
  if (!oldEmail || !newEmail) {
    console.error("Usage: npm run change-email -- <current email> <new email>");
    process.exit(1);
  }
  if (!EMAIL_RE.test(newEmail)) {
    console.error(`"${newEmail}" doesn't look like an email address.`);
    process.exit(1);
  }

  const db = createDb();
  try {
    const [taken] = await db.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.email, newEmail));
    if (taken) {
      console.error(`${newEmail} is already used by another login.`);
      process.exitCode = 1;
      return;
    }
    const updated = await db
      .update(suppliers)
      .set({ email: newEmail })
      .where(eq(suppliers.email, oldEmail))
      .returning({ name: suppliers.name });
    if (updated.length === 0) {
      console.error(`No supplier with the email ${oldEmail}.`);
      process.exitCode = 1;
    } else {
      console.log(`${updated[0].name} now logs in with ${newEmail} (same password as before).`);
    }
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
