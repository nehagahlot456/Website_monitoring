// PRISM GAUGE — the login and sign-up hero.
//
// One object, made well: PerfScope's 0–100 score gauge, cut from glass. Inside it glow
// Lighthouse's three real bands (poor 0–49, needs work 50–89, good 90–100). A comet of light keeps
// sweeping along the scale, lighting each band as it passes — a measurement being taken — and
// glass tiles for the lab metrics drift around it. Behind it all, light flows slowly.
//
// It never shows a result: the sweep runs the whole scale and never stops on a number.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { FinishShader, FLOW_FRAGMENT, FLOW_VERTEX } from "./shaders";
import { chipTexture, clamp01, disposeGroup, glowTexture, rand, renderLoop, smooth } from "./threeUtils";

export interface GaugeOptions {
  theme: "light" | "dark";
  small: boolean;
  reduced: boolean;
  /** Moves the gauge right by this fraction of the width (room for the login panel on the left) */
  focus: number;
}

export interface GaugeScene {
  setPointer: (x: number, y: number) => void;
  setPaused: (paused: boolean) => void;
  dispose: () => void;
}

// Lighthouse's score bands: where each starts and ends on the 0–1 scale, and its colour.
const BANDS: [number, number, string][] = [
  [0, 0.49, "#ef4444"],
  [0.5, 0.89, "#f59e0b"],
  [0.9, 1, "#22c55e"],
];
const METRICS: [string, string][] = [
  ["FCP", "First Contentful Paint"],
  ["LCP", "Largest Contentful Paint"],
  ["CLS", "Cumulative Layout Shift"],
  ["INP", "Interaction to Next Paint"],
  ["TBT", "Total Blocking Time"],
];

/** The gauge runs 270°, clockwise from bottom-left, like Lighthouse's. */
const gaugeAngle = (u: number) => THREE.MathUtils.degToRad(225 - u * 270);

const LOOKS = {
  dark: {
    base: "#020409",
    flow: ["#1e3a8a", "#0e7490", "#134e4a"],
    flowStrength: 0.42,
    env: 0.9,
    bloom: 0.75,
    glassTint: "#bfe3ff",
    bandBoost: 2.4,
    tick: "#9fb3d1",
    chipText: "#ffffff",
    chipSub: "rgba(191,219,254,0.8)",
    chipFill: "rgba(8,14,28,0.62)",
    dust: ["#bfdbfe", 0.55] as [string, number],
    grain: 0.022,
    vignette: 0.55,
  },
  light: {
    base: "#eef3fa",
    flow: ["#93c5fd", "#67e8f9", "#a7f3d0"],
    flowStrength: 0.55,
    env: 1.15,
    // No bloom on the light stage: white surfaces would glow over the dark text.
    bloom: 0,
    glassTint: "#e0f2fe",
    bandBoost: 1.15,
    tick: "#64748b",
    chipText: "#0a0f1c",
    chipSub: "rgba(70,83,107,0.9)",
    chipFill: "rgba(255,255,255,0.72)",
    dust: ["#60a5fa", 0.35] as [string, number],
    grain: 0.016,
    vignette: 0.2,
  },
};

