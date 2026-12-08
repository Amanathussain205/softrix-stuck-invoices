"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

const CHANGED = "sia:data-changed";

// Call after an action that changes data (approve, upload, ...) so other parts of
// the screen that show counts, such as the sidebar, load fresh numbers.
export function announceChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
}

// Loads data from the API and gives back { data, error, loading, reload }.
// With { live: true } it also reloads by itself whenever announceChange() is called.
export function useApi<T>(path: string, options: { live?: boolean } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiFetch<T>(path));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load data");
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!options.live) return;
    const onChange = () => void reload();
    window.addEventListener(CHANGED, onChange);
    return () => window.removeEventListener(CHANGED, onChange);
  }, [options.live, reload]);

  return { data, error, loading, reload };
}
