// ═══════════════════════════════════════════════════════════════════
//  FFT OCEAN ON THE GPU  —  three cascades, rebuilt every frame
// ═══════════════════════════════════════════════════════════════════
// The three cascades sit side by side in one 3N×N texture, so every pass
// below does all of them at once (passes have a fixed cost on the GPU that
// matters more than their size here):
//   1. spectrum  — the amplitudes from spectrum.js advanced to time t, as
//                  the spectra of height and horizontal displacement, packed
//                  two to a complex number (the FFT of A + iB is a + ib when
//                  a, b are real)
//   2. FFT       — inverse 2D transform, 4 + 4 radix-4 Stockham passes
//   3. combine   — per cascade, into a displacement map (dx, h, dz, folding)
//                  and a slope map (sx, sz, sx², sz²), both mipmapped: the
//                  mips filter waves too small to see, and the squared
//                  slopes remember how rough the filtered-away water was.
//                  Slopes come from differences of the displaced surface,
//                  so they're right where the crests pinch.
//   4. foam      — where the surface folds (crests about to break), foam
//                  is laid down; elsewhere it fades over a few seconds
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { renderer } from '../core.js';
import { N, CASCADES, CHOP, REPEAT, noise, params, SPECTRUM_GLSL, W0_UNIFORM } from './spectrum.js';

const LOG4N = Math.log2(N) / 2;     // N must be a power of 4
const NC = CASCADES.length;
const quad = new FullScreenQuad();

const atlasRT = () => new THREE.WebGLRenderTarget(N * NC, N, {
  type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
  minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
});
const mapRT = () => {
  const rt = new THREE.WebGLRenderTarget(N, N, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: true,
  });
  rt.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return rt;
};

const work = [atlasRT(), atlasRT()];        // FFT ping-pong