export function createGaugeScene(canvas: HTMLCanvasElement, options: GaugeOptions): GaugeScene {
  const { small, reduced } = options;
  const dark = options.theme === "dark";
  const look = dark ? LOOKS.dark : LOOKS.light;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.25 : 1.75));
  // Neutral tone mapping keeps colours true (ACES would wash out the text and the light theme).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(look.base);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0.3, 11);
  scene.add(camera);

  // Studio light reflected in the glass.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  scene.environmentIntensity = look.env;
  const key = new THREE.DirectionalLight("#ffffff", dark ? 1.4 : 2);
  key.position.set(-4, 6, 6);
  scene.add(key, new THREE.AmbientLight("#ffffff", dark ? 0.25 : 0.6));

  /* The flowing light, on a plane that always fills the camera's view */
  const flowUniforms = {
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uStrength: { value: look.flowStrength },
    uBase: { value: new THREE.Color(look.base) },
    uC1: { value: new THREE.Color(look.flow[0]) },
    uC2: { value: new THREE.Color(look.flow[1]) },
    uC3: { value: new THREE.Color(look.flow[2]) },
    uCenter: { value: new THREE.Vector2(0.62, 0.52) },
  };
  const flow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({ uniforms: flowUniforms, vertexShader: FLOW_VERTEX, fragmentShader: FLOW_FRAGMENT, depthWrite: false }),
  );
  flow.position.z = -30;
  flow.renderOrder = -1;
  camera.add(flow);

  /* The gauge */
  const R = 2.25;
  const gauge = new THREE.Group();
  scene.add(gauge);

  const glass = new THREE.Mesh(
    new THREE.TorusGeometry(R, 0.34, small ? 32 : 64, small ? 160 : 320, THREE.MathUtils.degToRad(270)),
    new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      metalness: 0,
      roughness: 0.05,
      transmission: 1,
      thickness: 0.55,
      ior: 1.5,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      attenuationColor: new THREE.Color(look.glassTint),
      attenuationDistance: 3,
      iridescence: 0.4,
      iridescenceIOR: 1.3,
      specularIntensity: 1,
    }),
  );
  glass.rotation.z = gaugeAngle(1);
  gauge.add(glass);

  // Lighthouse's bands, glowing inside the glass.
  const bands = BANDS.map(([from, to, color]) => {
    // Opaque on purpose: the glass only refracts opaque things behind it.
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.base), toneMapped: false });
    const mesh = new THREE.Mesh(
      new THREE.TorusGeometry(R, 0.065, 16, 160, THREE.MathUtils.degToRad((to - from) * 270 - 2.2)),
      material,
    );
    mesh.rotation.z = gaugeAngle(to) + THREE.MathUtils.degToRad(1.1);
    gauge.add(mesh);
    return { material, base: new THREE.Color(color), from, to };
  });

  // Fine tick marks around the outside, longer at 0, 50, 90 and 100.
  const tickMaterial = new THREE.MeshStandardMaterial({ color: look.tick, metalness: 0.8, roughness: 0.3, transparent: true, opacity: 0 });
  const ticks = Array.from({ length: 41 }, (_, i) => {
    const u = i / 40;
    const major = i === 0 || i === 20 || i === 36 || i === 40;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(major ? 0.32 : 0.14, major ? 0.035 : 0.022, 0.02), tickMaterial);
    const a = gaugeAngle(u);
    const r = R + 0.62 + (major ? 0.09 : 0);
    tick.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    tick.rotation.z = a;
    gauge.add(tick);
    return tick;
  });

  // The comet of light that sweeps the scale, with a fading trail.
  const glowMap = glowTexture();
  const TRAIL = 14;
  const comet = Array.from({ length: TRAIL }, (_, i) => {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowMap, color: new THREE.Color("#ffffff"), transparent: true, opacity: 0, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false }),
    );
    sprite.scale.setScalar((i === 0 ? 0.9 : 0.55) * (1 - i / TRAIL) + 0.1);
    gauge.add(sprite);
    return sprite;
  });

  // A soft light in the gauge's heart.
  const heart = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture("rgba(96,165,250,0.6)", "rgba(37,99,235,0.15)"), transparent: true, opacity: 0, depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending }),
  );
  heart.scale.setScalar(5.5);
  heart.position.z = -0.6;
  gauge.add(heart);

  /* The lab metrics, as glass tiles drifting around the gauge */
  const chipGlass = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.12,
    transmission: 1,
    thickness: 0.3,
    ior: 1.45,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    attenuationColor: new THREE.Color(look.glassTint),
    attenuationDistance: 2,
  });
  const chipGeometry = new RoundedBoxGeometry(1.5, 0.56, 0.07, 4, 0.12);
  const chips = METRICS.map(([name, full], i) => {
    const holder = new THREE.Group();
    const slab = new THREE.Mesh(chipGeometry, chipGlass);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.5625),
      new THREE.MeshBasicMaterial({ map: chipTexture(name, full, { fill: look.chipFill, text: look.chipText, sub: look.chipSub }), transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    label.position.z = 0.04;
    holder.add(slab, label);
    scene.add(holder);
    return { holder, label, phase: (i / METRICS.length) * Math.PI * 2, bob: rand(0, 10) };
  });

  /* Dust in the light */
  const DUST = small ? 120 : 260;
  const dustPositions = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) dustPositions.set([rand(-9, 9), rand(-5, 5), rand(-8, 3)], i * 3);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  scene.add(
    new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({ color: look.dust[0], size: 0.045, map: glowMap, transparent: true, opacity: look.dust[1], depthWrite: false, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending }),
    ),
  );

  /* Post: bloom on the glowing bands, then the lens finish */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!small && look.bloom > 0) composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), look.bloom, 0.5, 0.9));
  const finish = new ShaderPass(FinishShader);
  finish.uniforms.uGrain.value = look.grain;
  finish.uniforms.uVignette.value = look.vignette;
  composer.addPass(finish);
  composer.addPass(new OutputPass());

  /* Size: the gauge and its orbit always fit, beside the login panel */
  const view = { w: 1, h: 1 };
  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    view.w = w;
    view.h = h;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    const usable = Math.max(0.4, 1 - 2 * options.focus);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const distance = Math.max(10.5 / (2 * Math.tan(fov / 2) * camera.aspect * usable), 7.4 / (2 * Math.tan(fov / 2)));
    camera.position.z = distance;
    if (options.focus) camera.setViewOffset(w, h, -options.focus * w, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // The flow plane fills the view at its depth.
    const height = 2 * 30 * Math.tan(fov / 2) * 1.25;
    flow.scale.set(height * camera.aspect * 1.6, height, 1);
    flowUniforms.uAspect.value = camera.aspect;
  };

  /* Each frame */
  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  const SWEEP = 6.4; // seconds per pass of the comet
  const color = new THREE.Color();
  const bandColor = new THREE.Color();
  const v = new THREE.Vector3();

  const frame = (dt: number, time: number) => {
    // The entrance: the gauge turns in, bands light one by one, ticks and tiles arrive.
    const intro = (d: number, len = 1) => smooth((time - d) / len);
    const enter = intro(0, 2.2);
    gauge.scale.setScalar(0.82 + 0.18 * enter);
    tickMaterial.opacity = intro(0.9, 1.2) * 0.85;
    ticks.forEach((tick, i) => {
      tick.scale.y = 0.2 + 0.8 * intro(0.9 + i * 0.02, 0.4);
    });
    heart.material.opacity = intro(0.4, 2) * (dark ? 0.55 : 0.35) * (0.9 + 0.1 * Math.sin(time * 1.3));

    // The comet: sweeps the scale, eased, then rests a moment before the next pass.
    const k = ((time - 2.2) % SWEEP + SWEEP) % SWEEP;
    const travel = clamp01(k / (SWEEP * 0.62));
    const u = travel < 0.5 ? 4 * travel ** 3 : 1 - Math.pow(-2 * travel + 2, 3) / 2;
    const cometOn = time > 2.2 ? smooth(k / 0.4) * (1 - smooth((k - SWEEP * 0.66) / 0.6)) : 0;
    comet.forEach((sprite, i) => {
      const ui = Math.max(0, u - i * 0.012);
      const a = gaugeAngle(ui);
      sprite.position.set(Math.cos(a) * R, Math.sin(a) * R, 0.36);
      const band = BANDS.find(([, to]) => ui <= to + 0.005) ?? BANDS[2];
      sprite.material.color.set(i === 0 ? "#ffffff" : band[2]);
      sprite.material.opacity = cometOn * (1 - i / TRAIL) * (dark ? 1 : 0.85);
    });

    // Each band glows brighter as the comet passes through it.
    bands.forEach((b, i) => {
      const lit = u >= b.from && u <= b.to + 0.02 ? cometOn : 0;
      const target = (0.6 + 0.8 * lit) * look.bandBoost;
      // Fades in from the background colour as the gauge appears.
      bandColor.copy(b.base).multiplyScalar(target);
      color.set(look.base).lerp(bandColor, intro(0.5 + i * 0.35, 0.7));
      b.material.color.lerp(color, Math.min(1, dt * 6 || 1));
    });

    // Tiles drift on a tilted orbit, always facing the viewer.
    chips.forEach((c, i) => {
      const a = c.phase + time * 0.12;
      const arrive = intro(1.2 + i * 0.15, 1.2);
      const radius = 3.85 + (1 - arrive) * 2.5;
      c.holder.position.set(Math.cos(a) * radius, Math.sin(a) * 1.35 + 0.15 + Math.sin(time * 0.8 + c.bob) * 0.08, Math.sin(a) * 1.6 - 0.4);
      c.holder.quaternion.copy(camera.quaternion);
      c.holder.scale.setScalar(arrive + 0.001);
      (c.label.material as THREE.MeshBasicMaterial).opacity = arrive;
      // Tiles behind the gauge dim a little, for depth.
      c.holder.getWorldPosition(v);
      // (Dark stage only: on the light one, dimming would turn the dark text grey.)
      if (dark) (c.label.material as THREE.MeshBasicMaterial).opacity *= 0.7 + 0.3 * smooth((v.z + 2) / 2.5);
    });

    // The whole gauge leans toward the pointer and floats.
    const s = dt === 0 ? 1 : Math.min(1, dt * 2.5);
    lean.x += (pointer.x - lean.x) * s;
    lean.y += (pointer.y - lean.y) * s;
    gauge.rotation.y = (1 - enter) * -0.9 + lean.x * 0.35 + Math.sin(time * 0.35) * 0.06;
    gauge.rotation.x = -lean.y * 0.22 + Math.sin(time * 0.27) * 0.04;
    gauge.position.y = Math.sin(time * 0.6) * 0.06;
    camera.position.x = lean.x * 0.35;
    camera.position.y = 0.3 + lean.y * 0.2;
    camera.lookAt(0, 0, 0);

    for (let i = 0; i < DUST; i++) {
      const y = dustPositions[i * 3 + 1] + dt * 0.12;
      dustPositions[i * 3 + 1] = y > 5 ? -5 : y;
    }
    dustGeometry.attributes.position.needsUpdate = true;

    flowUniforms.uTime.value = time;
    finish.uniforms.uTime.value = time % 10;
    composer.render(dt);
  };

  const observer = new ResizeObserver(() => {
    resize();
    if (reduced) frame(0, 5.8);
  });
  observer.observe(canvas);
  resize();

  const loop = renderLoop(frame, reduced);
  if (reduced) frame(0, 5.8); // one still frame: the gauge in place, the comet mid-sweep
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
      disposeGroup(scene);
      composer.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
