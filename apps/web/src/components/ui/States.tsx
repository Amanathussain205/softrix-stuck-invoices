import { Icon, type IconName } from "./Icon";
import { Button } from "./Button";

// Grey placeholder blocks while data loads, shaped like the content that is coming.
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-md ${className}`} aria-hidden="true" />;
}

export function Loading({ rows = 4 }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-3 py-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={i === 0 ? "h-16" : "h-12"} />
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const offline = /fetch|failed|network|ECONNREFUSED|Request failed \(5/i.test(message);
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-bad/30 bg-bad-bg p-4 text-sm">
      <Icon name="alert" className="mt-0.5 text-bad" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">Couldn't load this page</p>
        <p className="mt-1 text-ink-2">{message}</p>
        {offline && (
          <p className="mt-1 text-ink-2">
            Check that the API is running (<code className="rounded bg-surface px-1">npm run dev:api</code>) and that
            Postgres is up.
          </p>
        )}
        {onRetry && (
          <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry} className="mt-3">
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  icon = "info",
  action,
}: {
  title: string;
  children?: React.ReactNode;
  icon?: IconName;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-bg text-ink-2">
        <Icon name={icon} size={20} />
      </span>
      <p className="mt-3 font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  eyebrow?: React.ReactNode; // a small line above the title (the dashboard's greeting)
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-ink-2">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}

// A section heading inside a page.
export function SectionTitle({
  children,
  action,
  enter = false,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
  enter?: boolean; // part of a page entrance
}) {
  return (
    <div className="mb-3 mt-10 flex items-baseline justify-between gap-3" {...(enter ? { "data-enter": "section-title" } : {})}>
      <h2 className="text-[17px] font-semibold">{children}</h2>
      {action}
    </div>
  );
}
