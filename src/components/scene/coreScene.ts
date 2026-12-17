// THE LIVE SCAN — the landing page's hero.
//
// What PerfScope does, as one cinematic scene. A browser window floats in space. Requests stream in
// from servers behind it and a website builds itself inside: the toolbar first, then the page top to
// bottom, the hero image last, which pushes the cards down (a layout shift). A sheet of light then
// slices down through the page. Every element it touches is outlined, named by its HTML tag and
// lifted off the page into its own layer, casting a shadow, with a dashed ghost where it was, like
// a developer tool's 3D view. A cursor clicks the button. Four metric cards beside the window point
// at what each one measures and report their progress: waiting, measuring, captured. Then the page
// settles and it begins again.
//
// It shows the process, never a made-up result: no scores or timings appear anywhere.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { FinishShader, FLOW_FRAGMENT, FLOW_VERTEX } from "./shaders";
import { clamp01, disposeGroup, glowTexture, rand, renderLoop, roundedRectPoints, smooth, windowed } from "./threeUtils";

export interface CoreOptions {
  theme: "light" | "dark";
  small: boolean;
  reduced: boolean;
  /** Moves the scene right by this fraction of the width (room for the headline on the left) */
  focus: number;
}

export interface CoreScene {
  setPointer: (x: number, y: number) => void;
  /** How far the hero has scrolled out of view, 0 to 1: the camera rises and closes in */
  setProgress: (progress: number) => void;
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

/* ───────────── The story ───────────── */

const START = 0.9; // the first loop begins once the window has arrived
const LOOP = 11;
const IMAGE_AT = 1.9; // the hero image arrives last...
const SHIFT_AT = 2.0; // ...and pushes the cards down
const SCAN_FROM = 3.0;
const SCAN_FOR = 2.8;
const CLICK_AT = 4.75; // the cursor clicks the button, just after the scan reaches it
const SETTLE_AT = 9.0;
const FADE_AT = 10.2;

/** The window is drawn in page units, then scaled to this size in the scene. */
const SITE_SCALE = 1.5;

/* ───────────── The website inside the window ─────────────
   Page units: the page spans x ±1.69 and y from -1.13 to 0.93. */
type Kind = "logo" | "link" | "heading" | "text" | "accent" | "image" | "card";
interface BlockSpec {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: Kind;
  tag?: string;
  lift: number;
}
const BLOCKS: BlockSpec[] = [
  { x: -1.3, y: 0.8, w: 0.36, h: 0.1, kind: "logo", tag: "<nav>", lift: 0.16 },
  { x: 0.35, y: 0.8, w: 0.22, h: 0.045, kind: "link", lift: 0.12 },
  { x: 0.68, y: 0.8, w: 0.22, h: 0.045, kind: "link", lift: 0.12 },
  { x: 1.01, y: 0.8, w: 0.22, h: 0.045, kind: "link", lift: 0.12 },
  { x: 1.36, y: 0.8, w: 0.26, h: 0.11, kind: "accent", lift: 0.16 },
  { x: -0.77, y: 0.46, w: 1.46, h: 0.15, kind: "heading", tag: "<h1>", lift: 0.34 },
  { x: -0.92, y: 0.26, w: 1.16, h: 0.15, kind: "heading", lift: 0.34 },
  { x: -0.87, y: 0.06, w: 1.26, h: 0.05, kind: "text", tag: "<p>", lift: 0.22 },
  { x: -0.97, y: -0.05, w: 1.06, h: 0.05, kind: "text", lift: 0.22 },
  { id: "cta", x: -1.2, y: -0.27, w: 0.6, h: 0.16, kind: "accent", tag: "<button>", lift: 0.45 },
  { id: "image", x: 0.78, y: 0.18, w: 1.42, h: 0.86, kind: "image", tag: "<img>", lift: 0.62 },
  { x: -1.04, y: -0.76, w: 0.94, h: 0.5, kind: "card", lift: 0.38 },
  { id: "card", x: 0, y: -0.76, w: 0.94, h: 0.5, kind: "card", tag: "<div>", lift: 0.5 },
  { x: 1.04, y: -0.76, w: 0.94, h: 0.5, kind: "card", lift: 0.38 },
];

// Each metric card, where it floats, and the part of the page it measures.
type Target = "image" | "cta" | "card" | "url";
const METRICS: { name: string; full: string; pos: [number, number, number]; target: Target }[] = [
  { name: "TTFB", full: "Time to First Byte", pos: [-2.05, 2.35, 1.0], target: "url" },
  { name: "LCP", full: "Largest Contentful Paint", pos: [3.2, 1.75, 1.0], target: "image" },
  { name: "INP", full: "Interaction to Next Paint", pos: [-2.6, -1.75, 1.3], target: "cta" },
  { name: "CLS", full: "Cumulative Layout Shift", pos: [3.15, -1.65, 1.2], target: "card" },
];
type Status = "waiting" | "measuring" | "captured";

/** What each metric card says at moment `c` of the loop: only ever the state of the test, never a value. */
function statusOf(target: Target, c: number): Status {
  if (c >= FADE_AT - 0.2) return "waiting";
  const [from, done] =
    target === "url" ? [0.15, 0.9] : target === "image" ? [0.35, IMAGE_AT + 0.3] : target === "card" ? [0.35, SHIFT_AT + 0.7] : [CLICK_AT, CLICK_AT + 0.6];
  return c < from ? "waiting" : c < done ? "measuring" : "captured";
}

/* ───────────── Looks ───────────── */

const LOOKS = {
  dark: {
    base: "#03060d",
    flow: ["#1e3a8a", "#0e7490", "#1e40af"],
    flowStrength: 0.5,
    env: 0.9,
    bloom: 0.85,
    glow: 2.4,
    frame: "#101a30",
    frameEdge: "#5b7bb5",
    halo: "#2563eb",
    haloOpacity: 0.32,
    bar: { fill: "#131e36", pill: "#0b1426", text: "#9fb3d1", dot: "#3a4d73", icon: "#6b7fa3" },
    page: "#0c1529",
    heading: "#8ea3c7",
    text: "#3a4d73",
    link: "#4a5f88",
    block: "#18253f",
    blockSide: "#0a1222",
    cardInner: "#26375a",
    accent: "#3b82f6",
    image: ["#172554", "#1d4ed8", "#06b6d4"],
    hot: "#67e8f9",
    bracket: "#67e8f9",
    tag: { fill: "#0891b2", text: "#ecfeff" },
    stream: "#60a5fa",
    shadow: "#000000",
    shadowOpacity: 0.75,
    card: {
      fill: "rgba(12,20,38,0.9)",
      border: "rgba(148,197,255,0.22)",
      title: "#ffffff",
      sub: "rgba(191,219,254,0.72)",
      divider: "rgba(148,197,255,0.14)",
      measuring: "#67e8f9",
      captured: "#4ade80",
    },
    ground: 0,
    grain: 0.02,
    vignette: 0.55,
    additive: true,
  },
  light: {
    base: "#eef3fa",
    flow: ["#93c5fd", "#67e8f9", "#bfdbfe"],
    flowStrength: 0.5,
    env: 1.1,
    bloom: 0,
    glow: 1,
    frame: "#ffffff",
    frameEdge: "#d5deeb",
    halo: "#1e3a8a",
    haloOpacity: 0.2,
    bar: { fill: "#f4f7fb", pill: "#e9eef6", text: "#5b6b84", dot: "#d3dbe7", icon: "#94a3b8" },
    page: "#ffffff",
    heading: "#475569",
    text: "#cbd5e1",
    link: "#94a3b8",
    block: "#f1f5f9",
    blockSide: "#cbd5e1",
    cardInner: "#e2e8f0",
    accent: "#2563eb",
    image: ["#dbeafe", "#60a5fa", "#2563eb"],
    hot: "#0ea5e9",
    bracket: "#2563eb",
    tag: { fill: "#2563eb", text: "#ffffff" },
    stream: "#2563eb",
    shadow: "#0f172a",
    shadowOpacity: 0.32,
    card: {
      fill: "rgba(255,255,255,0.94)",
      border: "rgba(15,23,42,0.09)",
      title: "#0a0f1c",
      sub: "rgba(71,85,105,0.95)",
      divider: "rgba(15,23,42,0.08)",
      measuring: "#0284c7",
      captured: "#16a34a",
    },
    ground: 0.2,
    grain: 0.012,
    vignette: 0.18,
    additive: false,
  },
};
type Look = typeof LOOKS.dark;

/* ───────────── Drawing helpers ───────────── */

function shapeOf(w: number, h: number, r: number): THREE.Shape {
  const points = roundedRectPoints(w, h, Math.min(r, w / 2, h / 2), 5);
  return new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, p.y)));
}

