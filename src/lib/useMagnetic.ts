import { useEffect, useRef } from "react";

/**
 * A magnetic button: when the pointer comes near, the button leans a few pixels toward it, and
 * springs back when it leaves. Mouse only, and off for visitors who asked for less motion.
 */
export function useMagnetic<T extends HTMLElement>(strength = 0.25, radius = 90) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        const near = Math.hypot(dx, dy) < Math.max(rect.width, rect.height) / 2 + radius;
        el.style.transform = near ? `translate(${(dx * strength).toFixed(1)}px, ${(dy * strength).toFixed(1)}px)` : "";
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      el.style.transform = "";
    };
  }, [strength, radius]);

  return ref;
}
