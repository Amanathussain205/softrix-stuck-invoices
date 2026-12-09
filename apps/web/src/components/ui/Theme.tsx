"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = "sia-theme";

// Runs in <head> before the page is drawn, so a dark-mode user never sees a white flash,
// and a collapsed sidebar never opens and snaps shut on reload (data-rail on <html>).
// It also keeps following the computer's setting while the choice is "system".
export const themeScript = `(function(){try{
var k="${KEY}",m=window.matchMedia("(prefers-color-scheme: dark)");
function apply(){var c=localStorage.getItem(k)||"system";
document.documentElement.dataset.theme=c==="dark"||(c==="system"&&m.matches)?"dark":"light";}
apply();m.addEventListener("change",apply);window.addEventListener("storage",function(e){if(e.key===k)apply();});
}catch(e){}
try{document.documentElement.dataset.rail=localStorage.getItem("sia-rail")==="collapsed"?"collapsed":"open";}catch(e){}
})();`;

function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function applyChoice(choice: ThemeChoice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // storage blocked: the theme still changes for this visit
  }
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

const OPTIONS: { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "system", label: "Same as your computer", icon: "monitor" },
];

// Light / Dark / System switch. `tone="rail"` for the dark sidebar, "page" elsewhere.
export function ThemeSwitch({ tone = "page" }: { tone?: "rail" | "page" }) {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  useEffect(() => setChoice(readChoice()), []);

  const box = tone === "rail" ? "bg-white/[0.06]" : "border border-line bg-surface shadow-card";
  const on = tone === "rail" ? "bg-white/15 text-white" : "bg-brand text-brand-fg";
  const off = tone === "rail" ? "text-rail-muted hover:text-white" : "text-ink-3 hover:text-ink";

  return (
    <div role="radiogroup" aria-label="Theme" className={`inline-flex gap-0.5 rounded-lg p-0.5 ${box} ${tone === "rail" ? "rail-collapsed:flex-col" : ""}`}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={choice === o.value}
          title={o.label}
          aria-label={o.label}
          onClick={() => {
            setChoice(o.value);
            applyChoice(o.value);
          }}
          className={`flex h-7 w-8 items-center justify-center rounded-md transition-colors ${choice === o.value ? on : off}`}
        >
          <Icon name={o.icon} size={15} />
        </button>
      ))}
    </div>
  );
}
