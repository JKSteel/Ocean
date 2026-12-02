// Shared tools for building landmark geometry: a merge-builder that bakes
// flat normals + a per-vertex glow weight, the shared prop shader, and a
// deterministic integer hash for placement.
import * as THREE from 'three';
import { PAL } from '../config.js';
import { sunDir } from '../sky.js';
import { LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG } from '../glsl.js';

// Use imul and unsigned shifts: a signed >> sign-extends, which makes bit 31
// of the xor always cancel and caps the result at 0.5.
export function hash2i(ix, iz, salt) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ── one shader for every landmark; the glow is baked per-vertex ──
export function makePropMaterial(fogNear, fogFar, fogMax, rock) {
  return new THREE.ShaderMaterial({
  uniforms: {
    uSunDir:  { value: sunDir },
    uSunCol:  { value: new THREE.Color(PAL.sun) },
    uRock:    { value: new THREE.Color(rock) },
    uGlowCol: { value: new THREE.Color(PAL.glow) },
    uFogCol:  { value: new THREE.Color(PAL.horizon) },
    uSkyCol:  { value: new THREE.Color(PAL.zenith) },
    uFogNear: { value: fogNear },
    uFogFar:  { value: fogFar },
    uFogMax:  { value: fogMax },
  },
  vertexShader: LOGDEPTH_VERT_PARS + /* glsl */`
    attribute float aGlow;
    varying float vGlow;
    varying vec3  vN;
    varying vec3  vView;
    void main(){
      vGlow = aGlow;
      vN = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = mv.xyz;
      gl_Position = projectionMatrix * mv;
      ${LOGDEPTH_VERT}
    }
  `,
  fragmentShader: LOGDEPTH_FRAG_PARS + /* glsl */`
    uniform vec3  uSunDir, uSunCol, uRock, uGlowCol, uFogCol, uSkyCol;
    uniform float uFogNear, uFogFar, uFogMax;
    varying float vGlow;
    varying vec3  vN;
    varying vec3  vView;

    void main(){
      vec3 N = normalize(vN);
      vec3 V = normalize(-vView);
      if (dot(N, V) < 0.0) N = -N;          // keep lighting sane on either face

      vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
      vec3 upV  = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);

      float diff = max(dot(N, sunV), 0.0);
      float sky  = 0.5 + 0.5 * dot(N, upV);

      vec3 col = uRock * (0.14 + 0.28 * sky);
      col += uSkyCol * uRock * sky * 0.7;
      col += uSunCol * uRock * diff * 1.7;

      // rim light so silhouettes separate cleanly from the sky
      float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
      col += uSunCol * rim * 0.30;

      float g = clamp(vGlow, 0.0, 1.0);
      col = mix(col, uGlowCol * 2.6, g);

      float f = smoothstep(uFogNear, uFogFar, length(vView)) * uFogMax;
      f *= 1.0 - g * 0.6;                   // lit seams punch through the haze
      col = mix(col, uFogCol, f);

      gl_FragColor = vec4(col, 1.0);
      ${LOGDEPTH_FRAG}
    }
  `,
  });
}

// ── merge primitives into one geometry, baking flat normals + glow ──
export function pMat(px, py, pz, rx, ry, rz, sx, sy, sz) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
}

export function PropBuilder() { this.pos = []; this.nor = []; this.glow = []; }

PropBuilder.prototype.add = function (geo, m, glow) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const first = this.pos.length / 3;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m);
    this.pos.push(v.x, v.y, v.z);
    this.glow.push(glow);
  }
  // flat normal per triangle, guarded so a degenerate face can never
  // produce the zero-length normal that turns into NaN in the shader
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = first; i < this.pos.length / 3; i += 3) {
    a.fromArray(this.pos, i * 3);
    b.fromArray(this.pos, (i + 1) * 3);
    c.fromArray(this.pos, (i + 2) * 3);
    n.crossVectors(b.sub(a), c.sub(a));
    if (n.lengthSq() < 1e-12) n.set(0, 1, 0); else n.normalize();
    for (let k = 0; k < 3; k++) this.nor.push(n.x, n.y, n.z);
  }
  return this;
};

PropBuilder.prototype.build = function () {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
  g.computeBoundingSphere();
  return g;
};

export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 9);
export const CONE4 = new THREE.ConeGeometry(0.5, 1, 4);
export const OCT = new THREE.OctahedronGeometry(0.5, 0);
