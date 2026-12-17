import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { useTheme } from "../../lib/theme";
import type { CoreScene } from "../scene/coreScene";

export interface HeroCoreControl {
  setProgress: (progress: number) => void;
}

/**
 * The landing hero's 3D performance core (see coreScene.ts). Three.js loads after the page has
 * appeared, pauses when scrolled out of view, follows the theme, and if WebGL isn't available the
 * hero's backdrop simply stays.
 */
export default function HeroCore({ control }: { control: MutableRefObject<HeroCoreControl | null> }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    let scene: CoreScene | null = null;
    let cancelled = false;
    const small = window.matchMedia("(max-width: 900px)").matches;
    import("../scene/coreScene")
      .then(({ createCoreScene }) => {
        if (cancelled || !canvasRef.current) return;
        try {
          scene = createCoreScene(canvasRef.current, {
            theme,
            small,
            reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
            // Beside the headline on wide screens; centred behind it on phones.
            focus: small ? 0 : 0.2,
          });
          control.current = { setProgress: (p) => scene?.setProgress(p) };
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
      control.current = null;
      window.removeEventListener("pointermove", onPointer);
      io.disconnect();
      scene?.dispose();
    };
  }, [theme, control]);

  return (
    <div ref={rootRef} className="hero-core" aria-hidden="true">
      <canvas ref={canvasRef} className={visible ? "visible" : ""} />
    </div>
  );
}
