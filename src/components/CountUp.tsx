import { useCountUp } from "../lib/useCountUp";

/**
 * A formatted value like "1.2 s", "79 ms" or "4,120 ms" whose number counts up. Text without a
 * number ("—") is shown as it is.
 */
export default function CountUpText({ text }: { text: string }) {
  const match = /(\d[\d,]*\.?\d*)/.exec(text);
  const raw = match?.[1] ?? "";
  const target = Number(raw.replace(/,/g, ""));
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  const value = useCountUp(Number.isFinite(target) ? target : 0, decimals);
  if (!match || !Number.isFinite(target)) return <>{text}</>;

  const shown = raw.includes(",")
    ? value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : value.toFixed(decimals);
  return (
    <>
      {/* Screen readers get the real value straight away; the counting is only visual. */}
      <span aria-hidden="true">{text.replace(raw, shown)}</span>
      <span className="sr-only">{text}</span>
    </>
  );
}
