// ═══════════════════════════════════════════════════════════════════
//  THE SEA THE BOAT FEELS  —  cascade 0 again, on the CPU
// ═══════════════════════════════════════════════════════════════════
// Cascade 0 holds every wave longer than ~10 m: all that can move a hull.
// Its band stops at index 42, so a 128² transform holds it exactly — the
// grid samples the very same continuous surface the GPU draws, from the
// same noise, at half the GPU's density. The shorter cascades are left to
// the eye; they're centimetres high.
import { N, CASCADES, CHOP, REPEAT, noise, amplitude, omega } from './spectrum.js';

const M = 128;
const C0 = CASCADES[0];
const L = C0.L;

// ── radix-2 FFT, + sign (inverse, unnormalised), in place ──────────
const LOGM = Math.log2(M);
const rev = new Uint16Array(M);
for (let i = 0; i < M; i++) {
  let r = 0;
  for (let b = 0; b < LOGM; b++) r |= ((i >> b) & 1) << (LOGM - 1 - b);
  rev[i] = r;
}
const twr = new Float64Array(M / 2), twi = new Float64Array(M / 2);
for (let i = 0; i < M / 2; i++) { twr[i] = Math.cos(2 * Math.PI * i / M); twi[i] = Math.sin(2 * Math.PI * i / M); }

const _row = new Float64Array(M);

// Transform along the slow axis (between rows), for every column at once:
// each butterfly runs along two whole rows, which are contiguous in memory.
// Two complex arrays share the loops.
function fftAlongRows(r1, i1, r2, i2) {
  for (let j = 0; j < M; j++) {
    const r = rev[j];
    if (r <= j) continue;
    for (const a of [r1, i1, r2, i2]) {
      _row.set(a.subarray(j * M, j * M + M));
      a.copyWithin(j * M, r * M, r * M + M);
      a.set(_row, r * M);
    }
  }
  for (let size = 2; size <= M; size <<= 1) {
    const half = size >> 1, step = M / size;
    for (let s = 0; s < M; s += size) {
      for (let k = 0; k < half; k++) {
        const wr = twr[k * step], wi = twi[k * step];
        const a = (s + k) * M, b = a + half * M;
        for (let i = 0; i < M; i++) {
          let br = r1[b + i], bi = i1[b + i];
          let xr = br * wr - bi * wi, xi = br * wi + bi * wr;
          let ar = r1[a + i], ai = i1[a + i];
          r1[b + i] = ar - xr; i1[b + i] = ai - xi; r1[a + i] = ar + xr; i1[a + i] = ai + xi;
          br = r2[b + i]; bi = i2[b + i];
          xr = br * wr - bi * wi; xi = br * wi + bi * wr;
          ar = r2[a + i]; ai = i2[a + i];
          r2[b + i] = ar - xr; i2[b + i] = ai - xi; r2[a + i] = ar + xr; i2[a + i] = ai + xi;
        }
      }
    }
  }
}
function transpose(...arrs) {
  for (const a of arrs)
    for (let j = 0; j < M; j++)
      for (let i = j + 1; i < M; i++) {
        const p = j * M + i, q = i * M + j;
        const t = a[p]; a[p] = a[q]; a[q] = t;
      }
}
function fft2(r1, i1, r2, i2) {
  fftAlongRows(r1, i1, r2, i2);     // along z
  transpose(r1, i1, r2, i2);
  fftAlongRows(r1, i1, r2, i2);     // along x
  transpose(r1, i1, r2, i2);
}

// ── modes in the band, with their fixed noise ──────────────────────
const dk = 2 * Math.PI / L;
const nMax = Math.ceil(C0.kHi / dk);
const modes = [];
for (let m = -nMax; m <= nMax; m++) for (let n = -nMax; n <= nMax; n++) {
  const k = Math.hypot(n, m) * dk;
  if (k < 1e-6 || k >= C0.kHi) continue;
  const gi = ((m + N) % N) * N + ((n + N) % N);       // GPU noise texel of +k
  const gm = ((-m + N) % N) * N + ((-n + N) % N);     // and of -k
  modes.push({
    slot: ((m + M) % M) * M + ((n + M) % M),
    kx: n * dk, kz: m * dk, k, w: omega(k),
    n0r: noise[0][gi * 4], n0i: noise[0][gi * 4 + 1],
    n1r: noise[0][gm * 4], n1i: noise[0][gm * 4 + 1],
    a0: 0, a1: 0,
  });
}

