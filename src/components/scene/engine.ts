// The calm 3D background behind the dashboard pages: BLUEPRINT.
// Wireframe web pages float in a light, blueprint-like space, and a soft blue scan line keeps
// sweeping across them. Each page lights up as the scan passes, like PerfScope reading it.
// Loaded lazily (see BackgroundScene.tsx), so Three.js never delays the page itself.
import * as THREE from "three";
import { disposeGroup, glowTexture, rand, renderLoop, roundedRectPoints, smooth } from "./threeUtils";

interface Options {
  /** Phone-sized screen: fewer objects and a lower resolution, to stay smooth */
  small: boolean;
  /** The visitor asked their system for less motion: draw a still frame, never animate */
  reduced: boolean;
  theme: "light" | "dark";
}

export interface Engine {
  /** Pointer position from -1 to 1 on each axis, for the gentle camera parallax */
  setPointer: (x: number, y: number) => void;
  dispose: () => void;
}

// Per theme: the page background (--bg) everything fades into, the wireframes' resting and lit
// colours, the floor grid, the specks, and the scan line.
const LOOKS = {
  light: { bg: "#f4f5fa", idle: "#b3bdd6", lit: "#4f46e5", grid: ["#cfd5e6", "#e1e5ef"], dust: "#6366f1", scan: "79,70,229", scanAlpha: 0.05 },
  dark: { bg: "#06070f", idle: "#252b4d", lit: "#8b93ff", grid: ["#1b2040", "#10142a"], dust: "#818cf8", scan: "129,140,248", scanAlpha: 0.05 },
} as const;

/** A web page's wireframe: the window, its top bar, header, hero, text lines and three cards. */
function pageWireframe(): THREE.Vector3[] {
  const W = 4;
  const H = 2.6;
  const points: THREE.Vector3[] = [];
  const loop = (pts: THREE.Vector3[], dx = 0, dy = 0) => {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      points.push(new THREE.Vector3(a.x + dx, a.y + dy, 0), new THREE.Vector3(b.x + dx, b.y + dy, 0));
    }
  };
  const line = (x1: number, y1: number, x2: number, y2: number) => points.push(new THREE.Vector3(x1, y1, 0), new THREE.Vector3(x2, y2, 0));
  loop(roundedRectPoints(W, H, 0.12, 3));
  line(-W / 2, H / 2 - 0.3, W / 2, H / 2 - 0.3);
  loop(roundedRectPoints(1.7, 0.85, 0.06, 2), 0.95, 0.35);
  [0, 1, 2].forEach((i) => line(-1.8, 0.65 - i * 0.22, -0.4 - (i % 2) * 0.4, 0.65 - i * 0.22));
  [-1.3, 0, 1.3].forEach((x) => loop(roundedRectPoints(1.1, 0.6, 0.05, 2), x, -0.75));
  return points;
}

/** Starts the background on `canvas`. Throws if the browser can't do WebGL. */
export function createEngine(canvas: HTMLCanvasElement, options: Options): Engine {
  const { small, reduced } = options;
  const look = LOOKS[options.theme];
  const IDLE = new THREE.Color(look.idle);
  const LIT = new THREE.Color(look.lit);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(look.bg, 14, 46);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  camera.position.set(0, 1.5, 16);
  const pointer = { x: 0, y: 0 };

  const group = new THREE.Group();
  // Mostly off to the right, where the dashboard's content is lightest.
  group.position.x = small ? 0 : 4;
  scene.add(group);

  // A blueprint floor stretching into the distance.
  const grid = new THREE.GridHelper(140, 70, look.grid[0], look.grid[1]);
  grid.position.y = -6;
  group.add(grid);

  // Floating wireframe pages.
  const wireframe = pageWireframe();
  const COUNT = small ? 6 : 12;
  const pages = Array.from({ length: COUNT }, () => {
    const material = new THREE.LineBasicMaterial({ color: IDLE.clone(), transparent: true, opacity: 0.55 });
    const mesh = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wireframe), material);
    mesh.position.set(rand(-22, 22), rand(-4, 9), rand(-28, -2));
    mesh.rotation.set(rand(-0.15, 0.15), rand(-0.5, 0.5), rand(-0.08, 0.08));
    mesh.scale.setScalar(rand(0.8, 1.4));
    group.add(mesh);
    return { mesh, material, lit: 0, speed: rand(0.15, 0.35), spin: rand(-0.03, 0.03) };
  });

  // The scan: a tall sheet of soft blue light with a bright edge, sweeping left to right.
  const scanTexture = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 4;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, `rgba(${look.scan},0)`);
    g.addColorStop(0.85, `rgba(${look.scan},${look.scanAlpha})`);
    g.addColorStop(1, `rgba(${look.scan},0.28)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(4, 30), new THREE.MeshBasicMaterial({ map: scanTexture, transparent: true, depthWrite: false, fog: false }));
  scan.position.z = -10;
  scan.geometry.translate(-2, 0, 0); // the bright edge leads
  group.add(scan);

  // Specks of light drifting upward.
  const DUST = small ? 60 : 140;
  const dustPositions = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) dustPositions.set([rand(-26, 26), rand(-6, 12), rand(-28, 2)], i * 3);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  group.add(new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: look.dust, size: 0.18, map: glowTexture(), transparent: true, opacity: 0.6, depthWrite: false })));

  const SWEEP = 11; // seconds per pass
  const FROM = -32;
  const TO = 32;

  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  resize();

  const draw = (dt: number, time: number) => {
    const x = FROM + ((time % SWEEP) / SWEEP) * (TO - FROM);
    scan.position.x = x;
    for (const p of pages) {
      // A page lights up blue as the scan's edge passes it, then fades back.
      if (Math.abs(p.mesh.position.x - x) < 1.5) p.lit = 1;
      p.lit = Math.max(0, p.lit - dt * 0.6);
      p.material.color.copy(IDLE).lerp(LIT, smooth(p.lit));
      p.material.opacity = 0.5 + 0.4 * p.lit;
      p.mesh.position.y += p.speed * dt;
      p.mesh.rotation.y += p.spin * dt;
      if (p.mesh.position.y > 11) p.mesh.position.y = -5;
    }
    for (let i = 0; i < DUST; i++) {
      const y = dustPositions[i * 3 + 1] + dt * 0.3;
      dustPositions[i * 3 + 1] = y > 12 ? -6 : y;
    }
    dustGeometry.attributes.position.needsUpdate = true;

    const k = dt === 0 ? 1 : Math.min(1, dt * 2);
    camera.position.x += (pointer.x * 1.2 - camera.position.x) * k;
    camera.position.y += (1.5 + pointer.y * 0.8 - camera.position.y) * k;
    camera.lookAt(0, 0.5, 0);
    renderer.render(scene, camera);
  };
  const loop = renderLoop(draw, reduced);
  if (reduced) draw(0, SWEEP * 0.4);
  else loop.start();

  const onResize = () => {
    resize();
    if (reduced) draw(0, SWEEP * 0.4);
  };
  window.addEventListener("resize", onResize);

  return {
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    dispose() {
      loop.dispose();
      window.removeEventListener("resize", onResize);
      disposeGroup(scene);
      renderer.dispose();
    },
  };
}
