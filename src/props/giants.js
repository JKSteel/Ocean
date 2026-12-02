// ═══════════════════════════════════════════════════════════════════
//  BACKGROUND MEGASTRUCTURES
// ═══════════════════════════════════════════════════════════════════
// Same civilisation, mountain scale. Built with strong, simple silhouettes
// because at this distance that is all you ever read.
import * as THREE from 'three';
import { PropBuilder, pMat, BOX, CONE4, OCT } from './builder.js';

function fallenRing() {
  const b = new PropBuilder();
  const tilt = 0.34;
  b.add(new THREE.TorusGeometry(1, 0.055, 8, 44), pMat(0, 0.62, 0, 0, 0.2, tilt, 1, 1, 1), 0);
  b.add(new THREE.TorusGeometry(0.90, 0.018, 6, 44), pMat(0, 0.62, 0, 0, 0.2, tilt, 1, 1, 1), 1);
  // the pylons that once held it
  b.add(BOX, pMat(-0.95, 0.30, 0.15, 0, 0.2, 0.16, 0.16, 1.2, 0.16), 0);
  b.add(BOX, pMat(0.80, 0.22, -0.20, 0, 0.2, -0.12, 0.14, 0.9, 0.14), 0);
  b.add(BOX, pMat(0.1, 0.06, 0.6, 0, 0.5, 0, 1.5, 0.14, 0.5), 0);
  return b.build();
}

function megaTower() {
  const b = new PropBuilder();
  const tiers = [[1.30, 0.50, 0.10], [1.05, 0.55, 0.62], [0.84, 0.55, 1.16],
                 [0.64, 0.50, 1.68], [0.46, 0.45, 2.15], [0.30, 0.40, 2.57]];
  for (let i = 0; i < tiers.length; i++) {
    const [w, h, y] = tiers[i];
    b.add(BOX, pMat(0, y, 0, 0, 0.10 * i, 0, w, h, w * 0.9), 0);
    if (i % 2 === 1) b.add(BOX, pMat(0, y + h * 0.42, 0, 0, 0.10 * i, 0, w * 1.05, 0.05, w * 0.95), 1);
  }
  // flanking spires
  b.add(BOX, pMat(-0.92, 0.75, 0.30, 0, 0.3, 0.03, 0.20, 1.5, 0.20), 0);
  b.add(BOX, pMat(0.88, 0.55, -0.35, 0, -0.2, -0.03, 0.17, 1.1, 0.17), 0);
  b.add(CONE4, pMat(0, 3.05, 0, 0, 0.6, 0, 0.30, 0.60, 0.30), 0);
  b.add(OCT, pMat(0, 3.42, 0, 0, 0.6, 0, 0.10, 0.20, 0.10), 1);
  return b.build();
}

function leviathan() {
  const b = new PropBuilder();
  // an inverted mountain, hanging
  b.add(CONE4, pMat(0, 1.75, 0, Math.PI, 0.4, 0, 2.0, 1.9, 1.7), 0);
  b.add(OCT, pMat(0, 2.35, 0, 0, 0.4, 0, 1.7, 0.9, 1.5), 0);
  b.add(OCT, pMat(1.15, 1.95, -0.7, 0.2, 1.0, 0.3, 0.55, 0.9, 0.5), 0);
  b.add(OCT, pMat(-1.05, 2.20, 0.6, -0.2, 2.0, 0.3, 0.45, 0.7, 0.42), 0);
  // the light that holds it up
  b.add(new THREE.TorusGeometry(1.55, 0.030, 6, 40),
        pMat(0, 1.62, 0, Math.PI / 2 + 0.16, 0, 0.1, 1, 1, 1), 1);
  b.add(OCT, pMat(0, 0.86, 0, 0, 0.4, 0, 0.22, 0.34, 0.22), 1);
  return b.build();
}

function causeway() {
  const b = new PropBuilder();
  const seg = [[-2.6, 1.05], [-1.9, 1.35], [-1.2, 0.75], [-0.2, 1.5],
               [0.6, 1.15], [1.35, 0.55], [2.2, 1.25], [2.9, 0.85]];
  for (let i = 0; i < seg.length; i++) {
    const [x, h] = seg[i];
    b.add(BOX, pMat(x, h / 2 - 0.10, (i % 2 ? 0.10 : -0.10), 0, (i % 3 - 1) * 0.05, 0,
                    0.58, h, 0.62), 0);
    if (i % 3 === 0) b.add(BOX, pMat(x, h * 0.78, (i % 2 ? 0.10 : -0.10), 0, (i % 3 - 1) * 0.05, 0,
                                     0.62, 0.045, 0.66), 1);
  }
  // the roadway that once ran along the top
  b.add(BOX, pMat(-0.6, 1.42, 0, 0, 0, 0.02, 3.0, 0.10, 0.30), 0);
  return b.build();
}

function sunkenDome() {
  const b = new PropBuilder();
  const dome = new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  b.add(dome, pMat(0, -0.18, 0, 0, 0.3, 0, 1.5, 1.15, 1.5), 0);
  b.add(new THREE.TorusGeometry(1.12, 0.022, 6, 40),
        pMat(0, 0.44, 0, Math.PI / 2, 0, 0, 1, 1, 1), 1);
  // a ring of watchtowers
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    b.add(BOX, pMat(Math.cos(a) * 1.75, 0.42, Math.sin(a) * 1.75, 0, -a, 0, 0.16, 1.0, 0.16), 0);
    b.add(OCT, pMat(Math.cos(a) * 1.75, 0.98, Math.sin(a) * 1.75, 0, -a, 0, 0.09, 0.16, 0.09), 1);
  }
  return b.build();
}

export const GIANTS = [
  { geo: fallenRing(), min: 260, max: 620, w: 2, uniform: true },
  { geo: megaTower(),  min: 200, max: 480, w: 2, uniform: true },
  { geo: leviathan(),  min: 180, max: 400, w: 2, uniform: true, float: true, bob: 0.004, spin: 0.0016 },
  { geo: causeway(),   min: 200, max: 450, w: 2, uniform: true },
  { geo: sunkenDome(), min: 230, max: 520, w: 2, uniform: true },
];
