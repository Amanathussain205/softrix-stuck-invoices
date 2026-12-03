import { EmptyState, PageHeader } from "@/components/ui/States";

export default function ApprovalsPage() {
  return (
    <>
      <PageHeader title="Approvals" subtitle="Fixes the assistant has prepared, waiting for your OK" />
      <EmptyState title="Nothing to approve yet">
        Once invoices are investigated and diagnosed, the proposed fixes will appear here.
      </EmptyState>
    </>
  );
}
