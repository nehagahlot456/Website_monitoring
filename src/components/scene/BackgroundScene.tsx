import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

// The most a card tilts toward the pointer. Wide cards tilt less, or their far edge swings too much.
const MAX_TILT_DEG = 2.5;

// Glass surfaces that light up under the pointer (a spotlight inside, a glow along the border).
const SPOT_SELECTOR = ".content .card, .latest-card, .bento-tile";

/**
 * Glass under the pointer: every glass surface gets the pointer's position (--mx, --my) for its
 * spotlight and border glow, and report cards lean gently toward it, like objects in 3D space.
 * The page background's own light follows the pointer too (--cx, --cy). Mouse only (not touch);
 * the tilt is left out for visitors who asked for less motion.
 */
function usePointerLight() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    const tilt = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    const root = document.documentElement;
    let active: HTMLElement | null = null;
    let frame = 0;
    let last: PointerEvent | null = null;

    const release = (el: HTMLElement) => {
      el.classList.remove("tilting");
      if (el.matches(".content .card")) el.classList.add("untilting");
      el.style.transform = "";
    };

    const update = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      root.style.setProperty("--cx", `${e.clientX}px`);
      root.style.setProperty("--cy", `${e.clientY}px`);
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(SPOT_SELECTOR) ?? null;
      if (active && active !== el) release(active);
      active = el;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      el.style.setProperty("--my", `${e.clientY - rect.top}px`);
      if (tilt && el.matches(".content .card")) {
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        const max = MAX_TILT_DEG * Math.min(1, 500 / rect.width);
        el.classList.remove("untilting");
        el.classList.add("tilting");
        el.style.transform = `perspective(1200px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateZ(0)`;
      }
    };

    // At most one update per frame, however fast the pointer moves.
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onLeave = () => {
      if (active) release(active);
      active = null;
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);
}

/**
 * The living background behind the dashboard pages: slow-drifting aurora light in the theme's
 * colours (what the glass cards blur), a fine dot grid, film grain, and a soft light that follows
 * the pointer. Pure CSS, so it costs almost nothing. Login and sign-up show the 3D film instead.
 */
export default function BackgroundScene({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const enabled = pathname !== "/login" && pathname !== "/signup";
  usePointerLight();

  return (
    <>
      {enabled && (
        <div className="aurora" aria-hidden="true">
          <i className="aurora-blob b1" />
          <i className="aurora-blob b2" />
          <i className="aurora-blob b3" />
          <i className="aurora-blob b4" />
          <div className="aurora-grid" />
          <div className="aurora-spot" />
          <div className="aurora-grain" />
        </div>
      )}
      {children}
    </>
  );
}
