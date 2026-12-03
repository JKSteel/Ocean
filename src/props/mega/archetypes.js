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

    if (this.float) return;
    // World extent of the piece. Works for tilted pieces too (a fallen
    // tower section lying in the sea): the footprint is the box's corners
    // projected onto the water, measured along the frame's own heading.
    const yaw = Math.atan2(this.frame.elements[8], this.frame.elements[0]);
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    let y0 = Infinity, y1 = -Infinity, u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      _corner.set(cx + (k & 1 ? 0.5 : -0.5) * sx, cy + (k & 2 ? 0.5 : -0.5) * sy, cz + (k & 4 ? 0.5 : -0.5) * sz)
        .applyMatrix4(this.frame);
      y0 = Math.min(y0, _corner.y); y1 = Math.max(y1, _corner.y);
      // into the yaw-aligned frame (inverse of Object3D.rotation.y)
      const u = _corner.x * cyw - _corner.z * syw, w = _corner.x * syw + _corner.z * cyw;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
    }
    const uc = (u0 + u1) / 2, wc = (w0 + w1) / 2;
    const wx = uc * cyw + wc * syw, wz = -uc * syw + wc * cyw;
    const hx = (u1 - u0) / 2, hz = (w1 - w0) / 2;

    // anything big and tall blocks the wind
    if (Math.max(hx, hz) > 12 && y1 > 30) this.casters.push({ x: wx, z: wz, r: Math.max(hx, hz), top: y1 });

    // footprint where it meets the sea — grown by how far the greeble
    // panels can stand proud of the core, so the hull stops at the panels
    if (y0 < 0 && y1 > 0) {
      const proud = opt.greeble === false || glow ? 0 : WATERLINE_PROUD;
      this.colliders.push({ x: wx, z: wz, hx: hx + proud, hz: hz + proud, yaw, top: y1 });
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
const _corner = new THREE.Vector3();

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
  // build top-down: widest tier at the top, each with a lit eave beneath
  const tierY = [], tierW = [], tierD = [];
  for (let i = 0; i < tiers; i++) {
    const h = C.r(22, 38) * S;
    const ox = C.r(-4, 4) * S, oz = C.r(-4, 4) * S;
    tierW.push(w); tierD.push(d);
    C.piece(ox, y - h / 2, oz, w, h, d, { attach: i === 0 ? -1 : FACE.PY });
    C.piece(ox, y - h - 0.8 * S, oz, w * 0.94, 1.6 * S, d * 0.94, { glow: 1, greeble: false, attach: -1 });
    tierY.push(y);
    y -= h;
    w *= C.r(0.68, 0.8); d *= C.r(0.68, 0.8);
  }
  const bottom = y;
  // stalactites: tapering stacks hanging from the lower tiers
  for (let i = 0, n = C.ri(3, 6); i < n; i++) {
    // hang from the underside of a tier, out past the one below it
    const ti = C.ri(1, tiers - 2);
    let sy = tierY[ti + 1], sw = C.r(12, 22) * S;
    const ang = C.r(0, Math.PI * 2), rr = (tierW[ti + 1] * 0.5 + (tierW[ti] - tierW[ti + 1]) * 0.25);
    const sx = Math.cos(ang) * rr, sz = Math.sin(ang) * rr * (tierD[ti] / tierW[ti]);
    for (let k = 0; k < C.ri(3, 5); k++) {
      const h = C.r(14, 28) * S;
      C.piece(sx, sy - h / 2, sz, sw, h, sw, { attach: FACE.PY, params: { minLeaf: 3 } });
      sy -= h; sw *= 0.7;
    }
  }
  // small towers on the top deck
  for (let i = 0, n = C.ri(2, 4); i < n; i++) {
    const bw = C.r(18, 40) * S, bh = C.r(30, 110) * S;
    C.piece(C.r(-0.35, 0.35) * 200 * S, alt + bh / 2, C.r(-0.35, 0.35) * 180 * S, bw, bh, bw * C.r(0.7, 1.2));
  }
  // rings: one lit, one or two of stone, at different tilts
  for (let i = 0, n = C.ri(2, 3); i < n; i++) {
    const ringR = C.r(0.7, 1.05) * 150 * S;
    C.ring(ringR, (i === 0 ? 2.2 : C.r(3, 6)) * S, tierY[Math.floor(tiers / 2)] + C.r(-30, 30) * S,
      C.r(-0.2, 0.2), C.r(-0.2, 0.2), i === 0 ? 1 : 0);
  }
  // and the light that holds it up: a beam down to the sea
  C.piece(0, bottom / 2, 0, 3 * S, bottom, 3 * S, { glow: 1, greeble: false, attach: -1 });
  return C.result({ height: alt + 100 * S, radius: 160 * S });
}