/** A flat rounded rectangle. */
function roundedPlane(w: number, h: number, r: number): THREE.ShapeGeometry {
  return new THREE.ShapeGeometry(shapeOf(w, h, r), 5);
}

/** A rounded tile with a little thickness, so lifted layers read as solid; its face is mapped 0–1. */
function slab(w: number, h: number, r: number, depth: number): THREE.ExtrudeGeometry {
  const g = new THREE.ExtrudeGeometry(shapeOf(w, h, r), { depth, bevelEnabled: false, curveSegments: 5 });
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  return g;
}

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void, waitForFonts = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = () => {
    ctx.clearRect(0, 0, width, height);
    paint(ctx);
    texture.needsUpdate = true;
  };
  draw();
  if (waitForFonts) document.fonts?.ready.then(draw);
  return { texture, redraw: draw };
}

/** A soft blurred rounded rectangle, for shadows and halos (works without canvas filters). */
function softRect(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetX = 1000;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(56 - 1000, 56, 144, 144, 24);
    ctx.fill();
  }).texture;
}

/** The four corner brackets an inspector draws around an element, as line segments. */
function bracketPositions(w: number, h: number): number[] {
  const a = w / 2 + 0.035;
  const b = h / 2 + 0.035;
  const c = Math.min(0.13, w / 3, h * 0.6);
  const v: number[] = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      v.push(sx * a, sy * b, 0, sx * (a - c), sy * b, 0);
      v.push(sx * a, sy * b, 0, sx * a, sy * (b - c), 0);
    }
  return v;
}

