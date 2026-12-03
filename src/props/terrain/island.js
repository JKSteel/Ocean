// ═══════════════════════════════════════════════════════════════════
//  ISLANDS, ROCKS AND PLANTS
// ═══════════════════════════════════════════════════════════════════
// Everything in metres, y = 0 at the waterline.
//
// An island is a polar heightfield: an irregular shoreline, a sand beach
// running down under the water, cliffs up to a grassy plateau, and a hill
// in the middle. On some bearings the cliffs come straight down to the sea.
// Colour comes from each face's height and slope.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../mega/builder.js';
import { TerrainBuilder, makeNoise } from './builder.js';

// palette (sRGB hex → linear via THREE.Color)
const C = (h) => new THREE.Color(h);
const SAND = C(0xcdb98a), SAND_WET = C(0x9c8a62), ROCK = C(0x5e5349), ROCK_DARK = C(0x433b35);
const CLIFF = C(0x6f5e4e), GRASS = C(0x5d8a32), GRASS_DARK = C(0x426d27);
const TRUNK = C(0x7a5a3c), FROND = C(0x4f8f2e), FROND_DARK = C(0x3c7326), BUSH = C(0x3f6f2a);
const MOSS = C(0x5f7f3a);

const tmp = new THREE.Color();
function jitter(col, rng, amt = 0.06) {
  const k = 1 + (rng() - 0.5) * 2 * amt;
  return tmp.copy(col).multiplyScalar(k).clone();
}

// ── palms ─────────────────────────────────────────────────────────
function palm(T, rng, x, y, z, height, leanDir) {
  const segs = 6;
  const lean = 0.18 + rng() * 0.25;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    // trunks curve: lean grows toward the top
    const off = lean * height * f * f;
    pts.push(new THREE.Vector3(x + Math.cos(leanDir) * off, y + f * height, z + Math.sin(leanDir) * off));
  }
  const sides = 5;
  const ring = (p, r, k) => {
    const out = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + k * 0.3;
      out.push(new THREE.Vector3(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r));
    }
    return out;
  };
  let prev = ring(pts[0], 0.38, 0);
  for (let i = 1; i <= segs; i++) {
    const f = i / segs;
    const cur = ring(pts[i], 0.38 - 0.18 * f, i);
    const sw = [0.15 * (i - 1) / segs, 0.15 * f];
    for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides;
      const col = jitter(TRUNK, rng, i % 2 ? 0.12 : 0.04);
      T.tri(prev[s], cur[n], cur[s], col, [sw[0], sw[1], sw[1]]);
      T.tri(prev[s], prev[n], cur[n], col, [sw[0], sw[0], sw[1]]);
    }
    prev = cur;
  }
  // fronds: drooping strips from the crown
  const top = pts[segs];
  const nF = 7 + Math.floor(rng() * 3);
  for (let k = 0; k < nF; k++) {
    const a = (k / nF) * Math.PI * 2 + rng() * 0.4;
    const len = height * (0.32 + rng() * 0.12);
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const lift = 0.35 + rng() * 0.3;
    let p0 = top.clone(), w0 = 0.1;
    const col = rng() < 0.5 ? FROND : FROND_DARK;
    for (let s = 1; s <= 4; s++) {
      const f = s / 4;
      // arcs up, then droops
      const p1 = top.clone().addScaledVector(dir, len * f);
      p1.y += len * (lift * f - 0.9 * f * f);
      const w1 = Math.sin(Math.PI * Math.min(f * 1.1, 1)) * len * 0.14 + 0.05;
      const a0 = p0.clone().addScaledVector(side, w0), b0 = p0.clone().addScaledVector(side, -w0);
      const a1 = p1.clone().addScaledVector(side, w1), b1 = p1.clone().addScaledVector(side, -w1);
      const s0 = 0.3 + (s - 1) * 0.2, s1 = 0.3 + s * 0.2;
      // a little fold down the midrib so it catches light on both halves
      const m0 = p0.clone(), m1 = p1.clone(); m0.y += 0.06 * len * 0.1; m1.y += 0.06 * len * 0.1;
      T.tri(m0, a1, a0, col, [s0, s1, s0]).tri(m0, m1, a1, col, [s0, s1, s1]);
      T.tri(m0, b0, b1, col, [s0, s0, s1]).tri(m0, b1, m1, col, [s0, s1, s1]);
      p0 = p1; w0 = w1;
    }
  }
}

