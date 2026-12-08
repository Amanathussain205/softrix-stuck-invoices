// Adds a supplier account that can log in (for a fresh server, where there is no demo seed).
// Usage, from the repo root:  npm run create-supplier -- "Company name" owner@company.com "a long password"
import "../config/env";
import { createDb, suppliers } from "@softrix/db";
import { hashPassword } from "@softrix/security";

async function main() {
  const [nameArg, emailArg, password] = process.argv.slice(2);
  const name = (nameArg ?? "").trim();
  const email = (emailArg ?? "").trim().toLowerCase();
  if (!name || !email || !password) {
    console.error('Usage: npm run create-supplier -- "<company name>" <email> "<password>"');
    process.exit(1);
  }
  if (password.length < 10) {
    console.error("Use a password of at least 10 characters.");
    process.exit(1);
  }

  const db = createDb();
  try {
    const created = await db
      .insert(suppliers)
      .values({ name, email, passwordHash: await hashPassword(password) })
      .onConflictDoNothing({ target: suppliers.email })
      .returning({ id: suppliers.id });
    if (created.length === 0) {
      console.error(`A supplier with the email ${email} already exists. Use set-password to change its password.`);
      process.exitCode = 1;
    } else {
      console.log(`Created ${name} (${email}). You can log in now.`);
    }
  } finally {
    await db.$client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
