import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Code2, FlaskConical, Globe, LogOut, Search } from "lucide-react";
import { describeUrlProblem, normalizeUrl } from "../lib/analyze";
import { useAuth, type Role } from "../lib/auth";
import { resultsPath, useHistory } from "../lib/history";
import ThemeToggle from "./ThemeToggle";

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Sticky bar above every signed-in page: quick URL scan, saved-report count, account menu. */
export default function TopBar() {
  const { user, logout, setRole } = useAuth();
  const { entries } = useHistory();
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  // "/" or Ctrl+K (⌘K on a Mac) jumps to the search box from anywhere, unless you're typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [roleError, setRoleError] = useState<string | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  async function changeRole(role: Role) {
    setRoleError(null);
    try {
      await setRole(role);
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : "Couldn't change the account type.");
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = normalizeUrl(value);
    if (!url) {
      setError(describeUrlProblem(value));
      return;
    }
    setValue("");
    navigate(resultsPath(url, "mobile"));
  }

  return (
    <header className="topbar">
      <form className={`topbar-search ${error ? "invalid" : ""}`} onSubmit={handleSubmit} noValidate>
        <Search size={17} />
        <input
          ref={searchRef}
          type="url"
          inputMode="url"
          placeholder="Enter a website URL to analyze…"
          aria-label="Website URL to analyze"
          aria-invalid={!!error}
          aria-describedby={error ? "topbar-search-error" : undefined}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
        />
        {value ? <kbd>Enter</kbd> : <kbd className="kbd-hint">{isMac ? "⌘K" : "Ctrl K"}</kbd>}
        {error && (
          <p className="topbar-error" id="topbar-search-error" role="alert">
            {error}
          </p>
        )}
      </form>

      <div className="topbar-actions">
        <span className="topbar-pill" title="Every scan is a real Lighthouse lab test run in headless Chrome">
          <FlaskConical size={14} /> Lighthouse lab data
        </span>
        {user?.role === "developer" && (
          <span className="topbar-pill developer" title="Reports show technical details for developers">
            <Code2 size={14} /> Developer
          </span>
        )}
        <span className="topbar-pill muted">
          {entries.length} saved report{entries.length === 1 ? "" : "s"}
        </span>

        <ThemeToggle />

        <div className="account" ref={menuRef}>
          <button
            type="button"
            className="avatar"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            title={user?.email}
          >
            {user ? initials(user.name) : "?"}
          </button>
          {menuOpen && user && (
            <div className="account-menu" role="menu">
              <div className="account-who">
                <strong>{user.name}</strong>
                <span>{user.email}</span>
              </div>
              <div className="account-role">
                <span id="account-role-label">Account type</span>
                <div role="radiogroup" aria-labelledby="account-role-label">
                  {(["user", "developer"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={user.role === r}
                      className={user.role === r ? "active" : ""}
                      onClick={() => user.role !== r && void changeRole(r)}
                    >
                      {r === "user" ? <Globe size={13} /> : <Code2 size={13} />}
                      {r === "user" ? "User" : "Developer"}
                    </button>
                  ))}
                </div>
                <small>
                  {user.role === "developer"
                    ? "Reports show technical details and raw data."
                    : "Reports show plain-language results."}
                </small>
                {roleError && <small className="account-role-error">{roleError}</small>}
              </div>
              <button type="button" role="menuitem" onClick={() => void logout()}>
                <LogOut size={15} /> Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
