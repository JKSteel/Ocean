// ═══════════════════════════════════════════════════════════════════
//  WAKE  —  a top-down foam map the ocean shader samples
// ═══════════════════════════════════════════════════════════════════
// The old wake was a flat ribbon of geometry laid over a sloped sea, so the
// waves sliced it into floating and buried strips (and on tight turns it
// folded over itself and doubled its opacity).
//
// Now the boat's recent path is rasterised, top-down, into a 200 m texture
// that follows the boat, and the ocean shader reads it as part of its own
// surface. Nothing can clip, and MAX blending means overlaps never brighten.
//
// Channels:  R  turbulent trail behind the stern, widening with age
//            G  the two Kelvin arms from the bow shoulders, travelling
//               outward at tan(19.5°) of boat speed — which opens the V
import * as THREE from 'three';
import { renderer } from './core.js';
import { oceanUniforms } from './ocean.js';
import { B } from './boat/physics.js';
import { BOAT_LEN, BOAT_BEAM } from './boat/model.js';

const RES = 512;
const SIZE = 200;                 // metres covered by the map
const TEXEL = SIZE / RES;
const KELVIN = Math.tan(THREE.MathUtils.degToRad(19.5));

const TRAIL_LIFE = 5.5;           // seconds
const ARM_LIFE = 7.0;
const MAX_PTS = 200;              // enough for ARM_LIFE at the emit rate
const EMIT_DT = 0.04;

const rt = new THREE.WebGLRenderTarget(RES, RES, {
  type: THREE.HalfFloatType,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
  depthBuffer: false,
  stencilBuffer: false,
});

// ── ribbon geometry: three strips (trail, port arm, starboard arm) ──
const RIBBONS = 3;
const VERTS = RIBBONS * MAX_PTS * 2;
const aPos = new Float32Array(VERTS * 2);       // world xz
const aCross = new Float32Array(VERTS);         // -1 .. 1 across the strip
const aStr = new Float32Array(VERTS);
const aChan = new Float32Array(VERTS);          // 0 trail, 1 arm
{
  for (let r = 0; r < RIBBONS; r++) {
    for (let i = 0; i < MAX_PTS; i++) {
      const v = (r * MAX_PTS + i) * 2;
      aCross[v] = -1; aCross[v + 1] = 1;
      aChan[v] = aChan[v + 1] = r === 0 ? 0 : 1;
    }
  }
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('aPos', new THREE.BufferAttribute(aPos, 2));
geo.setAttribute('aCross', new THREE.BufferAttribute(aCross, 1));
geo.setAttribute('aStr', new THREE.BufferAttribute(aStr, 1));
geo.setAttribute('aChan', new THREE.BufferAttribute(aChan, 1));
// three needs a 'position' attribute to know the vertex count
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3));
{
  const idx = [];
  for (let r = 0; r < RIBBONS; r++) {
    for (let i = 0; i < MAX_PTS - 1; i++) {
      const a = (r * MAX_PTS + i) * 2;
      idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  geo.setIndex(idx);
}

const mat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendEquation: THREE.MaxEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  uniforms: {
    uCenter: { value: new THREE.Vector2() },
    uHalf:   { value: SIZE / 2 },
  },
  vertexShader: /* glsl */`
    attribute vec2  aPos;
    attribute float aCross, aStr, aChan;
    uniform vec2  uCenter;
    uniform float uHalf;
    varying float vCross, vStr, vChan;
    void main(){
      vCross = aCross; vStr = aStr; vChan = aChan;
      gl_Position = vec4((aPos - uCenter) / uHalf, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    varying float vCross, vStr, vChan;
    void main(){
      // soft-shouldered cross-section
      float v = vStr * (1.0 - smoothstep(0.35, 1.0, abs(vCross)));
      gl_FragColor = vChan < 0.5 ? vec4(v, 0.0, 0.0, 1.0) : vec4(0.0, v, 0.0, 1.0);
    }
  `,
});
const mesh = new THREE.Mesh(geo, mat);
mesh.frustumCulled = false;
const wakeScene = new THREE.Scene();
wakeScene.add(mesh);
const dummyCam = new THREE.Camera();

oceanUniforms.uWakeTex.value = rt.texture;
oceanUniforms.uWakeSize.value = SIZE;

