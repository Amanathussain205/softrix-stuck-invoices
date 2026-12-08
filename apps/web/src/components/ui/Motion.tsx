"use client";

import { useEffect, useRef, useState } from "react";
import { motionAllowed } from "@/lib/motion";

/**
 * Text whose words can rise line by line (Timeline.rise). Each word sits in its own mask,
 * so the movement is clipped like type sliding up from behind a line.
 */
export function RiseText({ text, className = "" }: { text: string; className?: string }) {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <span className={className} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} aria-hidden="true">
          <span className="-mb-[0.14em] inline-block overflow-hidden pb-[0.14em] align-bottom">
            <span data-rise-word className="inline-block">
              {w}
            </span>
          </span>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

/**
 * A number that counts up to its value the first time it appears, then simply shows later changes.
 */
export function CountUp({
  value,
  format,
  delay = 0,
  duration = 1100,
}: {
  value: number;
  format: (n: number) => string;
  delay?: number;
  duration?: number;
}) {
  const [shown, setShown] = useState(value);
  // True once a count has finished: later value changes are shown straight away.
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !motionAllowed() || value === 0) {
      done.current = true;
      setShown(value);
      return;
    }
    setShown(0);
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - p, 4); // fast start, gentle landing
      setShown(p >= 1 ? value : value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else done.current = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, duration]);

  // The final value reserves the space, so the text around it doesn't shift while counting.
  return (
    <span className="relative inline-block">
      <span className="invisible" aria-hidden="true">
        {format(value)}
      </span>
      <span className="absolute inset-0 whitespace-nowrap" aria-hidden="true">
        {format(shown)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
