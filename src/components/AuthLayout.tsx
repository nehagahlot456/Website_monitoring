import type { ReactNode } from "react";
import { Gauge, ShieldCheck } from "lucide-react";
import ScanStage from "./scene/ScanStage";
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
 * The login and sign-up pages: a full-screen 3D film of a website being analyzed, with the form on
 * a glass panel to its left.
 */
export default function AuthLayout({ eyebrow, title, subtitle, children, switcher }: Props) {
  return (
    <div className="auth-page">
      <ScanStage variant="full" focus={0.17} className="auth-stage" />
      <ThemeToggle className="auth-theme-toggle" />

      <div className="auth-shell">
        <p className="auth-story">
          <i /> Live: how PerfScope analyzes a website
        </p>
        <main className="auth-card">
          <div className="auth-card-top">
            <div className="brand">
              <div className="brand-mark">
                <Gauge size={18} />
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