// ── path history ──────────────────────────────────────────────────
// Each sample remembers where the stern and bow shoulders were, which way
// was starboard, and how fast the boat was going — the arms need all three.
const hist = [];
let emitAcc = 0;

function emit() {
  const fx = Math.sin(B.heading), fz = Math.cos(B.heading);
  const rx = -Math.cos(B.heading), rz = Math.sin(B.heading);     // starboard
  const sternOff = BOAT_LEN * 0.5 - 0.25, bowOff = BOAT_LEN * 0.28;
  const spd = Math.max(0, B.speed);
  hist.push({
    sx: B.x - fx * sternOff, sz: B.z - fz * sternOff,
    bx: B.x + fx * bowOff,   bz: B.z + fz * bowOff,
    px: B.x, pz: B.z, rx, rz, spd, age: 0,
    trail: THREE.MathUtils.clamp((spd - 0.3) / 3.5, 0, 1),
    arm: THREE.MathUtils.clamp((spd - 0.8) / 4.0, 0, 0.9),
  });
  if (hist.length > MAX_PTS) hist.shift();
}

// Write one strip. centre(i) gives the spine point, out(i) the half-width
// and str(i) the intensity. The cross direction comes from the spine itself,
// so the strip stays the right width through turns.
const _c = [];
function writeRibbon(r, n, centre, half, str) {
  for (let i = 0; i < n; i++) _c[i] = centre(hist[i], i);
  const base = r * MAX_PTS * 2;
  for (let i = 0; i < MAX_PTS; i++) {
    const v = base + i * 2;
    if (i >= n || n < 2) {
      aStr[v] = aStr[v + 1] = 0;
      aPos[v * 2] = aPos[v * 2 + 2] = 0; aPos[v * 2 + 1] = aPos[v * 2 + 3] = 0;
      continue;
    }
    const a = _c[Math.max(0, i - 1)], b = _c[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const tl = Math.hypot(tx, tz) || 1;
    const nx = -tz / tl, nz = tx / tl;
    const h = half(hist[i]), s = str(hist[i]);
    const [px, pz] = _c[i];
    aPos[v * 2]     = px - nx * h; aPos[v * 2 + 1] = pz - nz * h;
    aPos[v * 2 + 2] = px + nx * h; aPos[v * 2 + 3] = pz + nz * h;
    aStr[v] = aStr[v + 1] = s;
  }
}

const fade = (age, life, p) => Math.pow(Math.max(0, 1 - age / life), p);

export function updateWake(dt) {
  for (const p of hist) p.age += dt;
  while (hist.length && hist[0].age > ARM_LIFE) hist.shift();

  emitAcc += dt;
  if (emitAcc >= EMIT_DT) {
    emitAcc = 0;
    const last = hist[hist.length - 1];
    const moved = !last || Math.hypot(B.x - last.px, B.z - last.pz) > 0.05;
    if (B.speed > 0.2 && moved) emit();
  }

  const n = hist.length;
  const sideHalf = BOAT_BEAM * 0.42;
  writeRibbon(0, n,
    (p) => [p.sx, p.sz],
    (p) => BOAT_BEAM * 0.35 + p.age * 0.65 + p.spd * 0.05,
    (p) => p.trail * fade(p.age, TRAIL_LIFE, 1.3));
  for (const side of [-1, 1]) {
    writeRibbon(side < 0 ? 1 : 2, n,
      (p) => {
        const out = sideHalf + KELVIN * p.spd * p.age;
        return [p.bx + side * p.rx * out, p.bz + side * p.rz * out];
      },
      (p) => 0.3 + p.age * 0.14,
      (p) => p.arm * fade(p.age, ARM_LIFE, 1.5));
  }
  for (const k of ['aPos', 'aStr']) geo.attributes[k].needsUpdate = true;

  // window centre, snapped to whole texels so the foam doesn't shimmer
  const cx = Math.round(B.x / TEXEL) * TEXEL, cz = Math.round(B.z / TEXEL) * TEXEL;
  mat.uniforms.uCenter.value.set(cx, cz);
  oceanUniforms.uWakeCenter.value.set(cx, cz);

  const keepTarget = renderer.getRenderTarget();
  const keepColor = renderer.getClearColor(new THREE.Color());
  const keepAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, false, false);
  renderer.render(wakeScene, dummyCam);
  renderer.setRenderTarget(keepTarget);
  renderer.setClearColor(keepColor, keepAlpha);
}
