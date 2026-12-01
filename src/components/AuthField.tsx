import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff, type LucideIcon } from "lucide-react";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  /** Shown under the field — a hint, a strength meter, a match check */
  children?: ReactNode;
}

/**
 * A login/sign-up input: icon, label and value in one box. Password fields get a show/hide
 * toggle, so people can check what they typed instead of retyping it.
 */
export default function AuthField({ label, icon: Icon, value, onChange, type = "text", children, ...input }: Props) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";

  return (
    <div className="auth-field-wrap">
      <label className="auth-field">
        <Icon size={18} className="auth-field-icon" aria-hidden="true" />
        <span className="auth-field-body">
          <span className="auth-field-label">{label}</span>
          <input
            {...input}
            type={isPassword && revealed ? "text" : type}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </span>
        {isPassword && (
          <button
            type="button"
            className="auth-field-toggle"
            onClick={() => setRevealed((r) => !r)}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
          >
            {revealed ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </label>
      {children}
    </div>
  );
}
