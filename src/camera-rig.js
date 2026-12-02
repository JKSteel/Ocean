// ═══════════════════════════════════════════════════════════════════
//  CAMERA  —  chase cam with drag-to-orbit and scroll zoom
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { renderer, camera } from './core.js';
import { oceanHeightAt } from './waves.js';
import { B } from './boat/physics.js';

export const cam = {
  yaw: 0,            // offset from dead astern
  pitch: 0.13,
  dist: 13.5,
  targetDist: 13.5,
  pos: new THREE.Vector3(0, 5, -14),
  look: new THREE.Vector3(),
};

let dragging = false, lastX = 0, lastY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  cam.yaw -= (e.clientX - lastX) * 0.005;
  cam.pitch = THREE.MathUtils.clamp(cam.pitch + (e.clientY - lastY) * 0.003, -0.12, 0.85);
  lastX = e.clientX; lastY = e.clientY;
});
addEventListener('pointerup', () => { dragging = false; });
renderer.domElement.addEventListener('wheel', (e) => {
  cam.targetDist = THREE.MathUtils.clamp(cam.targetDist + e.deltaY * 0.012, 5.5, 44);
  e.preventDefault();
}, { passive: false });

const _camTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();
export function updateCamera(dt, t) {
  cam.dist += (cam.targetDist - cam.dist) * Math.min(1, dt * 3.0);

  // pull back and drop a little as speed builds
  const spd = THREE.MathUtils.clamp(B.speed / 8, 0, 1);
  const d = cam.dist * (1 + spd * 0.16);
  const h = cam.dist * (0.30 + cam.pitch * 0.95) - spd * 0.5;

  const a = B.heading + cam.yaw;
  _camTarget.set(
    B.x - Math.sin(a) * d,
    B.y + h + 1.4,
    B.z - Math.cos(a) * d
  );

  // never let the camera dip under the sea
  const wl = oceanHeightAt(_camTarget.x, _camTarget.z, t).y;
  _camTarget.y = Math.max(_camTarget.y, wl + 1.1);

  cam.pos.lerp(_camTarget, Math.min(1, dt * 2.6));
  camera.position.copy(cam.pos);

  _lookTarget.set(
    B.x + Math.sin(B.heading) * (2.0 + spd * 5.0),
    B.y + 2.1,
    B.z + Math.cos(B.heading) * (2.0 + spd * 5.0)
  );
  cam.look.lerp(_lookTarget, Math.min(1, dt * 3.4));
  camera.lookAt(cam.look);

  // subtle roll of the frame with the boat, so the horizon breathes
  camera.rotateZ((B.roll * 0.28 + B.heel * 0.16));
}
