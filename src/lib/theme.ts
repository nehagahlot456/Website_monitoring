import { createContext, useContext } from "react";

export type Theme = "light" | "dark";

export interface ThemeContextValue {
  theme: Theme;
  /** Switches theme; with a point (e.g. the button's centre), the new theme spreads out from it. */
  toggle: (from?: { x: number; y: number }) => void;
}

export const ThemeContext = createContext<ThemeContextValue>({ theme: "light", toggle: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}
