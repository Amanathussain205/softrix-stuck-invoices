# worker — background jobs (queue-based)
jobs/sync-quickbooks   daily: pull invoices past due with no payment
jobs/investigate       log in to Ariba as the dedicated user, find invoice + PO; read related Gmail threads
jobs/diagnose          label cause via packages/diagnosis
jobs/prepare-fix       build proposed action via packages/fixes → approval queue
jobs/execute-fix       run approved actions only
jobs/recheck-status    daily portal recheck; mark recovered when paid in QuickBooks
