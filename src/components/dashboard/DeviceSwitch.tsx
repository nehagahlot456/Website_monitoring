import { Monitor, Smartphone } from "lucide-react";
import type { Strategy } from "../../types/performance";

interface Props {
  value: Strategy;
  onChange: (strategy: Strategy) => void;
}

export default function DeviceSwitch({ value, onChange }: Props) {
  return (
    <div className="device-switch" role="radiogroup" aria-label="Device">
      {(["mobile", "desktop"] as const).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          className={value === s ? "active" : ""}
          onClick={() => value !== s && onChange(s)}
        >
          {s === "mobile" ? <Smartphone size={13} /> : <Monitor size={13} />}
          {s === "mobile" ? "Mobile" : "Desktop"}
        </button>
      ))}
    </div>
  );
}
