// THE SCAN: a cinematic 3D film of what PerfScope does to a website.
//
//   0. Load     The address is typed in. Requests fly from servers into a real-looking web page,
//               which builds piece by piece while a network waterfall grows beside it:
//               first text (FCP), the big hero image (LCP), a product card that jumps (CLS).
//   1. Scan     The camera swings round, the page splits into its layers (menu, text, image,
//               cards, and the JavaScript & CSS behind them) and a laser sheet passes through,
//               labelling what gets checked in each layer.
//   2. Measure  The layers close up and the five lab metrics are measured one by one, each fed
//               by the part of the page it comes from.
//   3. Report   ("full" only) A score gauge with Lighthouse's real bands assembles, and the
//               report's sections fly out.
//
// It explains the process; it never shows a result. There are no scores, timings or findings
// in it, so it can play while a real test runs without pretending to know the answer.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { clamp01, disposeGroup, glowTexture, rand, renderLoop, roundedRectPoints, smooth, windowed } from "./threeUtils";

export interface StageOptions {
  /** "full" plays all four beats; "loop" stops after measuring (used while a real test runs) */
  variant: "full" | "loop";
  /** Shown in the 3D browser's address bar */
  url: string;
  /** Moves the subject right by this fraction of the width, to leave room for content on the left */
  focus: number;
  /** Above 1 pulls the camera back, for smaller spaces that need margin around the subject */
  zoom: number;
  small: boolean;
  reduced: boolean;
  /** Dark: a night studio with soft glows. Light: a bright product-photo studio. */
  theme: "light" | "dark";
  /** Where the floating labels go (positioned over the canvas) */
  overlay: HTMLElement;
  onBeat?: (beat: number) => void;
}

