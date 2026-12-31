import { useEffect, useState } from "react";

export type ThemeScheme = "light" | "dark";
export type ThemeChoice = ThemeScheme | "system";
const KEY = "parrot.theme";
const listeners = new Set<() => void>();
const media = window.matchMedia("(prefers-color-scheme: light)");

const LIGHT_KEYS = ["light", "matsu"];

export const loadTheme = (): ThemeChoice => {
  try {
    const stored = localStorage.getItem(KEY) ?? "dark";
    if (stored === "system") return "system";
    return LIGHT_KEYS.includes(stored) ? "light" : "dark";
  } catch {
    return "dark";
  }
};

export const resolvedTheme = (choice: ThemeChoice): ThemeScheme => (choice === "system" ? (media.matches ? "light" : "dark") : choice);

const EDGES = { dark: { color: "#131215", bar: "black-translucent" }, light: { color: "#f4f4f2", bar: "default" } } as const;

const paintEdges = (scheme: ThemeScheme) => {
  document.querySelector("meta[name=theme-color]")?.setAttribute("content", EDGES[scheme].color);
  document.querySelector("meta[name=apple-mobile-web-app-status-bar-style]")?.setAttribute("content", EDGES[scheme].bar);
};

export const applyTheme = (choice = loadTheme()) => {
  const scheme = resolvedTheme(choice);
  const root = document.documentElement;
  root.classList.toggle("theme-light", scheme === "light");
  root.classList.toggle("theme-dark", scheme === "dark");
  root.style.colorScheme = scheme;
  paintEdges(scheme);
  listeners.forEach((fn) => fn());
};

export const setTheme = (choice: ThemeChoice) => {
  try {
    localStorage.setItem(KEY, choice);
  } catch {}
  applyTheme(choice);
};

media.addEventListener("change", () => applyTheme());

export const useTheme = () => {
  const [choice, setChoice] = useState(loadTheme);
  useEffect(() => {
    const fn = () => setChoice(loadTheme());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return choice;
};
