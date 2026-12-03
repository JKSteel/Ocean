// ═══════════════════════════════════════════════════════════════════
//  PLANAR REFLECTION  —  structures and islands mirrored in the sea
// ═══════════════════════════════════════════════════════════════════
// The camera is mirrored in the sea plane (y = 0) and the casters
// (SHADOW_LAYER: structures, islands, rocks) are rendered from there at
// half resolution into a texture with a transparent background. The ocean
// samples it, rippled by its normal, and blends it over its sky reflection.
// While this pass runs, uReflectPass makes those shaders drop anything
// below the waterline, so foundations don't show up in the mirror.
import * as THREE from 'three';
import { renderer, scene, camera } from './core.js';
import { skyUniforms } from './sky.js';
import { oceanUniforms } from './ocean.js';
import { SHADOW_LAYER } from './sunshadow.js';
import { megaUniforms } from './props/mega/material.js';
import { terrainUniforms } from './props/terrain/material.js';
import { propUniforms } from './props/builder.js';

const SCALE = 0.5;
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
const mirror = new THREE.PerspectiveCamera();
mirror.layers.set(SHADOW_LAYER);

const bias = new THREE.Matrix4().set(
  0.5, 0, 0, 0.5,
  0, 0.5, 0, 0.5,
  0, 0, 0.5, 0.5,
  0, 0, 0, 1);

oceanUniforms.uRefl.value = rt.texture;

export function resizeReflection() {
  const pr = renderer.getPixelRatio();
  rt.setSize(Math.max(1, Math.floor(innerWidth * pr * SCALE)), Math.max(1, Math.floor(innerHeight * pr * SCALE)));
}
resizeReflection();

const _target = new THREE.Vector3(), _dir = new THREE.Vector3();
const EYES = [megaUniforms.uEye, terrainUniforms.uEye, propUniforms.uEye];
const _keep = EYES.map(() => new THREE.Vector3());

export function updateReflection() {
  // mirror the camera and where it's looking in the plane y = 0
  mirror.copy(camera, false);
  mirror.layers.set(SHADOW_LAYER);
  mirror.position.set(camera.position.x, -camera.position.y, camera.position.z);
  camera.getWorldDirection(_dir);
  _target.copy(camera.position).addScaledVector(_dir, 100);
  _target.y = -_target.y;
  mirror.up.set(0, 1, 0);
  mirror.lookAt(_target);
  mirror.updateMatrixWorld();
  mirror.updateProjectionMatrix();

  // lighting and haze are judged from the mirrored eye
  EYES.forEach((u, i) => { _keep[i].copy(u.value); u.value.copy(mirror.position); });
  skyUniforms.uReflectPass.value = 1;

  const keepTarget = renderer.getRenderTarget();
  const keepColor = renderer.getClearColor(new THREE.Color());
  const keepAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, true, false);
  renderer.render(scene, mirror);
  renderer.setRenderTarget(keepTarget);
  renderer.setClearColor(keepColor, keepAlpha);

  skyUniforms.uReflectPass.value = 0;
  EYES.forEach((u, i) => u.value.copy(_keep[i]));

  oceanUniforms.uReflMat.value.multiplyMatrices(bias, mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
}