// the cascades' noise, side by side like everything else
const noiseAtlas = (() => {
  const a = new Float32Array(N * NC * N * 4);
  for (let c = 0; c < NC; c++)
    for (let j = 0; j < N; j++)
      a.set(noise[c].subarray(j * N * 4, (j + 1) * N * 4), (j * N * NC + c * N) * 4);
  const tex = new THREE.DataTexture(a, N * NC, N, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
})();

export const cascades = CASCADES.map((c, i) => ({
  ...c,
  disp: mapRT(),
  slope: mapRT(),
  foam: i < 2 ? [mapRT(), mapRT()] : null,    // ripples don't break
}));

const VERT = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const COMMON = /* glsl */`
  const float NN = ${N.toFixed(1)};
  const vec2 ATLAS = vec2(${(N * NC).toFixed(1)}, ${N.toFixed(1)});
  vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
  vec2 ci(vec2 a){ return vec2(-a.y, a.x); }                       // i·a
  vec2 pack2(vec2 a, vec2 b){ return vec2(a.x - b.y, a.y + b.x); } // a + i·b
`;

const spectrumMat = new THREE.ShaderMaterial({
  uniforms: {
    uNoise: { value: noiseAtlas }, uT: { value: 0 },
    uL: { value: CASCADES.map((c) => c.L) },
    uKLo: { value: CASCADES.map((c) => c.kLo) },
    uKHi: { value: CASCADES.map((c) => Math.min(c.kHi, 1e9)) },
    uSea: { value: new THREE.Vector4() }, uSpread: { value: 10 }, uW0: { value: W0_UNIFORM },
  },
  vertexShader: VERT,
  fragmentShader: SPECTRUM_GLSL + COMMON + /* glsl */`
    uniform sampler2D uNoise;
    uniform float uT, uL[${NC}], uKLo[${NC}], uKHi[${NC}];
    void main(){
      vec2 at = floor(gl_FragCoord.xy);
      int c = int(at.x / NN);
      float blk = float(c) * NN;
      vec2 ij = vec2(at.x - blk, at.y);
      vec2 nm = ij - step(NN * 0.5, ij) * NN;          // FFT order: 0..N/2-1, -N/2..-1
      float L = uL[c];
      vec2 kv = nm * (2.0 * PI / L);
      vec2 mij = mod(NN - ij, NN);                      // where -k is stored
      vec2 n0 = texture2D(uNoise, (vec2(blk, 0.0) + ij + 0.5) / ATLAS).xy;
      vec2 n1 = texture2D(uNoise, (vec2(blk, 0.0) + mij + 0.5) / ATLAS).xy;
      vec2 h0  = n0 * amplitude(kv, L, uKLo[c], uKHi[c]) * 0.70710678;
      vec2 h0m = n1 * amplitude(-kv, L, uKLo[c], uKHi[c]) * 0.70710678;
      // h = h0 e^{-iωt} + conj(h0(-k)) e^{iωt}: each mode travels along +k
      float k = max(length(kv), 1e-6);
      float ph = omegaQ(k) * uT;
      vec2 e = vec2(cos(ph), sin(ph));
      vec2 h = cmul(h0, vec2(e.x, -e.y)) + cmul(vec2(h0m.x, -h0m.y), e);
      // horizontal displacement i·h·k/|k|: pinches the crests, like Gerstner
      vec2 dx = ci(h) * (kv.x / k), dz = ci(h) * (kv.y / k);
      gl_FragColor = vec4(pack2(h, dx), dz);
    }
  `,
  depthTest: false, depthWrite: false,
});

// One radix-4 Stockham pass: natural order in, natural order out, no bit
// reversal. Each pass combines four interleaved transforms of size s/4 into
// one of size s; four passes (s = 4, 16, 64, 256) make the whole transform.
//   y[i] = Σ_m x[base + m·N/4] · e^{+2πi·m·i/s},  base = ⌊i/s⌋·s/4 + i mod s/4
const fftMat = new THREE.ShaderMaterial({
  uniforms: { uIn: { value: null }, uSub: { value: 4 }, uHoriz: { value: 1 } },
  vertexShader: VERT,
  fragmentShader: COMMON + /* glsl */`
    uniform sampler2D uIn;
    uniform float uSub, uHoriz;
    void main(){
      vec2 at = floor(gl_FragCoord.xy);
      float blk = floor(at.x / NN) * NN;
      float idx = uHoriz > 0.5 ? at.x - blk : at.y;
      float q = uSub * 0.25;
      float base = floor(idx / uSub) * q + mod(idx, q);
      float step_ = 6.28318530718 * idx / uSub;   // + sign: the inverse transform
      vec4 acc = vec4(0.0);
      for (int m = 0; m < 4; m++){
        float p = base + float(m) * NN * 0.25;
        vec2 tc = uHoriz > 0.5 ? vec2(blk + p, at.y) : vec2(at.x, p);
        vec4 v = texture2D(uIn, (tc + 0.5) / ATLAS);
        vec2 w = vec2(cos(step_ * float(m)), sin(step_ * float(m)));
        acc += vec4(cmul(w, v.xy), cmul(w, v.zw));
      }
      gl_FragColor = acc;
    }
  `,
  depthTest: false, depthWrite: false,
});

const combineMat = new THREE.ShaderMaterial({
  uniforms: { uA: { value: null }, uBlock: { value: 0 }, uDelta: { value: 1 }, uWhich: { value: 0 }, uChop: { value: CHOP } },
  vertexShader: VERT,
  fragmentShader: COMMON + /* glsl */`
    uniform sampler2D uA;
    uniform float uBlock, uDelta, uWhich, uChop;
    // displaced position offset (dx, h, dz) at a texel of this cascade
    vec3 P(vec2 ij){
      vec2 w = mod(ij, NN);
      vec4 a = texture2D(uA, (vec2(uBlock * NN, 0.0) + w + 0.5) / ATLAS);
      return vec3(a.y * uChop, a.x, a.z * uChop);
    }
    void main(){
      vec2 ij = floor(gl_FragCoord.xy);
      vec3 p = P(ij);
      // tangents of the displaced surface along x and z
      vec3 tx = vec3(2.0 * uDelta, 0.0, 0.0) + P(ij + vec2(1.0, 0.0)) - P(ij - vec2(1.0, 0.0));
      vec3 tz = vec3(0.0, 0.0, 2.0 * uDelta) + P(ij + vec2(0.0, 1.0)) - P(ij - vec2(0.0, 1.0));
      if (uWhich < 0.5) {
        // folding: < 1 where the surface is squeezed, < 0 where it overturns
        float J = (tx.x * tz.z - tx.z * tz.x) / (4.0 * uDelta * uDelta);
        gl_FragColor = vec4(p, J);
        return;
      }
      vec3 n = cross(tz, tx);
      vec2 s = -n.xz / max(n.y, 0.05 * length(n));
      gl_FragColor = vec4(s, s * s);
    }
  `,
  depthTest: false, depthWrite: false,
});

const foamMat = new THREE.ShaderMaterial({
  uniforms: { uPrev: { value: null }, uDisp: { value: null }, uDecay: { value: 0.98 }, uJt: { value: 0.8 }, uJw: { value: 0.1 } },
  vertexShader: VERT,
  fragmentShader: /* glsl */`
    uniform sampler2D uPrev, uDisp;
    uniform float uDecay, uJt, uJw;
    varying vec2 vUv;
    void main(){
      float J = texture2D(uDisp, vUv).w;
      float f = texture2D(uPrev, vUv).r * uDecay;
      f = max(f, 1.0 - smoothstep(uJt - uJw, uJt, J));
      gl_FragColor = vec4(f, 0.0, 0.0, 1.0);
    }
  `,
  depthTest: false, depthWrite: false,
});

function pass(mat, target) {
  quad.material = mat;
  renderer.setRenderTarget(target);
  quad.render(renderer);
}

// Whitecaps appear where a cascade's surface is squeezed below its threshold.
// Set from the measured spread of J: with these, roughly 0.5% of the sea
// breaks at 7.5 m/s and a few percent at 14 m/s, close to observed
// whitecap cover (Monahan: 0.4% and 3%). None below ~4 m/s.
export const foamCfg = { lifetime: 4.5, threshold: [0.79, 0.73], width: 0.12 };

export function updateFFT(t, dt) {
  const keepTarget = renderer.getRenderTarget();

  const su = spectrumMat.uniforms;
  su.uT.value = ((t % REPEAT) + REPEAT) % REPEAT;
  su.uSea.value.set(params.alpha, params.wp, params.angle, params.scale);
  su.uSpread.value = params.sp;
  pass(spectrumMat, work[0]);

  // 4 + 4 passes, so the result ends up back in work[0]
  let src = 0;
  for (const horiz of [1, 0]) {
    for (let s = 1; s <= LOG4N; s++) {
      fftMat.uniforms.uIn.value = work[src].texture;
      fftMat.uniforms.uSub.value = 4 ** s;
      fftMat.uniforms.uHoriz.value = horiz;
      pass(fftMat, work[1 - src]);
      src = 1 - src;
    }
  }

  const cu = combineMat.uniforms;
  cu.uA.value = work[0].texture;
  cascades.forEach((c, i) => {
    cu.uBlock.value = i;
    cu.uDelta.value = c.L / N;
    cu.uWhich.value = 0; pass(combineMat, c.disp);
    cu.uWhich.value = 1; pass(combineMat, c.slope);
    if (c.foam) {
      const fu = foamMat.uniforms;
      fu.uPrev.value = c.foam[0].texture;
      fu.uDisp.value = c.disp.texture;
      fu.uDecay.value = Math.exp(-Math.max(dt, 0) / foamCfg.lifetime);
      fu.uJt.value = foamCfg.threshold[i];
      fu.uJw.value = foamCfg.width;
      pass(foamMat, c.foam[1]);
      c.foam.reverse();          // [0] is now the newest
    }
  });
  renderer.setRenderTarget(keepTarget);
}
