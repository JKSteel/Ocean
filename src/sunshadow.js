// ═══════════════════════════════════════════════════════════════════
//  SUN SHADOW MAP  —  structures shade the sea, islands and each other
// ═══════════════════════════════════════════════════════════════════
// An orthographic depth render from the sun over a 2.4 km square around
// the boat, refreshed every few frames. Objects opt in to casting by being
// on SHADOW_LAYER; shaders that receive use SHADOW_GLSL (glsl.js).
// The boat isn't in it: its own shadow is projected analytically
// (boat/shadow.js), which stays crisp at this resolution.
import * as THREE from 'three';
import { renderer, scene } from './core.js';
import { sunDir, skyUniforms } from './sky.js';

export const SHADOW_LAYER = 1;
const RES = 2048;
const SPAN = 2400;            // metres covered
const DIST = 5000;            // how far up-sun the camera sits
const EVERY = 3;              // frames between refreshes

const rt = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: true, stencilBuffer: false });
rt.depthTexture = new THREE.DepthTexture(RES, RES, THREE.FloatType);
rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;

const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 10, DIST * 2);
cam.layers.set(SHADOW_LAYER);
const depthMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

const bias = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1);

skyUniforms.uSunShadow.value = rt.depthTexture;

const _c = new THREE.Vector3(), _up = new THREE.Vector3();
let frame = 0;

export function updateSunShadow(cx, cz) {
  if (sunDir.y < 0.03) { skyUniforms.uSunShadowOn.value = 0; return; }
  if (frame++ % EVERY !== 0) return;

  // aim at the boat from up-sun
  _up.set(0, 1, 0);
  if (Math.abs(sunDir.y) > 0.98) _up.set(0, 0, 1);
  cam.up.copy(_up);
  _c.set(cx, 0, cz);
  cam.position.copy(_c).addScaledVector(sunDir, DIST);
  cam.lookAt(_c);
  cam.updateMatrixWorld();

  // snap the view to whole texels, so shadow edges don't crawl as we move
  const texel = SPAN / RES;
  const inv = cam.matrixWorldInverse;
  const p = _c.clone().applyMatrix4(inv);
  const dx = Math.round(p.x / texel) * texel - p.x, dy = Math.round(p.y / texel) * texel - p.y;
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const upv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  cam.position.addScaledVector(right, -dx).addScaledVector(upv, -dy);
  cam.updateMatrixWorld();

  const keepTarget = renderer.getRenderTarget();
  const keepOverride = scene.overrideMaterial;
  scene.overrideMaterial = depthMat;
  renderer.setRenderTarget(rt);
  renderer.clear(false, true, false);
  renderer.render(scene, cam);
  scene.overrideMaterial = keepOverride;
  renderer.setRenderTarget(keepTarget);

  skyUniforms.uSunShadowMat.value.multiplyMatrices(bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  skyUniforms.uSunShadowOn.value = 1;
}

// Everything that should cast: call on meshes as they're created.
export function castsSunShadow(obj) { obj.layers.enable(SHADOW_LAYER); return obj; }
