// ═══════════════════════════════════════════════════════════════════
//  SHORE MAP  —  how close the sea floor comes up, for the ocean shader
// ═══════════════════════════════════════════════════════════════════
// Every structure and rock registers a footprint (a rounded, rotated box).
// They are rasterised into an 8 km top-down texture around the boat with a
// falloff margin: 1 at the wall, 0 out in open water. The ocean turns that
// into turquoise shelves, sandy shallows and foam lapping at the base.
// Re-rendered only when the footprints change or the boat drifts off-centre.
import * as THREE from 'three';
import { renderer } from './core.js';
import { oceanUniforms } from './ocean.js';

const RES = 1024;
const SIZE = 8000;
const RECENTRE = 1500;
const MAX_SHAPES = 512;

const rt = new THREE.WebGLRenderTarget(RES, RES, {
  type: THREE.HalfFloatType,
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  depthBuffer: false, stencilBuffer: false,
});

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
  uniforms: { uCenter: { value: new THREE.Vector2() }, uHalf: { value: SIZE / 2 } },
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
      float v = 1.0 - smoothstep(0.0, m, d);
      // R: eased — a broad shelf, then the drop-off (colour)
      // G: linear in distance, so foam bands can be placed in metres
      gl_FragColor = vec4(v * (2.0 - v), v, 0.0, 1.0);
    }
  `,
});
const mesh = new THREE.Mesh(geo, mat);
mesh.frustumCulled = false;
const shoreScene = new THREE.Scene();
shoreScene.add(mesh);
const dummyCam = new THREE.Camera();

oceanUniforms.uShoreTex.value = rt.texture;
oceanUniforms.uShoreSize.value = SIZE;

// Sources register a function returning their current shapes:
// { x, z, hx, hz, yaw, round, margin }
const sources = [];
export function addShoreSource(fn) { sources.push(fn); }

const centre = new THREE.Vector2(NaN, NaN);
let dirty = true;
export function markShoreDirty() { dirty = true; }

function render() {
  let n = 0;
  for (const src of sources) {
    for (const s of src()) {
      if (n >= MAX_SHAPES) break;
      const R = Math.max(s.hx, s.hz) + s.margin;
      if (Math.abs(s.x - centre.x) > SIZE / 2 + R || Math.abs(s.z - centre.y) > SIZE / 2 + R) continue;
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
  const keepTarget = renderer.getRenderTarget();
  const keepColor = renderer.getClearColor(new THREE.Color());
  const keepAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, false, false);
  renderer.render(shoreScene, dummyCam);
  renderer.setRenderTarget(keepTarget);
  renderer.setClearColor(keepColor, keepAlpha);
}

export function updateShore(px, pz) {
  if (Number.isNaN(centre.x) || Math.hypot(px - centre.x, pz - centre.y) > RECENTRE) {
    centre.set(px, pz);
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  render();
  oceanUniforms.uShoreCenter.value.copy(centre);
}