/** A metric card, painted in 2D at high resolution and repainted when its status changes. */
function metricCard(name: string, full: string, look: Look) {
  const W = 1024;
  const H = 420;
  const colors = look.card;
  let status: Status = "waiting";
  const card = canvasTexture(
    W,
    H,
    (ctx) => {
      const live = status === "measuring";
      ctx.fillStyle = colors.fill;
      ctx.beginPath();
      ctx.roundRect(6, 6, W - 12, H - 12, 64);
      ctx.fill();
      ctx.lineWidth = live ? 5 : 3;
      ctx.strokeStyle = live ? colors.measuring : colors.border;
      ctx.stroke();
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = colors.title;
      ctx.font = '700 120px "Space Grotesk", Inter, sans-serif';
      ctx.fillText(name, 64, 156);
      ctx.fillStyle = colors.sub;
      ctx.font = '500 46px Inter, "Segoe UI", sans-serif';
      ctx.fillText(full, 66, 228);
      ctx.fillStyle = colors.divider;
      ctx.fillRect(64, 272, W - 128, 3);
      const tone = status === "captured" ? colors.captured : status === "measuring" ? colors.measuring : colors.sub;
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.arc(82, 344, 13, 0, Math.PI * 2);
      ctx.fill();
      if (live) {
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(82, 344, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.font = '600 50px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "middle";
      ctx.fillText(status === "captured" ? "Captured" : status === "measuring" ? "Measuring…" : "Waiting for page", 118, 346);
    },
    true,
  );
  return {
    texture: card.texture,
    setStatus(next: Status) {
      if (next === status) return;
      status = next;
      card.redraw();
    },
  };
}

/* ───────────── The scene ───────────── */

export function createCoreScene(canvas: HTMLCanvasElement, options: CoreOptions): CoreScene {
  const { small, reduced } = options;
  const dark = options.theme === "dark";
  const look: Look = dark ? LOOKS.dark : LOOKS.light;
  const blending = look.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
  // In dark, lights are pushed past white so the bloom catches them.
  const glow = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(dark ? look.glow * k : 1);
  // The final tone mapping dims pure white a little; light surfaces are lifted so they stay white.
  const surface = (c: string) => new THREE.Color(c).multiplyScalar(dark ? 1 : 1.2);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look.base);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.add(camera);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  scene.environmentIntensity = look.env;
  const key = new THREE.DirectionalLight("#ffffff", dark ? 1.4 : 2.2);
  key.position.set(-5, 7, 6);
  scene.add(key, new THREE.AmbientLight("#ffffff", dark ? 0.25 : 0.6));

  const lineMaterials: LineMaterial[] = [];
  const fatLine = (color: THREE.ColorRepresentation, width: number, extra: { dashed?: boolean; dashSize?: number; gapSize?: number } = {}) => {
    const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity: 0, depthWrite: false, ...extra });
    m.toneMapped = false;
    lineMaterials.push(m);
    return m;
  };
  const dot = glowTexture();
  const soft = softRect();

  /* Flowing light behind */
  const flowUniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uStrength: { value: look.flowStrength },
    uBase: { value: new THREE.Color(look.base) },
    uC1: { value: new THREE.Color(look.flow[0]) },
    uC2: { value: new THREE.Color(look.flow[1]) },
    uC3: { value: new THREE.Color(look.flow[2]) },
    uCenter: { value: new THREE.Vector2(0.5 + options.focus, 0.5) },
  };
  const flow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ uniforms: flowUniforms, vertexShader: FLOW_VERTEX, fragmentShader: FLOW_FRAGMENT, depthWrite: false }),
  );
  flow.position.z = -30;
  flow.renderOrder = -1;
  camera.add(flow);

  const world = new THREE.Group();
  scene.add(world);

  /* ── The browser window ── */
  const site = new THREE.Group();
  world.add(site);

  // A soft halo (dark) or drop shadow (light) behind the window, so it floats.
  const haloMaterial = new THREE.MeshBasicMaterial({ map: soft, color: dark ? glow(look.halo, 0.5) : new THREE.Color(look.halo), transparent: true, opacity: 0, depthWrite: false, blending });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMaterial);
  halo.scale.set(5.6, 4.4, 1);
  halo.position.set(0, dark ? 0 : -0.16, -0.12);
  site.add(halo);

  const frame = new THREE.Mesh(
    new RoundedBoxGeometry(3.5, 2.42, 0.1, 5, 0.11),
    new THREE.MeshPhysicalMaterial({ color: surface(look.frame), metalness: dark ? 0.45 : 0.04, roughness: dark ? 0.28 : 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
  );
  frame.position.y = 0.025;
  site.add(frame);
  const rimMaterial = fatLine(dark ? glow(look.frameEdge, 0.5) : look.frameEdge, 1.2);
  const rim = new Line2(new LineGeometry().setPositions(roundedRectPoints(3.48, 2.4, 0.1, 8).flatMap((p) => [p.x, p.y, 0])), rimMaterial);
  rim.position.set(0, 0.025, 0.052);
  site.add(rim);

  // The toolbar: window dots, arrows and the address bar (a neutral address, never a real site).
  const toolbar = canvasTexture(
    2048,
    134,
    (ctx) => {
      ctx.fillStyle = look.bar.fill;
      ctx.beginPath();
      ctx.roundRect(0, 0, 2048, 134, [44, 44, 0, 0]);
      ctx.fill();
      ["#f87171", "#fbbf24", "#34d399"].forEach((c, i) => {
        ctx.fillStyle = dark ? look.bar.dot : c;
        ctx.beginPath();
        ctx.arc(64 + i * 50, 67, 15, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = look.bar.icon;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const [x, d] of [
        [262, 1],
        [318, -1],
      ]) {
        ctx.beginPath();
        ctx.moveTo(x + d * 9, 52);
        ctx.lineTo(x - d * 9, 67);
        ctx.lineTo(x + d * 9, 82);
        ctx.stroke();
      }
      ctx.fillStyle = look.bar.pill;
      ctx.beginPath();
      ctx.roundRect(574, 26, 900, 82, 41);
      ctx.fill();
      ctx.fillStyle = look.bar.text;
      ctx.font = '500 40px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText("your-website.com", 1044, 69);
      // A small padlock before the address.
      ctx.strokeStyle = look.bar.text;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(818, 60, 10, Math.PI, 0);
      ctx.stroke();
      ctx.fillRect(805, 60, 26, 21);
    },
    true,
  );
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 0.22), new THREE.MeshBasicMaterial({ toneMapped: false, color: surface("#ffffff"), map: toolbar.texture }));
  bar.position.set(0, 1.06, 0.077);
  site.add(bar);
  const progressMaterial = new THREE.MeshBasicMaterial({ color: glow(look.hot, 1.3), transparent: true, opacity: 0, toneMapped: false });
  const progressBar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.02), progressMaterial);
  site.add(progressBar);

  const PAGE_Z = 0.076;
  const page = new THREE.Mesh(roundedPlane(3.38, 2.06, 0.07), new THREE.MeshBasicMaterial({ color: surface(look.page), toneMapped: false }));
  page.position.set(0, -0.1, PAGE_Z);
  site.add(page);

  /* ── The website's elements ── */
  const imageTexture = canvasTexture(1024, 620, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 620);
    g.addColorStop(0, look.image[0]);
    g.addColorStop(0.55, look.image[1]);
    g.addColorStop(1, look.image[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 620);
    const sun = ctx.createRadialGradient(760, 170, 0, 760, 170, 220);
    sun.addColorStop(0, "rgba(255,255,255,0.75)");
    sun.addColorStop(0.25, "rgba(255,255,255,0.35)");
    sun.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 1024, 620);
    ["rgba(255,255,255,0.18)", "rgba(255,255,255,0.26)"].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(0, 620);
      for (let x = 0; x <= 1024; x += 16) ctx.lineTo(x, 370 + i * 100 - Math.sin(x / (170 + i * 60) + i * 4) * (70 - i * 20));
      ctx.lineTo(1024, 620);
      ctx.fill();
    });
  }).texture;
  const thumbTexture = canvasTexture(256, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 256, 128);
    g.addColorStop(0, look.image[0]);
    g.addColorStop(1, look.image[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }).texture;

  const hotColor = new THREE.Color(look.hot);
  const colorOf: Record<Kind, string> = {
    logo: look.accent,
    link: look.link,
    heading: look.heading,
    text: look.text,
    accent: look.accent,
    image: "#ffffff",
    card: look.block,
  };
  const blocks = BLOCKS.map((spec, index) => {
    const holder = new THREE.Group();
    site.add(holder);
    const radius = spec.kind === "card" || spec.kind === "image" ? 0.06 : spec.h / 2;
    const base = surface(colorOf[spec.kind]);
    const face = new THREE.MeshBasicMaterial({ color: base.clone(), map: spec.kind === "image" ? imageTexture : null, transparent: true, opacity: 0, toneMapped: false });
    const side = new THREE.MeshBasicMaterial({ color: surface(look.blockSide), transparent: true, opacity: 0, toneMapped: false });
    holder.add(new THREE.Mesh(slab(spec.w, spec.h, radius, 0.018), [face, side]));
    const fades: THREE.MeshBasicMaterial[] = [face, side];

    if (spec.kind === "card") {
      // A small card: picture, title and a line of text.
      const inner: [number, number, number, number, THREE.Texture | null][] = [
        [0, 0.075, spec.w - 0.12, 0.24, thumbTexture],
        [-0.15, -0.11, spec.w - 0.42, 0.05, null],
        [-0.22, -0.19, spec.w - 0.56, 0.035, null],
      ];
      for (const [x, y, w, h, map] of inner) {
        const m = new THREE.MeshBasicMaterial({ color: map ? surface("#ffffff") : surface(look.cardInner), map, transparent: true, opacity: 0, toneMapped: false });
        const mesh = new THREE.Mesh(roundedPlane(w, h, Math.min(0.04, h / 2)), m);
        mesh.position.set(x, y, 0.02);
        holder.add(mesh);
        fades.push(m);
      }
    }

    const bracketMaterial = fatLine(dark ? glow(look.bracket, 1.1) : look.bracket, 2.2);
    const bracket = new LineSegments2(new LineSegmentsGeometry().setPositions(bracketPositions(spec.w, spec.h)), bracketMaterial);
    bracket.position.z = 0.03;
    holder.add(bracket);

    let tagMaterial: THREE.MeshBasicMaterial | null = null;
    if (spec.tag) {
      const label = spec.tag;
      const tw = 56 + label.length * 38;
      tagMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        map: canvasTexture(
          tw,
          92,
          (ctx) => {
            ctx.fillStyle = look.tag.fill;
            ctx.beginPath();
            ctx.roundRect(0, 0, tw, 92, 22);
            ctx.fill();
            ctx.fillStyle = look.tag.text;
            ctx.font = '600 54px "JetBrains Mono", ui-monospace, monospace';
            ctx.textBaseline = "middle";
            ctx.fillText(label, 28, 49);
          },
          true,
        ).texture,
      });
      const h = 0.1;
      const w = (h * tw) / 92;
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(w, h), tagMaterial);
      tag.position.set(-spec.w / 2 - 0.035 + w / 2, spec.h / 2 + 0.035 + h / 2 + 0.025, 0.032);
      holder.add(tag);
    }

    // On the page beneath: a shadow that spreads as the layer rises, and a dashed ghost of where it was.
    const shadowMaterial = new THREE.MeshBasicMaterial({ map: soft, color: look.shadow, transparent: true, opacity: 0, depthWrite: false });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMaterial);
    site.add(shadow);
    const ghostMaterial = fatLine(dark ? glow(look.bracket, 0.6) : look.bracket, 1.1, { dashed: true, dashSize: 0.035, gapSize: 0.03 });
    const ghost = new Line2(
      new LineGeometry().setPositions(roundedRectPoints(spec.w + 0.02, spec.h + 0.02, Math.min(radius, spec.h / 2), 5).flatMap((p) => [p.x, p.y, 0])),
      ghostMaterial,
    );
    ghost.computeLineDistances();
    ghost.position.set(spec.x, spec.y, PAGE_Z + 0.004);
    site.add(ghost);

    // Things render top to bottom; the hero image arrives last.
    const appear = spec.kind === "image" ? IMAGE_AT : 0.3 + (0.93 - spec.y) * 0.6 + index * 0.015;
    const scanned = SCAN_FROM + ((0.93 - spec.y) / 2.06) * SCAN_FOR;
    return { spec, holder, face, base, fades, bracketMaterial, tagMaterial, shadow, shadowMaterial, ghostMaterial, appear, scanned, lit: 0, y: spec.y };
  });
  const blockFor = (id: string) => blocks.find((b) => b.spec.id === id)!;
  const cta = blockFor("cta");

  /* ── The scan: a sheet of light slicing down through the page and its layers ── */
  const beam = new THREE.Group();
  site.add(beam);
  const fadeTexture = canvasTexture(4, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(255,255,255,1)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
  }).texture;
  // On the page: a wash trailing above the line.
  const washMaterial = new THREE.MeshBasicMaterial({ map: fadeTexture, color: glow(look.hot, 0.7), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending });
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(3.38, 0.5), washMaterial);
  wash.position.set(0, 0.25, PAGE_Z + 0.006);
  // The sheet itself, standing up off the page through the lifted layers, brightest at the page.
  const sheetMaterial = new THREE.MeshBasicMaterial({
    map: fadeTexture,
    color: glow(look.hot, 0.9),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    blending,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.85), sheetMaterial);
  sheet.rotation.x = Math.PI / 2;
  sheet.position.z = PAGE_Z + 0.425;
  const scanLineMaterial = fatLine(glow(look.hot, 2), 2.6);
  const scanLine = new Line2(new LineGeometry().setPositions([-1.78, 0, 0, 1.78, 0, 0]), scanLineMaterial);
  scanLine.position.z = PAGE_Z + 0.008;
  const caps = [-1.8, 1.8].map((x) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow(look.hot, 2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending }));
    s.position.set(x, 0, PAGE_Z + 0.01);
    s.scale.setScalar(0.32);
    beam.add(s);
    return s;
  });
  beam.add(wash, sheet, scanLine);

  /* ── A cursor that clicks the button (that interaction is what INP measures) ── */
  const cursorMaterial = new THREE.SpriteMaterial({
    map: canvasTexture(128, 128, (ctx) => {
      ctx.translate(30, 14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 84);
      ctx.lineTo(22, 64);
      ctx.lineTo(38, 98);
      ctx.lineTo(52, 92);
      ctx.lineTo(36, 58);
      ctx.lineTo(64, 58);
      ctx.closePath();
      ctx.fillStyle = dark ? "#ffffff" : "#0f172a";
      ctx.strokeStyle = dark ? "#0f172a" : "#ffffff";
      ctx.lineWidth = 7;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.fill();
    }).texture,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const cursor = new THREE.Sprite(cursorMaterial);
  cursor.center.set(0.25, 0.9);
  cursor.scale.setScalar(0.24);
  cursor.renderOrder = 10;
  site.add(cursor);
  const rippleMaterial = new THREE.MeshBasicMaterial({ color: glow(look.hot, 1.4), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending });
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 48), rippleMaterial);
  ripple.position.set(0.12, 0, 0.034);
  cta.holder.add(ripple);

  /* ── Requests: a few clean streams of light from servers behind the window ── */
  const STREAMS = small ? 4 : 7;
  const homes: [number, number, number][] = [
    [-5.6, 2.2, -3.2],
    [-4.8, -0.9, -2.2],
    [5.4, 2.6, -3.6],
    [5.2, -1.1, -2.4],
    [-3.2, 3.2, -4.6],
    [3.6, 3.4, -4.4],
    [0.6, -3.2, -3.6],
  ];
  const TYPES = ["#3b82f6", "#06b6d4", "#f59e0b", "#14b8a6", "#22c55e", "#38bdf8", "#60a5fa"];
  const nodeMaterial = new THREE.MeshPhysicalMaterial({
    color: dark ? "#1e293b" : "#ffffff",
    metalness: 0.2,
    roughness: 0.15,
    clearcoat: 1,
    emissive: look.stream,
    emissiveIntensity: dark ? 0.5 : 0.08,
  });
  const nodeGeometry = new THREE.SphereGeometry(0.11, 24, 24);
  const streams = homes.slice(0, STREAMS).map((home, i) => {
    const p = new THREE.Vector3(...home);
    const node = new THREE.Mesh(nodeGeometry, nodeMaterial);
    node.position.copy(p);
    world.add(node);
    const nodeGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow(TYPES[i], 0.9), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending }));
    nodeGlow.scale.setScalar(0.7);
    nodeGlow.position.copy(p);
    world.add(nodeGlow);
    const end = new THREE.Vector3(Math.max(-2.2, Math.min(2.2, p.x * 0.32)), p.y * 0.3, -0.25);
    const curve = new THREE.CubicBezierCurve3(
      p,
      p.clone().lerp(end, 0.35).add(new THREE.Vector3(0, 0.9, 0)),
      p.clone().lerp(end, 0.75).add(new THREE.Vector3(0, 0.4, -0.4)),
      end,
    );
    const material = fatLine(dark ? glow(look.stream, 0.5) : look.stream, 1.1);
    world.add(new Line2(new LineGeometry().setPositions(curve.getPoints(60).flatMap((v) => [v.x, v.y, v.z])), material));
    // Two comets per stream, each a bright head with a fading tail.
    const comets = [0, 0.5].map((phase) => {
      const parts = Array.from({ length: 6 }, (_, k) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow(TYPES[i], 1.8), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending }));
        s.scale.setScalar(0.26 * (1 - k * 0.14));
        world.add(s);
        return s;
      });
      return { parts, phase: phase + rand(0, 0.2) };
    });
    return { node, nodeGlow, curve, material, comets, at: 0.4 + i * 0.08, speed: rand(0.32, 0.45) };
  });

  /* ── The metric cards ── */
  const metrics = METRICS.map((m, i) => {
    const card = metricCard(m.name, m.full, look);
    const material = new THREE.MeshBasicMaterial({ map: card.texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const holder = new THREE.Group();
    holder.add(new THREE.Mesh(new THREE.PlaneGeometry(1.78, 0.73), material));
    holder.position.set(...m.pos);
    world.add(holder);
    // The leader: a dashed line of light from the card to what it measures, ending in a pulsing pin.
    const leaderMaterial = fatLine(dark ? glow(look.hot, 1.2) : look.hot, 1.8, { dashed: true, dashSize: 0.05, gapSize: 0.035 });
    const leader = new Line2(new LineGeometry().setPositions([0, 0, 0, 1, 0, 0]), leaderMaterial);
    leader.computeLineDistances();
    world.add(leader);
    const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: glow(look.hot, 1.8), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending }));
    world.add(pin);
    return { ...m, card, material, holder, leader, leaderMaterial, pin, home: new THREE.Vector3(...m.pos), at: 1.2 + i * 0.15, bob: rand(0, 10), active: 0 };
  });

  /* A soft shadow on the ground in light, so it all floats */
  if (look.ground > 0) {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 2.6),
      new THREE.MeshBasicMaterial({ map: soft, color: "#0f172a", transparent: true, opacity: look.ground, depthWrite: false }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.65;
    world.add(ground);
  }

  /* Dust */
  const DUST = small ? 90 : 180;
  const dustPositions = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) dustPositions.set([rand(-11, 11), rand(-6, 6), rand(-10, 2)], i * 3);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  scene.add(
    new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({ color: look.stream, size: 0.035, map: dot, transparent: true, opacity: dark ? 0.45 : 0.25, depthWrite: false, blending }),
    ),
  );

  /* ── Post: multisampled, so every edge stays smooth through the effects ── */
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: small ? 2 : 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  if (!small && look.bloom > 0) composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), look.bloom, 0.45, 0.88));
  const finish = new ShaderPass(FinishShader);
  finish.uniforms.uGrain.value = look.grain;
  finish.uniforms.uVignette.value = look.vignette;
  finish.uniforms.uFringe.value = 0.003;
  composer.addPass(finish);
  composer.addPass(new OutputPass());

  /* Size */
  let baseZ = 12;
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    for (const m of lineMaterials) m.resolution.set(w, h);
    camera.aspect = w / h;
    const usable = Math.max(0.4, 1 - 2 * options.focus);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    baseZ = Math.max(10.4 / (2 * Math.tan(fov / 2) * camera.aspect * usable), 6.4 / (2 * Math.tan(fov / 2)));
    if (options.focus) camera.setViewOffset(w, h, -options.focus * w, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    const height = 2 * 30 * Math.tan(fov / 2) * 1.25;
    flow.scale.set(height * camera.aspect * 1.6, height, 1);
    flowUniforms.uAspect.value = camera.aspect;
  };

  /* ── Each frame ── */
  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  let progress = 0;
  let shownProgress = 0;
  const tmp = new THREE.Vector3();
  const start = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  const URL_POINT = new THREE.Vector3(-0.45, 1.06, 0.09);

  const draw = (dt: number, time: number) => {
    const intro = (d: number, len = 1) => smooth((time - d) / len);
    const s = dt === 0 ? 1 : Math.min(1, dt * 2.5);

    // Entrance: the window rises and grows into place, settling with a slight overshoot.
    const grow = clamp01(time / 1.5);
    const back = 1 + 2.1 * Math.pow(grow - 1, 3) + 1.1 * Math.pow(grow - 1, 2);
    site.scale.setScalar(Math.max(0.001, back) * SITE_SCALE);
    site.position.y = (1 - smooth(time / 1.6)) * -0.8;
    haloMaterial.opacity = look.haloOpacity * intro(0.4, 1.2);
    rimMaterial.opacity = intro(0.3, 1);

    // Where we are in the loop: load → layout shift → scan → click → inspect → settle.
    const c = time < START ? 0 : (time - START) % LOOP;
    const shown = 1 - smooth((c - FADE_AT) / 0.6);
    const loading = smooth(c / 2.2) * (1 - smooth((c - 2.4) / 0.5));
    const layers = smooth((c - SCAN_FROM) / 1.8) * (1 - smooth((c - SETTLE_AT) / 1));

    const width = Math.max(0.001, smooth(c / 2.2) * 3.38);
    progressBar.scale.x = width;
    progressBar.position.set(-1.69 + width / 2, 0.94, PAGE_Z + 0.004);
    progressMaterial.opacity = c > 0.05 ? 1 - smooth((c - 2.3) / 0.4) : 0;

    for (const b of blocks) {
      const on = smooth((c - b.appear) / 0.4) * shown;
      b.y = b.spec.y;
      if (b.spec.kind === "card") b.y += (1 - smooth((c - SHIFT_AT) / 0.35)) * 0.17;
      b.lit = smooth((c - b.scanned) / 0.6) * (1 - smooth((c - SETTLE_AT - (b.spec.lift > 0.4 ? 0.2 : 0)) / 0.9));
      // The image flashes as it lands (the Largest Contentful Paint), the cards as they shift.
      const flash =
        b.spec.id === "image" ? windowed(c, IMAGE_AT, IMAGE_AT + 0.9, 0.2) : b.spec.kind === "card" ? windowed(c, SHIFT_AT, SHIFT_AT + 0.9, 0.2) : 0;
      const mark = Math.max(b.lit, flash) * on;
      const lift = smooth(b.lit) * b.spec.lift;
      b.holder.position.set(b.spec.x, b.y, PAGE_Z + 0.001 + lift);
      const press = b === cta ? 1 - 0.07 * windowed(c, CLICK_AT - 0.06, CLICK_AT + 0.16, 0.08) : 1;
      b.holder.scale.setScalar((0.96 + 0.04 * on) * press);
      for (const m of b.fades) m.opacity = on;
      // The sheet of light brightens each element as it passes.
      const touched = windowed(c, b.scanned - 0.15, b.scanned + 0.35, 0.15);
      b.face.color.copy(b.base).lerp(hotColor, touched * (dark ? 0.45 : 0.25));
      b.bracketMaterial.opacity = mark;
      if (b.tagMaterial) b.tagMaterial.opacity = mark;
      b.shadow.position.set(b.spec.x + lift * 0.18, b.y - lift * 0.35, PAGE_Z + 0.002);
      b.shadow.scale.set((b.spec.w + 0.12) * (1.35 + lift * 0.9), (b.spec.h + 0.12) * (1.35 + lift * 0.9), 1);
      b.shadowMaterial.opacity = on * look.shadowOpacity * clamp01(lift * 4) * (1 - lift * 0.6);
      b.ghostMaterial.opacity = on * clamp01(lift * 5) * 0.55;
      b.ghostMaterial.dashOffset = -time * 0.15;
    }

    const k = clamp01((c - SCAN_FROM) / SCAN_FOR);
    beam.position.y = 0.93 - smooth(k) * 2.06;
    const beamOn = windowed(c, SCAN_FROM - 0.15, SCAN_FROM + SCAN_FOR + 0.25, 0.3);
    washMaterial.opacity = beamOn * (dark ? 0.32 : 0.22);
    sheetMaterial.opacity = beamOn * (dark ? 0.22 : 0.14) * (0.4 + 0.6 * layers);
    scanLineMaterial.opacity = beamOn;
    caps.forEach((cap) => (cap.material.opacity = beamOn));

    // The cursor glides to the button and clicks it.
    const glide = smooth((c - 3.9) / 0.8);
    cursor.position.set(0.25 + (cta.spec.x + 0.12 - 0.25) * glide, -0.62 + (cta.y - 0.02 + 0.62) * glide, cta.holder.position.z + 0.05);
    cursorMaterial.opacity = windowed(c, 3.7, 5.8, 0.3) * shown;
    const r = clamp01((c - CLICK_AT) / 0.7);
    ripple.scale.setScalar(1 + r * 4);
    rippleMaterial.opacity = c > CLICK_AT ? (1 - r) * 0.9 : 0;

    // The page turns as its layers come apart, so you can see the depth.
    site.rotation.y = -0.2 - 0.32 * layers;
    site.rotation.x = 0.04 + 0.16 * layers;

    // Requests stream in, busiest while the page loads.
    for (const st of streams) {
      const on = intro(st.at, 0.8);
      st.node.scale.setScalar(Math.max(0.001, on));
      (st.nodeGlow.material as THREE.SpriteMaterial).opacity = on * (0.35 + 0.4 * loading);
      st.material.opacity = on * (dark ? 0.3 : 0.22) * (0.55 + 0.45 * loading);
      for (const comet of st.comets) {
        const head = (comet.phase + time * st.speed * (1 + 0.8 * loading)) % 1;
        comet.parts.forEach((part, j) => {
          const t = head - j * 0.018;
          if (t < 0) {
            part.material.opacity = 0;
            return;
          }
          part.position.copy(st.curve.getPoint(smooth(t)));
          part.material.opacity = on * Math.sin(t * Math.PI) * (1 - j * 0.16) * (0.45 + 0.55 * loading);
        });
      }
    }

    // The metric cards float beside the window, face the viewer, and point at what they measure.
    site.updateMatrixWorld(true);
    world.updateMatrixWorld();
    for (const m of metrics) {
      const on = intro(m.at, 1.1);
      const status = time < START ? "waiting" : statusOf(m.target, c);
      m.card.setStatus(status);
      m.holder.position.copy(m.home).multiplyScalar(0.7 + 0.3 * on);
      m.holder.position.y += Math.sin(time * 0.7 + m.bob) * 0.07;
      m.holder.quaternion.copy(camera.quaternion);
      m.material.opacity = on;

      if (m.target === "url") {
        tmp.copy(URL_POINT);
        site.localToWorld(tmp);
      } else {
        tmp.set(0, 0, 0.03);
        blockFor(m.target).holder.localToWorld(tmp);
      }
      world.worldToLocal(tmp);
      const wanted = status === "measuring" ? 1 : m.target !== "url" ? blockFor(m.target).lit * 0.8 : 0;
      m.active += (wanted * shown - m.active) * (dt === 0 ? 1 : Math.min(1, dt * 5));
      const a = m.active * on;
      m.holder.scale.setScalar(Math.max(0.001, on * (1 + 0.05 * a)));

      const from = m.holder.position;
      start.set(from.x + Math.sign(tmp.x - from.x) * 0.89, from.y, from.z);
      dir.subVectors(tmp, start);
      const length = Math.max(0.001, dir.length());
      m.leader.position.copy(start);
      m.leader.quaternion.setFromUnitVectors(X_AXIS, dir.normalize());
      m.leader.scale.set(length, 1, 1);
      m.leaderMaterial.opacity = a * 0.9;
      m.leaderMaterial.dashScale = length;
      m.leaderMaterial.dashOffset = -time * 0.6;
      m.pin.position.copy(tmp);
      m.pin.scale.setScalar(0.22 + Math.sin(time * 5) * 0.04);
      m.pin.material.opacity = a;
    }

    // Pointer lean, idle drift, and the scroll: as the hero leaves, the camera rises and closes in.
    lean.x += (pointer.x - lean.x) * s;
    lean.y += (pointer.y - lean.y) * s;
    shownProgress += (progress - shownProgress) * s;
    world.rotation.y = lean.x * 0.2 + Math.sin(time * 0.13) * 0.06 + shownProgress * 0.45;
    world.rotation.x = -lean.y * 0.12 + shownProgress * 0.2;
    world.position.y = Math.sin(time * 0.5) * 0.04;
    const dolly = (1 - 0.06 * layers) * (1 - 0.26 * smooth(shownProgress));
    camera.position.set(lean.x * 0.35, 0.3 + lean.y * 0.22 + shownProgress * 1.1, baseZ * dolly * (1.3 - 0.3 * intro(0, 2.2)));
    camera.lookAt(0, shownProgress * 0.4, 0);

    for (let i = 0; i < DUST; i++) {
      const y = dustPositions[i * 3 + 1] + dt * 0.08;
      dustPositions[i * 3 + 1] = y > 6 ? -6 : y;
    }
    dustGeometry.attributes.position.needsUpdate = true;

    flowUniforms.uTime.value = time;
    finish.uniforms.uTime.value = time % 10;
    composer.render(dt);
  };

  // For reduced motion: one still frame, mid-inspection, layers apart and the cards pointing.
  const STILL = START + 6.4;
  const observer = new ResizeObserver(() => {
    resize();
    if (reduced) draw(0, STILL);
  });
  observer.observe(canvas);
  resize();

  const loop = renderLoop(draw, reduced);
  if (reduced) draw(0, STILL);
  else loop.start();

  return {
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    setProgress(p) {
      progress = clamp01(p);
      if (reduced) draw(0, STILL);
    },
    setPaused(paused) {
      loop.setPaused(paused);
    },
    dispose() {
      loop.dispose();
      observer.disconnect();
      disposeGroup(scene);
      soft.dispose();
      composer.dispose();
      target.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
