import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTheme } from "../../lib/theme";
import type { Stage } from "./scanFilm";

// The film's beats (see scanFilm.ts) and what each one really means.
const STEPS = [
  { name: "Load", caption: "Opens the page in real Chrome and records every file it downloads." },
  { name: "Scan", caption: "Checks every layer: menu, text, images, cards, and the code behind them." },
  { name: "Measure", caption: "Measures FCP, LCP, TBT, CLS and Speed Index, the lab metrics Lighthouse uses." },
  { name: "Report", caption: "Scores the page 0–100 like Google and lists what to fix, with proof." },
];
// How long each beat lasts, in ms (matches BEATS in scanFilm.ts; kept here so the step bars
// don't have to wait for Three.js to load).
const BEAT_MS = [4800, 4400, 4200, 5000];

interface Props {
  /** "full" plays the whole story; "loop" leaves out the report (for while a real test runs) */
  variant: "full" | "loop";
  /** Shown in the 3D browser's address bar */
  url?: string;
  /** Moves the subject right by this fraction of the width (room for content on the left) */
  focus?: number;
  /** Above 1 pulls the camera back, giving the labels room in smaller spaces */
  zoom?: number;
  className?: string;
  /** Shows the step tracker and caption */
  steps?: boolean;
}

/**
 * The 3D film of a website being analyzed. Loads Three.js lazily, pauses when scrolled out of view,
 * and if the browser can't do WebGL simply leaves the dark backdrop.
 */
export default function ScanStage({ variant, url = "your-website.com", focus = 0, zoom = 1, className = "", steps = true }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(0);
  const [visible, setVisible] = useState(false);
  // The film is rebuilt in the other look when the theme changes.
  const { theme } = useTheme();

  useEffect(() => {
    let stage: Stage | null = null;
    let cancelled = false;
    const small = window.matchMedia("(max-width: 700px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    import("./scanFilm")
      .then(({ createScanStage }) => {
        if (cancelled || !canvasRef.current || !overlayRef.current) return;
        try {
          stage = createScanStage(canvasRef.current, {
            variant,
            url,
            // Phones have no room beside the content, so the subject stays centred.
            focus: small ? 0 : focus,
            zoom,
            theme,
            small,
            reduced,
            overlay: overlayRef.current,
            onBeat: setBeat,
          });
          setVisible(true);
        } catch {
          // No WebGL: the dark backdrop stays.
        }
      })
      .catch(() => {});

    const onPointer = (e: PointerEvent) =>
      stage?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    window.addEventListener("pointermove", onPointer);
    // Nobody sees it when it's scrolled away, so it shouldn't use the processor.
    const io = new IntersectionObserver(([entry]) => stage?.setPaused(!entry.isIntersecting));
    if (rootRef.current) io.observe(rootRef.current);
    return () => {
      cancelled = true;
      window.removeEventListener("pointermove", onPointer);
      io.disconnect();
      stage?.dispose();
    };
  }, [variant, url, focus, zoom, theme]);

  const shownSteps = variant === "full" ? STEPS : STEPS.slice(0, 3);
  return (
    <div ref={rootRef} className={`scan-stage ${className}`}>
      <canvas ref={canvasRef} className={visible ? "visible" : ""} aria-hidden="true" />
      <div ref={overlayRef} className="scan-overlay" aria-hidden="true" />
      {steps && (
        <div className="scan-steps">
          <ol>
            {shownSteps.map((step, i) => (
              // A new key each time a step starts, so its progress bar fills from the beginning.
              <li
                key={i === beat ? `${i}-active` : i}
                className={i === beat ? "active" : i < beat ? "done" : ""}
                style={{ "--beat-ms": `${BEAT_MS[i]}ms` } as CSSProperties}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                {step.name}
              </li>
            ))}
          </ol>
          <p key={beat}>{shownSteps[beat]?.caption}</p>
        </div>
      )}
    </div>
  );
}
