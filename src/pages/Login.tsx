import { useState, type SubmitEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, LoaderCircle, Lock, LogIn, Mail } from "lucide-react";
import AuthField from "../components/AuthField";
import AuthLayout from "../components/AuthLayout";
import { useAuth } from "../lib/auth";

export default function Login() {
  const { login } = useAuth();
  // Where the user was headed before being sent here (see RequireAuth in App.tsx), kept
  // across the login <-> sign-up links.
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      // No navigate() here: once the user is set, GuestOnly (App.tsx) redirects to `from`.
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't log in.");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Log in"
      subtitle="Log in to analyze a website and see your saved reports."
      switcher={
        <>
          New to PerfScope?{" "}
          <Link to="/signup" state={{ from }}>
            Create an account <ArrowRight size={14} />
          </Link>
        </>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <AuthField
          label="Email address"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={setEmail}
          autoFocus
        />
        <AuthField
          label="Password"
          icon={Lock}
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={setPassword}
        />

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="auth-submit" disabled={submitting}>
          {submitting ? <LoaderCircle size={17} className="spin" /> : <LogIn size={17} />}
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>
    </AuthLayout>
  );
}
