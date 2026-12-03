// ═══════════════════════════════════════════════════════════════════
//  MEGASTRUCTURE ARCHETYPES
// ═══════════════════════════════════════════════════════════════════
// Each archetype lays out massing pieces (metres, y = 0 at the waterline)
// and hands them to piece(), which builds the core box, greebles its faces
// for the detailed LOD, and records a waterline footprint for collision.
import * as THREE from 'three';
import { MegaBuilder, mulberry32, greeble, boxFaces, FACE, WATERLINE_PROUD } from './builder.js';

const GREEBLE = { minLeaf: 7, glyphP: 0.045, glowP: 0.02, ribP: 0.12, stackP: 0.3, level: 0, waterY: -4 };
const BASE = -30;                     // foundations go this far under the water

export class Ctx {
  constructor(seed) {
    this.rng = mulberry32(seed);
    this.hi = new MegaBuilder();      // full detail
    this.lo = new MegaBuilder();      // massing only, for distance
    this.colliders = [];
    this.casters = [];                // tall pieces, for wind shadow
    this.frame = new THREE.Matrix4();
    this.float = false;
  }
  r(a, b) { return a + (b - a) * this.rng(); }
  ri(a, b) { return Math.floor(this.r(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length) % arr.length]; }

  setFrame(m) { this.frame.copy(m); this.hi.setFrame(m); this.lo.setFrame(m); }

  // One massing block. opt.attach: face resting on the parent (default bottom).
  // opt.greeble: false for plain blocks; opt.skipFaces: faces not to detail.
  piece(cx, cy, cz, sx, sy, sz, opt = {}) {
    const attach = opt.attach === undefined ? FACE.NY : opt.attach;
    const tint = opt.tint ?? (this.rng() - 0.5);
    const glow = opt.glow || 0;
    // the core shows through every seam, so it is darker than the panels
    this.hi.box(cx, cy, cz, sx, sy, sz, { attach, aoIn: 0.35, aoOut: glow ? 1 : 0.42, tint, glow });
    this.lo.box(cx, cy, cz, sx, sy, sz, { attach, aoIn: 0.6, aoOut: 0.95, tint, glow });

    if (opt.greeble !== false && !glow) {
      const faces = boxFaces(cx, cy, cz, sx, sy, sz);
      const skip = opt.skipFaces || [];
      const p = Object.assign({}, GREEBLE, opt.params || {});
      // face order from boxFaces: +x, -x, +z, -z, +y
      const faceIds = [FACE.PX, FACE.NX, FACE.PZ, FACE.NZ, FACE.PY];
      faces.forEach((F, i) => {
        if (faceIds[i] === attach || skip.includes(faceIds[i])) return;
        const pp = faceIds[i] === FACE.PY ? Object.assign({}, p, { minLeaf: p.minLeaf * 1.6, glyphP: 0.02 }) : p;
        greeble(this.hi, this.rng, F, 0, 0, F.w, F.h, pp);
      });
    }

    // anything big and tall blocks the wind
    if (!this.float && Math.max(sx, sz) > 25 && cy + sy / 2 > 30) {
      const c = new THREE.Vector3(cx, 0, cz).applyMatrix4(this.frame);
      this.casters.push({ x: c.x, z: c.z, r: Math.max(sx, sz) / 2, top: cy + sy / 2 });
    }

    // footprint where it meets the sea — grown by how far the greeble
    // panels can stand proud of the core, so the hull stops at the panels
    if (!this.float && cy - sy / 2 < 0 && cy + sy / 2 > 0) {
      const c = new THREE.Vector3(cx, 0, cz).applyMatrix4(this.frame);
      const yaw = Math.atan2(this.frame.elements[8], this.frame.elements[0]);
      const proud = opt.greeble === false || glow ? 0 : WATERLINE_PROUD;
      this.colliders.push({ x: c.x, z: c.z, hx: sx / 2 + proud, hz: sz / 2 + proud, yaw, top: cy + sy / 2 });
    }
  }

  // A horizontal slab ringing a block: overhangs, sometimes with a lit band.
  collar(cx, y, cz, sx, sz, over, h, lit) {
    // attach: -1 — the overhang's underside is in plain view from the water
    this.piece(cx, y + h / 2, cz, sx + over * 2, h, sz + over * 2, { greeble: false, attach: -1 });
    if (lit) this.piece(cx, y - 0.6, cz, sx + over * 1.2, 1.2, sz + over * 1.2, { glow: 1, greeble: false, attach: -1 });
  }

  ring(radius, tube, y, tiltX, tiltZ, glow) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, y, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + tiltX, 0, tiltZ)),
      new THREE.Vector3(1, 1, 1));
    const g = new THREE.TorusGeometry(radius, tube, 6, 64);
    this.hi.geometry(g, m, { glow });
    this.lo.geometry(g, m, { glow });
  }

  result(extra = {}) {
    return Object.assign({
      hi: this.hi.build(),
      lo: this.lo.build(),
      colliders: this.colliders,
      casters: this.casters,
      float: this.float,
    }, extra);
  }
}

