// ═══════════════════════════════════════════════════════════════════
//  WAVE MODEL  (shared identically by GPU and CPU)
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';

export const NW = 10;
export const STEEPNESS = 0.72;
const G = 9.81;

// [angular offset from swell axis (rad), amplitude, wavelength]
// The first three are the main swell (foam keys off them). The rest break
// up the regularity: a long cross-swell from well off the wind, and
// shorter chop at odd angles.
const WAVE_DEF = [
  [ 0.10, 1.00, 74.0 ],
  [-0.24, 0.62, 43.0 ],
  [ 0.40, 0.36, 26.0 ],
  [-0.62, 0.185, 13.5 ],
  [ 0.86, 0.095, 7.4 ],
  [-1.14, 0.050, 4.1 ],
  [ 2.30, 0.42, 121.0 ],
  [ 0.62, 0.13, 18.5 ],
  [-0.95, 0.065, 9.9 ],
  [ 1.60, 0.026, 2.8 ],
];

// Waves shrink over shallow shelves. shore.js supplies the function (it
// knows the footprints); 1 = open water.
let shoreDamping = () => 1;
export function setShoreDamping(fn) { shoreDamping = fn; }

export const waveUniform = [];    // vec4(dirX, dirZ, amplitude, wavelength)
for (let i = 0; i < NW; i++) waveUniform.push(new THREE.Vector4());

// Mutable sea state, shared across modules.
export const sea = {
  swellAngle: 0.6,                // radians; the sea's inertia — lags the wind
  ampScale: 0.55,
};

export function updateWaveUniforms() {
  for (let i = 0; i < NW; i++) {
    const [off, amp, len] = WAVE_DEF[i];
    const a = sea.swellAngle + off;
    waveUniform[i].set(Math.sin(a), Math.cos(a), amp, len);
  }
}
updateWaveUniforms();

// The GPU evaluates phase = k·d·(p − eye) + wavePhase[i]. The eye-dependent
// part and the time term are folded together here in float64 and wrapped to
// one cycle, so the shader never multiplies big world coordinates or a
// session-long clock in float32.
export const wavePhase = new Float32Array(NW);
export function updateWavePhases(ex, ez, t) {
  for (let i = 0; i < NW; i++) {
    const w = waveUniform[i];
    const k = 6.283185307179586 / w.w;
    const ph = k * (w.x * ex + w.y * ez) - Math.sqrt(G * k) * t;
    wavePhase[i] = ph - Math.floor(ph / 6.283185307179586) * 6.283185307179586;
  }
}

// CPU evaluation — mirrors the vertex shader with distance fade omitted
// (the boat is always at the camera's focus, where fade == 1).
const _surf = { y: 0, nx: 0, ny: 1, nz: 0 };
export function sampleOcean(x, z, t, damp = shoreDamping(x, z)) {
  let dy = 0, nx = 0, ny = 1, nz = 0;
  for (let i = 0; i < NW; i++) {
    const w = waveUniform[i];
    const dx = w.x, dz = w.y;
    const A = w.z * sea.ampScale * damp;
    const k = 6.283185307 / w.w;
    const phase = k * (dx * x + dz * z) - Math.sqrt(G * k) * t;
    const S = Math.sin(phase), C = Math.cos(phase);
    const QA = (STEEPNESS / (k * NW)) * damp;
    dy += A * S;
    nx -= dx * k * A * C;
    nz -= dz * k * A * C;
    ny -= QA * k * S;
  }
  const inv = 1 / Math.hypot(nx, ny, nz);
  _surf.y = dy; _surf.nx = nx * inv; _surf.ny = ny * inv; _surf.nz = nz * inv;
  return _surf;
}

// Gerstner waves displace horizontally too, so "height at (x,z)" needs a
// short fixed-point solve to find which rest position lands there.
export function oceanHeightAt(x, z, t) {
  const damp = shoreDamping(x, z);
  let sx = x, sz = z;
  for (let iter = 0; iter < 3; iter++) {
    let ox = 0, oz = 0;
    for (let i = 0; i < NW; i++) {
      const w = waveUniform[i];
      const k = 6.283185307 / w.w;
      const phase = k * (w.x * sx + w.y * sz) - Math.sqrt(G * k) * t;
      const QA = STEEPNESS / (k * NW) * damp;
      ox += QA * w.x * Math.cos(phase);
      oz += QA * w.y * Math.cos(phase);
    }
    sx = x - ox; sz = z - oz;
  }
  return sampleOcean(sx, sz, t, damp);
}
