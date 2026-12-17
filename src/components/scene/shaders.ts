// Shaders shared by the 3D scenes: the slowly flowing light behind them, and the lens finish
// (film grain, vignette and a hint of colour fringing) applied after rendering.

/* Flowing light behind everything: domain-warped noise, slowly drifting. */
export const FLOW_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const FLOW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform float uStrength;
  uniform vec3 uBase;
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uC3;
  uniform vec2 uCenter;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 1.7;
    float t = uTime * 0.045;
    vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
    vec2 r = vec2(fbm(p + 3.5 * q + vec2(1.7, 9.2) + t * 1.4), fbm(p + 3.5 * q + vec2(8.3, 2.8) - t));
    float f = fbm(p + 3.5 * r);
    vec3 col = uBase;
    col = mix(col, uC1, clamp(f * f * 1.8, 0.0, 1.0) * uStrength);
    col = mix(col, uC2, clamp(length(q) * 0.55 - 0.1, 0.0, 1.0) * uStrength * 0.65);
    col = mix(col, uC3, clamp(r.x * r.x - 0.1, 0.0, 1.0) * uStrength * 0.45);
    // Brightest behind the subject (uCenter), falling away to the edges.
    float glow = smoothstep(1.25, 0.15, length((vUv - uCenter) * vec2(uAspect, 1.0) * 0.9));
    gl_FragColor = vec4(mix(uBase, col, glow), 1.0);
  }
`;

/* The lens finish: film grain, a vignette, and a hint of colour fringing toward the edges. */
export const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.04 }, uVignette: { value: 0.4 }, uFringe: { value: 0.012 } },
  vertexShader: FLOW_VERTEX,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uFringe;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      float edge = dot(d, d);
      vec2 shift = d * edge * uFringe;
      vec4 c = texture2D(tDiffuse, vUv);
      c.r = texture2D(tDiffuse, vUv + shift).r;
      c.b = texture2D(tDiffuse, vUv - shift).b;
      c.rgb *= 1.0 - uVignette * smoothstep(0.12, 0.65, edge * 1.6);
      c.rgb += (hash(floor(vUv * vec2(1600.0, 900.0))) - 0.5) * uGrain;
      gl_FragColor = c;
    }
  `,
};
