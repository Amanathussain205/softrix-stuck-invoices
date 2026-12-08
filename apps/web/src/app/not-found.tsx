import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="num text-sm font-medium text-ink-3">404</p>
      <h1 className="mt-2 text-2xl font-semibold">This page doesn't exist</h1>
      <p className="mt-2 max-w-sm text-ink-2">The link may be old or mistyped.</p>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover"
      >
        Go to the dashboard
      </Link>
    </main>
  );
}
