// ═══════════════════════════════════════════════════════════════════
//  WIND SHADOW  —  the wind the boat actually feels
// ═══════════════════════════════════════════════════════════════════
// Big structures and rocks block the wind. Downwind of one there's a lee
// about seven times its height long, widening as it goes, where the wind
// drops away and swirls. Sail into it and the boat stalls; sail out and
// it fills again.
import * as THREE from 'three';
import { wind } from './wind.js';
import { casters } from './props/mega/sites.js';
import { islandColliders } from './props/placement.js';

const LEE_LENGTH = 7;          // × the obstacle's height
const LEE_SPREAD = 0.12;       // widening per metre downwind
const LEE_DEPTH = 0.85;        // how much wind is lost in the heart of it

export const localWind = {
  vec: new THREE.Vector2(),
  factor: 1,                   // 1 = full wind, ~0.15 = deep in a lee
  speed: 0,
};

function leeOf(o, r, top, px, pz, wx, wz) {
  const dx = px - o.x, dz = pz - o.z;
  const along = dx * wx + dz * wz;                 // > 0: we're downwind of it
  if (along < -r) return 0;
  const len = top * LEE_LENGTH;
  if (along > len) return 0;
  const lat = Math.abs(dx * wz - dz * wx);
  const width = r + Math.max(along, 0) * LEE_SPREAD;
  if (lat > width) return 0;
  return THREE.MathUtils.smoothstep(len - along, 0, len * 0.6)
       * THREE.MathUtils.smoothstep(width - lat, 0, width * 0.4);
}

let smooth = 1;
export function updateLocalWind(px, pz, t, dt) {
  const s = wind.speed || 1e-3;
  const wx = wind.vec.x / s, wz = wind.vec.y / s;    // unit, downwind
  let lee = 0;
  for (const c of casters) {
    if (Math.abs(c.x - px) > c.top * LEE_LENGTH + c.r || Math.abs(c.z - pz) > c.top * LEE_LENGTH + c.r) continue;
    lee = Math.max(lee, leeOf(c, c.r, c.top, px, pz, wx, wz));
  }
  for (const c of islandColliders) {
    if (!c.top) continue;
    lee = Math.max(lee, leeOf(c, Math.max(c.hx, c.hz), c.top, px, pz, wx, wz));
  }
  // air doesn't switch off instantly
  smooth += ((1 - LEE_DEPTH * lee) - smooth) * Math.min(1, dt * 1.5);
  localWind.factor = smooth;

  // in the lee the wind also wanders: eddies off the obstacle
  const swirl = (1 - smooth) * (Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + 1.7) * 0.3);
  const c = Math.cos(swirl), sn = Math.sin(swirl);
  localWind.vec.set(wind.vec.x * c - wind.vec.y * sn, wind.vec.x * sn + wind.vec.y * c).multiplyScalar(smooth);
  localWind.speed = wind.speed * smooth;
}
