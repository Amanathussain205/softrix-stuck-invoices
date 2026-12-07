import { config } from "dotenv";
config({ path: "../../.env" });

import { createDb, suppliers } from "@softrix/db";
import { runFullCheck } from "@softrix/pipeline";
import { nextRunAt, parseDailyTime } from "./next-run";

// Keeps running and does the full check for every supplier once a day,
// at DAILY_CHECK_AT (local time, default 09:00). Start it with: npm run scheduler
// Add --now to also run once straight away.
const { hour, minute } = parseDailyTime(process.env.DAILY_CHECK_AT);
const db = createDb();
let running = false;

async function runForAll() {
  if (running) return; // never start a second run while one is still going
  running = true;
  console.log(`\n[${new Date().toLocaleString()}] Daily full check started`);
  try {
    const all = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers);
    for (const s of all) {
      const steps = await runFullCheck(db, s.id);
      console.log(`  ${s.name}`);
      for (const step of steps) console.log(`    ${step.status.padEnd(7)} ${step.step}: ${step.message}`);
    }
  } catch (err) {
    console.error("  Daily full check failed:", err);
  } finally {
    running = false;
  }
}

function scheduleNext() {
  const at = nextRunAt(new Date(), hour, minute);
  console.log(`Next full check: ${at.toLocaleString()}`);
  setTimeout(async () => {
    await runForAll();
    scheduleNext();
  }, at.getTime() - Date.now());
}

async function main() {
  console.log(`Scheduler running — full check every day at ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}. Press Ctrl+C to stop.`);
  if (process.argv.includes("--now")) await runForAll();
  scheduleNext();
}

process.on("SIGINT", async () => {
  console.log("\nStopping scheduler.");
  await db.$client.end();
  process.exit(0);
});

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
