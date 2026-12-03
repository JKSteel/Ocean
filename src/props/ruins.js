// ═══════════════════════════════════════════════════════════════════
//  SMALL RUINS  —  the megastructures' civilisation, at sailing scale
// ═══════════════════════════════════════════════════════════════════
// Built with the same massing + greeble builder as the giants, in metres,
// with a finer panel size so they hold up from the deck of the boat.
import * as THREE from 'three';
import { Ctx } from './mega/archetypes.js';
import { FACE } from './mega/builder.js';

const FINE = { params: { minLeaf: 1.6 } };
const IDENT = new THREE.Matrix4();

function standingRing(C, radius, tube, y, glow) {
  // a torus standing upright, facing along z
  const m = new THREE.Matrix4().makeTranslation(0, y, 0);
  const g = new THREE.TorusGeometry(radius, tube, 8, 48);
  C.hi.geometry(g, m, { glow }); C.lo.geometry(g, m, { glow });
}

// Two pillars and a ring you can sail through.
function ringGate(seed) {
  const C = new Ctx(seed); C.setFrame(IDENT);
  const half = 26, H = 30;
  for (const s of [-1, 1]) {
    C.piece(s * half, (-6 + H) / 2, 0, 7, H + 6, 7, FINE);
    C.piece(s * half, H * 0.55, 0, 7.6, 1.2, 7.6, { glow: 1, greeble: false, attach: -1 });
  }
  standingRing(C, half + 2, 2.6, H + 2, 0);
  standingRing(C, half - 1.5, 0.5, H + 2, 1);
  return C.result({ top: H + 32 });
}

// A huddle of standing slabs with lit bands.
function monoliths(seed) {
  const C = new Ctx(seed);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + C.r(-0.3, 0.3), d = C.r(6, 16);
    const w = C.r(4, 7), h = C.r(12, 30);
    e.set(C.r(-0.06, 0.06), C.r(0, Math.PI), C.r(-0.08, 0.08));
    m.compose(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), q.setFromEuler(e), new THREE.Vector3(1, 1, 1));
    C.setFrame(m);
    C.piece(0, (h - 5) / 2, 0, w, h + 5, w * 0.8, { attach: -1, ...FINE });
    if (i % 2 === 0) C.piece(0, h * 0.7, 0, w + 0.5, 0.9, w * 0.8 + 0.5, { glow: 1, greeble: false, attach: -1 });
  }
  return C.result();
}

// A tapering needle on a plinth.
function obelisk(seed) {
  const C = new Ctx(seed); C.setFrame(IDENT);
  C.piece(0, -1, 0, 16, 8, 16, FINE);
  let y = 3, w = 7;
  for (let i = 0; i < 4; i++) {
    const h = 10 - i * 1.5;
    C.piece(0, y + h / 2, 0, w, h, w, FINE);
    if (i === 1) C.piece(0, y + h + 0.4, 0, w + 0.8, 0.8, w + 0.8, { glow: 1, greeble: false, attach: -1 });
    y += h + (i === 1 ? 0.8 : 0); w *= 0.78;
  }
  C.piece(0, y + 2, 0, 1.6, 4, 1.6, { glow: 1, greeble: false });
  return C.result();
}

// A drowned terrace with broken columns and one fallen.
function colonnade(seed) {
  const C = new Ctx(seed); C.setFrame(IDENT);
  C.piece(0, -1.5, 0, 44, 5, 16, FINE);
  C.piece(0, 1.2, 0, 40, 0.5, 12, { glow: 1, greeble: false, attach: FACE.NY });
  for (let i = 0; i < 8; i++) {
    const h = C.r(3, 16);
    for (const s of [-1, 1]) {
      if (C.rng() < 0.2) continue;
      C.piece(-18 + i * 5.2, 1 + h / 2, s * 4.5, 2.4, h, 2.4, FINE);
    }
  }
  C.piece(10, 2.6, 9.5, 14, 2.4, 2.4, { attach: -1, ...FINE });   // the fallen one
  return C.result();
}

// A stepped pyramid with a lit shrine on top.
function ziggurat(seed) {
  const C = new Ctx(seed); C.setFrame(IDENT);
  let y = -5, w = 44;
  for (let i = 0; i < 5; i++) {
    const h = i === 0 ? 9 : 5;
    C.piece(0, y + h / 2, 0, w, h, w * 0.92, FINE);
    y += h; w *= 0.76;
  }
  C.piece(0, y + 3, 0, 5, 6, 5, FINE);
  C.piece(0, y + 6.5, 0, 6, 1, 6, { glow: 1, greeble: false });
  return C.result();
}

export const RUINS = { ringGate, monoliths, obelisk, colonnade, ziggurat };
