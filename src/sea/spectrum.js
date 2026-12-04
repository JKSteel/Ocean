// ═══════════════════════════════════════════════════════════════════
//  WIND-SEA SPECTRUM  —  shared by the GPU cascades and the CPU copy
// ═══════════════════════════════════════════════════════════════════
// The sea is a sum of plane waves whose amplitudes come from a JONSWAP
// spectrum (fetch-limited wind sea) with a frequency-dependent directional
// spread. Three FFT cascades of different tile sizes each own one band of
// wavenumbers, so together they cover 420 m swells down to 8 cm ripples
// without counting any wave twice.
//
// Everything that decides a wave's amplitude or phase lives here, in one
// JS version and one GLSL version that must stay identical — the boat's
// physics (cpu.js) and the drawn sea (gpu.js) are the same sea only while
// they agree.
import { mulberry32 } from '../props/mega/builder.js';

export const G = 9.81;
export const N = 256;                  // GPU texels per cascade side
export const FETCH = 60000;            // metres of open water upwind
export const CHOP = 0.9;               // horizontal displacement: sharper crests
export const REPEAT = 400;             // seconds: frequencies are quantised so the sea loops

// Tile sizes in metres; deliberately not multiples of each other, so their
// repeats never line up. Each cascade's band starts where its tile holds six
// cycles of the band's longest wave, which keeps the tiling hard to spot.
const SIZES = [420, 61, 9.7];
export const CASCADES = SIZES.map((L, i) => ({
  L,
  kLo: i === 0 ? 0 : 6 * 2 * Math.PI / L,
  kHi: i + 1 < SIZES.length ? 6 * 2 * Math.PI / SIZES[i + 1] : Infinity,
}));

