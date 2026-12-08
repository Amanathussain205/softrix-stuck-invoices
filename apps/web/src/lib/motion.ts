"use client";

import { useEffect, useRef, useState } from "react";

/*
  Entrance choreography, adapted from the MotionSites designs "Keylight" (login) and
  "Autonomous Ops" (dashboard). Built on the browser's Web Animations API, so no package is needed.

  Vocabulary
    rise      words come up line by line out of an invisible mask (headlines)
    settle    a short rise with a fade (form rows, copy)
    lift      a card rises and scales up a hair (surfaces)
    wipe      a panel is uncovered from the top (card contents)
    draw      a line grows from one end (rules, route lines)
    grow      a bar fills from the left (charts)
    presence  opacity only (quiet details)

  Every animation plays once, then is cancelled so the page is left exactly as React drew it.
  People who ask their system for reduced motion see the finished page straight away.
*/

export const EASE = {
  expo: "cubic-bezier(.16,1,.3,1)", // decisive start, long soft finish
  quint: "cubic-bezier(.22,1,.36,1)",
  draw: "cubic-bezier(.65,0,.35,1)", // symmetric, for lines being drawn
  wipe: "cubic-bezier(.24,.86,.28,1)",
  soft: "cubic-bezier(.33,1,.68,1)",
};

export function motionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (!("animate" in document.documentElement)) return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Frames = Keyframe[];

export class Timeline {
  private anims: Animation[] = [];
  readonly compact: boolean;

  constructor() {
    this.compact = window.matchMedia("(max-width: 640px)").matches;
  }

  /** distance in px, a little calmer on phones */
  d(px: number) {
    return Math.round(px * (this.compact ? 0.75 : 1));
  }

  play(el: Element | null | undefined, frames: Frames, delay: number, duration: number, easing: string) {
    if (!el) return;
    this.anims.push(el.animate(frames, { delay, duration, easing, fill: "both" }));
  }

  settle(el: Element | null | undefined, t: number, y = 10, duration = 640, scale?: number) {
    const from = `translate3d(0,${this.d(y)}px,0)${scale ? ` scale(${scale})` : ""}`;
    this.play(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], t, duration, EASE.quint);
  }

  lift(el: Element | null | undefined, t: number, y = 22, duration = 950) {
    this.play(
      el,
      [{ opacity: 0, transform: `translate3d(0,${this.d(y)}px,0) scale(.985)` }, { opacity: 1, transform: "none" }],
      t,
      duration,
      EASE.expo,
    );
  }

  wipe(el: Element | null | undefined, t: number, duration = 720) {
    this.play(
      el,
      [
        { opacity: 0, transform: "scale(.994)", clipPath: `inset(0 0 ${this.compact ? 26 : 34}% 0)` },
        { opacity: 1, transform: "none", clipPath: "inset(0 0 0 0)" },
      ],
      t,
      duration,
      EASE.wipe,
    );
  }

  draw(el: Element | null | undefined, t: number, axis: "x" | "y" = "x", origin = axis === "x" ? "left center" : "center top", duration = 760) {
    const s = axis === "x" ? "scaleX" : "scaleY";
    this.play(el, [{ transformOrigin: origin, transform: `${s}(0)` }, { transformOrigin: origin, transform: `${s}(1)` }], t, duration, EASE.draw);
  }

  grow(el: Element | null | undefined, t: number, duration = 700) {
    this.play(
      el,
      [{ transformOrigin: "left center", transform: "scaleX(0)" }, { transformOrigin: "left center", transform: "scaleX(1)" }],
      t,
      duration,
      EASE.expo,
    );
  }

  presence(el: Element | null | undefined, t: number, duration = 520) {
    this.play(el, [{ opacity: 0 }, { opacity: 1 }], t, duration, EASE.soft);
  }

  pop(el: Element | null | undefined, t: number, duration = 520) {
    this.play(el, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], t, duration, EASE.expo);
  }

  /** Words rendered by <RiseText> come up line by line. Returns when the last line starts. */
  rise(root: Element | null | undefined, t: number, duration = 950, stagger = 90): number {
    if (!root) return t;
    const words = [...root.querySelectorAll<HTMLElement>("[data-rise-word]")];
    let line = -1;
    let top: number | null = null;
    for (const w of words) {
      const y = (w.parentElement as HTMLElement).offsetTop;
      if (y !== top) {
        top = y;
        line++;
      }
      this.play(w, [{ transform: "translateY(115%)" }, { transform: "none" }], t + line * stagger, duration, EASE.expo);
    }
    return t + Math.max(0, line) * stagger;
  }

  /** Cancel everything once finished, so React's own styles are all that's left. */
  finish(onDone: () => void) {
    Promise.allSettled(this.anims.map((a) => a.finished)).then(() => {
      this.anims.forEach((a) => a.cancel());
      onDone();
    });
  }
}