// ── a causeway of arches, high enough to sail under ──────────────
function causeway(seed, S = 1) {
  const C = new Ctx(seed);
  C.setFrame(IDENT);
  const n = C.ri(4, 7);
  const span = C.r(95, 140) * S, deckY = C.r(50, 80) * S, dh = C.r(14, 22) * S;
  const pw = C.r(22, 32) * S, pd = C.r(44, 64) * S;
  const len = n * span;
  let top = 0;
  for (let i = 0; i <= n; i++) {
    const x = -len / 2 + i * span;
    C.piece(x, (BASE + deckY) / 2, 0, pw, deckY - BASE, pd);
    // corbels stepping out under the deck: the arches' shoulders
    for (let k = 1; k <= 3; k++) {
      const cw = pw + k * 2 * C.r(6, 9) * S, ch = C.r(5, 8) * S;
      C.piece(x, deckY - (4 - k) * ch * 0.9 - ch / 2, 0, cw, ch, pd * (1 - k * 0.04), { attach: FACE.PY, params: { minLeaf: 4 } });
    }
    // pylons on some piers
    if (C.rng() < 0.55) {
      const ph = C.r(40, 120) * S;
      C.piece(x, deckY + dh + ph / 2, 0, pw * 0.7, ph, pd * 0.5);
      top = Math.max(top, deckY + dh + ph);
    }
  }
  // deck, span by span — and the odd one fallen away
  for (let i = 0; i < n; i++) {
    if (n > 4 && i > 0 && i < n - 1 && C.rng() < 0.18) continue;
    const x = -len / 2 + (i + 0.5) * span;
    C.piece(x, deckY + dh / 2, 0, span + pw * 0.5, dh, pd * 0.85, { attach: -1 });
    C.piece(x, deckY - 0.7, 0, span - pw * 0.6, 1.4, pd * 0.25, { glow: 1, greeble: false, attach: -1 });
  }
  return C.result({ height: Math.max(top, deckY + dh), radius: len / 2 + pw });
}

