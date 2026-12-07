import { and, eq } from "drizzle-orm";
import { Db, connections, auditLog } from "@softrix/db";
import { syncQuickbooks } from "@softrix/quickbooks";
import { searchGmailForInvoices } from "@softrix/gmail";
import { checkAribaForInvoices } from "@softrix/ariba";
import { diagnoseInvoices } from "@softrix/diagnosis";
import { prepareFixes } from "@softrix/fixes";

export interface StepResult {
  step: string;
  status: "done" | "skipped" | "failed";
  message: string;
}

async function isConnected(db: Db, supplierId: string, provider: "QUICKBOOKS" | "GOOGLE") {
  const [conn] = await db
    .select({ status: connections.status })
    .from(connections)
    .where(and(eq(connections.supplierId, supplierId), eq(connections.provider, provider)));
  return !!conn;
}

async function run(steps: StepResult[], step: string, fn: () => Promise<string>) {
  try {
    steps.push({ step, status: "done", message: await fn() });
  } catch (err) {
    steps.push({ step, status: "failed", message: err instanceof Error ? err.message : String(err) });
  }
}

// The whole workflow in one go, in order:
// 1. QuickBooks sync (also marks paid invoices as Resolved — the "recheck")
// 2. Gmail search  3. Ariba check  4. Diagnose  5. Prepare fixes for approval
// A step that fails or isn't connected does not stop the others.
export async function runFullCheck(db: Db, supplierId: string): Promise<StepResult[]> {
  const steps: StepResult[] = [];

  if (await isConnected(db, supplierId, "QUICKBOOKS")) {
    await run(steps, "QuickBooks sync", async () => {
      const r = await syncQuickbooks(db, supplierId);
      return `${r.overdueFound} overdue (${r.newlyAdded} new), ${r.markedResolved} now paid`;
    });
  } else {
    steps.push({ step: "QuickBooks sync", status: "skipped", message: "QuickBooks is not connected" });
  }

  if (await isConnected(db, supplierId, "GOOGLE")) {
    await run(steps, "Gmail search", async () => {
      const r = await searchGmailForInvoices(db, supplierId);
      return `${r.invoicesSearched} invoices searched, ${r.newEvidence} new emails saved`;
    });
  } else {
    steps.push({ step: "Gmail search", status: "skipped", message: "Gmail is not connected" });
  }

  await run(steps, "Ariba check", async () => {
    const r = await checkAribaForInvoices(db, supplierId);
    return `${r.invoicesChecked} invoices checked (${r.mode} mode): ${r.found} found, ${r.notFound} not found`;
  });

  await run(steps, "Diagnose", async () => {
    const r = await diagnoseInvoices(db, supplierId);
    const ai = r.aiUsed > 0 ? `; AI asked about ${r.aiUsed}` : "";
    const aiErr = r.aiErrors > 0 ? ` (${r.aiErrors} AI errors: ${r.aiError})` : "";
    const replaced = r.fixesReplaced > 0 ? `; ${r.fixesReplaced} waiting fixes replaced (new evidence)` : "";
    return `${r.diagnosed} diagnosed, ${r.needsHuman} need a person, ${r.unchanged} unchanged${replaced}${ai}${aiErr}`;
  });

  await run(steps, "Prepare fixes", async () => {
    const r = await prepareFixes(db, supplierId);
    return `${r.prepared} fixes waiting for your approval`;
  });

  await db.insert(auditLog).values({
    supplierId,
    actor: "SYSTEM",
    action: "FULL_CHECK_RUN",
    details: { steps: steps.map((s) => `${s.step}: ${s.status}`) },
  });
  return steps;
}