/**
 * Runs a page's entrance once, the first time `ready` is true.
 * Until it runs, elements marked data-enter inside the returned ref are hidden (see globals.css),
 * so nothing flashes before it starts. A 3s safety net shows everything if anything goes wrong.
 */
export function useEntrance<T extends HTMLElement>(ready: boolean, build: (tl: Timeline, root: T) => void) {
  const ref = useRef<T>(null);
  const [entering, setEntering] = useState(true);
  // Set only once the entrance has really started. React runs effects twice in development
  // (Strict Mode); the first run is cancelled before it starts, so the second one still plays.
  const started = useRef(false);
  const buildRef = useRef(build);
  buildRef.current = build;

  useEffect(() => {
    if (!ready || started.current) return;
    if (!motionAllowed() || !ref.current) {
      started.current = true;
      setEntering(false);
      return;
    }
    const failsafe = setTimeout(() => setEntering(false), 3000);
    let cancelled = false;
    const start = () => {
      if (cancelled || started.current || !ref.current) return;
      started.current = true;
      try {
        const tl = new Timeline();
        buildRef.current(tl, ref.current);
        // Every animation already holds its first frame (fill: both), so the CSS veil can lift now.
        setEntering(false);
        tl.finish(() => clearTimeout(failsafe));
      } catch {
        setEntering(false);
      }
    };
    // Let the web font land so line breaks are final (never wait more than 400ms).
    Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 400))]).then(() =>
      requestAnimationFrame(() => requestAnimationFrame(start)),
    );
    return () => {
      cancelled = true;
      clearTimeout(failsafe);
    };
  }, [ready]);

  return { ref, entering };
}

/**
 * A card leaves the list: it fades and slides toward where it's going (dir 1 = right, -1 = left),
 * then the gap closes smoothly so the cards below glide up instead of jumping.
 * Resolves when done; with reduced motion it resolves at once.
 */
export async function foldAway(el: HTMLElement | null, dir: 1 | -1 = 1): Promise<void> {
  if (!el || !motionAllowed()) return;
  const height = el.offsetHeight;
  const marginTop = getComputedStyle(el).marginTop;
  el.style.overflow = "hidden";
  el.style.pointerEvents = "none";
  const away = `translate3d(${dir * 32}px,0,0) scale(.97)`;
  const anim = el.animate(
    [
      { opacity: 1, transform: "none", height: `${height}px`, marginTop, easing: "cubic-bezier(.4,0,.9,.6)" },
      { opacity: 0, transform: away, height: `${height}px`, marginTop, offset: 0.42, easing: EASE.draw },
      { opacity: 0, transform: away, height: "0px", marginTop: "0px" },
    ],
    { duration: 720, fill: "forwards" },
  );
  await anim.finished.catch(() => undefined);
}

/** One-off emphasis on an element (used by the "paid" moment). Ignored with reduced motion. */
export function flash(el: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) {
  if (!el || !motionAllowed()) return;
  el.animate(frames, options);
}
