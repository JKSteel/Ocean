// ═══════════════════════════════════════════════════════════════════
//  BOAT SHADOW  —  hull and sail projected onto the water along the sun
// ═══════════════════════════════════════════════════════════════════
// No shadow map: the boat is a handful of shapes, so the CPU projects the
// sail's three corners and the hull's centre onto the sea each frame and
// the ocean shader tests against them.
import * as THREE from 'three';
import { oceanUniforms } from '../ocean.js';
import { sunDir } from '../sky.js';
import { boat, hullGroup, MAST_H, BOOM_LEN, BOOM_Y, BOAT_LEN } from './model.js';
import { B } from './physics.js';


const _p = new THREE.Vector3();
function project(x, y, z, waterY, out) {
  _p.set(x, y, z);
  hullGroup.localToWorld(_p);
  const k = (_p.y - waterY) / Math.max(sunDir.y, 0.05);
  out.set(_p.x - sunDir.x * k, _p.z - sunDir.z * k);
}

export function updateBoatShadow() {
  boat.updateMatrixWorld(true);
  const waterY = B.y - 0.14;
  const [a, b, c] = oceanUniforms.uShTri.value;
  // the sail: tack at the mast, head at the masthead, clew at the boom end
  project(0, BOOM_Y, 0.55, waterY, a);
  project(0, MAST_H - 0.5, 0.55, waterY, b);
  project(-Math.sin(B.sailAngle) * BOOM_LEN, BOOM_Y, 0.55 - Math.cos(B.sailAngle) * BOOM_LEN, waterY, c);
  // the hull barely lifts off the water, so its shadow sits right under it
  _p.set(0, 0.4, 0);
  hullGroup.localToWorld(_p);
  const k = (_p.y - waterY) / Math.max(sunDir.y, 0.05);
  oceanUniforms.uShHull.value.set(_p.x - sunDir.x * k, _p.z - sunDir.z * k, B.heading, BOAT_LEN * 0.5);
}

