// ═══════════════════════════════════════════════════════════════════
//  TERRAIN BUILDER  —  faceted, vertex-coloured triangles
// ═══════════════════════════════════════════════════════════════════
// Islands, rocks and plants are all built as loose triangles with flat
// normals and one colour per face: the low-poly look, and colour decided
// by each face's own height and slope. aSway marks what moves in the wind.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _n = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();

export class TerrainBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.sway = []; }

  // a, b, c: Vector3 (counter-clockwise seen from outside); col: THREE.Color
  // or a function (centre, normal) => THREE.Color; sway: number or [sa, sb, sc]
  tri(a, b, c, col, sway = 0) {
    _e1.subVectors(b, a); _e2.subVectors(c, a);
    _n.crossVectors(_e1, _e2);
    if (_n.lengthSq() < 1e-12) return this;
    _n.normalize();
    const colour = typeof col === 'function'
      ? col(_c.set((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3), _n)
      : col;
    const sw = Array.isArray(sway) ? sway : [sway, sway, sway];
    [a, b, c].forEach((p, i) => {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(colour.r, colour.g, colour.b);
      this.sway.push(sw[i]);
    });
    return this;
  }

  quad(a, b, c, d, col, sway) { return this.tri(a, b, c, col, sway).tri(a, c, d, col, sway); }

  // Any geometry, transformed by matrix m, one colour (or colour function).
  geometry(geo, m, col, sway = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const sw = typeof sway === 'function' ? sway : () => sway;
    for (let i = 0; i < p.count; i += 3) {
      _a.fromBufferAttribute(p, i).applyMatrix4(m);
      _b.fromBufferAttribute(p, i + 1).applyMatrix4(m);
      _c.fromBufferAttribute(p, i + 2).applyMatrix4(m);
      const A = _a.clone(), Bv = _b.clone(), Cv = _c.clone();
      this.tri(A, Bv, Cv, col, [sw(A), sw(Bv), sw(Cv)]);
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.sway, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// Small deterministic value noise for shaping terrain on the CPU.
export function makeNoise(rng) {
  const P = new Float32Array(512);
  for (let i = 0; i < 512; i++) P[i] = rng();
  const h = (x, y) => P[((x & 255) + ((y & 255) * 57)) & 511];
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (x, y, oct = 4) => {
    let v = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { v += a * n2(x * f + i * 17.1, y * f - i * 9.3); f *= 2.03; a *= 0.5; }
    return v;            // ~0..1, centred near 0.5
  };
}