const IDENT = new THREE.Matrix4();

// Stacked tower: segments narrowing upward, collars between, a stepped crown.
function tower(C, x, y0, z, w, d, H, segs) {
  let y = y0;
  for (let s = 0; s < segs; s++) {
    const f = s / segs;
    const h = (H / segs) * C.r(0.75, 1.25);
    const sw = w * C.r(0.9, 1.06) * (1 - 0.28 * f);
    const sd = d * C.r(0.9, 1.06) * (1 - 0.28 * f);
    const ox = w * C.r(-0.05, 0.05), oz = d * C.r(-0.05, 0.05);
    C.piece(x + ox, y + h / 2, z + oz, sw, h, sd);
    y += h;
    if (s < segs - 1 && C.rng() < 0.6) {
      const ch = C.r(3, 6);
      C.collar(x + ox, y, z + oz, sw, sd, C.r(2, 5), ch, C.rng() < 0.45);
      y += ch;
    }
  }
  // crown: a cluster of blocks of mixed heights
  const n = C.ri(3, 5);
  const cw = w * 0.72 * (1 - 0.28), cd = d * 0.72 * (1 - 0.28);
  for (let i = 0; i < n; i++) {
    const bw = cw * C.r(0.25, 0.55), bd = cd * C.r(0.25, 0.55);
    const bh = C.r(15, 60) * (i === 0 ? 1.6 : 1);
    C.piece(x + C.r(-0.5, 0.5) * (cw - bw), y + bh / 2, z + C.r(-0.5, 0.5) * (cd - bd), bw, bh, bd,
      { params: { minLeaf: 4 } });
  }
  return y;
}

// Stepped foundation, partly submerged. Returns the top height and size.
function plinth(C, x, z, w, d, tiers) {
  let y = BASE, pw = w, pd = d;
  for (let i = 0; i < tiers; i++) {
    const h = (i === 0 ? -BASE : 0) + C.r(18, 34);
    C.piece(x, y + h / 2, z, pw, h, pd, { params: { minLeaf: 6 } });
    y += h;
    if (i < tiers - 1) { pw *= C.r(0.74, 0.86); pd *= C.r(0.74, 0.86); }
  }
  return { top: y, w: pw, d: pd };
}

// ── the reference silhouette: tower, cantilevered wing, long hall ──
function spire(seed, S = 1) {
  const C = new Ctx(seed);
  C.setFrame(IDENT);
  const pw = C.r(220, 320) * S, pd = C.r(160, 230) * S;
  const base = plinth(C, 0, 0, pw, pd, C.ri(2, 3));

  // long hall running off one side, with buttresses along its face
  const hallL = C.r(300, 560) * S, hallW = C.r(70, 105) * S, hallH = C.r(45, 75) * S;
  const hz = C.r(-0.3, 0.3) * (pd - hallW);
  const hx0 = pw / 2 - 30 * S, hx = hx0 + hallL / 2;
  C.piece(hx, (BASE + hallH) / 2, hz, hallL, hallH - BASE, hallW);
  const bN = Math.floor(hallL / (C.r(38, 55) * S));
  const side = C.rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < bN; i++) {
    const bx = hx0 + (i + 0.5) * hallL / bN;
    const bh = hallH * C.r(0.7, 0.95) - BASE;
    C.piece(bx, BASE + bh / 2, hz + side * (hallW / 2 + 6 * S), C.r(8, 12) * S, bh, 12 * S,
      { attach: side > 0 ? FACE.NZ : FACE.PZ, params: { minLeaf: 3 } });
  }
  // a lit band along the hall, like a row of windows
  C.piece(hx, hallH * 0.55, hz + side * (hallW / 2 + 0.3), hallL * 0.92, 2.2, 0.8, { glow: 1, greeble: false });

  // main tower
  const tw = C.r(70, 105) * S, td = tw * C.r(0.75, 1.0);
  const tx = C.r(-0.18, 0.12) * pw, tz = C.r(-0.15, 0.15) * pd;
  const H = C.r(380, 620) * S;
  const segs = C.ri(6, 9);
  const top = tower(C, tx, base.top, tz, tw, td, H, segs);

  // cantilevered wing: stacked, overhanging blocks hung off the tower
  const wy = base.top + H * C.r(0.42, 0.6);
  let wl = C.r(110, 190) * S, wh = C.r(60, 100) * S, wd = td * C.r(0.7, 0.95);
  let wx = tx - tw * 0.4 - wl / 2;
  let y = wy;
  for (let i = 0, n = C.ri(2, 3); i < n; i++) {
    C.piece(wx, y + wh / 2, tz + C.r(-0.1, 0.1) * td, wl, wh, wd, { attach: FACE.PX });
    y += wh * C.r(0.55, 0.9);
    wl *= C.r(0.65, 0.85); wh *= C.r(0.6, 0.85); wd *= 0.9;
    wx = tx - tw * 0.4 - wl / 2 - C.r(0, 25) * S;
  }

  // flanking secondary towers
  for (let i = 0, n = C.ri(1, 2); i < n; i++) {
    const s = i === 0 ? 1 : -1;
    const w2 = tw * C.r(0.35, 0.5);
    tower(C, tx + C.r(-0.3, 0.3) * tw, base.top, tz + s * (td / 2 + w2 / 2 - 4 * S),
      w2, w2 * C.r(0.8, 1.1), H * C.r(0.4, 0.7), C.ri(3, 5));
  }
  return C.result({ height: top, radius: Math.max(hx0 + hallL, pw) });
}

