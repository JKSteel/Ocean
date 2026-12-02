import * as THREE from 'three';
import { PAL } from './config.js';
import { scene } from './core.js';
import { NOISE_GLSL, SKY_GLSL, LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG } from './glsl.js';
import { skyUniforms } from './sky.js';
import { NW, STEEPNESS, waveUniform, sea } from './waves.js';

// Radial grid with exponential ring spacing: dense underfoot, vast at
// the horizon, constant screen-space triangle size in between.
function makeOceanGeometry(rings, sectors, rInner, rOuter) {
  const verts = [];
  const idx = [];
  verts.push(0, 0, 0);                       // centre vertex
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const r = rInner * Math.pow(rOuter / rInner, t);
    for (let j = 0; j < sectors; j++) {
      const a = (j / sectors) * Math.PI * 2;
      verts.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  // Wind every triangle counter-clockwise seen from ABOVE, so the surface
  // faces the sky. Wound the other way, back-face culling makes the whole
  // ocean invisible from a camera above the water.
  for (let j = 0; j < sectors; j++) {
    idx.push(0, 1 + ((j + 1) % sectors), 1 + j);
  }
  for (let i = 0; i < rings - 1; i++) {
    const a0 = 1 + i * sectors;
    const a1 = 1 + (i + 1) * sectors;
    for (let j = 0; j < sectors; j++) {
      const jn = (j + 1) % sectors;
      idx.push(a0 + j, a1 + jn, a1 + j);
      idx.push(a0 + j, a0 + jn, a1 + jn);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  return g;
}

export const oceanUniforms = Object.assign({
  uTime:      { value: 0 },
  uWaveA:     { value: waveUniform },
  uSteep:     { value: STEEPNESS },
  uAmpScale:  { value: sea.ampScale },
  uEye:       { value: new THREE.Vector3() },
  uDeep:      { value: new THREE.Color(PAL.deep) },
  uShallow:   { value: new THREE.Color(PAL.shallow) },
  uScatter:   { value: new THREE.Color(PAL.scatter) },
  uFoam:      { value: new THREE.Color(PAL.foam) },
  // noise-field centres (see noise.js): ripples, crest foam, wake foam
  uNC0:       { value: new THREE.Vector2() },
  uNC1:       { value: new THREE.Vector2() },
  uNC2:       { value: new THREE.Vector2() },
  // foam map written by wake.js
  uWakeTex:   { value: null },
  uWakeCenter:{ value: new THREE.Vector2() },
  uWakeSize:  { value: 200 },
}, skyUniforms);

// Noise scales and drifts — the CPU needs them to compute the centres.
export const NOISE_FIELDS = [
  { uniform: 'uNC0', scale: 0.85, vx: 0.35, vz: -0.22 },   // ripples
  { uniform: 'uNC1', scale: 0.55, vx: 0.05, vz: 0.05 },    // crest foam
  { uniform: 'uNC2', scale: 1.9,  vx: 0.0,  vz: 0.0 },     // wake foam
];

const oceanMat = new THREE.ShaderMaterial({
  uniforms: oceanUniforms,
  defines: { NW: NW },
  // DoubleSide so a wave crest passing over the camera still shows water
  side: THREE.DoubleSide,
  vertexShader: LOGDEPTH_VERT_PARS + /* glsl */`
    uniform float uTime, uSteep, uAmpScale;
    uniform vec4  uWaveA[NW];
    uniform vec3  uEye;

    varying vec3  vWorld;
    varying vec3  vNrm;
    varying float vHeight;
    varying float vDist;
    varying float vCrest;

    void main(){
      vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
      vec2 p  = wp.xz;
      float dist = length(p - uEye.xz);

      vec3 disp = vec3(0.0);
      vec3 n = vec3(0.0, 1.0, 0.0);
      float crest = 0.0;
      float bigAmp = 0.0;

      for (int i = 0; i < NW; i++){
        vec2  d = uWaveA[i].xy;
        float A = uWaveA[i].z * uAmpScale;
        float L = uWaveA[i].w;

        // Retire short waves with distance — they only alias out there.
        float fade = 1.0 - smoothstep(L * 45.0, L * 45.0 + L * 150.0, dist);
        A *= fade;

        float k = 6.28318530718 / L;
        float phase = k * dot(d, p) - sqrt(9.81 * k) * uTime;
        float S = sin(phase), C = cos(phase);
        float QA = (uSteep / (k * float(NW))) * fade;

        disp.x += QA * d.x * C;
        disp.z += QA * d.y * C;
        disp.y += A * S;

        n.x -= d.x * k * A * C;
        n.z -= d.y * k * A * C;
        n.y -= QA * k * S;

        if (i < 3){ crest += A * S; bigAmp += A; }
      }

      vec3 worldPos = wp + disp;
      vWorld  = worldPos;
      vNrm    = normalize(n);
      vHeight = disp.y;
      vDist   = dist;
      vCrest  = crest / max(bigAmp, 0.0001);

      gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      ${LOGDEPTH_VERT}
    }
  `,
  fragmentShader: LOGDEPTH_FRAG_PARS + NOISE_GLSL + SKY_GLSL + /* glsl */`
    uniform float uTime, uAmpScale;
    uniform vec3  uEye, uDeep, uShallow, uScatter, uFoam;
    uniform vec2  uNC0, uNC1, uNC2;
    uniform sampler2D uWakeTex;
    uniform vec2  uWakeCenter;
    uniform float uWakeSize;

    varying vec3  vWorld;
    varying vec3  vNrm;
    varying float vHeight;
    varying float vDist;
    varying float vCrest;

    void main(){
      vec3 V = normalize(uEye - vWorld);
      vec3 N = normalize(vNrm);
      vec2 rel = vWorld.xz - uEye.xz;       // small numbers for the noise

      // ── wake foam map ──
      float trail = 0.0, arm = 0.0;
      vec2 armGrad = vec2(0.0);
      vec2 wuv = (vWorld.xz - uWakeCenter) / uWakeSize + 0.5;
      if (all(greaterThan(wuv, vec2(0.0))) && all(lessThan(wuv, vec2(1.0)))){
        vec2 edge = min(wuv, 1.0 - wuv);
        float ef = smoothstep(0.0, 0.08, min(edge.x, edge.y));
        vec2 w = texture2D(uWakeTex, wuv).rg * ef;
        trail = w.r; arm = w.g;
        // slope of the arm ridge, so it catches the light like a real swell
        float px = 1.5 / uWakeSize;
        armGrad = vec2(texture2D(uWakeTex, wuv + vec2(px, 0.0)).g - texture2D(uWakeTex, wuv - vec2(px, 0.0)).g,
                       texture2D(uWakeTex, wuv + vec2(0.0, px)).g - texture2D(uWakeTex, wuv - vec2(0.0, px)).g) * ef;
      }
      N = normalize(N - vec3(armGrad.x, 0.0, armGrad.y) * 0.9);

      // Fine ripple detail, faded out with distance to stop it fizzing.
      float dfade = 1.0 - smoothstep(24.0, 190.0, vDist);
      if (dfade > 0.001){
        vec2 q = rel * 0.85 + uNC0;
        float e = 0.35;
        float n0 = fbm(q);
        float nx = fbm(q + vec2(e, 0.0));
        float nz = fbm(q + vec2(0.0, e));
        N = normalize(N + vec3(-(nx - n0), 0.0, -(nz - n0)) * 1.9 * dfade);
      }

      float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
      fres = mix(0.022, 1.0, fres);

      vec3 R = reflect(-V, N);
      R.y = abs(R.y) * 0.92 + 0.015;
      vec3 sky = skyColor(normalize(R));

      // Body colour: crests catch light, troughs go deep.
      float lift = clamp(vHeight / (uAmpScale * 1.7) * 0.5 + 0.5, 0.0, 1.0);
      vec3 water = mix(uDeep, uShallow, pow(lift, 1.7));
      // churned water behind the stern is full of bubbles: paler, greener
      water = mix(water, uScatter * 0.6, clamp(trail, 0.0, 1.0) * 0.28);

      // Sun bleeding through the back of a wave.
      float through = pow(max(dot(V, -uSunDir), 0.0), 3.0);
      water += uScatter * through * pow(lift, 2.0) * 0.55;

      vec3 col = mix(water, sky, fres);

      // Specular: a tight sun spike plus a broad sheen.
      vec3 H = normalize(V + uSunDir);
      float ndh = max(dot(N, H), 0.0);
      col += uSunColor * (pow(ndh, 900.0) * 5.5 + pow(ndh, 60.0) * 0.22);

      // Foam on the sharpest crests.
      float fn = fbm(rel * 0.55 + uNC1);
      float foam = smoothstep(0.62, 0.95, vCrest) * smoothstep(0.35, 0.72, fn);
      foam *= 1.0 - smoothstep(120.0, 520.0, vDist);
      // Wake foam: coverage from the map, broken up by noise so it reads as
      // bubbles and lace rather than paint.
      if (trail + arm > 0.002){
        float wn = fbm(rel * 1.9 + uNC2);
        wn = clamp((wn - 0.22) / 0.56, 0.0, 1.0);
        float tf = smoothstep(1.1 - trail * 0.8, 1.35 - trail * 0.8, wn + 0.1) * min(trail * 1.4, 1.0);
        float af = smoothstep(1.0 - arm, 1.2 - arm, wn) * min(arm * 1.4, 1.0);
        foam = max(foam, max(tf, af * 0.8));
      }
      col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.85);

      // Dissolve into the sky long before the mesh runs out.
      vec3 toFrag = normalize(vWorld - uEye);
      float haze = smoothstep(500.0, 3200.0, vDist);
      col = mix(col, skyColor(toFrag) * 0.97, haze);

      gl_FragColor = vec4(col, 1.0);
      ${LOGDEPTH_FRAG}
    }
  `,
});

export const ocean = new THREE.Mesh(makeOceanGeometry(190, 240, 0.7, 4200), oceanMat);
ocean.frustumCulled = false;
scene.add(ocean);
