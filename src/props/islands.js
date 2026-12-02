// ═══════════════════════════════════════════════════════════════════
//  NEAR LANDMARKS  —  sea rock and small precursor ruins
// ═══════════════════════════════════════════════════════════════════
// Every prop is built in a space where y = 0 is the waterline.
import * as THREE from 'three';
import { PropBuilder, pMat, BOX, CYL, CONE4, OCT } from './builder.js';

// ── natural rock ──────────────────────────────────────────────────
function deform(geo, amp, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(x * 1.7 + seed) * Math.cos(z * 1.3 - seed) * 0.5
            + Math.sin(y * 2.3 - seed * 2.0) * 0.5;
    const s = 1 + n * amp;
    p.setXYZ(i, x * s, y * (1 + n * amp * 0.5), z * s);
  }
  return geo;
}
function rock(geo, amp, seed, yOff) {
  return new PropBuilder().add(deform(geo, amp, seed), pMat(0, yOff, 0, 0, 0, 0, 1, 1, 1), 0).build();
}
function seaArch() {
  const g = new THREE.TorusGeometry(1, 0.30, 8, 18, Math.PI);
  g.scale(1, 1.5, 0.55);
  return rock(g, 0.16, 3.1, -0.14);
}

// ── precursor architecture ────────────────────────────────────────
function ringGate() {
  const b = new PropBuilder();
  b.add(new THREE.TorusGeometry(1, 0.085, 7, 30), pMat(0, 1.02, 0, 0, 0, 0, 1, 1, 1), 0);
  b.add(new THREE.TorusGeometry(0.84, 0.028, 5, 30), pMat(0, 1.02, 0, 0, 0, 0, 1, 1, 1), 1);
  b.add(BOX, pMat(-0.88, 0.24, 0, 0, 0.30, 0.10, 0.44, 1.05, 0.44), 0);
  b.add(BOX, pMat(0.88, 0.24, 0, 0, -0.30, -0.10, 0.44, 1.05, 0.44), 0);
  return b.build();
}

function monoliths() {
  const b = new PropBuilder();
  const H = [2.6, 1.8, 3.1, 1.35, 2.1];
  const X = [-0.55, 0.48, 0.05, 0.88, -0.92];
  const Z = [0.35, -0.52, 0.62, 0.26, -0.30];
  const T = [0.06, -0.05, 0.03, -0.08, 0.05];
  for (let i = 0; i < H.length; i++) {
    const w = 0.20 + (i % 3) * 0.05;
    const rot = i * 0.7;
    b.add(BOX, pMat(X[i], H[i] / 2 - 0.18, Z[i], T[i], rot, T[i] * 0.6, w, H[i], w * 0.8), 0);
    // a lit band around the shaft — sized off the same matrix so it stays
    // correct whatever the rotation
    if (i % 2 === 0) {
      b.add(BOX, pMat(X[i], H[i] * 0.72 - 0.18, Z[i], T[i], rot, T[i] * 0.6,
                      w * 1.07, 0.075, w * 0.87), 1);
    }
  }
  return b.build();
}

function floatingShard() {
  const b = new PropBuilder();
  b.add(OCT, pMat(0, 1.95, 0, 0, 0.4, 0, 1.5, 2.4, 1.3), 0);
  b.add(OCT, pMat(0.92, 1.35, -0.5, 0.3, 1.0, 0.2, 0.55, 0.95, 0.5), 0);
  b.add(OCT, pMat(-0.78, 2.55, 0.42, -0.2, 2.0, 0.4, 0.42, 0.72, 0.42), 0);
  // a halo ring, tilted, so the glow reads from every angle
  b.add(new THREE.TorusGeometry(1.18, 0.035, 5, 26),
        pMat(0, 1.88, 0, Math.PI / 2 + 0.22, 0, 0.15, 1, 1, 1), 1);
  return b.build();
}