// ── a dome half-drowned, ringed by watchtowers ────────────────────
function dome(seed, S = 1) {
  const C = new Ctx(seed);
  C.setFrame(IDENT);
  const R = C.r(200, 320) * S, k = 0.6, sink = 0.15 * R;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(0, -sink, 0), new THREE.Quaternion(), new THREE.Vector3(1, k, 1));
  const g = new THREE.SphereGeometry(R, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  C.hi.geometry(g, m, { tint: 0.2, ao: 0.9 }); C.lo.geometry(g, m, { tint: 0.2 });
  // stepped ribs climbing the dome
  const ribs = C.ri(10, 16);
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    for (let s = 1; s < 9; s++) {
      const phi = (s / 9) * Math.PI / 2 * 0.98;
      const r = R * Math.sin(phi), y = -sink + k * R * Math.cos(phi);
      const bw = (14 - s) * S;
      C.piece(Math.cos(a) * r, y, Math.sin(a) * r, bw, bw * 1.4, bw, { attach: -1, params: { minLeaf: 3 } });
    }
  }
  // the terrace at the waterline: blocks all the way round
  const nT = 32;
  for (let i = 0; i < nT; i++) {
    const a = (i / nT) * Math.PI * 2, r = R * 0.99;
    const fr = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0)), new THREE.Vector3(1, 1, 1));
    C.setFrame(fr);
    C.piece(0, -4, 0, 26 * S, C.r(22, 34) * S, 2 * Math.PI * r / nT * 1.02, { attach: -1 });
  }
  C.setFrame(IDENT);
  // the oculus: a lit crown on top
  const topY = -sink + k * R;
  C.piece(0, topY + 6 * S, 0, 40 * S, 12 * S, 40 * S);
  C.piece(0, topY + 12.6 * S, 0, 30 * S, 1.2 * S, 30 * S, { glow: 1, greeble: false, attach: -1 });
  C.ring(R * 0.82, 2 * S, -sink + k * R * 0.55, 0, 0, 1);
  // watchtowers
  let top = topY + 13 * S;
  for (let i = 0, nW = C.ri(4, 7); i < nW; i++) {
    const a = (i / nW) * Math.PI * 2 + C.r(-0.2, 0.2), r = R * C.r(1.25, 1.45);
    const b = plinth(C, Math.cos(a) * r, Math.sin(a) * r, 50 * S, 50 * S, 2);
    top = Math.max(top, tower(C, Math.cos(a) * r, b.top, Math.sin(a) * r, 26 * S, 26 * S, C.r(90, 200) * S, C.ri(3, 5)));
  }
  // the dome's own footprint at the waterline: a ring of boxes approximates the circle
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, rr = R * 0.5;
    C.colliders.push({ x: Math.cos(a) * rr, z: Math.sin(a) * rr, hx: rr, hz: rr, yaw: 0, round: rr, top: topY });
  }
  C.casters.push({ x: 0, z: 0, r: R * 0.8, top: topY });
  return C.result({ height: top, radius: R * 1.5 });
}

// ── a tower snapped in half, its top lying in the sea ─────────────
function collapsed(seed, S = 1) {
  const C = new Ctx(seed);
  C.setFrame(IDENT);
  const base = plinth(C, 0, 0, C.r(150, 220) * S, C.r(130, 190) * S, 2);
  const tw = C.r(65, 95) * S, td = tw * C.r(0.8, 1.0);
  const stub = tower(C, 0, base.top, 0, tw, td, C.r(140, 240) * S, C.ri(3, 4));
  // the break: jagged blocks on top of the stub
  for (let i = 0; i < 7; i++) {
    const bh = C.r(6, 30) * S;
    C.piece(C.r(-0.4, 0.4) * tw, stub + bh / 2 - 4 * S, C.r(-0.4, 0.4) * td, C.r(8, 26) * S, bh, C.r(8, 26) * S, { params: { minLeaf: 3 } });
  }
  // the fallen section: nearly flat, half sunk, pointing away from its stump
  const L = C.r(220, 340) * S, tilt = C.r(1.25, 1.45), yaw = C.r(0, Math.PI * 2);
  const reach = tw * 0.9 + (L / 2) * Math.sin(tilt);
  const hc = (L / 2) * Math.cos(tilt) - 14 * S;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, -tilt, 'YXZ'));
  const fm = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(yaw) * reach, hc, -Math.sin(yaw) * reach), q, new THREE.Vector3(1, 1, 1));
  C.setFrame(fm);
  C.piece(0, 0, 0, tw * 0.9, L, td * 0.9, { attach: -1 });
  C.piece(0, L * 0.18, 0, tw * 0.9 + 8 * S, 5 * S, td * 0.9 + 8 * S, { greeble: false, attach: -1 });
  // rubble in the water around the fall
  for (let i = 0; i < 9; i++) {
    const a = C.r(0, Math.PI * 2), r = C.r(0.2, 1.1) * reach;
    const rm = new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(a) * r, C.r(-6, 2) * S, Math.sin(a) * r),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(C.r(-0.4, 0.4), C.r(0, 6), C.r(-0.4, 0.4))), new THREE.Vector3(1, 1, 1));
    C.setFrame(rm);
    const bs = C.r(12, 34) * S;
    C.piece(0, 0, 0, bs, bs * C.r(0.6, 1.2), bs * C.r(0.7, 1.3), { attach: -1, params: { minLeaf: 3 } });
  }
  return C.result({ height: stub + 30 * S, radius: reach + L / 2 });
}

export const ARCHETYPES = { spire, gate, array, shard, causeway, dome, collapsed };
