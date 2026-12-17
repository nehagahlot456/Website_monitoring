import { useCallback, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ThemeContext, type Theme } from "../lib/theme";

const STORAGE_KEY = "perfscope-theme";

/** The theme already applied to <html> by the inline script in index.html (so there's no flash). */
function initialTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the theme still applies, it just isn't remembered.
  }
}

export default function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  const toggle = useCallback(
    (from?: { x: number; y: number }) => {
      const next: Theme = theme === "dark" ? "light" : "dark";
      const swap = () => {
        applyTheme(next);
        setTheme(next);
      };
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Browsers with View Transitions get a circle of the new theme growing from the button;
      // the rest (and people who asked for less motion) simply switch.
      if (!from || reduced || !document.startViewTransition) {
        swap();
        return;
      }
      // While the theme spreads in its circle, the page itself must not run its own transition.
      document.documentElement.classList.add("theme-switching");
      const transition = document.startViewTransition(() => flushSync(swap));
      void transition.finished.finally(() => document.documentElement.classList.remove("theme-switching"));
      const radius = Math.hypot(Math.max(from.x, window.innerWidth - from.x), Math.max(from.y, window.innerHeight - from.y));
      void transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${from.x}px ${from.y}px)`, `circle(${radius}px at ${from.x}px ${from.y}px)`] },
          { duration: 650, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      });
    },
    [theme],
  );

  const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