// Gaussian noise per cascade: two pairs (RGBA) per texel. Seeded, so the
// CPU can read exactly what the GPU is given.
export const noise = CASCADES.map((_, c) => {
  const rng = mulberry32(0x9e3779b9 ^ (c * 0x85ebca6b));
  const a = new Float32Array(N * N * 4);
  for (let i = 0; i < a.length; i += 2) {
    const u = Math.max(1e-9, rng()), v = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    a[i] = r * Math.cos(2 * Math.PI * v);
    a[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return a;
});

// Sea state from the (smoothed) wind: JONSWAP's fetch-limited fits.
export const params = { alpha: 0, wp: 1, angle: 0, scale: 1, sp: 10 };
export function setSeaState(U, angle, scale) {
  U = Math.max(U, 0.5);
  params.alpha = 0.076 * Math.pow(U * U / (FETCH * G), 0.22);
  params.wp = 22 * Math.pow(G * G / (U * FETCH), 1 / 3);
  params.angle = angle;          // direction the waves travel toward
  params.scale = scale;          // the "Wave height" setting
  // Peak spread s_p = 11.5 (c_p/U)^2.5: a young sea (wind outrunning its
  // waves) is short-crested, an older one long-crested.
  params.sp = 11.5 * Math.pow((G / params.wp) / U, 2.5);
}

const W0 = 2 * Math.PI / REPEAT;
export function omega(k) { return Math.max(W0, Math.floor(Math.sqrt(G * k) / W0) * W0); }

// Amplitude of one mode, sqrt(S(k)·Δk²/2): a mode and its mirror are
// independent, so the surface variance comes out as Σ S(k)Δk².
export function amplitude(kx, kz, L, kLo, kHi) {
  const k = Math.hypot(kx, kz);
  if (k < 1e-6 || k < kLo || k >= kHi) return 0;
  const { alpha, wp, angle, scale, sp } = params;
  const w = Math.sqrt(G * k);
  // JONSWAP, peak enhancement γ = 3.3
  const sigma = w <= wp ? 0.07 : 0.09;
  const r = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
  const Sw = alpha * G * G / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, r);
  // spread: cos^2s(θ/2), narrowest at the peak, wide for short waves
  const s = Math.min(40, Math.max(0.5, w < wp ? sp * (w / wp) ** 5 : sp * (w / wp) ** -2.5));
  const th = Math.atan2(kx, kz) - angle;
  const D = Math.sqrt(s + 0.25 + 1 / (32 * s)) / (2 * Math.sqrt(Math.PI)) * Math.pow(Math.abs(Math.cos(th / 2)), 2 * s);
  // S(ω) → S(k) in 2D: dω/dk = g/2ω, and 1/k for the polar area element
  const Sk = Sw * D * G / (2 * w * k);
  // tame the 8 cm end, where gravity waves give way to capillaries
  const damp = Math.exp(-k * k * 0.0004) * shortGain(k);
  const dk = 2 * Math.PI / L;
  return scale * Math.sqrt(Sk * dk * dk / 2) * damp;
}

// JONSWAP's tail is known to fall short for waves under ~10 m; measured
// sea-surface slopes (Cox & Munk) need about twice its energy there. This
// doubles the energy of short waves; anything longer than ~20 m is untouched.
const SG0 = 0.3, SG1 = 1.2;
function shortGain(k) {
  const x = Math.min(1, Math.max(0, (k - SG0) / (SG1 - SG0)));
  return Math.sqrt(1 + x * x * (3 - 2 * x));
}

// The same, for the shaders: uSea = (alpha, wp, angle, scale), uSpread = s_p.
export const SPECTRUM_GLSL = /* glsl */`
  const float G = 9.81;
  const float PI = 3.14159265359;
  uniform vec4 uSea;      // alpha, wp, angle, scale
  uniform float uSpread;  // s_p
  uniform float uW0;      // 2π / REPEAT

  float omegaQ(float k){ return max(uW0, floor(sqrt(G * k) / uW0) * uW0); }

  float amplitude(vec2 kv, float L, float kLo, float kHi){
    float k = length(kv);
    if (k < 1e-6 || k < kLo || k >= kHi) return 0.0;
    float alpha = uSea.x, wp = uSea.y;
    float w = sqrt(G * k);
    float sigma = w <= wp ? 0.07 : 0.09;
    float r = exp(-(w - wp) * (w - wp) / (2.0 * sigma * sigma * wp * wp));
    float Sw = alpha * G * G / pow(w, 5.0) * exp(-1.25 * pow(wp / w, 4.0)) * pow(3.3, r);
    float s = clamp(w < wp ? uSpread * pow(w / wp, 5.0) : uSpread * pow(w / wp, -2.5), 0.5, 40.0);
    float th = atan(kv.x, kv.y) - uSea.z;
    float D = sqrt(s + 0.25 + 1.0 / (32.0 * s)) / (2.0 * sqrt(PI)) * pow(abs(cos(th * 0.5)), 2.0 * s);
    float Sk = Sw * D * G / (2.0 * w * k);
    float damp = exp(-k * k * 0.0004) * sqrt(1.0 + smoothstep(${SG0.toFixed(2)}, ${SG1.toFixed(2)}, k));
    float dk = 2.0 * PI / L;
    return uSea.w * sqrt(Sk * dk * dk * 0.5) * damp;
  }
`;
export const W0_UNIFORM = W0;

// Significant wave height of the wind sea (4σ), for shading and the debug overlay.
// The spread integrates to 1 over direction, so this is a 1D integral of
// S(ω) over the band the cascades cover (log-spaced, midpoint rule).
export function windSeaHs() {
  const { alpha, wp, scale } = params;
  const w0 = Math.sqrt(G * 2 * Math.PI / CASCADES[0].L), w1 = Math.sqrt(G * 90);
  const n = 400, r = Math.log(w1 / w0) / n;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const w = w0 * Math.exp((i + 0.5) * r), dw = w * r;
    const sigma = w <= wp ? 0.07 : 0.09;
    const g = Math.exp(-((w - wp) ** 2) / (2 * sigma * sigma * wp * wp));
    const k = w * w / G;
    const damp = Math.exp(-k * k * 0.0004) * shortGain(k);
    v += alpha * G * G / w ** 5 * Math.exp(-1.25 * (wp / w) ** 4) * Math.pow(3.3, g) * damp * damp * dw;
  }
  return 4 * Math.sqrt(v) * scale;
}
