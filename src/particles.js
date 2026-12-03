// ═══════════════════════════════════════════════════════════════════
//  PARTICLES  (wind motes + bow spray)
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { renderer, scene, camera } from './core.js';
import { wind } from './wind.js';
import { localWind } from './windshadow.js';
import { B } from './boat/physics.js';
import { boat } from './boat/model.js';
import { LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG } from './glsl.js';

function softSprite(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, outer);
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ── motes ─────────────────────────────────────────────────────────
const MOTE_N = 420;
const moteGeo = new THREE.BufferGeometry();
const motePos = new Float32Array(MOTE_N * 3);
const moteSize = new Float32Array(MOTE_N);
const moteSeed = new Float32Array(MOTE_N);
for (let i = 0; i < MOTE_N; i++) {
  motePos[i * 3]     = (Math.random() - 0.5) * 260;
  motePos[i * 3 + 1] = Math.random() * 26 + 0.4;
  motePos[i * 3 + 2] = (Math.random() - 0.5) * 260;
  moteSize[i] = 0.35 + Math.random() * 1.5;
  moteSeed[i] = Math.random() * 100;
}
moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
moteGeo.setAttribute('aSize', new THREE.BufferAttribute(moteSize, 1));
moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 1));
const moteMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: {
    uTex:   { value: softSprite('rgba(255,244,222,0.95)', 'rgba(255,226,180,0.35)') },
    uTime:  { value: 0 },
    uEye:   { value: new THREE.Vector3() },
    uPR:    { value: renderer.getPixelRatio() },
  },
  vertexShader: LOGDEPTH_VERT_PARS + `
    attribute float aSize;
    attribute float aSeed;
    uniform float uTime, uPR;
    uniform vec3 uEye;
    varying float vFade;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float d = length(position - uEye);
      // fade in from far, and out when uncomfortably close
      vFade = smoothstep(2.0, 9.0, d) * (1.0 - smoothstep(70.0, 160.0, d));
      vFade *= 0.45 + 0.55 * sin(uTime * 1.7 + aSeed * 6.2);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = aSize * 240.0 * uPR / max(-mv.z, 1.0);
      ${LOGDEPTH_VERT}
    }`,
  fragmentShader: LOGDEPTH_FRAG_PARS + `
    uniform sampler2D uTex;
    varying float vFade;
    void main(){
      if (vFade <= 0.0) discard;
      vec4 t = texture2D(uTex, gl_PointCoord);
      gl_FragColor = vec4(t.rgb, t.a * vFade * 0.5);
      ${LOGDEPTH_FRAG}
    }`,
});
const motes = new THREE.Points(moteGeo, moteMat);
motes.frustumCulled = false;
scene.add(motes);

// motes drift downwind, wrapping around the boat
function updateMotes(dt, t) {
  moteMat.uniforms.uTime.value = t;
  moteMat.uniforms.uEye.value.copy(camera.position);
  const p = moteGeo.attributes.position.array;
  const wx = localWind.vec.x * 0.55, wz = localWind.vec.y * 0.55;   // motes go still in a lee
  for (let i = 0; i < MOTE_N; i++) {
    p[i * 3]     += wx * dt;
    p[i * 3 + 2] += wz * dt;
    p[i * 3 + 1] += Math.sin(t * 0.9 + i) * 0.25 * dt;
    let dx = p[i * 3] - B.x, dz = p[i * 3 + 2] - B.z;
    const R = 140;
    if (dx > R) p[i * 3] -= 2 * R; else if (dx < -R) p[i * 3] += 2 * R;
    if (dz > R) p[i * 3 + 2] -= 2 * R; else if (dz < -R) p[i * 3 + 2] += 2 * R;
    if (p[i * 3 + 1] > 30) p[i * 3 + 1] = 0.5;
    if (p[i * 3 + 1] < 0.3) p[i * 3 + 1] = 0.35;
  }
  moteGeo.attributes.position.needsUpdate = true;
}

// ── spray ─────────────────────────────────────────────────────────
const SPRAY_N = 260;
const sprayGeo = new THREE.BufferGeometry();
const sprayPos = new Float32Array(SPRAY_N * 3);
const sprayLife = new Float32Array(SPRAY_N);
const sprayVel = new Float32Array(SPRAY_N * 3);
sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
sprayGeo.setAttribute('aLife', new THREE.BufferAttribute(sprayLife, 1));
const sprayMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {
    uTex: { value: softSprite('rgba(255,255,255,0.95)', 'rgba(226,244,255,0.45)') },
    uPR:  { value: renderer.getPixelRatio() },
  },
  vertexShader: LOGDEPTH_VERT_PARS + `
    attribute float aLife;
    uniform float uPR;
    varying float vL;
    void main(){
      vL = aLife;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = (0.16 + (1.0 - aLife) * 0.34) * 300.0 * uPR / max(-mv.z, 1.0);
      ${LOGDEPTH_VERT}
    }`,
  fragmentShader: LOGDEPTH_FRAG_PARS + `
    uniform sampler2D uTex;
    varying float vL;
    void main(){
      if (vL <= 0.0) discard;
      vec4 t = texture2D(uTex, gl_PointCoord);
      gl_FragColor = vec4(t.rgb, t.a * vL * 0.75);
      ${LOGDEPTH_FRAG}
    }`,
});
const spray = new THREE.Points(sprayGeo, sprayMat);
spray.frustumCulled = false;
scene.add(spray);
let sprayHead = 0;

export function emitSpray(x, y, z, vx, vy, vz) {
  const i = sprayHead;
  sprayHead = (sprayHead + 1) % SPRAY_N;
  sprayPos[i * 3] = x; sprayPos[i * 3 + 1] = y; sprayPos[i * 3 + 2] = z;
  sprayVel[i * 3] = vx; sprayVel[i * 3 + 1] = vy; sprayVel[i * 3 + 2] = vz;
  sprayLife[i] = 1.0;
}

// the bow burying into a wave
function updateSpray(dt, seat) {
  const bowY = boat.position.y + 0.25;
  const seaAtBow = seat.yb;
  const bury = seaAtBow - bowY;
  if (B.speed > 2.2 && bury > -0.15 && Math.random() < Math.min(1, B.speed * 0.09)) {
    const cnt = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < cnt; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      emitSpray(
        seat.bx + spread, seaAtBow + 0.15, seat.bz,
        Math.sin(B.heading) * B.speed * 0.35 + (Math.random() - 0.5) * 2.6 + wind.vec.x * 0.12,
        1.6 + Math.random() * 2.4 + B.speed * 0.12,
        Math.cos(B.heading) * B.speed * 0.35 + (Math.random() - 0.5) * 2.6 + wind.vec.y * 0.12
      );
    }
  }
  for (let i = 0; i < SPRAY_N; i++) {
    if (sprayLife[i] <= 0) continue;
    sprayLife[i] -= dt * 0.75;
    sprayVel[i * 3 + 1] -= 9.0 * dt;
    sprayPos[i * 3]     += sprayVel[i * 3] * dt;
    sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
    sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
    if (sprayLife[i] < 0) sprayLife[i] = 0;
  }
  sprayGeo.attributes.position.needsUpdate = true;
  sprayGeo.attributes.aLife.needsUpdate = true;
}

export function updateParticles(dt, t, seat) {
  updateSpray(dt, seat);
  updateMotes(dt, t);
}

export function onParticlesResize() {
  moteMat.uniforms.uPR.value = renderer.getPixelRatio();
  sprayMat.uniforms.uPR.value = renderer.getPixelRatio();
}