export interface Stage {
  setPointer: (x: number, y: number) => void;
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

/** When each beat starts, in seconds. */
export const BEATS = { load: 0, scan: 4.8, measure: 9.2, report: 13.4 };
const FULL_CYCLE = 18.4;
const LOOP_CYCLE = 13.4;

// The network card's file-type colours (lib/colors.ts): HTML/doc, CSS, JS, font, image, other.
const TYPE = { html: "#3b82f6", css: "#8b5cf6", js: "#f59e0b", font: "#14b8a6", image: "#22c55e", other: "#ec4899" };

/** The colours of the 2D parts drawn on canvases (panels, plates, address bar), per theme. */
const UI_DARK = {
  panelTop: "rgba(20,22,40,0.97)",
  panelBottom: "rgba(10,11,22,0.97)",
  panelStroke: "rgba(148,160,255,0.3)",
  title: "#ffffff",
  accent: "#a5b4fc",
  head: "rgba(199,210,254,0.55)",
  rule: "rgba(255,255,255,0.1)",
  stripe: "rgba(255,255,255,0.03)",
  name: "#e6e9ff",
  source: "rgba(165,180,252,0.7)",
  track: "rgba(255,255,255,0.06)",
  legend: "rgba(199,210,254,0.7)",
  plateBg: "rgba(12,14,28,0.92)",
  plateText: "#ffffff",
  chromeBg: "#15172a",
  urlPill: "#21243f",
  urlText: "#e6e9ff",
  caret: "#67e8f9",
  cardTop: "rgba(32,34,70,0.97)",
  cardBottom: "rgba(12,13,30,0.97)",
  cardStroke: "rgba(165,180,252,0.35)",
  cardSub: "#c7d2fe",
  chip: "rgba(255,255,255,0.08)",
  chipText: "#e0e7ff",
  lineFill: "rgba(255,255,255,0.2)",
};
const UI_LIGHT: typeof UI_DARK = {
  panelTop: "#ffffff",
  panelBottom: "#f7f8fc",
  panelStroke: "#dde0eb",
  title: "#0b1020",
  accent: "#4f46e5",
  head: "#8a91a8",
  rule: "#e6e8f0",
  stripe: "rgba(15,23,42,0.025)",
  name: "#1b2033",
  source: "#8a91a8",
  track: "#eceef5",
  legend: "#4a5270",
  plateBg: "#ffffff",
  plateText: "#1b2033",
  chromeBg: "#e7e9f0",
  urlPill: "#ffffff",
  urlText: "#1b2033",
  caret: "#4f46e5",
  cardTop: "#ffffff",
  cardBottom: "#f6f7fb",
  cardStroke: "#dde0eb",
  cardSub: "#4a5270",
  chip: "#eef0ff",
  chipText: "#4338ca",
  lineFill: "#e3e6ef",
};
// Set when a stage is created; the canvas painters read it.
let UI = UI_DARK;

/** The 3D scene's look, per theme. */
interface SceneLook {
  bg: string;
  fog: [number, number];
  ambient: [string, number];
  key: number;
  /** Coloured rim lights (dark stage only) */
  rims: boolean;
  grid: [string, string, number];
  pool: [string, string];
  /** How dark the contact shadows are */
  shadow: number;
  dust: [string, number];
  /** Colour, metalness, roughness */
  frame: [string, number, number];
  tower: [string, number, number];
  edge: [string, number];
  page: number;
  pageBg: [number, number, number];
  scan: string;
  env: number;
  bloom: number;
  grain: number;
  vignette: number;
  gauge: string;
  orb: [string, string];
}

const SCENE_DARK: SceneLook = {
  bg: "#05060d",
  fog: [16, 44],
  ambient: ["#9aa0c8", 0.35],
  key: 1.5,
  rims: true,
  grid: ["#262b4a", "#151a30", 0.45],
  pool: ["rgba(99,102,241,0.32)", "rgba(79,70,229,0.1)"],
  shadow: 0.6,
  dust: ["#c7d2fe", 0.45],
  frame: ["#11131f", 0.85, 0.26],
  tower: ["#121526", 0.85, 0.28],
  edge: ["#8b93ff", 0.45],
  page: 0.9,
  pageBg: [0.78, 0.8, 0.86],
  scan: "#67e8f9",
  env: 0.45,
  bloom: 0.55,
  grain: 0.014,
  vignette: 0.45,
  gauge: "#0a0c1c",
  orb: ["#1e1b4b", "#6366f1"],
};
const SCENE_LIGHT: SceneLook = {
  bg: "#eceef4",
  fog: [18, 48],
  ambient: ["#ffffff", 0.75],
  key: 2.2,
  rims: false,
  grid: ["#d3d7e3", "#e0e3ec", 0.7],
  pool: ["rgba(255,255,255,0.9)", "rgba(255,255,255,0.4)"],
  shadow: 0.22,
  dust: ["#94a3b8", 0.35],
  frame: ["#e9ebf1", 0.55, 0.3],
  tower: ["#f1f2f6", 0.5, 0.34],
  edge: ["#c9cde0", 0.9],
  page: 1,
  pageBg: [0.97, 0.975, 0.99],
  scan: "#0891b2",
  env: 0.95,
  bloom: 0,
  grain: 0.008,
  vignette: 0.18,
  gauge: "#ffffff",
  orb: ["#ffffff", "#6366f1"],
};

/** Soft film grain and a gentle vignette: the finish of a camera, rather than a flat render. */
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.03 },
    uVignette: { value: 0.4 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453);
    }
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
      color.rgb *= 1.0 - uVignette * smoothstep(0.3, 0.9, length(d));
      color.rgb += (hash(floor(vUv * vec2(1600.0, 900.0))) - 0.5) * uGrain;
      gl_FragColor = color;
    }
  `,
};

/** A soft round shadow, to ground objects on the floor. */
function shadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.45, "rgba(0,0,0,0.45)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/* -------------------------------------------------------------------------------------------- */
/* The sample website, drawn on canvases                                                        */
/* -------------------------------------------------------------------------------------------- */

const PX = 240; // canvas pixels per world unit

interface Painted {
  texture: THREE.CanvasTexture;
  paint: () => void;
}

/** A canvas texture `w` × `h` world units, painted by `draw` (repainted once web fonts load). */
function painted(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, W: number, H: number) => void): Painted {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * PX);
  canvas.height = Math.round(h * PX);
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    draw(ctx, canvas.width, canvas.height);
    texture.needsUpdate = true;
  };
  paint();
  return { texture, paint };
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

const font = (weight: number, size: number, family = "Inter, system-ui, sans-serif") => `${weight} ${size}px ${family}`;

function drawNav(ctx: CanvasRenderingContext2D, W: number, H: number) {
  pill(ctx, 0, 0, W, H, H * 0.3);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, H, H);
  g.addColorStop(0, "#6366f1");
  g.addColorStop(1, "#ec4899");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(H * 0.75, H / 2, H * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#0f172a";
  ctx.font = font(800, H * 0.38);
  ctx.textBaseline = "middle";
  ctx.fillText("Your Website", H * 1.15, H / 2 + 1);
  ctx.font = font(500, H * 0.3);
  ctx.fillStyle = "#475569";
  ["Home", "Services", "Blog", "Contact"].forEach((t, i) => ctx.fillText(t, W * 0.42 + i * H * 2.4, H / 2 + 1));
  pill(ctx, W - H * 2.9, H * 0.2, H * 2.5, H * 0.6, H * 0.3);
  ctx.fillStyle = "#4f46e5";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, H * 0.28);
  ctx.textAlign = "center";
  ctx.fillText("Sign up", W - H * 1.65, H / 2 + 1);
  ctx.textAlign = "left";
}

function drawHeadline(ctx: CanvasRenderingContext2D, _W: number, H: number) {
  const u = H / 10;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#6366f1";
  ctx.font = font(800, u * 0.62);
  ctx.fillText("WELCOME", 0, u * 1.0);
  ctx.fillStyle = "#0f172a";
  ctx.font = font(800, u * 1.75);
  ctx.fillText("Your website,", 0, u * 3.0);
  ctx.fillText("loading fast.", 0, u * 4.85);
  ctx.fillStyle = "#64748b";
  ctx.font = font(500, u * 0.68);
  ctx.fillText("Every visitor sees your page quickly,", 0, u * 6.2);
  ctx.fillText("and nothing moves while it loads.", 0, u * 7.1);
  pill(ctx, 0, u * 7.9, u * 4.2, u * 1.35, u * 0.68);
  ctx.fillStyle = "#4f46e5";
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, u * 0.62);
  ctx.fillText("Get started  →", u * 0.6, u * 8.82);
  pill(ctx, u * 4.6, u * 7.9, u * 4.0, u * 1.35, u * 0.68);
  ctx.lineWidth = u * 0.08;
  ctx.strokeStyle = "#cbd5e1";
  ctx.stroke();
  ctx.fillStyle = "#334155";
  ctx.fillText("Learn more", u * 5.3, u * 8.82);
}

function drawHero(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  pill(ctx, 0, 0, W, H, H * 0.08);
  ctx.clip();
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#4f46e5");
  sky.addColorStop(0.45, "#c026d3");
  sky.addColorStop(0.8, "#fb923c");
  sky.addColorStop(1, "#fde68a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Sun
  const sun = ctx.createRadialGradient(W * 0.64, H * 0.62, 0, W * 0.64, H * 0.62, H * 0.32);
  sun.addColorStop(0, "rgba(255,247,214,1)");
  sun.addColorStop(0.55, "rgba(254,215,170,0.95)");
  sun.addColorStop(1, "rgba(254,215,170,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);
  // Mountain ridges, back to front
  const ridge = (base: number, amp: number, color: string, seed: number) => {
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += W / 40) {
      const y = base - amp * (0.55 + 0.45 * Math.sin(x / W * 7 + seed) * Math.cos(x / W * 3.1 + seed * 2));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  ridge(H * 0.78, H * 0.28, "rgba(126,34,206,0.75)", 1);
  ridge(H * 0.88, H * 0.22, "rgba(76,29,149,0.9)", 2.4);
  ridge(H * 1.0, H * 0.2, "#1e1b4b", 4.1);
  ctx.restore();
}

const CARD_THUMBS = [
  ["#a5b4fc", "#6366f1"],
  ["#fbcfe8", "#db2777"],
  ["#99f6e4", "#0d9488"],
];
// Three content cards about what a fast website gives its visitors.
const CARD_TEXT = [
  ["Fast pages", "Content shows up quickly"],
  ["Steady layout", "Nothing jumps around"],
  ["Quick response", "Reacts the moment you tap"],
];

/** A simple white icon in the middle of a card's picture: a bolt, a grid, a tap. */
function drawCardIcon(ctx: CanvasRenderingContext2D, i: number, cx: number, cy: number, size: number) {
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = size * 0.12;
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (i === 0) {
    // Lightning bolt: speed
    const s = size;
    ctx.moveTo(cx + s * 0.15, cy - s * 0.55);
    ctx.lineTo(cx - s * 0.35, cy + s * 0.08);
    ctx.lineTo(cx - s * 0.02, cy + s * 0.08);
    ctx.lineTo(cx - s * 0.15, cy + s * 0.55);
    ctx.lineTo(cx + s * 0.35, cy - s * 0.08);
    ctx.lineTo(cx + s * 0.02, cy - s * 0.08);
    ctx.closePath();
    ctx.fill();
  } else if (i === 1) {
    // A neat 2×2 grid: a stable layout
    const g = size * 0.42;
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.roundRect(cx + (dx < 0 ? -g - size * 0.04 : size * 0.04), cy + (dy < 0 ? -g - size * 0.04 : size * 0.04), g, g, g * 0.2);
    }
    ctx.fill();
  } else {
    // A tap with ripples: responding to input
    ctx.arc(cx, cy, size * 0.16, 0, Math.PI * 2);
    ctx.fill();
    for (const k of [0.36, 0.56]) {
      ctx.beginPath();
      ctx.arc(cx, cy, size * k, 0, Math.PI * 2);
      ctx.globalAlpha = k < 0.5 ? 0.75 : 0.4;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function drawCard(i: number) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    const r = H * 0.07;
    pill(ctx, 2, 2, W - 4, H - 4, r);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();
    ctx.save();
    pill(ctx, H * 0.06, H * 0.06, W - H * 0.12, H * 0.56, r * 0.8);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, W, H * 0.6);
    g.addColorStop(0, CARD_THUMBS[i][0]);
    g.addColorStop(1, CARD_THUMBS[i][1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.34, H * 0.2, 0, Math.PI * 2);
    ctx.fill();
    drawCardIcon(ctx, i, W * 0.5, H * 0.34, H * 0.22);
    ctx.restore();
    ctx.fillStyle = "#0f172a";
    ctx.font = font(700, H * 0.1);
    ctx.textBaseline = "middle";
    ctx.fillText(CARD_TEXT[i][0], H * 0.1, H * 0.76);
    ctx.fillStyle = "#64748b";
    ctx.font = font(500, H * 0.085);
    ctx.fillText(CARD_TEXT[i][1], H * 0.1, H * 0.89);
  };
}

const CODE_LINES: [string, string][] = [
  ["#94a3b8", "<!-- what the browser downloads behind the page -->"],
  ["#c4b5fd", '<link rel="stylesheet" href="/styles.css">'],
  ["#c4b5fd", '<link rel="preload" href="/fonts/inter.woff2" as="font">'],
  ["#fcd34d", '<script src="/app.js"></script>'],
  ["#fcd34d", '<script src="https://analytics.example.com/tag.js" async></script>'],
  ["#7dd3fc", 'import { initMenu } from "./menu.js";'],
  ["#7dd3fc", "document.querySelector('.hero img').decode();"],
  ["#86efac", ".hero { display: grid; grid-template-columns: 1fr 1fr; }"],
  ["#86efac", ".card { aspect-ratio: 4 / 3; border-radius: 16px; }"],
];

function drawCode(ctx: CanvasRenderingContext2D, W: number, H: number) {
  pill(ctx, 0, 0, W, H, H * 0.04);
  ctx.fillStyle = "rgba(10,12,40,0.92)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(129,140,248,0.6)";
  ctx.stroke();
  ctx.fillStyle = "#e0e7ff";
  ctx.font = font(800, H * 0.055);
  ctx.textBaseline = "middle";
  ctx.fillText("JavaScript & CSS", H * 0.06, H * 0.09);
  ctx.font = font(500, H * 0.042, "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace");
  CODE_LINES.forEach(([color, text], i) => {
    ctx.fillStyle = color;
    ctx.fillText(text, H * 0.06, H * 0.2 + i * H * 0.085);
  });
}

/* The network waterfall panel: the same idea as the report's "All files" list. Sizes are in world
   units, and the 3D bars are placed with the same numbers, so they line up with the drawn rows. */
const WF = {
  W: 3.0,
  H: 3.55,
  TITLE: 0.42,
  HEAD: 0.2,
  ROW: 0.26,
  NAME: 1.12,
  PAD: 0.12,
};
const WF_TRACK_LEFT = -WF.W / 2 + WF.NAME + 0.06;
const WF_TRACK_RIGHT = WF.W / 2 - WF.PAD;
const wfRowY = (i: number) => WF.H / 2 - WF.TITLE - WF.HEAD - WF.ROW * (i + 0.5);

const SERVERS = ["Your server", "CDN", "Third party"];

interface WaterfallFile {
  name: string;
  type: keyof typeof TYPE;
  /** Index into SERVERS */
  server: number;
}

function drawWaterfall(files: WaterfallFile[]) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    const k = W / WF.W; // pixels per world unit
    const y = (worldY: number) => (WF.H / 2 - worldY) * k;
    const x = (worldX: number) => (worldX + WF.W / 2) * k;
    pill(ctx, 2, 2, W - 4, H - 4, 0.1 * k);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, UI.panelTop);
    g.addColorStop(1, UI.panelBottom);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = UI.panelStroke;
    ctx.stroke();

    // Title
    ctx.textBaseline = "middle";
    ctx.fillStyle = UI.title;
    ctx.font = font(800, 0.15 * k);
    ctx.fillText("Network requests", x(-WF.W / 2 + WF.PAD), y(WF.H / 2 - WF.TITLE / 2));
    ctx.textAlign = "right";
    ctx.fillStyle = UI.accent;
    ctx.font = font(600, 0.1 * k);
    ctx.fillText(`${files.length} files`, x(WF.W / 2 - WF.PAD), y(WF.H / 2 - WF.TITLE / 2));
    ctx.textAlign = "left";

    // Column headings
    const headY = y(WF.H / 2 - WF.TITLE - WF.HEAD / 2);
    ctx.fillStyle = UI.head;
    ctx.font = font(700, 0.072 * k);
    ctx.fillText("FILE", x(-WF.W / 2 + WF.PAD), headY);
    ctx.fillText("WHEN IT DOWNLOADED  →", x(WF_TRACK_LEFT), headY);
    ctx.fillStyle = UI.rule;
    ctx.fillRect(x(-WF.W / 2 + WF.PAD), y(WF.H / 2 - WF.TITLE - WF.HEAD) - 1, (WF.W - 2 * WF.PAD) * k, 2);

    // One row per file: a type dot, the name, where it came from, and an empty track.
    files.forEach((f, i) => {
      const cy = y(wfRowY(i));
      if (i % 2 === 0) {
        ctx.fillStyle = UI.stripe;
        ctx.fillRect(x(-WF.W / 2 + 0.06), cy - (WF.ROW / 2) * k, (WF.W - 0.12) * k, WF.ROW * k);
      }
      ctx.fillStyle = TYPE[f.type];
      ctx.beginPath();
      ctx.arc(x(-WF.W / 2 + WF.PAD + 0.035), cy, 0.032 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = UI.name;
      ctx.font = font(600, 0.1 * k);
      ctx.fillText(f.name, x(-WF.W / 2 + WF.PAD + 0.1), cy - 0.04 * k);
      ctx.fillStyle = UI.source;
      ctx.font = font(500, 0.07 * k);
      ctx.fillText(SERVERS[f.server], x(-WF.W / 2 + WF.PAD + 0.1), cy + 0.06 * k);
      ctx.fillStyle = UI.track;
      pill(ctx, x(WF_TRACK_LEFT), cy - 0.02 * k, (WF_TRACK_RIGHT - WF_TRACK_LEFT) * k, 0.04 * k, 0.02 * k);
      ctx.fill();
    });

    // What the colours mean, along the bottom
    const legendY = y(-WF.H / 2 + 0.13);
    let lx = x(-WF.W / 2 + WF.PAD);
    ctx.font = font(600, 0.066 * k);
    const legend: [string, keyof typeof TYPE][] = [
      ["HTML", "html"],
      ["CSS", "css"],
      ["JS", "js"],
      ["Font", "font"],
      ["Image", "image"],
      ["3rd party", "other"],
    ];
    for (const [text, type] of legend) {
      ctx.fillStyle = TYPE[type];
      ctx.beginPath();
      ctx.arc(lx + 0.025 * k, legendY, 0.022 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = UI.legend;
      ctx.fillText(text, lx + 0.06 * k, legendY);
      lx += ctx.measureText(text).width + 0.14 * k;
    }
  };
}

/** A small rounded name plate: "Your server", "FCP", … */
function drawPlate(text: string, color: string, filled = false) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    pill(ctx, 2, 2, W - 4, H - 4, (H - 4) / 2);
    ctx.fillStyle = filled ? color : UI.plateBg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = filled ? "#0b0d26" : UI.plateText;
    ctx.font = font(700, H * 0.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, H / 2 + 1);
    ctx.textAlign = "left";
  };
}

function drawChrome(url: string, typed: () => number) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    const count = typed();
    ctx.fillStyle = UI.chromeBg;
    ctx.fillRect(0, 0, W, H);
    ["#fb7185", "#fbbf24", "#34d399"].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(H * 0.5 + i * H * 0.42, H / 2, H * 0.12, 0, Math.PI * 2);
      ctx.fill();
    });
    const x = H * 2.0;
    const w = W - H * 3.2;
    pill(ctx, x, H * 0.2, w, H * 0.6, H * 0.3);
    ctx.fillStyle = UI.urlPill;
    ctx.fill();
    // Padlock
    ctx.strokeStyle = "#86efac";
    ctx.lineWidth = H * 0.05;
    ctx.beginPath();
    ctx.arc(x + H * 0.42, H * 0.45, H * 0.08, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#86efac";
    ctx.fillRect(x + H * 0.32, H * 0.45, H * 0.2, H * 0.16);
    ctx.fillStyle = UI.urlText;
    ctx.font = font(600, H * 0.3);
    ctx.textBaseline = "middle";
    const text = url.slice(0, count);
    ctx.fillText(text, x + H * 0.7, H / 2 + 1);
    // Blinking caret while typing
    if (count < url.length) {
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = UI.caret;
      ctx.fillRect(x + H * 0.72 + tw, H * 0.32, H * 0.04, H * 0.36);
    }
  };
}

function drawReportCard(title: string, sub: string, kind: number) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number) => {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, UI.cardTop);
    g.addColorStop(1, UI.cardBottom);
    pill(ctx, 2, 2, W - 4, H - 4, H * 0.12);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = UI.cardStroke;
    ctx.stroke();
    ctx.fillStyle = UI.title;
    ctx.font = font(800, H * 0.15);
    ctx.textBaseline = "middle";
    ctx.fillText(title, H * 0.14, H * 0.24);
    ctx.fillStyle = UI.cardSub;
    ctx.font = font(500, H * 0.095);
    ctx.fillText(sub, H * 0.14, H * 0.42);
    // A little picture of the section (shapes only, no data)
    const y = H * 0.58;
    if (kind === 0) {
      ["LCP", "CLS", "INP"].forEach((t, i) => {
        pill(ctx, H * 0.14 + i * W * 0.29, y, W * 0.25, H * 0.24, H * 0.12);
        ctx.fillStyle = UI.chip;
        ctx.fill();
        ctx.fillStyle = UI.chipText;
        ctx.font = font(700, H * 0.1);
        ctx.fillText(t, H * 0.24 + i * W * 0.29, y + H * 0.12);
      });
    } else if (kind === 1) {
      [0.8, 0.62, 0.7].forEach((w, i) => {
        ctx.fillStyle = ["#fca5a5", "#fcd34d", "#fcd34d"][i];
        ctx.beginPath();
        ctx.arc(H * 0.2, y + H * 0.04 + i * H * 0.11, H * 0.03, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = UI.lineFill;
        ctx.fillRect(H * 0.3, y + H * 0.025 + i * H * 0.11, (W - H * 0.5) * w, H * 0.035);
      });
    } else {
      [0.3, 0.55, 0.42, 0.7].forEach((w, i) => {
        ctx.fillStyle = Object.values(TYPE)[i];
        ctx.fillRect(H * 0.14 + i * W * 0.08, y + i * H * 0.075, (W - H * 0.6) * w * 0.7, H * 0.045);
      });
    }
  };
}

/* -------------------------------------------------------------------------------------------- */
/* Floating HTML labels (crisp text, positioned over the 3D scene every frame)                 */
/* -------------------------------------------------------------------------------------------- */

interface Label {
  el: HTMLDivElement;
  anchor: () => THREE.Vector3;
  shown: (t: number) => boolean;
  done?: (t: number) => boolean;
  state: string;
}

function makeLabel(kind: string, title: string, sub?: string, status?: [string, string]): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `stage-label ${kind}`;
  const dot = document.createElement("i");
  const box = document.createElement("div");
  const b = document.createElement("b");
  b.textContent = title;
  box.append(b);
  if (sub) {
    const s = document.createElement("span");
    s.textContent = sub;
    box.append(s);
  }
  if (status) {
    const pending = document.createElement("em");
    pending.className = "pending";
    pending.textContent = status[0];
    const done = document.createElement("em");
    done.className = "complete";
    done.textContent = status[1];
    box.append(pending, done);
  }
  el.append(dot, box);
  return el;
}

/* -------------------------------------------------------------------------------------------- */
/* The stage                                                                                    */
/* -------------------------------------------------------------------------------------------- */

interface PageElement {
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  outline: THREE.LineLoop;
  w: number;
  h: number;
  x: number;
  y: number;
  /** When it appears while loading */
  at: number;
  /** How far forward it moves when the page splits into layers */
  explode: number;
  /** The layout shift: appears at this y, then jumps to its place */
  shiftFrom?: number;
  shiftAt?: number;
  /** Only visible while the page is split apart (the code behind the page) */
  hidden?: boolean;
}

interface CameraKey {
  target: THREE.Vector3;
  dir: THREE.Vector3;
  /** World width and height that must fit on screen */
  span: number;
  spanH: number;
}

export function createScanStage(canvas: HTMLCanvasElement, options: StageOptions): Stage {
  const { small, reduced, overlay } = options;
  const full = options.variant === "full";
  const CYCLE = full ? FULL_CYCLE : LOOP_CYCLE;
  const dark = options.theme === "dark";
  const look = dark ? SCENE_DARK : SCENE_LIGHT;
  UI = dark ? UI_DARK : UI_LIGHT;
  // Glows only make sense on a dark stage; on the light one, colours stay true and solid.
  const additive = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
  const PAGE_TINT = new THREE.Color(look.page, look.page, look.page);
  const PAGE_BG_TINT = new THREE.Color(...look.pageBg);
  const CYAN = new THREE.Color(look.scan);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.25 : 1.6));
  renderer.setClearColor(look.bg, 1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look.bg);
  scene.fog = new THREE.Fog(look.bg, look.fog[0], look.fog[1]);
  // A studio's light, reflected in the metal of the browser frame, servers and orbs.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  scene.environmentIntensity = look.env;
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120);
  camera.position.set(0, 1, 20);

  // The finish: a soft bloom on bright things (dark stage only; the page itself stays crisp),
  // then film grain and a gentle vignette.
  const composer = small ? null : new EffectComposer(renderer);
  const finish = new ShaderPass(FinishShader);
  finish.uniforms.uGrain.value = look.grain;
  finish.uniforms.uVignette.value = look.vignette;
  if (composer) {
    composer.addPass(new RenderPass(scene, camera));
    if (look.bloom > 0) composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), look.bloom, 0.45, 0.95));
    composer.addPass(finish);
    composer.addPass(new OutputPass());
  }

  // Bright, glowing colours on the dark stage; true colours on the light one.
  const glow = (color: string | THREE.Color, boost: number) => new THREE.Color(color).multiplyScalar(dark ? boost * 0.8 : 1);
  const paints: Painted[] = [];
  const keep = (p: Painted) => (paints.push(p), p);

  /* Lights, floor, dust */
  scene.add(new THREE.AmbientLight(look.ambient[0], look.ambient[1]));
  const key = new THREE.DirectionalLight("#ffffff", look.key);
  key.position.set(-4, 9, 8);
  scene.add(key);
  if (look.rims) {
    // Two soft coloured rims, like gels on studio lights, kept low so nothing looks neon.
    const cyanLight = new THREE.PointLight("#22d3ee", 14, 22);
    cyanLight.position.set(-7, 2, 3);
    const violetLight = new THREE.PointLight("#8b5cf6", 10, 22);
    violetLight.position.set(7, 3, 2);
    scene.add(cyanLight, violetLight);
  }

  const FLOOR_Y = -2.45;
  const grid = new THREE.GridHelper(90, 90, look.grid[0], look.grid[1]);
  grid.position.y = FLOOR_Y;
  const gridMaterial = grid.material as THREE.Material;
  gridMaterial.transparent = true;
  gridMaterial.opacity = look.grid[2];
  scene.add(grid);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 10),
    new THREE.MeshBasicMaterial({ map: glowTexture(look.pool[0], look.pool[1]), transparent: true, depthWrite: false, blending: additive }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = FLOOR_Y + 0.01;
  scene.add(pool);
  // Soft contact shadows, so things stand on the floor instead of floating.
  const shadowMap = shadowTexture();
  const contactShadow = (x: number, z: number, w: number, d: number, strength = 1) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: shadowMap, color: "#000000", transparent: true, opacity: look.shadow * strength, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, FLOOR_Y + 0.02, z);
    scene.add(mesh);
    return mesh;
  };

  const DUST = small ? 160 : 360;
  const dustPositions = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) dustPositions.set([rand(-14, 14), rand(-2.4, 7), rand(-12, 5)], i * 3);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  scene.add(
    new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({ color: look.dust[0], size: 0.05, map: glowTexture(), transparent: true, opacity: look.dust[1], depthWrite: false, blending: additive }),
    ),
  );

  /* The browser */
  const W = 6.4;
  const H = 4.0;
  const BAR = 0.42;
  const CONTENT_TOP = H / 2 - BAR;
  const browser = new THREE.Group();
  scene.add(browser);

  const frame = new THREE.Mesh(
    new RoundedBoxGeometry(W + 0.2, H + 0.2, 0.16, 4, 0.09),
    new THREE.MeshStandardMaterial({ color: look.frame[0], metalness: look.frame[1], roughness: look.frame[2] }),
  );
  frame.position.z = -0.1;
  browser.add(frame);
  const browserShadow = contactShadow(0, -0.2, 9.5, 3.2);
  const edgeMaterial = new THREE.LineBasicMaterial({ depthWrite: false, color: glow(look.edge[0], 1.4), transparent: true, opacity: look.edge[1], toneMapped: false });
  const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRectPoints(W + 0.22, H + 0.22, 0.1)), edgeMaterial);
  edge.position.z = -0.01;
  browser.add(edge);

  const url = options.url.replace(/^https?:\/\//, "").replace(/\/$/, "") || "your-website.com";
  let typed = 0;
  const chrome = keep(painted(W, BAR, drawChrome(url, () => typed)));
  const chromeMesh = new THREE.Mesh(new THREE.PlaneGeometry(W, BAR), new THREE.MeshBasicMaterial({ map: chrome.texture, color: PAGE_TINT, toneMapped: false }));
  chromeMesh.position.set(0, H / 2 - BAR / 2, 0.005);
  browser.add(chromeMesh);
  const typeUrl = (count: number) => {
    if (count === typed) return;
    typed = count;
    chrome.paint();
  };

  // The page: each part on its own plane, so it can load in, shift, and split into layers.
  const page = new THREE.Group();
  browser.add(page);
  const elements: PageElement[] = [];
  const addElement = (spec: Omit<PageElement, "group" | "material" | "outline">, map?: THREE.Texture, color = PAGE_TINT) => {
    const group = new THREE.Group();
    group.position.set(spec.x, spec.y, 0);
    const material = new THREE.MeshBasicMaterial({ ...(map && { map }), color, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h), material);
    // See-through layers are drawn strictly back to front: the code behind the page first, then
    // the page background, then each part in order. (Sorting by distance would sometimes draw the
    // background over a part.)
    mesh.renderOrder = spec.hidden ? 1 : 2 + elements.length;
    group.add(mesh);
    const outline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(roundedRectPoints(spec.w + 0.08, spec.h + 0.08, 0.05)),
      new THREE.LineBasicMaterial({ depthWrite: false, color: glow(CYAN, 2.4), transparent: true, opacity: 0, toneMapped: false }),
    );
    outline.position.z = 0.01;
    outline.renderOrder = mesh.renderOrder;
    group.add(outline);
    page.add(group);
    const el: PageElement = { ...spec, group, material, outline };
    elements.push(el);
    return el;
  };
  const contentH = H - BAR;
  const contentY = CONTENT_TOP - contentH / 2;
  const background = addElement({ w: W - 0.02, h: contentH - 0.02, x: 0, y: contentY, at: 1.0, explode: 0 }, undefined, PAGE_BG_TINT);
  const code = addElement({ w: W - 0.5, h: contentH - 0.4, x: 0, y: contentY, at: 0, explode: -1.3, hidden: true }, keep(painted(W - 0.5, contentH - 0.4, drawCode)).texture);
  const nav = addElement({ w: W - 0.3, h: 0.3, x: 0, y: CONTENT_TOP - 0.24, at: 1.3, explode: 0.6 }, keep(painted(W - 0.3, 0.3, drawNav)).texture);
  const headline = addElement({ w: 2.9, h: 1.3, x: -1.55, y: 0.52, at: 1.9, explode: 1.2 }, keep(painted(2.9, 1.3, drawHeadline)).texture);
  const hero = addElement({ w: 2.75, h: 1.35, x: 1.6, y: 0.52, at: 2.8, explode: 1.8 }, keep(painted(2.75, 1.35, drawHero)).texture);
  const cards = [-2.08, 0, 2.08].map((x, i) =>
    addElement(
      { w: 1.92, h: 0.98, x, y: -1.3, at: 3.2 + i * 0.15, explode: 2.4, ...(i === 1 && { shiftFrom: -0.92, shiftAt: 3.95 }) },
      keep(painted(1.92, 0.98, drawCard(i))).texture,
    ),
  );

  /* Servers, and the requests they send */
  const towerGeometry = new RoundedBoxGeometry(0.75, 1.9, 0.75, 3, 0.06);
  const towerMaterial = new THREE.MeshStandardMaterial({ color: look.tower[0], metalness: look.tower[1], roughness: look.tower[2] });
  const towers = [
    // Spread left and back, so each one (and its name plate) is seen clearly.
    new THREE.Vector3(-4.5, FLOOR_Y + 0.95, -0.4),
    new THREE.Vector3(-5.5, FLOOR_Y + 0.95, -2.0),
    new THREE.Vector3(-6.5, FLOOR_Y + 0.95, -3.6),
  ].map((p) => {
    const tower = new THREE.Group();
    tower.position.copy(p);
    contactShadow(p.x, p.z, 1.9, 1.9, 0.9);
    tower.add(new THREE.Mesh(towerGeometry, towerMaterial));
    const leds = Array.from({ length: 6 }, (_, i) => {
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.05, 0.02),
        new THREE.MeshBasicMaterial({ color: glow(i % 3 === 0 ? "#10b981" : dark ? "#22d3ee" : "#0ea5e9", 2), toneMapped: false }),
      );
      led.position.set(0, 0.7 - i * 0.26, 0.385);
      tower.add(led);
      return led;
    });
    scene.add(tower);
    return { tower, leds };
  });
  const plateMaterials = towers.map(({ tower }, i) => {
    const material = new THREE.MeshBasicMaterial({
      map: keep(painted(1.15, 0.26, drawPlate(SERVERS[i], ["#67e8f9", "#a5b4fc", "#f472b6"][i]))).texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.26), material);
    // Each plate a little higher than the one in front, so they never cover each other.
    plate.position.set(0, 1.25 + i * 0.32, 0.2);
    tower.add(plate);
    return material;
  });

  // Each request: when it starts and finishes (seconds into the cycle), its type, which server
  // sends it, and the part of the page it delivers. The waterfall shows the same requests.
  // Server 0 is the site's own server, 1 a CDN, 2 third parties. The last image arrives late,
  // which is why its card jumps (the layout shift).
  const REQUESTS: (WaterfallFile & { start: number; end: number; to: PageElement })[] = [
    { name: "index.html", start: 0.9, end: 1.35, type: "html", server: 0, to: background },
    { name: "styles.css", start: 1.15, end: 1.7, type: "css", server: 0, to: nav },
    { name: "app.js", start: 1.25, end: 2.2, type: "js", server: 0, to: background },
    { name: "inter.woff2", start: 1.5, end: 1.95, type: "font", server: 1, to: headline },
    { name: "hero.webp", start: 1.9, end: 2.85, type: "image", server: 1, to: hero },
    { name: "analytics.js", start: 2.0, end: 2.7, type: "other", server: 2, to: background },
    { name: "card-1.webp", start: 2.4, end: 3.2, type: "image", server: 1, to: cards[0] },
    { name: "card-3.webp", start: 2.6, end: 3.4, type: "image", server: 1, to: cards[2] },
    { name: "chat-widget.js", start: 2.75, end: 3.5, type: "other", server: 2, to: background },
    { name: "card-2.webp", start: 3.0, end: 3.9, type: "image", server: 1, to: cards[1] },
  ];
  const dot = glowTexture();
  const requests = REQUESTS.map((r) => {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(new Array(32).fill(0).map(() => new THREE.Vector3())),
      new THREE.LineBasicMaterial({ depthWrite: false, color: glow(TYPE[r.type], 1.6), transparent: true, opacity: 0, toneMapped: false }),
    );
    const packet = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow(TYPE[r.type], 3), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    packet.scale.setScalar(0.38);
    scene.add(line, packet);
    return { ...r, curve, line, packet, placed: false };
  });

  /* The network waterfall, beside the browser: every file, when it downloaded, and from where */
  const waterfall = new THREE.Group();
  waterfall.position.set(5.0, 0.25, -0.4);
  waterfall.rotation.y = -0.32;
  scene.add(waterfall);
  const panelMaterial = new THREE.MeshBasicMaterial({
    map: keep(painted(WF.W, WF.H, drawWaterfall(REQUESTS))).texture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  waterfall.add(new THREE.Mesh(new THREE.PlaneGeometry(WF.W, WF.H), panelMaterial));
  const panelEdge = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(roundedRectPoints(WF.W + 0.03, WF.H + 0.03, 0.1)),
    new THREE.LineBasicMaterial({ depthWrite: false, color: glow("#818cf8", 1.8), transparent: true, opacity: 0, toneMapped: false }),
  );
  waterfall.add(panelEdge);
  const TL_START = 0.8;
  const TL_END = 4.0;
  const tlX = (t: number) => WF_TRACK_LEFT + ((t - TL_START) / (TL_END - TL_START)) * (WF_TRACK_RIGHT - WF_TRACK_LEFT);
  // Each file's row: a glow while it downloads, its bar, and a bright head on the growing bar.
  const highlightGeometry = new THREE.PlaneGeometry(WF.W - 0.12, WF.ROW - 0.03);
  const barGeometry = new RoundedBoxGeometry(1, 0.09, 0.03, 2, 0.02);
  barGeometry.translate(0.5, 0, 0);
  const bars = REQUESTS.map((r, i) => {
    const highlight = new THREE.Mesh(
      highlightGeometry,
      new THREE.MeshBasicMaterial({ color: glow(TYPE[r.type], 0.9), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    highlight.position.set(0, wfRowY(i), 0.005);
    const bar = new THREE.Mesh(
      barGeometry,
      new THREE.MeshBasicMaterial({ color: glow(TYPE[r.type], 1.5), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    bar.position.set(tlX(r.start), wfRowY(i), 0.025);
    bar.scale.x = 0.001;
    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: dot, color: glow(TYPE[r.type], 3), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    head.scale.setScalar(0.2);
    head.position.set(tlX(r.start), wfRowY(i), 0.04);
    waterfall.add(highlight, bar, head);
    return { bar, head, highlight };
  });
  // When the page first showed text (FCP) and its biggest image (LCP): a line and a name plate each.
  const rowsTop = WF.H / 2 - WF.TITLE - WF.HEAD;
  const rowsBottom = wfRowY(REQUESTS.length - 1) - WF.ROW / 2;
  const MARKERS: [string, number, string][] = [
    ["FCP", headline.at, "#4ade80"],
    ["LCP", hero.at + 0.3, "#fbbf24"],
  ];
  const markers = MARKERS.map(([name, t, color]) => {
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(0.014, rowsTop - rowsBottom),
      new THREE.MeshBasicMaterial({ color: glow(color, 1.6), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    line.position.set(tlX(t), (rowsTop + rowsBottom) / 2, 0.03);
    const plateMaterial = new THREE.MeshBasicMaterial({
      map: keep(painted(0.36, 0.14, drawPlate(name, color, true))).texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.14), plateMaterial);
    plate.position.set(tlX(t), rowsTop + 0.02, 0.05);
    waterfall.add(line, plate);
    return { line, plateMaterial, t };
  });

  /* The scanner: a sheet of light that passes down through the layers */
  const scanner = new THREE.Group();
  const sheetMaterial = new THREE.MeshBasicMaterial({ color: glow(look.scan, 1.2), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: additive, toneMapped: false });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.9, 4.6), sheetMaterial);
  sheet.rotation.x = -Math.PI / 2;
  const laserMaterial = new THREE.MeshBasicMaterial({ color: glow(dark ? "#a5f3fc" : "#0891b2", 3.2), transparent: true, opacity: 0, toneMapped: false });
  const laser = new THREE.Mesh(new THREE.BoxGeometry(W + 0.9, 0.02, 0.02), laserMaterial);
  laser.position.z = 2.3;
  const laserBack = laser.clone();
  laserBack.position.z = -2.3;
  scanner.add(sheet, laser, laserBack);
  scanner.position.z = 0.5;
  browser.add(scanner);
  const SCAN_FROM = 5.5;
  const SCAN_TO = 8.3;
  const SCAN_TOP = 1.75;
  const SCAN_BOTTOM = -2.2;
  const scanY = (t: number) => SCAN_TOP + (SCAN_BOTTOM - SCAN_TOP) * clamp01((t - SCAN_FROM) / (SCAN_TO - SCAN_FROM));
  /** When the scanner reaches height y */
  const scanAt = (y: number) => SCAN_FROM + ((SCAN_TOP - y) / (SCAN_TOP - SCAN_BOTTOM)) * (SCAN_TO - SCAN_FROM);

  /* The metrics, measured one by one */
  const METRICS: [string, string, PageElement][] = [
    ["FCP", "First Contentful Paint", headline],
    ["LCP", "Largest Contentful Paint", hero],
    ["TBT", "Total Blocking Time", nav],
    ["CLS", "Cumulative Layout Shift", cards[1]],
    ["SI", "Speed Index", background],
  ];
  const metricStart = (i: number) => BEATS.measure + 0.55 + i * 0.5;
  const metricDone = (i: number) => metricStart(i) + 1.25;
  const orbs = METRICS.map(([, , source], i) => {
    const group = new THREE.Group();
    group.position.set(-3.4 + i * 1.7, 2.95, 0.7);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 32, 32),
      new THREE.MeshStandardMaterial({ color: look.orb[0], emissive: look.orb[1], emissiveIntensity: dark ? 0.4 : 0.08, metalness: 0.3, roughness: 0.18 }),
    );
    const spinner = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.022, 8, 64, Math.PI * 1.3),
      new THREE.MeshBasicMaterial({ color: glow("#67e8f9", 1.6), transparent: true, toneMapped: false }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.022, 8, 64),
      new THREE.MeshBasicMaterial({ color: glow("#86efac", 1.25), transparent: true, toneMapped: false }),
    );
    group.add(core, spinner, ring);
    group.scale.setScalar(0.001);
    scene.add(group);
    // A beam from the part of the page the metric comes from.
    const beam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(new Array(32).fill(0).map(() => new THREE.Vector3())),
      new THREE.LineBasicMaterial({ depthWrite: false, color: glow("#67e8f9", 1.8), transparent: true, opacity: 0, toneMapped: false }),
    );
    const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow("#a5f3fc", 3), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    spark.scale.setScalar(0.25);
    scene.add(beam, spark);
    return { group, spinner, ring, beam, spark, source, curve: new THREE.QuadraticBezierCurve3() };
  });

  /* The report ("full" only): a score gauge with Lighthouse's bands, and the report's sections */
  const gauge = new THREE.Group();
  gauge.position.set(0, 0.25, 1.9);
  scene.add(gauge);
  const gaugeDiscMaterial = new THREE.MeshBasicMaterial({ color: look.gauge, transparent: true, opacity: 0, depthWrite: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.85, 64), gaugeDiscMaterial);
  disc.renderOrder = 50;
  gauge.add(disc);
  // The gauge runs 270°, clockwise from bottom-left. Bands: 0–49 poor, 50–89 needs work, 90–100 good.
  const gaugeAngle = (u: number) => THREE.MathUtils.degToRad(225 - u * 270);
  const bands = (
    [
      [0, 0.49, "#ef4444"],
      [0.5, 0.89, "#f59e0b"],
      [0.9, 1, "#22c55e"],
    ] as const
  ).map(([from, to, color], i) => {
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.45, 0.11, 16, 96, THREE.MathUtils.degToRad((to - from) * 270 - 1.5)),
      new THREE.MeshBasicMaterial({ color: glow(color, 1.9), transparent: true, opacity: 0, toneMapped: false }),
    );
    mesh.rotation.z = gaugeAngle(to);
    mesh.renderOrder = 51;
    gauge.add(mesh);
    return { mesh, i };
  });
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const a = gaugeAngle(i / 20);
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(i % 5 === 0 ? 0.16 : 0.09, 0.022), new THREE.MeshBasicMaterial({ color: "#c7d2fe", transparent: true, opacity: 0 }));
    tick.position.set(Math.cos(a) * 1.17, Math.sin(a) * 1.17, 0.01);
    tick.rotation.z = a;
    tick.renderOrder = 51;
    gauge.add(tick);
    return tick;
  });
  const REPORT_CARDS: [string, string, number, THREE.Vector3][] = [
    ["Core Web Vitals", "Rated the way Google rates them", 0, new THREE.Vector3(-3.6, -1.95, 1.3)],
    ["What to Fix", "Each problem with its proof", 1, new THREE.Vector3(0, -2.2, 2.0)],
    ["Network Requests", "Every file the page downloaded", 2, new THREE.Vector3(3.6, -1.95, 1.3)],
  ];
  const reportCards = REPORT_CARDS.map(([title, sub, kind, to], i) => {
    const material = new THREE.MeshBasicMaterial({ map: keep(painted(2.4, 1.1, drawReportCard(title, sub, kind))).texture, transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.1), material);
    mesh.renderOrder = 52;
    scene.add(mesh);
    return { mesh, material, to, at: BEATS.report + 1.3 + i * 0.22 };
  });

  /* Labels */
  const labels: Label[] = [];
  const anchorOf = (el: PageElement, dx: number, dy: number) => () => el.group.localToWorld(new THREE.Vector3(dx, dy, 0));
  const label = (kind: string, title: string, sub: string | undefined, anchor: () => THREE.Vector3, from: number, to: number, status?: [string, string], done?: number) => {
    const el = makeLabel(kind, title, sub, status);
    overlay.append(el);
    labels.push({ el, anchor, shown: (t) => t >= from && t < to, done: done === undefined ? undefined : (t) => t >= done, state: "" });
  };
  const loadEnd = BEATS.scan - 0.2;
  label("callout", "First text painted", "FCP", anchorOf(headline, -1.1, 0.6), headline.at + 0.2, loadEnd);
  label("callout", "Biggest image shown", "LCP", anchorOf(hero, -0.75, 0.62), hero.at + 0.3, loadEnd);
  label("callout", "A card jumped", "Layout shift (CLS)", anchorOf(cards[1], 0.7, 0.45), 4.0, loadEnd);
  const scanLabels: [PageElement, string, string, number, number][] = [
    [nav, "Menu & header", "Render-blocking files", W / 2 - 0.4, 0.15],
    [headline, "Text & fonts", "How fast text appears", -1.1, 0.62],
    [hero, "Hero image", "Size, format, LCP", 1.1, 0.62],
    [cards[2], "Content cards", "Layout stability", 0.75, 0.45],
    [code, "JavaScript & CSS", "Unused code, main-thread work", W / 2 - 0.6, -1.4],
  ];
  for (const [el, title, sub, dx, dy] of scanLabels) {
    const top = el === code ? -0.9 : el.y + el.h / 2;
    label("callout scan", title, sub, anchorOf(el, dx, dy), scanAt(top), BEATS.measure - 0.3);
  }
  METRICS.forEach(([name, long], i) =>
    label("metric", name, long, () => orbs[i].group.localToWorld(new THREE.Vector3(0, -0.5, 0)), metricStart(i), full ? BEATS.report + 0.3 : CYCLE - 0.4, ["Measuring…", "✓ Measured"], metricDone(i)),
  );
  if (full) {
    label("center", "Report ready", "Scored 0–100, the way Google does", () => gauge.localToWorld(new THREE.Vector3(0, 0, 0.05)), BEATS.report + 1.0, CYCLE - 0.5);
  }

  /* Camera choreography */
  const keyframes: CameraKey[] = [
    { target: new THREE.Vector3(0.6, 0, 0), dir: new THREE.Vector3(0.1, 0.12, 1).normalize(), span: 13.4, spanH: 6.4 }, // load
    { target: new THREE.Vector3(0, -0.1, 0.9), dir: new THREE.Vector3(-0.85, 0.32, 0.72).normalize(), span: 8.8, spanH: 6.4 }, // scan
    { target: new THREE.Vector3(0, 0.6, 0), dir: new THREE.Vector3(0, 0.1, 1).normalize(), span: 10.4, spanH: 7.8 }, // measure
    { target: new THREE.Vector3(0, -0.25, 0.8), dir: new THREE.Vector3(0, 0.08, 1).normalize(), span: 10.2, spanH: 7.2 }, // report
  ];
  const intro: CameraKey = { target: new THREE.Vector3(0.6, 0.3, 0), dir: new THREE.Vector3(0.02, 0.05, 1).normalize(), span: 18, spanH: 9 };
  const beatStarts = [BEATS.load, BEATS.scan, BEATS.measure, BEATS.report];
  const view = { w: 1, h: 1 };
  const fov = THREE.MathUtils.degToRad(35);
  const distanceFor = (k: CameraKey) => {
    const usable = Math.max(0.35, 1 - 2 * options.focus);
    const aspect = view.w / view.h;
    return options.zoom * Math.max(k.span / (2 * Math.tan(fov / 2) * aspect * usable), k.spanH / (2 * Math.tan(fov / 2)));
  };
  const camPos = (k: CameraKey) => k.dir.clone().multiplyScalar(distanceFor(k)).add(k.target);
  const camTarget = new THREE.Vector3();
  const camPosition = new THREE.Vector3();
  const pointer = { x: 0, y: 0 };
  const smoothPointer = { x: 0, y: 0 };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    view.w = w;
    view.h = h;
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(w, h);
    camera.aspect = w / h;
    // Shifts the picture sideways without turning the camera, leaving room for content on the left.
    if (options.focus) camera.setViewOffset(w, h, -options.focus * w, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };

  /* Each frame */
  let lastBeat = -1;
  const v = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();

  const frameAt = (t: number, time: number, dt: number) => {
    const beat = t < BEATS.scan ? 0 : t < BEATS.measure ? 1 : t < BEATS.report || !full ? 2 : 3;
    if (beat !== lastBeat) {
      lastBeat = beat;
      options.onBeat?.(beat);
    }
    // Everything fades away at the end of the cycle, before it starts again.
    const outro = 1 - smooth((t - (CYCLE - 0.8)) / 0.7);
    // How far the page is split into layers.
    const split = smooth((t - (BEATS.scan + 0.3)) / 1.1) * (1 - smooth((t - (BEATS.measure - 0.6)) / 0.9));
    // In the report, the browser steps back and dims behind the gauge.
    const report = full ? smooth((t - (BEATS.report + 0.1)) / 1.0) : 0;

    typeUrl(Math.floor(clamp01((t - 0.1) / 0.8) * url.length * outro));

    browser.position.z = -2.2 * report;
    browser.position.y = 0.4 * report;
    edgeMaterial.opacity = look.edge[1] * outro;
    (browserShadow.material as THREE.MeshBasicMaterial).opacity = look.shadow * outro * (1 - 0.5 * report);
    // The frame moves back when the page splits, so the code layer has room in front of it.
    frame.position.z = -0.1 - split * 1.7;
    edge.position.z = -0.01 - split * 1.7;

    const sy = scanY(t);
    const scanning = t > SCAN_FROM - 0.2 && t < SCAN_TO + 0.3;
    for (const el of elements) {
      const shown = el.hidden ? split : smooth((t - el.at) / 0.4);
      el.material.opacity = shown * outro * (1 - 0.75 * report);
      el.group.scale.setScalar(0.94 + 0.06 * shown);
      el.group.position.z = (1 - shown) * 0.4 * (el.hidden ? 0 : 1) + split * el.explode + 0.002 * elements.indexOf(el);
      if (el.shiftFrom !== undefined && el.shiftAt !== undefined) el.group.position.y = THREE.MathUtils.lerp(el.shiftFrom, el.y, smooth((t - el.shiftAt) / 0.18));
      // The scanner lights up what it passes through, and leaves an outline around it.
      const top = el.y + el.h / 2;
      const bottom = el.y - el.h / 2;
      const inside = scanning && sy < top + 0.15 && sy > bottom - 0.15 ? 1 : 0;
      const passed = scanning && sy < top ? 1 : 0;
      const lineMaterial = el.outline.material as THREE.LineBasicMaterial;
      lineMaterial.opacity = el === background ? 0 : Math.max(inside, passed * 0.55) * split;
      el.material.color.copy(el === background ? PAGE_BG_TINT : PAGE_TINT).lerp(CYAN, inside * 0.35 * split);
    }

    // Requests: a beam from the server, and a packet riding it, timed like the waterfall.
    for (const r of requests) {
      const k = (t - r.start) / (r.end - r.start);
      const lineMaterial = r.line.material as THREE.LineBasicMaterial;
      if (k < 0 || t > BEATS.scan) {
        lineMaterial.opacity = 0;
        r.packet.material.opacity = 0;
        r.placed = false;
        continue;
      }
      if (!r.placed) {
        r.placed = true;
        const start = towers[r.server].tower.localToWorld(new THREE.Vector3(0, 0.85, 0.3));
        const end = r.to.group.localToWorld(new THREE.Vector3(rand(-r.to.w / 3, r.to.w / 3), rand(-r.to.h / 3, r.to.h / 3), 0));
        const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 1.6 + rand(0, 0.8), 1.2));
        r.curve.v0.copy(start);
        r.curve.v1.copy(mid);
        r.curve.v2.copy(end);
        r.line.geometry.setFromPoints(r.curve.getPoints(31));
      }
      lineMaterial.opacity = k < 1 ? 0.45 : 0.45 * (1 - smooth((k - 1) / 0.6));
      r.packet.material.opacity = k < 1 ? 1 : 0;
      r.packet.position.copy(r.curve.getPoint(smooth(Math.min(1, k))));
    }
    // The servers' lights flicker while they send.
    towers.forEach(({ leds }, s) => {
      const busy = requests.some((r) => r.server === s && t >= r.start && t <= r.end);
      leds.forEach((led, i) => {
        led.scale.x = busy ? 0.4 + 0.6 * Math.abs(Math.sin(time * 18 + i * 1.7 + s)) : 1;
      });
    });

    // The waterfall grows with the requests, and fades once loading is done.
    const wf = windowed(t, 0.6, BEATS.scan + 0.7, 0.5) * outro;
    panelMaterial.opacity = wf;
    (panelEdge.material as THREE.LineBasicMaterial).opacity = 0.8 * wf;
    bars.forEach(({ bar, head, highlight }, i) => {
      const r = REQUESTS[i];
      const k = clamp01((t - r.start) / (r.end - r.start));
      const downloading = t >= r.start && t < r.end;
      bar.scale.x = Math.max(0.001, (tlX(r.end) - tlX(r.start)) * k);
      (bar.material as THREE.MeshBasicMaterial).opacity = (t >= r.start ? 1 : 0) * wf;
      head.position.x = tlX(r.start) + (tlX(r.end) - tlX(r.start)) * k;
      head.material.opacity = downloading ? wf : 0;
      (highlight.material as THREE.MeshBasicMaterial).opacity = (downloading ? 0.16 : 0) * wf;
    });
    for (const m of markers) {
      const on = smooth((t - m.t) / 0.3) * wf;
      (m.line.material as THREE.MeshBasicMaterial).opacity = on * 0.85;
      m.plateMaterial.opacity = on;
    }
    // The servers' name plates show while the page loads.
    const plates = windowed(t, 0.5, BEATS.scan + 0.4, 0.5) * outro;
    for (const material of plateMaterials) material.opacity = plates;

    // The scanner.
    const sheetOn = windowed(t, SCAN_FROM - 0.3, SCAN_TO + 0.3, 0.3);
    scanner.position.y = sy;
    sheetMaterial.opacity = 0.11 * sheetOn;
    laserMaterial.opacity = sheetOn;

    // The metrics: each orb appears, spins while measuring, then locks with a full ring.
    orbs.forEach((orb, i) => {
      const start = metricStart(i);
      const done = metricDone(i);
      const end = full ? BEATS.report + 0.4 : CYCLE - 0.3;
      const on = smooth((t - start) / 0.4) * (1 - smooth((t - end) / 0.5));
      const pop = t > done ? 1 + 0.1 * Math.max(0, 1 - (t - done) / 0.4) : 1;
      orb.group.scale.setScalar(Math.max(0.001, on * pop));
      orb.group.position.y = 2.95 + Math.sin(time * 1.4 + i) * 0.06;
      const measuring = t >= start && t < done;
      orb.spinner.visible = measuring;
      orb.spinner.rotation.z -= dt * 7;
      orb.ring.visible = t >= done;
      // The beam from the page while measuring.
      const beamMaterial = orb.beam.material as THREE.LineBasicMaterial;
      if (measuring) {
        const k = (t - start) / (done - start);
        orb.source.group.getWorldPosition(from);
        orb.group.getWorldPosition(to);
        orb.curve.v0.copy(from);
        orb.curve.v1.copy(from).lerp(to, 0.5).add(v.set(0, 0.6, 0.9));
        orb.curve.v2.copy(to);
        orb.beam.geometry.setFromPoints(orb.curve.getPoints(31));
        beamMaterial.opacity = 0.55 * Math.sin(Math.PI * k);
        orb.spark.material.opacity = 1;
        orb.spark.position.copy(orb.curve.getPoint((k * 2.2) % 1));
      } else {
        beamMaterial.opacity = 0;
        orb.spark.material.opacity = 0;
      }
    });

    // The report.
    if (full) {
      const g = smooth((t - (BEATS.report + 0.3)) / 0.8) * outro;
      gaugeDiscMaterial.opacity = 0.85 * g;
      gauge.rotation.z = (1 - g) * -0.9;
      gauge.scale.setScalar(0.7 + 0.3 * g);
      for (const b of bands) (b.mesh.material as THREE.MeshBasicMaterial).opacity = smooth((t - (BEATS.report + 0.5 + b.i * 0.25)) / 0.4) * outro;
      ticks.forEach((tick, i) => {
        (tick.material as THREE.MeshBasicMaterial).opacity = smooth((t - (BEATS.report + 0.6 + i * 0.03)) / 0.3) * outro * 0.8;
      });
      for (const c of reportCards) {
        const k = smooth((t - c.at) / 0.8);
        c.mesh.position.lerpVectors(v.set(0, 0.4, -1.5), c.to, k);
        c.mesh.position.y += Math.sin(time * 1.2 + c.to.x) * 0.05 * k;
        c.mesh.scale.setScalar(0.4 + 0.6 * k);
        c.mesh.rotation.y = (1 - k) * -c.to.x * 0.2;
        c.material.opacity = k * outro;
      }
    }

    // Camera: glides between each beat's framing, with a slow drift and a lean toward the pointer.
    const index = beat;
    const prev = index === 0 ? intro : keyframes[index - 1];
    // Ease in and out over a long move, like a camera on a slider rather than a jump.
    const k0 = clamp01((t - beatStarts[index]) / (index === 0 ? 2.0 : 1.8));
    const blend = k0 < 0.5 ? 4 * k0 * k0 * k0 : 1 - Math.pow(-2 * k0 + 2, 3) / 2;
    camPosition.lerpVectors(camPos(prev), camPos(keyframes[index]), blend);
    camTarget.lerpVectors(prev.target, keyframes[index].target, blend);
    if (t > CYCLE - 1.0) {
      // Pull back to the opening shot while everything fades out.
      const back = smooth((t - (CYCLE - 1.0)) / 1.0);
      camPosition.lerp(camPos(intro), back);
      camTarget.lerp(intro.target, back);
    }
    const k = dt === 0 ? 1 : Math.min(1, dt * 2.5);
    smoothPointer.x += (pointer.x - smoothPointer.x) * k;
    smoothPointer.y += (pointer.y - smoothPointer.y) * k;
    camera.position.copy(camPosition).add(v.set(smoothPointer.x * 0.6 + Math.sin(time * 0.21) * 0.14, smoothPointer.y * 0.35 + Math.sin(time * 0.17) * 0.07, 0));
    camera.lookAt(camTarget);

    // Dust drifts upward.
    for (let i = 0; i < DUST; i++) {
      const y = dustPositions[i * 3 + 1] + dt * 0.15;
      dustPositions[i * 3 + 1] = y > 7 ? -2.4 : y;
    }
    dustGeometry.attributes.position.needsUpdate = true;
  };

  const placeLabels = (t: number) => {
    camera.updateMatrixWorld();
    for (const l of labels) {
      const shown = l.shown(t);
      let state = shown ? "on" : "";
      if (shown) {
        v.copy(l.anchor()).project(camera);
        if (v.z > 1) state = "";
        else l.el.style.transform = `translate3d(${(((v.x + 1) / 2) * view.w).toFixed(1)}px, ${(((1 - v.y) / 2) * view.h).toFixed(1)}px, 0)`;
        if (l.done?.(t)) state += " done";
      }
      if (state !== l.state) {
        l.state = state;
        l.el.classList.toggle("on", state.startsWith("on"));
        l.el.classList.toggle("done", state.includes("done"));
      }
    }
  };

  const render = (dt: number, time: number) => {
    const t = time % CYCLE;
    frameAt(t, time, dt);
    finish.uniforms.uTime.value = time % 10;
    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
    placeLabels(t);
  };

  // Reduced motion: one still frame — the finished report, or the metrics measured.
  const STILL = full ? BEATS.report + 2.8 : BEATS.measure + 3.8;
  const observer = new ResizeObserver(() => {
    resize();
    if (reduced) render(0, STILL);
  });
  observer.observe(canvas);
  resize();

  // Web fonts may finish loading after the page textures were drawn: draw them again.
  document.fonts?.ready.then(() => paints.forEach((p) => p.paint()));

  const loop = renderLoop(render, reduced);
  if (reduced) render(0, STILL);
  else loop.start();

  return {
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    setPaused(paused) {
      loop.setPaused(paused);
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      for (const l of labels) l.el.remove();
      disposeGroup(scene);
      composer?.dispose();
      environment.dispose();
      pmrem.dispose();
      shadowMap.dispose();
      renderer.dispose();
    },
  };
}
