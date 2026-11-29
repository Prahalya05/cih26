// Light or dark look. "system" follows the phone's own setting. Only colours change; nothing else does.

import { useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
const KEY = "disha.theme";
const EVENT = "disha:theme";

export function themeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}

const systemDark = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches;

/** The look actually shown right now. */
export const isDark = (c: ThemeChoice = themeChoice()) => c === "dark" || (c === "system" && systemDark());

/** Puts data-theme on <html>, which switches the colour list in index.css. */
export function applyTheme(c: ThemeChoice = themeChoice()) {
  const dark = isDark(c);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#061a1c" : "#0f766e");
}

export function setTheme(c: ThemeChoice) {
  try { if (c === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* private mode */ }
  applyTheme(c);
  window.dispatchEvent(new Event(EVENT));
}

/** Call once at start: applies the saved choice and follows the phone if it changes while open. */
export function initTheme() {
  applyTheme();
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
    if (themeChoice() === "system") { applyTheme(); window.dispatchEvent(new Event(EVENT)); }
  });
}

/** For buttons that show the current choice. */
export function useTheme(): [ThemeChoice, boolean] {
  const [c, setC] = useState(themeChoice);
  const [dark, setDark] = useState(() => isDark());
  useEffect(() => {
    const on = () => { setC(themeChoice()); setDark(isDark()); };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return [c, dark];
}
