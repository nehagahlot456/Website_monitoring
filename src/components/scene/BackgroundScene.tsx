import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useTheme } from "../../lib/theme";
import type { Engine } from "./engine";

// The most a card tilts toward the pointer. Wide cards tilt less, or their far edge swings too much.
const MAX_TILT_DEG = 3;

/**
 * Report cards lean gently toward the mouse, like objects in 3D space. Mouse only (not touch), and
 * never for visitors who asked their system for less motion.
 */
function useCardTilt() {
  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
    let active: HTMLElement | null = null;
    const release = (card: HTMLElement) => {
      card.classList.remove("tilting");
      card.classList.add("untilting");
      card.style.transform = "";
    };
    const onMove = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>(".content .card") ?? null;
      if (active && active !== card) release(active);
      active = card;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      const max = MAX_TILT_DEG * Math.min(1, 500 / rect.width);
      card.classList.remove("untilting");
      card.classList.add("tilting");
      card.style.transform = `perspective(1200px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateZ(0)`;
    };
    const onLeave = () => {
      if (active) release(active);
      active = null;
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
    };
  }, []);
}

/**
 * The calm 3D "blueprint" background behind the dashboard pages (login and sign-up have their own
 * full-screen scan film instead). Three.js loads only after the page itself has appeared, so it
 * never slows the first view; if the browser can't do WebGL, the plain background stays.
 */
export default function BackgroundScene({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const enabled = pathname !== "/login" && pathname !== "/signup";
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let engine: Engine | null = null;
    let cancelled = false;
    const begin = async () => {
      const { createEngine } = await import("./engine");
      if (cancelled || !canvasRef.current) return;
      try {
        engine = createEngine(canvasRef.current, {
          small: window.matchMedia("(max-width: 700px)").matches,
          reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          theme,
        });
      } catch {
        return; // no WebGL: keep the plain background
      }
      setVisible(true);
    };
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    idle(() => void begin());

    const onPointer = (e: PointerEvent) =>
      engine?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    window.addEventListener("pointermove", onPointer);
    return () => {
      cancelled = true;
      window.removeEventListener("pointermove", onPointer);
      engine?.dispose();
      setVisible(false);
    };
  }, [enabled, theme]);

  useCardTilt();

  return (
    <>
      {enabled && (
        <div className="scene-bg" aria-hidden="true">
          <canvas ref={canvasRef} className={visible ? "visible" : ""} />
        </div>
      )}
      {children}
    </>
  );
}
