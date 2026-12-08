"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Icon } from "./Icon";

type Kind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: Kind;
  title: string;
  body?: string;
}

const ToastContext = createContext<(t: Omit<ToastItem, "id">) => void>(() => {});

// Short messages in the corner after an action: "Fix approved", "Upload failed: …".
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: Omit<ToastItem, "id">) => {
      const id = nextId.current++;
      setItems((all) => [...all.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.kind === "error" ? 9000 : 5000);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className="pointer-events-auto flex w-full max-w-sm gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-pop [animation:toast-in_180ms_ease-out]"
          >
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                t.kind === "success" ? "bg-ok text-white" : t.kind === "error" ? "bg-bad text-white" : "bg-info text-white"
              }`}
            >
              <Icon name={t.kind === "success" ? "check" : t.kind === "error" ? "alert" : "info"} size={12} />
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">{t.title}</p>
              {t.body && <p className="mt-0.5 text-ink-2">{t.body}</p>}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="h-6 w-6 shrink-0 rounded-md text-ink-3 hover:bg-neutral-bg hover:text-ink"
              aria-label="Dismiss"
            >
              <Icon name="close" size={14} className="mx-auto" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const push = useContext(ToastContext);
  return {
    success: (title: string, body?: string) => push({ kind: "success", title, body }),
    error: (title: string, body?: string) => push({ kind: "error", title, body }),
    info: (title: string, body?: string) => push({ kind: "info", title, body }),
  };
}

export function errorText(err: unknown, fallback = "Something went wrong"): string {
  return err instanceof Error ? err.message : fallback;
}
