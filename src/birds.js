// ═══════════════════════════════════════════════════════════════════
//  BIRDS
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { scene } from './core.js';

const birdMat = new THREE.MeshBasicMaterial({ color: 0x2f2b33, side: THREE.DoubleSide, transparent: true, opacity: 0.7 });
const birds = [];
function makeBird() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9 * 2), 3));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  const m = new THREE.Mesh(g, birdMat);
  m.frustumCulled = false;
  return m;
}
for (let f = 0; f < 3; f++) {
  const flock = {
    cx: (Math.random() - 0.5) * 400,
    cz: (Math.random() - 0.5) * 400,
    y: 24 + Math.random() * 34,
    dir: Math.random() * 6.28,
    members: [],
  };
  const n = 4 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const b = makeBird();
    scene.add(b);
    flock.members.push({
      mesh: b,
      ox: (Math.random() - 0.5) * 22,
      oz: (Math.random() - 0.5) * 22,
      oy: (Math.random() - 0.5) * 6,
      ph: Math.random() * 6.28,
      sc: 0.7 + Math.random() * 0.7,
    });
  }
  birds.push(flock);
}

export function updateBirds(t, dt, px, pz) {
  for (const fl of birds) {
    fl.dir += Math.sin(t * 0.11 + fl.y) * 0.16 * dt;
    fl.cx += Math.sin(fl.dir) * 7.5 * dt;
    fl.cz += Math.cos(fl.dir) * 7.5 * dt;
    // keep the flock loosely in view without ever snapping
    const dx = fl.cx - px, dz = fl.cz - pz;
    const d = Math.hypot(dx, dz);
    if (d > 460) { fl.cx = px - dx / d * 380; fl.cz = pz - dz / d * 380; }

    for (const m of fl.members) {
      const flap = Math.sin(t * 6.5 + m.ph);
      const bx = fl.cx + m.ox, bz = fl.cz + m.oz;
      const by = fl.y + m.oy + Math.sin(t * 0.7 + m.ph) * 1.4;
      const s = m.sc;
      const fwdX = Math.sin(fl.dir), fwdZ = Math.cos(fl.dir);
      const rX = fwdZ, rZ = -fwdX;
      const wy = flap * 0.55 * s;
      const p = m.mesh.geometry.attributes.position;
      const set = (i, x, y, z) => p.setXYZ(i, x, y, z);
      // two triangles forming a shallow V
      set(0, 0, 0, 0);
      set(1, rX * 0.9 * s, wy, rZ * 0.9 * s);
      set(2, -fwdX * 0.5 * s, wy * 0.3, -fwdZ * 0.5 * s);
      set(3, 0, 0, 0);
      set(4, -rX * 0.9 * s, wy, -rZ * 0.9 * s);
      set(5, -fwdX * 0.5 * s, wy * 0.3, -fwdZ * 0.5 * s);
      p.needsUpdate = true;
      m.mesh.position.set(bx, by, bz);
    }
  }
}
