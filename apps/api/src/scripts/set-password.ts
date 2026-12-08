// Sets (or changes) a supplier's login password.
// Usage, from the repo root:  npm run set-password -- demo@supplier.test "a long password"
import "../config/env";
import { eq } from "drizzle-orm";
import { createDb, suppliers } from "@softrix/db";
import { hashPassword } from "@softrix/security";

async function main() {
  const [emailArg, password] = process.argv.slice(2);
  const email = (emailArg ?? "").trim().toLowerCase();
  if (!email || !password) {
    console.error('Usage: npm run set-password -- <email> "<password>"');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error("Use a password of at least 10 characters.");
    process.exit(1);
  }

  const db = createDb();
  try {
    const updated = await db
      .update(suppliers)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(suppliers.email, email))
      .returning({ name: suppliers.name });
    if (updated.length === 0) {
      console.error(`No supplier with the email ${email}.`);
      process.exitCode = 1;
    } else {
      console.log(`Password set for ${updated[0].name} (${email}). You can log in now.`);
    }
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