function bush(T, rng, x, y, z, r) {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y + r * 0.45, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rng(), rng() * 6, rng())),
    new THREE.Vector3(r, r * 0.7, r));
  T.geometry(g, m, () => jitter(BUSH, rng, 0.15), (p) => Math.max(0, (p.y - y) / (r * 1.4)) * 0.25);
}

// ── island ────────────────────────────────────────────────────────
// R: shoreline radius (m), H: plateau height (m). Returns geometry for two
// LODs plus collision circles and wind blockers, in island-local metres.
export function buildIsland(seed, R, H, { plants = true } = {}) {
  const rng = mulberry32(seed);
  const noise = makeNoise(rng);
  const NS = 72, NR = 30;

  // irregular shoreline: a few harmonics with random phases (periodic in θ)
  const harm = [];
  for (let k = 1; k <= 6; k++) harm.push([k, (0.22 / k) * (0.5 + rng()), rng() * Math.PI * 2]);
  const shore = (th) => 1 + harm.reduce((s, [k, a, p]) => s + a * Math.sin(k * th + p), 0);
  // bearings where the cliff runs straight into the sea
  const cliffPhase = rng() * Math.PI * 2, cliffAmt = 0.3 + rng() * 0.5;
  const cliffy = (th) => Math.max(0, Math.sin(th + cliffPhase)) * cliffAmt;
  const hillX = (rng() - 0.5) * 0.3, hillZ = (rng() - 0.5) * 0.3;

  const height = (rn, th, x, z) => {
    const c = cliffy(th);
    const beachTop = 0.84 - 0.18 * c;            // where the beach meets the cliff
    const cliffTop = beachTop - 0.12 - 0.06 * (1 - c);
    let y;
    if (rn >= 1.0) y = -(rn - 1.0) * 30;                                  // under water
    else if (rn >= beachTop) y = (1 - rn) / (1 - beachTop) * (1.6 + c * 6);  // beach
    else if (rn >= cliffTop) {                                             // cliff
      const f = (beachTop - rn) / (beachTop - cliffTop);
      y = (1.6 + c * 6) + (H * (0.8 + c * 0.3) - (1.6 + c * 6)) * (f * f * (3 - 2 * f));
    } else {                                                               // plateau and hill
      const hx = x / R - hillX, hz = z / R - hillZ;
      const hill = Math.max(0, 1 - Math.hypot(hx, hz) / 0.5);
      y = H * (0.8 + c * 0.3) + H * 0.55 * hill * hill;
    }
    // rough it up, more on the rock than the sand
    const rough = rn < beachTop ? 1 : 0.25;
    return y + (noise(x * 0.04, z * 0.04) - 0.5) * H * 0.35 * rough * Math.min(1, (1.05 - rn) * 4)
             + (noise(x * 0.15, z * 0.15, 2) - 0.5) * 1.5 * rough;
  };

  const build = (ns, nr, withPlants) => {
    const T = new TerrainBuilder();
    const ringR = (i) => 1.25 * Math.pow(i / nr, 0.8);   // denser near the shore
    const P = [];
    for (let i = 0; i <= nr; i++) {
      const row = [];
      for (let j = 0; j < ns; j++) {
        const th = (j / ns) * Math.PI * 2;
        const rn = ringR(i);
        const r = rn * R * shore(th);
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        row.push(new THREE.Vector3(x, height(rn, th, x, z), z));
      }
      P.push(row);
    }
    const colour = (c, n) => {
      const slope = 1 - n.y;
      if (c.y < 0.35) return jitter(SAND_WET, rng);
      if (slope > 0.45) return jitter(c.y > H * 0.4 && rng() < 0.4 ? ROCK_DARK : CLIFF, rng, 0.1);
      if (c.y < 3.5) return jitter(SAND, rng, 0.04);
      if (slope > 0.25) return jitter(ROCK, rng, 0.08);
      return jitter(rng() < 0.6 ? GRASS : GRASS_DARK, rng, 0.08);
    };
    const centre = new THREE.Vector3(hillX * R, height(0, 0, hillX * R, hillZ * R), hillZ * R);
    for (let j = 0; j < ns; j++) {
      const n = (j + 1) % ns;
      T.tri(centre, P[1][n], P[1][j], colour);
      for (let i = 1; i < nr; i++) {
        T.tri(P[i][j], P[i][n], P[i + 1][n], colour);
        T.tri(P[i][j], P[i + 1][n], P[i + 1][j], colour);
      }
    }
    if (withPlants) {
      // palms on the beach and plateau edges, bushes on the grass
      const nPalm = Math.round(R / 9 + rng() * R / 12);
      for (let k = 0; k < nPalm; k++) {
        const th = rng() * Math.PI * 2;
        const c = cliffy(th), beachTop = 0.84 - 0.18 * c;
        // on the beach (if this bearing has one) or back from the cliff edge
        const onBeach = c < 0.25 && rng() < 0.6;
        const rn = onBeach ? beachTop + 0.03 + rng() * (0.95 - beachTop - 0.05) : rng() * 0.5;
        const r = rn * R * shore(th), x = Math.cos(th) * r, z = Math.sin(th) * r;
        const y = height(rn, th, x, z);
        if (y < 0.8) continue;
        const outward = th + (rng() - 0.5) * 0.8;   // palms lean toward the light over the water
        palm(T, rng, x, y - 0.3, z, 8 + rng() * 7, outward);
      }
      const nBush = Math.round(R / 5);
      for (let k = 0; k < nBush; k++) {
        const th = rng() * Math.PI * 2, rn = rng() * 0.48;
        const r = rn * R * shore(th), x = Math.cos(th) * r, z = Math.sin(th) * r;
        const y = height(rn, th, x, z);
        if (y < 2) continue;
        bush(T, rng, x, y - 0.4, z, 1.2 + rng() * 2.2);
      }
    }
    return T.build();
  };

  // waterline footprint: circles along the shoreline bearings + the core
  const colliders = [];
  const NC = 12;
  let minS = Infinity;
  for (let k = 0; k < NC; k++) {
    const th = (k / NC) * Math.PI * 2;
    const s = shore(th); minS = Math.min(minS, s);
    const rr = R * s * 0.5;
    colliders.push({ x: Math.cos(th) * rr, z: Math.sin(th) * rr, hx: rr, hz: rr, yaw: 0, round: rr, top: H });
  }
  colliders.push({ x: 0, z: 0, hx: R * minS * 0.6, hz: R * minS * 0.6, yaw: 0, round: R * minS * 0.6, top: H });

  return {
    hi: build(NS, NR, plants),
    lo: build(36, 14, false),
    colliders,
    casters: [{ x: 0, z: 0, r: R * 0.8, top: H * 1.3 }],
    float: false,
    height: H * 1.6,
    radius: R * 1.3,
    terrain: true,
  };
}