export function refreshAmplitudes() {
  for (const md of modes) {
    md.a0 = amplitude(md.kx, md.kz, L, C0.kLo, C0.kHi) * Math.SQRT1_2;
    md.a1 = amplitude(-md.kx, -md.kz, L, C0.kLo, C0.kHi) * Math.SQRT1_2;
  }
}

// ── the field at time t ────────────────────────────────────────────
const re1 = new Float64Array(M * M), im1 = new Float64Array(M * M);   // h + i·dx
const re2 = new Float64Array(M * M), im2 = new Float64Array(M * M);   // dz
export const field = { h: new Float32Array(M * M), dx: new Float32Array(M * M), dz: new Float32Array(M * M) };

export function updateCPUSea(t) {
  const tq = ((t % REPEAT) + REPEAT) % REPEAT;
  re1.fill(0); im1.fill(0); re2.fill(0); im2.fill(0);
  for (const md of modes) {
    const c = Math.cos(md.w * tq), s = Math.sin(md.w * tq);
    // h = h0 e^{-iωt} + conj(h0m) e^{iωt}   (as in gpu.js)
    const h0r = md.n0r * md.a0, h0i = md.n0i * md.a0;
    const hmr = md.n1r * md.a1, hmi = -md.n1i * md.a1;
    const hr = h0r * c + h0i * s + hmr * c - hmi * s;
    const hi = h0i * c - h0r * s + hmr * s + hmi * c;
    // dx = i·h·kx/k, dz = i·h·kz/k; pack h + i·dx
    const fx = md.kx / md.k, fz = md.kz / md.k;
    const dxr = -hi * fx, dxi = hr * fx;
    re1[md.slot] = hr - dxi; im1[md.slot] = hi + dxr;
    re2[md.slot] = -hi * fz; im2[md.slot] = hr * fz;
  }
  fft2(re1, im1, re2, im2);
  for (let i = 0; i < M * M; i++) {
    field.h[i] = re1[i];
    field.dx[i] = im1[i] * CHOP;
    field.dz[i] = re2[i] * CHOP;
  }
}

// Bilinear sample of a grid at world (x, z). Texel (i, j) sits at
// (i, j)·L/M — the GPU's texel centres are offset by half a texel to match.
const _s = { h: 0, dx: 0, dz: 0, sx: 0, sz: 0 };
function bilerp(g, i0, j0, i1, j1, fx, fz) {
  return (g[j0 * M + i0] * (1 - fx) + g[j0 * M + i1] * fx) * (1 - fz)
       + (g[j1 * M + i0] * (1 - fx) + g[j1 * M + i1] * fx) * fz;
}
export function sampleCPUSea(x, z) {
  let u = (x / L) * M, v = (z / L) * M;
  u -= Math.floor(u / M) * M; v -= Math.floor(v / M) * M;
  const i0 = Math.floor(u), j0 = Math.floor(v);
  const fx = u - i0, fz = v - j0;
  const i1 = (i0 + 1) % M, j1 = (j0 + 1) % M;
  _s.h = bilerp(field.h, i0, j0, i1, j1, fx, fz);
  _s.dx = bilerp(field.dx, i0, j0, i1, j1, fx, fz);
  _s.dz = bilerp(field.dz, i0, j0, i1, j1, fx, fz);
  // slopes: the bilinear patch's own gradient (per metre)
  const im = (i0 + M - 1) % M, jm = (j0 + M - 1) % M;
  const ip = (i1 + 1) % M, jp = (j1 + 1) % M;
  const g = field.h, cell = L / M;
  const gx0 = (bilerp(g, i1, j0, ip, j1, fx, fz) - bilerp(g, im, j0, i0, j1, fx, fz)) / (2 * cell);
  const gz0 = (bilerp(g, i0, j1, i1, jp, fx, fz) - bilerp(g, i0, jm, i1, j0, fx, fz)) / (2 * cell);
  _s.sx = gx0; _s.sz = gz0;
  return _s;
}
export const CPU_GRID = { M, L };
