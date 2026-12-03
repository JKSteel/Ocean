// ═══════════════════════════════════════════════════════════════════
//  SHORE MAPS  —  how close the sea floor comes up, for the ocean shader
// ═══════════════════════════════════════════════════════════════════
// Every structure and rock registers a footprint (a rounded, rotated box).
// They are rasterised top-down into two textures around the boat:
//   far:  8 km at ~8 m/texel — shelves seen from a distance
//   near: 1 km at ~1 m/texel — crisp foam lines when you are right there
// Channels: R eased over the shape's margin (shelf colour), G 1 at the
// footprint falling to 0 at 40 m (foam, sized in metres).
// Each map re-renders only when the footprints change or the boat drifts
// off its centre.
import * as THREE from 'three';
import { renderer } from './core.js';
import { oceanUniforms } from './ocean.js';
import { setShoreDamping } from './waves.js';

const MAX_SHAPES = 512;

// one quad per shape: 4 verts, each knowing the shape's centre-relative
// coordinates so the fragment shader can compute a rounded-box distance
const V = MAX_SHAPES * 4;
const aPos = new Float32Array(V * 2);
const aLocal = new Float32Array(V * 2);
const aShape = new Float32Array(V * 4);   // half x, half z, corner radius, margin
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V * 3), 3));
geo.setAttribute('aPos', new THREE.BufferAttribute(aPos, 2));
geo.setAttribute('aLocal', new THREE.BufferAttribute(aLocal, 2));
geo.setAttribute('aShape', new THREE.BufferAttribute(aShape, 4));
{
  const idx = [];
  for (let i = 0; i < MAX_SHAPES; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
  geo.setIndex(idx);
}

const mat = new THREE.ShaderMaterial({
  depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  uniforms: { uCenter: { value: new THREE.Vector2() }, uHalf: { value: 1 } },
  vertexShader: /* glsl */`
    attribute vec2 aPos, aLocal;
    attribute vec4 aShape;
    uniform vec2 uCenter;
    uniform float uHalf;
    varying vec2 vLocal;
    varying vec4 vShape;
    void main(){
      vLocal = aLocal; vShape = aShape;
      gl_Position = vec4((aPos - uCenter) / uHalf, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    varying vec2 vLocal;
    varying vec4 vShape;
    void main(){
      vec2 h = vShape.xy; float r = vShape.z, m = vShape.w;
      vec2 q = abs(vLocal) - (h - r);
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      float lin = clamp(1.0 - d / 40.0, 0.0, 1.0);
      float v = 1.0 - smoothstep(0.0, m, d);
      gl_FragColor = vec4(v * (2.0 - v), lin, 0.0, 1.0);
    }
  `,
});
const mesh = new THREE.Mesh(geo, mat);
mesh.frustumCulled = false;
const shoreScene = new THREE.Scene();
shoreScene.add(mesh);
const dummyCam = new THREE.Camera();

// Sources register a function returning their current shapes:
// { x, z, hx, hz, yaw, round, margin }
const sources = [];
export function addShoreSource(fn) { sources.push(fn); }

function makeMap(res, size, recentre, uTex, uCenter, uSize) {
  const rt = new THREE.WebGLRenderTarget(res, res, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false,
  });
  oceanUniforms[uTex].value = rt.texture;
  oceanUniforms[uSize].value = size;
  return { rt, size, recentre, uCenter, centre: new THREE.Vector2(NaN, NaN), dirty: true };
}

const maps = [
  makeMap(1024, 8000, 1500, 'uShoreTex', 'uShoreCenter', 'uShoreSize'),
  makeMap(1024, 1000, 150, 'uShoreTexN', 'uShoreCenterN', 'uShoreSizeN'),
];

export function markShoreDirty() { for (const m of maps) m.dirty = true; }

function render(map) {
  const { centre, size } = map;
  let n = 0;
  for (const src of sources) {
    for (const s of src()) {
      if (n >= MAX_SHAPES) break;
      const R = Math.max(s.hx, s.hz) + s.margin;
      if (Math.abs(s.x - centre.x) > size / 2 + R || Math.abs(s.z - centre.y) > size / 2 + R) continue;
      const c = Math.cos(s.yaw || 0), sn = Math.sin(s.yaw || 0);
      const ex = s.hx + s.margin, ez = s.hz + s.margin;
      const corners = [[-ex, -ez], [ex, -ez], [ex, ez], [-ex, ez]];
      for (let k = 0; k < 4; k++) {
        const v = n * 4 + k;
        const [lx, lz] = corners[k];
        // same convention as Object3D.rotation.y
        aPos[v * 2] = s.x + lx * c + lz * sn;
        aPos[v * 2 + 1] = s.z - lx * sn + lz * c;
        aLocal[v * 2] = lx; aLocal[v * 2 + 1] = lz;
        aShape[v * 4] = s.hx; aShape[v * 4 + 1] = s.hz;
        aShape[v * 4 + 2] = Math.min(s.round || 0, s.hx, s.hz); aShape[v * 4 + 3] = s.margin;
      }
      n++;
    }
  }
  geo.setDrawRange(0, n * 6);
  for (const k of ['aPos', 'aLocal', 'aShape']) geo.attributes[k].needsUpdate = true;

  mat.uniforms.uCenter.value.copy(centre);
  mat.uniforms.uHalf.value = size / 2;
  const keepTarget = renderer.getRenderTarget();
  const keepColor = renderer.getClearColor(new THREE.Color());
  const keepAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(map.rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, false, false);
  renderer.render(shoreScene, dummyCam);
  renderer.setRenderTarget(keepTarget);
  renderer.setClearColor(keepColor, keepAlpha);
  oceanUniforms[map.uCenter].value.copy(centre);
}

// The same shelf value the GPU map holds (R channel), computed exactly on
// the CPU for a point — used to calm the waves the boat feels in shallows.
export const SHELF_DAMPING = 0.75;
export function shoreAt(x, z) {
  let best = 0;
  for (const src of sources) {
    for (const s of src()) {
      const reach = Math.max(s.hx, s.hz) + s.margin;
      if (Math.abs(x - s.x) > reach || Math.abs(z - s.z) > reach) continue;
      const c = Math.cos(s.yaw || 0), sn = Math.sin(s.yaw || 0);
      const wx = x - s.x, wz = z - s.z;
      const lx = wx * c - wz * sn, lz = wx * sn + wz * c;
      const r = Math.min(s.round || 0, s.hx, s.hz);
      const qx = Math.abs(lx) - (s.hx - r), qz = Math.abs(lz) - (s.hz - r);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
      const f = THREE.MathUtils.clamp(d / s.margin, 0, 1);
      const v = 1 - f * f * (3 - 2 * f);
      best = Math.max(best, v * (2 - v));
      if (best >= 1) return 1;
    }
  }
  return best;
}
setShoreDamping((x, z) => 1 - SHELF_DAMPING * shoreAt(x, z));

export function updateShore(px, pz) {
  for (const map of maps) {
    const c = map.centre;
    if (Number.isNaN(c.x) || Math.hypot(px - c.x, pz - c.y) > map.recentre) {
      // snap to whole texels so the near map doesn't swim when it recentres
      const texel = map.size / map.rt.width;
      c.set(Math.round(px / texel) * texel, Math.round(pz / texel) * texel);
      map.dirty = true;
    }
    if (!map.dirty) continue;
    map.dirty = false;
    render(map);
  }
}
