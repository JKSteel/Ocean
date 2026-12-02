// ═══════════════════════════════════════════════════════════════════
//  WAKE
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { PAL } from './config.js';
import { scene } from './core.js';
import { oceanHeightAt } from './waves.js';
import { B } from './boat/physics.js';

const WAKE_MAX = 150;
const wakePts = [];   // { x, z, age, str }
const wakeGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(WAKE_MAX * 2 * 3);
  const alp = new Float32Array(WAKE_MAX * 2);
  const idx = [];
  for (let i = 0; i < WAKE_MAX - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  wakeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  wakeGeo.setIndex(idx);
  wakeGeo.setDrawRange(0, 0);
}
const wakeMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color(PAL.foam) } },
  vertexShader: `
    attribute float aAlpha;
    varying float vA;
    void main(){
      vA = aAlpha;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uColor;
    varying float vA;
    void main(){
      if (vA <= 0.002) discard;
      gl_FragColor = vec4(uColor, vA);
    }`,
});
const wake = new THREE.Mesh(wakeGeo, wakeMat);
wake.frustumCulled = false;
scene.add(wake);

let wakeAcc = 0;
export function updateWake(dt, t) {
  wakeAcc += dt;
  const moving = Math.abs(B.speed) > 0.35;
  if (wakeAcc > 0.045 && moving) {
    wakeAcc = 0;
    wakePts.push({ x: B.x, z: B.z, age: 0, str: THREE.MathUtils.clamp(B.speed / 6, 0, 1) });
    if (wakePts.length > WAKE_MAX) wakePts.shift();
  }

  // age and retire first, so the buffer we build matches the draw range
  for (const p of wakePts) p.age += dt;
  while (wakePts.length && wakePts[0].age > 5.6) wakePts.shift();

  const pos = wakeGeo.attributes.position.array;
  const alp = wakeGeo.attributes.aAlpha.array;
  const n = wakePts.length;
  for (let i = 0; i < n; i++) {
    const p = wakePts[i];
    // tangent from neighbours
    const a = wakePts[Math.max(0, i - 1)], b = wakePts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    const w = 0.55 + p.age * 0.85 + p.str * 0.6;
    const y = oceanHeightAt(p.x, p.z, t).y + 0.045;
    const alpha = Math.max(0, 1 - p.age / 5.5) * p.str * 0.55;
    pos[i * 6]     = p.x + nx * w; pos[i * 6 + 1] = y; pos[i * 6 + 2] = p.z + nz * w;
    pos[i * 6 + 3] = p.x - nx * w; pos[i * 6 + 4] = y; pos[i * 6 + 5] = p.z - nz * w;
    alp[i * 2] = alpha; alp[i * 2 + 1] = alpha;
  }
  wakeGeo.attributes.position.needsUpdate = true;
  wakeGeo.attributes.aAlpha.needsUpdate = true;
  wakeGeo.setDrawRange(0, Math.max(0, (wakePts.length - 1) * 6));
}
