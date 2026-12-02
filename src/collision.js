// ═══════════════════════════════════════════════════════════════════
//  COLLISION  —  the hull against structures and rocks
// ═══════════════════════════════════════════════════════════════════
// Obstacles are waterline footprints: rotated, rounded boxes
// { x, z, hx, hz, yaw, round, top }. The hull is three circles along its
// centreline. Contacts push the boat out, cancel the velocity going into
// the wall (with a little bounce), scrub speed along it, and twist the hull
// away — so a glancing blow slides you along a wall instead of stopping you.
import { B } from './boat/physics.js';
import { BOAT_LEN, BOAT_BEAM } from './boat/model.js';
import { colliders as megaColliders } from './props/mega/sites.js';
import { islandColliders } from './props/placement.js';

const HULL_R = BOAT_BEAM * 0.5;
const HULL_OFF = [BOAT_LEN * 0.32, 0, -BOAT_LEN * 0.32];
const BOUNCE = 0.25;
const SCRUB = 0.35;          // fraction of along-wall speed lost per unit of impact
const TWIST = 0.09;

const SOURCES = [megaColliders, islandColliders];

// Signed distance from (px,pz) to a footprint, and the outward normal.
const _hit = { d: 0, nx: 0, nz: 0 };
export function footprintDistance(o, px, pz) {
  const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
  const wx = px - o.x, wz = pz - o.z;
  // world → local (inverse of Object3D.rotation.y)
  const lx = wx * c - wz * s, lz = wx * s + wz * c;
  const r = Math.min(o.round || 0, o.hx, o.hz);
  const qx = Math.abs(lx) - (o.hx - r), qz = Math.abs(lz) - (o.hz - r);
  let nlx, nlz, d;
  if (qx > 0 || qz > 0) {
    const mx = Math.max(qx, 0), mz = Math.max(qz, 0);
    const len = Math.hypot(mx, mz) || 1;
    d = Math.hypot(mx, mz) - r;
    nlx = (mx / len) * Math.sign(lx); nlz = (mz / len) * Math.sign(lz);
  } else {
    // inside: leave by the nearest side
    d = Math.max(qx, qz) - r;
    if (qx > qz) { nlx = Math.sign(lx) || 1; nlz = 0; } else { nlx = 0; nlz = Math.sign(lz) || 1; }
  }
  _hit.d = d;
  _hit.nx = nlx * c + nlz * s;
  _hit.nz = -nlx * s + nlz * c;
  return _hit;
}

// Resolve this frame's contacts. Returns the strongest impact (m/s into
// the wall) and where it happened, for spray and camera shake.
const impact = { strength: 0, x: 0, z: 0, nx: 0, nz: 0 };
export function collideBoat() {
  impact.strength = 0;
  const fx = Math.sin(B.heading), fz = Math.cos(B.heading);
  const rx = -Math.cos(B.heading), rz = Math.sin(B.heading);    // starboard

  for (const list of SOURCES) {
    for (const o of list) {
      // cheap reject before the exact test
      const reach = Math.max(o.hx, o.hz) + BOAT_LEN;
      if (Math.abs(o.x - B.x) > reach || Math.abs(o.z - B.z) > reach) continue;

      for (const off of HULL_OFF) {
        const px = B.x + fx * off, pz = B.z + fz * off;
        const h = footprintDistance(o, px, pz);
        const pen = HULL_R - h.d;
        if (pen <= 0) continue;
        const nx = h.nx, nz = h.nz;

        B.x += nx * pen; B.z += nz * pen;

        // world velocity, then strip the part going into the wall
        const vx = fx * B.speed + rx * B.lateral, vz = fz * B.speed + rz * B.lateral;
        const vn = vx * nx + vz * nz;
        if (vn < 0) {
          let ux = vx - (1 + BOUNCE) * vn * nx, uz = vz - (1 + BOUNCE) * vn * nz;
          const scrub = Math.max(0, 1 - SCRUB * Math.min(-vn, 2));
          // scrub only the along-wall part; the bounce stays
          const tn = ux * nx + uz * nz;
          ux = nx * tn + (ux - nx * tn) * scrub;
          uz = nz * tn + (uz - nz * tn) * scrub;
          B.speed = ux * fx + uz * fz;
          B.lateral = ux * rx + uz * rz;

          // twist: an off-centre push turns the hull (see dr/dh = (r.z, -r.x))
          const ox = fx * off, oz = fz * off;
          B.heading += TWIST * (oz * nx - ox * nz) * -vn;

          if (-vn > impact.strength) {
            impact.strength = -vn;
            impact.x = px - nx * HULL_R; impact.z = pz - nz * HULL_R;
            impact.nx = nx; impact.nz = nz;
          }
        }
      }
    }
  }
  return impact;
}

// Is a point inside anything (below its top)? Used to keep the camera out
// of walls. Returns the first obstacle hit, or null.
export function pointBlocked(px, py, pz, pad) {
  for (const list of SOURCES) {
    for (const o of list) {
      const reach = Math.max(o.hx, o.hz) + pad;
      if (Math.abs(o.x - px) > reach || Math.abs(o.z - pz) > reach) continue;
      if (o.top !== undefined && py > o.top + pad) continue;
      if (footprintDistance(o, px, pz).d < pad) return o;
    }
  }
  return null;
}