// ── two towers bridged high up, a lit gate between ──
function gate(seed, S = 1) {
  const C = new Ctx(seed);
  C.setFrame(IDENT);
  const span = C.r(260, 420) * S;
  const tw = C.r(60, 85) * S, td = C.r(60, 90) * S;
  const H = C.r(320, 500) * S;
  let top = 0;
  for (const s of [-1, 1]) {
    const b = plinth(C, s * span / 2, 0, tw * 2.2, td * 2, C.ri(2, 3));
    top = Math.max(top, tower(C, s * span / 2, b.top, 0, tw, td, H * C.r(0.9, 1.1), C.ri(5, 8)));
  }
  const by = H * C.r(0.55, 0.75), bh = C.r(40, 70) * S;
  C.piece(0, by + bh / 2, 0, span - tw * 0.6, bh, td * 0.85, { attach: -1 });
  // the gate light: a lit underside and hanging blocks
  C.piece(0, by - 0.8, 0, span - tw * 1.2, 1.6, td * 0.6, { glow: 1, greeble: false });
  for (let i = 0, n = C.ri(2, 4); i < n; i++) {
    const hx = C.r(-0.35, 0.35) * span, hh = C.r(20, 60) * S;
    C.piece(hx, by - hh / 2, C.r(-0.2, 0.2) * td, C.r(15, 30) * S, hh, C.r(15, 30) * S, { attach: FACE.PY });
  }
  return C.result({ height: top, radius: span / 2 + tw * 1.2 });
}

// ── a field of leaning monolith slabs ──
function array(seed, S = 1) {
  const C = new Ctx(seed);
  const n = C.ri(3, 6);
  let x = 0, top = 0;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const w = C.r(35, 60) * S, d = C.r(80, 140) * S, h = C.r(180, 460) * S * (1 - i * 0.08);
    e.set(C.r(-0.05, 0.05), C.r(-0.25, 0.25), C.r(-0.09, 0.09));
    m.compose(new THREE.Vector3(x, 0, C.r(-60, 60) * S), q.setFromEuler(e), new THREE.Vector3(1, 1, 1));
    C.setFrame(m);
    C.piece(0, BASE + (h - BASE) / 2, 0, w, h - BASE, d, { attach: -1 });
    if (C.rng() < 0.6) C.piece(0, h * C.r(0.5, 0.8), 0, w + 1.2, 2, d + 1.2, { glow: 1, greeble: false });
    top = Math.max(top, h);
    x += C.r(90, 150) * S;
  }
  return C.result({ height: top, radius: x / 2 + 80 * S, centerX: (x - 120 * S) / 2 });
}

// ── an inverted stepped pyramid, hanging in the air on a ring of light ──
function shard(seed, S = 1) {
  const C = new Ctx(seed);
  C.float = true;
  C.setFrame(IDENT);
  const alt = C.r(180, 300) * S;
  let w = C.r(200, 280) * S, d = w * C.r(0.8, 1.0);
  const tiers = C.ri(5, 7);
  let y = alt;
  // build top-down: widest tier at the top
  const tierY = [];
  for (let i = 0; i < tiers; i++) {
    const h = C.r(22, 38) * S;
    C.piece(C.r(-4, 4) * S, y - h / 2, C.r(-4, 4) * S, w, h, d, { attach: i === 0 ? -1 : FACE.PY });
    tierY.push(y);
    y -= h;
    w *= C.r(0.68, 0.8); d *= C.r(0.68, 0.8);
  }
  // small towers on the top deck
  for (let i = 0, n = C.ri(2, 4); i < n; i++) {
    const bw = C.r(18, 40) * S, bh = C.r(30, 110) * S;
    C.piece(C.r(-0.35, 0.35) * 200 * S, alt + bh / 2, C.r(-0.35, 0.35) * 180 * S, bw, bh, bw * C.r(0.7, 1.2));
  }
  const ringR = C.r(0.75, 0.95) * 140 * S;
  C.ring(ringR, 2.2 * S, tierY[Math.floor(tiers / 2)], C.r(-0.12, 0.12), C.r(-0.12, 0.12), 1);
  return C.result({ height: alt + 100 * S, radius: 160 * S });
}

export const ARCHETYPES = { spire, gate, array, shard };
