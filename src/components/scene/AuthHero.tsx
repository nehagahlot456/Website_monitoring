import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../lib/theme";
import type { GaugeScene } from "./gaugeScene";

/**
 * The login and sign-up background: the glass score gauge (see gaugeScene.ts), with what its colours
 * mean written beside it. Three.js loads lazily; without WebGL the soft backdrop simply stays.
 */
export default function AuthHero() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    let scene: GaugeScene | null = null;
    let cancelled = false;
    const small = window.matchMedia("(max-width: 900px)").matches;
    import("./gaugeScene")
      .then(({ createGaugeScene }) => {
        if (cancelled || !canvasRef.current) return;
        try {
          scene = createGaugeScene(canvasRef.current, {
            theme,
            small,
            reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
            // On wide screens the gauge sits to the right of the login panel.
            focus: small ? 0 : 0.2,
          });
          setVisible(true);
        } catch {
          // No WebGL: the backdrop stays.
        }
      })
      .catch(() => {});

    const onPointer = (e: PointerEvent) =>
      scene?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    window.addEventListener("pointermove", onPointer, { passive: true });
    const io = new IntersectionObserver(([entry]) => scene?.setPaused(!entry.isIntersecting));
    if (rootRef.current) io.observe(rootRef.current);
    return () => {
      cancelled = true;
      window.removeEventListener("pointermove", onPointer);
      io.disconnect();
      scene?.dispose();
    };
  }, [theme]);

  return (
    <div ref={rootRef} className="auth-hero">
      <canvas ref={canvasRef} className={visible ? "visible" : ""} aria-hidden="true" />
      <div className="auth-hero-caption">
        <p>
          Every page scored <b>0–100</b>, the way Google scores it.
        </p>
        <ul>
          <li className="poor">
            <i /> 0–49 Poor
          </li>
          <li className="warning">
            <i /> 50–89 Needs work
          </li>
          <li className="good">
            <i /> 90–100 Good
          </li>
        </ul>
      </div>
    </div>
  );
}
