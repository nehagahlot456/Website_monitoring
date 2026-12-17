// Small helpers shared by the 3D scenes (engine.ts and scanStage.ts).
import * as THREE from "three";

export const rand = (min: number, max: number) => min + Math.random() * (max - min);
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0 → 1 with soft ends (smoothstep). */
export const smooth = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** 1 inside [from, to], fading in and out over `fade` seconds at each end. */
export const windowed = (t: number, from: number, to: number, fade = 0.35) =>
  smooth((t - from) / fade) * (1 - smooth((t - (to - fade)) / fade));

/** A soft round glow, so points and halos look like light instead of hard shapes. */
export function glowTexture(inner = "rgba(255,255,255,1)", mid = "rgba(255,255,255,0.6)"): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.3, mid);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The outline of a rounded rectangle centred on its origin, as points for a line. */
export function roundedRectPoints(w: number, h: number, r: number, segments = 6): THREE.Vector3[] {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s.getPoints(segments).map((p) => new THREE.Vector3(p.x, p.y, 0));
}

/** Frees a scene's GPU memory: geometries, materials and their textures. */
export function disposeGroup(group: THREE.Object3D) {
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const m of materials) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
  });
}

/**
 * A render loop that pauses in hidden tabs (and whenever `setPaused(true)`, e.g. scrolled out of
 * view), and never runs at all for visitors who asked for reduced motion.
 */
export function renderLoop(draw: (dt: number, time: number) => void, reduced: boolean, startTime = 0) {
  let frame = 0;
  let time = startTime;
  let last = performance.now();
  let paused = false;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    draw(dt, time);
    frame = requestAnimationFrame(loop);
  };
  const start = () => {
    if (reduced || frame || paused || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  // Nobody sees a hidden tab, so it shouldn't use the processor or battery.
  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVisibility);
  return {
    start,
    setPaused(value: boolean) {
      paused = value;
      if (paused) stop();
      else start();
    },
    dispose() {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

/**
 * A metric's label for a glass tile (640×240 canvas): the short name large, the full name under it.
 * Repainted once web fonts have loaded.
 */
export function chipTexture(name: string, full: string, colors: { fill: string; text: string; sub: string }): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 240;
  const ctx = canvas.getContext("2d")!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const paint = () => {
    ctx.clearRect(0, 0, 640, 240);
    ctx.fillStyle = colors.fill;
    ctx.beginPath();
    ctx.roundRect(4, 4, 632, 232, 54);
    ctx.fill();
    ctx.textBaseline = "middle";
    ctx.fillStyle = colors.text;
    ctx.font = '700 104px "Space Grotesk", Inter, sans-serif';
    ctx.fillText(name, 48, 100);
    ctx.fillStyle = colors.sub;
    ctx.font = "600 38px Inter, sans-serif";
    ctx.fillText(full, 52, 180);
    texture.needsUpdate = true;
  };
  paint();
  document.fonts?.ready.then(paint);
  return texture;
}
