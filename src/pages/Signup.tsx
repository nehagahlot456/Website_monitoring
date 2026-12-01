import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, Check, Code2, Globe, LoaderCircle, Lock, Mail, User, UserPlus, X } from "lucide-react";
import AuthField from "../components/AuthField";
import AuthLayout from "../components/AuthLayout";
import { useAuth, type Role } from "../lib/auth";

// The two account types, in the words someone signing up would use about themselves.
const ROLE_OPTIONS: { role: Role; icon: typeof Globe; title: string; text: string }[] = [
  { role: "user", icon: Globe, title: "I own a website", text: "Clear scores and what to fix, in plain words" },
  { role: "developer", icon: Code2, title: "I build websites", text: "Plus technical details and raw report data" },
];

const MIN_PASSWORD_LENGTH = 8;

const STRENGTH_LABELS = ["Too short", "Weak", "Fair", "Good", "Strong"];

/**
 * A rough 0–4 guide to how guessable a password is: below the minimum length is 0, then a point
 * each for length 12+, mixed case, a digit and a symbol (at most 4). It only nudges people toward
 * better passwords; the server's minimum length is the actual rule.
 */
function passwordStrength(password: string): { level: number; label: string } {
  if (password.length < MIN_PASSWORD_LENGTH) return { level: password ? 1 : 0, label: STRENGTH_LABELS[0] };
  const points =
    Number(password.length >= 12) +
    Number(/[a-z]/.test(password) && /[A-Z]/.test(password)) +
    Number(/\d/.test(password)) +
    Number(/[^A-Za-z0-9]/.test(password));
  const level = Math.max(1, Math.min(4, points));
  return { level, label: STRENGTH_LABELS[level] };
}

export default function Signup() {
  const { signup } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<Role>("user");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return setError("Enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter a valid email address.");
    if (password.length < MIN_PASSWORD_LENGTH) {
      return setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    if (password !== confirm) return setError("Passwords don't match.");

    setError(null);
    setSubmitting(true);
    try {
      await signup(name, email, password, role);
      // No navigate() here: once the user is set, GuestOnly (App.tsx) redirects to `from`.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your account.");
      setSubmitting(false);
    }
  }

  const strength = passwordStrength(password);
  const confirmState = confirm === "" ? null : confirm === password ? "match" : "mismatch";

  return (
    <AuthLayout
      eyebrow="Create Your Account"
      title="Get started"
      subtitle="Create your free account in seconds."
      switcher={
        <>
          Already have an account?{" "}
          <Link to="/login" state={{ from }}>
            Log in <ArrowRight size={14} />
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <AuthField
          label="Full name"
          icon={User}
          autoComplete="name"
          placeholder="Jane Doe"
          value={name}
          onChange={setName}
          autoFocus
        />
        <AuthField
          label="Email address"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={setEmail}
        />
        <AuthField
          label="Password"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          value={password}
          onChange={setPassword}
          aria-describedby="password-strength"
        >
          <div className={`password-strength level-${strength.level}`} id="password-strength" aria-live="polite">
            <div className="password-strength-bar" aria-hidden="true">
              {[1, 2, 3, 4].map((n) => (
                <i key={n} className={n <= strength.level ? "on" : ""} />
              ))}
            </div>
            <span>{password ? strength.label : `At least ${MIN_PASSWORD_LENGTH} characters`}</span>
          </div>
        </AuthField>
        <AuthField
          label="Confirm password"
          icon={Lock}
          type="password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirm}
          onChange={setConfirm}
        >
          {confirmState && (
            <p className={`field-check ${confirmState}`} aria-live="polite">
              {confirmState === "match" ? <Check size={13} /> : <X size={13} />}
              {confirmState === "match" ? "Passwords match" : "Passwords don't match yet"}
            </p>
          )}
        </AuthField>

        <fieldset className="role-picker">
          <legend>Account type</legend>
          {ROLE_OPTIONS.map(({ role: value, icon: Icon, title, text }) => (
            <label key={value} className={role === value ? "selected" : ""}>
              <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} />
              <Icon size={18} aria-hidden="true" />
              <span>
                <strong>{title}</strong>
                <small>{text}</small>
              </span>
            </label>
          ))}
          <p>You can change this any time from your account menu.</p>
        </fieldset>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="auth-submit" disabled={submitting}>
          {submitting ? <LoaderCircle size={17} className="spin" /> : <UserPlus size={17} />}
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
