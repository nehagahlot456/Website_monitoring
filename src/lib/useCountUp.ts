import { useEffect, useState } from "react";

const DURATION_MS = 1100;

/**
 * Counts from 0 up to `target`, easing out, then holds the exact value. The number shown at the
 * end is always the real one; only its arrival is animated. Visitors who asked for reduced motion
 * see the real value straight away.
 */
export function useCountUp(target: number, decimals = 0): number {
  const [reduced] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const start = performance.now();
    const factor = 10 ** decimals;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - k, 3);
      setValue(k < 1 ? Math.round(target * eased * factor) / factor : target);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, decimals, reduced]);

  return reduced ? target : value;
}
