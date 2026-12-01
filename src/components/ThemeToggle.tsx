import { Moon, Sun } from "lucide-react";
import { useTheme } from "../lib/theme";

/** The light/dark switch. The new theme spreads out from the button in a circle. */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className={`theme-toggle ${dark ? "is-dark" : ""} ${className}`}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        toggle({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
      }}
    >
      <span className="theme-toggle-icons" aria-hidden="true">
        <Sun size={17} className="sun" />
        <Moon size={17} className="moon" />
      </span>
    </button>
  );
}
