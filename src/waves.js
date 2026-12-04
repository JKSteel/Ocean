// ═══════════════════════════════════════════════════════════════════
//  WAVE MODEL  —  long swell (analytic) + wind sea (FFT, sea/)
// ═══════════════════════════════════════════════════════════════════
// The wind sea is the FFT spectrum in sea/, and follows the wind. Under it
// runs a long, low swell from some distant weather — a few Gerstner waves
// on a fixed bearing — so the sea still breathes when the wind drops.
// Both are evaluated identically on the GPU (ocean.js) and here, for the
// boat.
import * as THREE from 'three';
import { S } from './config.js';
import { setSeaState, windSeaHs } from './sea/spectrum.js';
import { refreshAmplitudes, updateCPUSea, sampleCPUSea } from './sea/cpu.js';

export const NW = 3;
const G = 9.81;
export const SWELL_Q = 0.8;        // horizontal / vertical amplitude: gentle, rounded
const SWELL_DIR = 2.25;            // radians; travelling toward

// [bearing offset, amplitude (m), wavelength (m)]
const SWELL = [
  [ 0.00, 0.26, 138.0 ],
  [ 0.28, 0.14, 96.0 ],
  [-0.41, 0.09, 71.0 ],
];

// Waves shrink over shallow shelves. shore.js supplies the function (it
// knows the footprints); 1 = open water.
let shoreDamping = () => 1;
export function setShoreDamping(fn) { shoreDamping = fn; }

export const waveUniform = [];    // vec4(dirX, dirZ, amplitude, wavelength)
for (const [off, amp, len] of SWELL) {
  const a = SWELL_DIR + off;
  waveUniform.push(new THREE.Vector4(Math.sin(a), Math.cos(a), amp, len));
}

// Sea state, shared across modules. The wind sea lags the wind — it takes
// time to build, and to swing round.
export const sea = {
  angle: 0.6,        // wind-sea direction (travelling toward)
  U: 7.2,            // the wind the sea has caught up with
  swellScale: 1,     // the "Wave height" setting, on the swell
  amp: 1,            // rough crest height of everything, for shading
  Hs: 0,             // significant height of the wind sea, metres
};

let acc = 99, lastKey = '';
export function updateSea(dt, wind) {
  let dA = wind.angle - sea.angle;
  while (dA > Math.PI) dA -= Math.PI * 2;
  while (dA < -Math.PI) dA += Math.PI * 2;
  sea.angle += dA * Math.min(1, dt * 0.045);
  sea.U += (wind.speed - wind.gust - sea.U) * Math.min(1, dt * 0.04);
  sea.swellScale = S.waves;

  // the spectrum is re-evaluated a few times a second, not every frame
  acc += dt;
  const key = `${S.waves}`;
  if (acc < 0.25 && key === lastKey) return;
  acc = 0; lastKey = key;
  setSeaState(sea.U, sea.angle, S.waves);
  refreshAmplitudes();
  sea.Hs = windSeaHs();
  let sw = 0;
  for (const w of waveUniform) sw += w.z * w.z / 2;
  sea.amp = Math.max(0.2, 0.5 * Math.hypot(sea.Hs, 4 * Math.sqrt(sw) * S.waves));
}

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

// Advance the CPU copy of the wind sea to time t (once a frame).
export function updateOceanCPU(t) { updateCPUSea(t); }

// ── CPU evaluation ─────────────────────────────────────────────────
// At a rest position (before horizontal displacement): height, normal,
// and the horizontal displacement itself.
const _surf = { y: 0, nx: 0, ny: 1, nz: 0, ox: 0, oz: 0 };
export function sampleOcean(x, z, t, damp = shoreDamping(x, z)) {
  const f = sampleCPUSea(x, z);
  let y = f.h, ox = f.dx, oz = f.dz, sx = f.sx, sz = f.sz;
  for (let i = 0; i < NW; i++) {
    const w = waveUniform[i];
    const A = w.z * sea.swellScale;
    const k = 6.283185307 / w.w;
    const phase = k * (w.x * x + w.y * z) - Math.sqrt(G * k) * t;
    const Sn = Math.sin(phase), C = Math.cos(phase);
    y += A * Sn;
    sx += w.x * k * A * C;
    sz += w.y * k * A * C;
    ox += SWELL_Q * A * w.x * C;
    oz += SWELL_Q * A * w.y * C;
  }
  const inv = 1 / Math.hypot(sx * damp, 1, sz * damp);
  _surf.y = y * damp;
  _surf.nx = -sx * damp * inv; _surf.ny = inv; _surf.nz = -sz * damp * inv;
  _surf.ox = ox * damp; _surf.oz = oz * damp;
  return _surf;
}

// Everything displaces horizontally too, so "height at (x,z)" needs a
// short fixed-point solve to find which rest position lands there.
export function oceanHeightAt(x, z, t) {
  const damp = shoreDamping(x, z);
  let sx = x, sz = z;
  for (let iter = 0; iter < 3; iter++) {
    const s = sampleOcean(sx, sz, t, damp);
    sx = x - s.ox; sz = z - s.oz;
  }
  return sampleOcean(sx, sz, t, damp);
}