// ── rocks ─────────────────────────────────────────────────────────
// Unit-sized (radius ~1) sea stacks and boulders, banded and mossy on top.
export function buildRock(seed, { tall = 1, sharp = 0.3 } = {}) {
  const rng = mulberry32(seed);
  const noise = makeNoise(rng);
  // weld first: the icosahedron gives every face its own vertex copies, and
  // displacing those separately tears cracks between the faces
  const base = new THREE.IcosahedronGeometry(1, 2);
  base.deleteAttribute('normal'); base.deleteAttribute('uv');
  const g = mergeVertices(base);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise(v.x * 1.3 + 3, v.z * 1.3 + v.y * 0.7, 3);
    const n2 = noise(v.x * 3.1 - 7, v.y * 3.1 + v.z * 2.0, 2);
    v.multiplyScalar(0.7 + n * 0.6 + (n2 - 0.5) * 0.35 + (rng() - 0.5) * sharp * 0.25);
    v.y = v.y * tall;
    if (v.y < -0.3 * tall) v.y = -0.3 * tall - (v.y + 0.3 * tall) * 0.2;  // a flatter, wider foot
    p.setXYZ(i, v.x, v.y + 0.25 * tall, v.z);
  }
  const T = new TerrainBuilder();
  const band = makeNoise(rng);
  T.geometry(g, new THREE.Matrix4(), (c, n) => {
    if (n.y > 0.75 && c.y > 0.2) return jitter(MOSS, rng, 0.1);
    const b = band(c.y * 3, 0.5, 2);
    return jitter(b > 0.55 ? ROCK_DARK : b > 0.42 ? ROCK : CLIFF, rng, 0.06);
  });
  return T.build();
}
