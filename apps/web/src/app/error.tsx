"use client";

import { useEffect } from "react";

// Shown if a page crashes while rendering, instead of a blank screen.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">This page stopped working</h1>
      <p className="mt-2 max-w-md text-ink-2">
        Something unexpected happened while showing it. Try again; if it keeps happening, reload the page.
      </p>
      {error.digest && <p className="num mt-2 text-xs text-ink-3">Reference: {error.digest}</p>}
      <div className="mt-6 flex gap-2">
        <button
          onClick={reset}
          className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg hover:bg-brand-hover"
        >
          Try again
        </button>
        <a href="/dashboard" className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium">
          Go to the dashboard
        </a>
      </div>
    </main>
  );
}
