import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "./Sidebar";
import AuthHero from "./scene/AuthHero";
import ThemeToggle from "./ThemeToggle";

interface Props {
  /** Animated line above the title, e.g. "Create Your Account" */
  eyebrow: string;
  title: string;
  subtitle: string;
  children: ReactNode;
  /** The "switch to login / sign-up" line */
  switcher: ReactNode;
}

/**
 * The login and sign-up pages: PerfScope's score gauge in glass fills the screen, with the form on a
 * glass panel to its left.
 */
export default function AuthLayout({ eyebrow, title, subtitle, children, switcher }: Props) {
  return (
    <div className="auth-page">
      <AuthHero />
      <ThemeToggle className="auth-theme-toggle" />

      <div className="auth-shell">
        <p className="auth-story">
          <i /> Powered by Lighthouse &amp; PageSpeed Insights
        </p>
        <main className="auth-card">
          <div className="auth-card-top">
            <div className="brand">
              <div className="brand-mark">
                <BrandMark size={20} />
              </div>
              <div>
                <div className="brand-name">PerfScope</div>
                <div className="brand-subtitle">Website Performance</div>
              </div>
            </div>
          </div>

          <p className="auth-eyebrow">
            <span>{eyebrow}</span>
          </p>
          <h1>{title}</h1>
          <span className="auth-title-bar" aria-hidden="true" />
          <p className="auth-subtitle">{subtitle}</p>
          {children}

          <div className="auth-card-foot">
            <p className="auth-switch">{switcher}</p>
            <span className="auth-badge">
              <ShieldCheck size={15} /> Passwords securely hashed
            </span>
          </div>
        </main>

      </div>
    </div>
  );
}
