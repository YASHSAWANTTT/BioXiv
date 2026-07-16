"use client";

import { useEffect, useState } from "react";

type Theme = "system" | "light" | "dark";

const ORDER: Theme[] = ["system", "light", "dark"];

const LABEL: Record<Theme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

/**
 * Cycles the color theme System → Light → Dark → System.
 *
 * "system" removes the data-theme attribute and lets the prefers-color-scheme
 * media query in globals.css decide; "light"/"dark" pin it. The choice is
 * persisted to localStorage under "theme" and re-applied before paint by the
 * inline script in layout.tsx, so this component only owns runtime changes.
 */
export function ThemeToggle() {
  // Start as null so the server-rendered markup and the first client render
  // match (avoids hydration mismatch); we read the real value after mount.
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    let stored: Theme = "system";
    try {
      const v = localStorage.getItem("theme");
      if (v === "light" || v === "dark") stored = v;
    } catch {
      /* localStorage unavailable — fall back to system */
    }
    setTheme(stored);
  }, []);

  function apply(next: Theme) {
    setTheme(next);
    try {
      if (next === "system") {
        localStorage.removeItem("theme");
        document.documentElement.removeAttribute("data-theme");
      } else {
        localStorage.setItem("theme", next);
        document.documentElement.setAttribute("data-theme", next);
      }
    } catch {
      /* ignore persistence failures */
    }
  }

  function cycle() {
    const current = theme ?? "system";
    const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
    apply(next);
  }

  // Before mount we don't know the stored value, so render a neutral,
  // fixed-size button to hold layout without leaking the wrong icon.
  const active = theme ?? "system";

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={`Theme: ${LABEL[active]}. Click to change.`}
      title={`Theme: ${LABEL[active]}`}
      className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:text-foreground active:scale-95"
    >
      {theme === null ? (
        <SystemIcon />
      ) : active === "light" ? (
        <SunIcon />
      ) : active === "dark" ? (
        <MoonIcon />
      ) : (
        <SystemIcon />
      )}
    </button>
  );
}

function SunIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function SystemIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="4" width="20" height="13" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}
