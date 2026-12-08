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
 * A number that counts up from 0 the first time it appears, and later glides from its old value
 * to the new one (for example after a full check), so you can see what changed.
 */
export function CountUp({
  value,
  format,
  delay = 0,
  duration = 1100,
  changeDelay = 0,
  changeDuration = 900,
}: {
  value: number;
  format: (n: number) => string;
  delay?: number;
  duration?: number;
  changeDelay?: number;
  changeDuration?: number;
}) {
  const [shown, setShown] = useState(value);
  const live = useRef(value); // what is on screen right now, even mid-count
  const counted = useRef(false); // the first count has finished

  useEffect(() => {
    const show = (n: number) => {
      live.current = n;
      setShown(n);
    };
    let from: number;
    let wait: number;
    let length: number;
    if (!counted.current) {
      if (!motionAllowed() || value === 0) {
        counted.current = true;
        show(value);
        return;
      }
      from = 0;
      wait = delay;
      length = duration;
    } else {
      if (!motionAllowed() || live.current === value) {
        show(value);
        return;
      }
      from = live.current;
      wait = changeDelay;
      length = changeDuration;
    }
    show(from);
    let raf = 0;
    const t0 = performance.now() + wait;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / length));
      const eased = 1 - Math.pow(1 - p, 4); // fast start, gentle landing
      if (p >= 1) {
        counted.current = true;
        show(value);
        return;
      }
      show(from + (value - from) * eased);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, delay, duration, changeDelay, changeDuration]);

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
