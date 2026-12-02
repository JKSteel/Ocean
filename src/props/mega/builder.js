// ═══════════════════════════════════════════════════════════════════
//  MEGASTRUCTURE BUILDER  —  boxes, recursive greebling, baked AO
// ═══════════════════════════════════════════════════════════════════
// Everything is made of boxes in a structure-local frame (y = 0 is the
// waterline). Scale is read from detail density, so every large face is
// recursively split into panels that are raised, ribbed, lit or left as
// seams — down to a few metres, regardless of how big the structure is.
import * as THREE from 'three';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _c = new THREE.Vector3();

// Face table: axis index, sign. Order matters only for the skip mask.
const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];
export const FACE = { PX: 0, NX: 1, PY: 2, NY: 3, PZ: 4, NZ: 5 };
const faceOf = (axis, sign) => axis * 2 + (sign > 0 ? 0 : 1);

export class MegaBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.ao = []; this.glow = []; this.tint = []; this.glyph = [];
    this.frame = new THREE.Matrix4();       // current piece transform (rotation + translation)
    this.rot = new THREE.Matrix3();
  }

  setFrame(m) {
    this.frame.copy(m);
    this.rot.setFromMatrix4(m);
    return this;
  }

  _vert(p, n, ao, o) {
    _v.copy(p).applyMatrix4(this.frame);
    this.pos.push(_v.x, _v.y, _v.z);
    this.nor.push(n.x, n.y, n.z);
    this.ao.push(ao);
    this.glow.push(o.glow || 0);
    this.tint.push(o.tint || 0);
    this.glyph.push(o.glyph || 0);
  }

  // Box centred at (cx,cy,cz) with size (sx,sy,sz) in the current frame.
  // o.attach: face index touching the parent — skipped, and its edge
  //           vertices darkened (contact shadow). o.skip: extra bitmask.
  // o.aoIn / o.aoOut: AO at the attach side / everywhere else.
  box(cx, cy, cz, sx, sy, sz, o = {}) {
    const c = [cx, cy, cz], h = [sx / 2, sy / 2, sz / 2];
    const attach = o.attach === undefined ? -1 : o.attach;
    const aoIn = o.aoIn === undefined ? 0.55 : o.aoIn;
    const aoOut = o.aoOut === undefined ? 1.0 : o.aoOut;
    const skip = (o.skip || 0) | (attach >= 0 ? 1 << attach : 0);
    const attAxis = attach >= 0 ? FACES[attach][0] : -1;
    const attSign = attach >= 0 ? FACES[attach][1] : 0;

    const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const aos = [0, 0, 0, 0];
    for (let f = 0; f < 6; f++) {
      if (skip & (1 << f)) continue;
      const [a, s] = FACES[f];
      const b = (a + 1) % 3, d = (a + 2) % 3;
      const sgn = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) {
        const p = corners[k];
        p.setComponent(a, c[a] + s * h[a]);
        p.setComponent(b, c[b] + sgn[k][0] * h[b]);
        p.setComponent(d, c[d] + sgn[k][1] * h[d]);
        let ao = aoOut;
        if (attAxis >= 0 && attAxis !== a) {
          const along = attAxis === b ? sgn[k][0] : sgn[k][1];
          if (along === attSign) ao = aoIn;
        }
        aos[k] = ao;
      }
      _n.set(0, 0, 0).setComponent(a, s).applyMatrix3(this.rot).normalize();
      // wind so the face looks outward
      _e1.subVectors(corners[1], corners[0]); _e2.subVectors(corners[2], corners[0]);
      _c.crossVectors(_e1, _e2);
      const flip = _c.getComponent(a) * s < 0;
      const order = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of order) this._vert(corners[k], _n, aos[k], o);
    }
    return this;
  }

  // Arbitrary geometry (rings etc.), flat-shaded, in the current frame.
  geometry(geo, local, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const pts = [];
    for (let i = 0; i < p.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(local));
    for (let i = 0; i < pts.length; i += 3) {
      _e1.subVectors(pts[i + 1], pts[i]); _e2.subVectors(pts[i + 2], pts[i]);
      _n.crossVectors(_e1, _e2);
      if (_n.lengthSq() < 1e-12) _n.set(0, 1, 0); else _n.normalize();
      _n.applyMatrix3(this.rot).normalize();
      for (let k = 0; k < 3; k++) this._vert(pts[i + k], _n, o.ao === undefined ? 1 : o.ao, o);
    }
    return this;
  }

  get vertexCount() { return this.pos.length / 3; }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aAo', new THREE.Float32BufferAttribute(this.ao, 1));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.tint, 1));
    g.setAttribute('aGlyph', new THREE.Float32BufferAttribute(this.glyph, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ═══════════════════════════════════════════════════════════════════
//  GREEBLING
// ═══════════════════════════════════════════════════════════════════
// A face is described by an origin corner O, in-plane axes U and V, and an
// outward axis N — each one of the frame's basis axes, given as
// { axis: 0|1|2, sign: ±1 }. Panels are boxes standing on the face.

function axisVec(ax) { return new THREE.Vector3().setComponent(ax.axis, ax.sign); }

// Emit a box on face F covering rect (u0,v0,w,h), raised by e.
function panel(B, F, u0, v0, w, h, e, o) {
  const U = axisVec(F.U), V = axisVec(F.V), N = axisVec(F.N);
  const c = F.O.clone()
    .addScaledVector(U, u0 + w / 2)
    .addScaledVector(V, v0 + h / 2)
    .addScaledVector(N, e / 2);
  const size = [0, 0, 0];
  size[F.U.axis] = w; size[F.V.axis] = h; size[F.N.axis] = e;
  B.box(c.x, c.y, c.z, size[0], size[1], size[2],
    Object.assign({ attach: faceOf(F.N.axis, -F.N.sign) }, o));
  return F.O.clone().addScaledVector(U, u0).addScaledVector(V, v0).addScaledVector(N, e);
}

export const WATERLINE_PROUD = 2.5;

// Recursively split a face rect and decorate the leaves.
// p: { minLeaf, depthScale, glyphP, glowP, ribP, stackP, waterY, level }
export function greeble(B, rng, F, u0, v0, w, h, p, depth = 0) {
  // nothing below the waterline is ever seen
  if (F.vIsUp && F.baseY + v0 + h < (p.waterY ?? -4)) return;

  const canSplitU = w > p.minLeaf * 2, canSplitV = h > p.minLeaf * 2;
  // Stop early sometimes so big plain panels sit among fine ones — a mix
  // of scales is what sells the size.
  const stop = depth > 1 && rng() < 0.16 + depth * 0.06;
  if ((canSplitU || canSplitV) && !stop) {
    const splitU = canSplitU && (!canSplitV || w * (0.7 + rng() * 0.6) > h);
    const r = 0.28 + rng() * 0.44;
    if (splitU) {
      const a = w * r;
      greeble(B, rng, F, u0, v0, a, h, p, depth + 1);
      greeble(B, rng, F, u0 + a, v0, w - a, h, p, depth + 1);
    } else {
      const a = h * r;
      greeble(B, rng, F, u0, v0, w, a, p, depth + 1);
      greeble(B, rng, F, u0, v0 + a, w, h - a, p, depth + 1);
    }
    return;
  }

  // ── leaf ──
  const m = Math.min(Math.max(Math.min(w, h) * 0.05, 0.35), 1.6);   // seam width
  const iu = u0 + m, iv = v0 + m, iw = w - 2 * m, ih = h - 2 * m;
  if (iw < 0.5 || ih < 0.5) return;
  const tint = (rng() - 0.5) * 2;
  const r = rng();
  const s = Math.min(iw, ih);
  // Panels at the waterline stay shallow, so the hull's collision envelope
  // (core + WATERLINE_PROUD) really is where the wall is.
  const atWater = F.vIsUp && F.baseY + v0 < 8;
  const maxE = atWater ? WATERLINE_PROUD - 0.5 : 9;

  if (r < p.glowP) {
    // a lit strip across the panel
    const sh = Math.min(ih * 0.25, 1.2 + rng());
    panel(B, F, iu, iv + ih * (0.3 + rng() * 0.4), iw, sh, 0.5, { glow: 1, tint });
  } else if (r < p.glowP + p.glyphP && iw * ih < 500) {
    // near-flush panel carrying glyph lights (drawn in the shader)
    panel(B, F, iu, iv, iw, ih, 0.25 + rng() * 0.3, { glyph: 1, tint, aoIn: 0.7 });
  } else if (r < p.glowP + p.glyphP + p.ribP && iw > 3) {
    // ribs: parallel fins
    const n = 3 + Math.floor(rng() * 5);
    const vertical = (F.vIsUp && rng() < 0.75);
    const span = vertical ? iw : ih;
    const fin = span / n * (0.35 + rng() * 0.3);
    const e = Math.min(s * (0.06 + rng() * 0.1), 4.5, maxE - 0.2);
    panel(B, F, iu, iv, iw, ih, 0.2, { tint, aoOut: 0.75 });
    for (let k = 0; k < n; k++) {
      const off = (k + 0.5) * span / n - fin / 2;
      if (vertical) panel(B, F, iu + off, iv, fin, ih, 0.2 + e, { tint });
      else panel(B, F, iu, iv + off, iw, fin, 0.2 + e, { tint });
    }
  } else if (r < 0.9) {
    // raised slab, sometimes with a smaller block stacked on it
    const e = Math.min(s * (0.03 + rng() * rng() * 0.22), maxE);
    const top = panel(B, F, iu, iv, iw, ih, e, { tint });
    if (rng() < p.stackP && s > 6 && !atWater) {
      const sw = iw * (0.3 + rng() * 0.5), sh = ih * (0.3 + rng() * 0.5);
      const su = (iw - sw) * rng(), sv = (ih - sh) * rng();
      panel(B, F, iu + su, iv + sv, sw, sh, Math.min(s * 0.08, 4) + 0.3,
        { tint: tint * 0.5, aoIn: 0.6 });
    }
    // big slabs get their own, finer greeble pass
    if (p.level < 1 && !atWater && iw > p.minLeaf * 3 && ih > p.minLeaf * 3 && rng() < 0.55) {
      const F2 = Object.assign({}, F, { O: F.O.clone().addScaledVector(axisVec(F.N), e), baseY: F.baseY });
      greeble(B, rng, F2, iu, iv, iw, ih, Object.assign({}, p, { level: p.level + 1, minLeaf: p.minLeaf * 0.6 }), 1);
    }
  }
  // else: leave the recess — the parent face shows through as a deep seam
}

// The five visible faces of a box piece, ready for greeble().
// Side faces use V = +y so "vertical" makes sense; the top uses x/z.
export function boxFaces(cx, cy, cz, sx, sy, sz) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const y0 = cy - hy;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const up = { axis: 1, sign: 1 };
  return [
    { O: V(cx + hx, y0, cz + hz), U: { axis: 2, sign: -1 }, V: up, N: { axis: 0, sign: 1 }, w: sz, h: sy, vIsUp: true, baseY: y0 },
    { O: V(cx - hx, y0, cz - hz), U: { axis: 2, sign: 1 },  V: up, N: { axis: 0, sign: -1 }, w: sz, h: sy, vIsUp: true, baseY: y0 },
    { O: V(cx - hx, y0, cz + hz), U: { axis: 0, sign: 1 },  V: up, N: { axis: 2, sign: 1 }, w: sx, h: sy, vIsUp: true, baseY: y0 },
    { O: V(cx + hx, y0, cz - hz), U: { axis: 0, sign: -1 }, V: up, N: { axis: 2, sign: -1 }, w: sx, h: sy, vIsUp: true, baseY: y0 },
    { O: V(cx - hx, cy + hy, cz - hz), U: { axis: 0, sign: 1 }, V: { axis: 2, sign: 1 }, N: { axis: 1, sign: 1 }, w: sx, h: sz, vIsUp: false, baseY: cy + hy },
  ];
}