function ziggurat() {
  const b = new PropBuilder();
  const tiers = [[2.30, 0.34, -0.12], [1.85, 0.32, 0.20], [1.42, 0.30, 0.50],
                 [1.02, 0.28, 0.78], [0.64, 0.26, 1.04]];
  for (let i = 0; i < tiers.length; i++) {
    const [w, h, y] = tiers[i];
    b.add(BOX, pMat(0, y, 0, 0, 0.045 * i, 0, w, h, w * 0.92), 0);
  }
  b.add(BOX, pMat(0, 0.645, 0, 0, 0.09, 0, 1.47, 0.05, 1.36), 1);
  b.add(CONE4, pMat(0, 1.45, 0, 0, 0.6, 0, 0.34, 0.75, 0.34), 0);
  b.add(OCT, pMat(0, 1.94, 0, 0, 0.6, 0, 0.14, 0.24, 0.14), 1);
  return b.build();
}

function colonnade() {
  const b = new PropBuilder();
  b.add(BOX, pMat(0, -0.02, 0, 0, 0, 0, 2.6, 0.32, 1.15), 0);
  b.add(BOX, pMat(0, 0.16, 0, 0, 0, 0, 2.36, 0.045, 0.96), 1);
  const hs = [1.5, 1.15, 0.55, 1.62, 0.9, 1.35, 0.42];
  for (let i = 0; i < hs.length; i++) {
    b.add(CYL, pMat(-1.05 + i * 0.35, 0.14 + hs[i] / 2, (i % 2 ? 0.18 : -0.18),
                    0, 0, (i % 3 - 1) * 0.03, 0.20, hs[i], 0.20), 0);
  }
  b.add(CYL, pMat(0.62, 0.24, 0.56, 0, 0.4, Math.PI / 2, 0.19, 1.3, 0.19), 0);
  return b.build();
}

function obelisk() {
  const b = new PropBuilder();
  b.add(BOX, pMat(0, 0.12, 0, 0, 0.35, 0, 0.78, 0.44, 0.78), 0);
  b.add(CONE4, pMat(0, 1.75, 0, 0, 0.35, 0, 0.46, 3.1, 0.46), 0);
  b.add(BOX, pMat(0, 1.15, 0, 0, 0.35, 0, 0.42, 0.06, 0.42), 1);
  b.add(OCT, pMat(0, 3.42, 0, 0, 0.35, 0, 0.17, 0.30, 0.17), 1);
  return b.build();
}

// weight: how often this shows up relative to the others
export const PROPS = [
  { geo: rock(new THREE.ConeGeometry(1, 2.2, 7, 3), 0.30, 1.0, 0.35), min: 10, max: 42, w: 5 },
  { geo: rock(new THREE.ConeGeometry(1, 4.4, 6, 4), 0.22, 2.0, 0.90), min: 10, max: 34, w: 4 },
  { geo: rock(new THREE.DodecahedronGeometry(1, 0), 0.34, 3.0, 0.15), min: 9, max: 38, w: 5 },
  { geo: rock(new THREE.IcosahedronGeometry(1, 1), 0.26, 4.0, 0.10), min: 9, max: 36, w: 5 },
  { geo: seaArch(), min: 14, max: 44, w: 3 },
  { geo: rock(new THREE.CylinderGeometry(0.5, 1.1, 3.2, 7, 2), 0.28, 5.0, 0.55), min: 10, max: 34, w: 4 },
  { geo: ringGate(), min: 45, max: 95, w: 2, uniform: true },
  { geo: monoliths(), min: 20, max: 48, w: 2, uniform: true },
  { geo: floatingShard(), min: 16, max: 40, w: 2, uniform: true, float: true },
  { geo: ziggurat(), min: 26, max: 62, w: 2, uniform: true },
  { geo: colonnade(), min: 16, max: 38, w: 2, uniform: true },
  { geo: obelisk(), min: 22, max: 52, w: 2, uniform: true },
];
