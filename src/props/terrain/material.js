// ═══════════════════════════════════════════════════════════════════
//  TERRAIN MATERIAL  —  vertex-coloured, faceted, swaying where marked
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { PAL } from '../../config.js';
import { skyUniforms } from '../../sky.js';
import {
  NOISE_GLSL, SKY_GLSL, ATMOS_GLSL, CLOUD_GLSL, SHADOW_GLSL,
  LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG,
} from '../../glsl.js';

export const terrainUniforms = Object.assign({
  uEye:    { value: new THREE.Vector3() },
  uTime:   { value: 0 },
  uWind:   { value: new THREE.Vector2(1, 0) },    // world wind, m/s
  uGround: { value: new THREE.Color(PAL.deep) },
}, skyUniforms);

export const terrainMaterial = new THREE.ShaderMaterial({
  uniforms: terrainUniforms,
  vertexColors: true,
  side: THREE.DoubleSide,        // fronds and leaves are single sheets
  vertexShader: LOGDEPTH_VERT_PARS + /* glsl */`
    attribute float aSway;
    uniform float uTime;
    uniform vec2  uWind;
    varying vec3  vCol, vN, vWorld;
    void main(){
      vCol = color;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      // fronds and leaves lean downwind and flutter
      if (aSway > 0.0){
        float w = length(uWind);
        vec2 d = w > 0.01 ? uWind / w : vec2(0.0);
        float gust = sin(uTime * 1.7 + wp.x * 0.15 + wp.z * 0.11) * 0.5 + 0.5;
        float flutter = sin(uTime * 6.0 + wp.y * 2.0 + wp.x) * 0.08;
        float k = aSway * min(w, 14.0) * 0.05;
        wp.xz += d * k * (0.6 + 0.6 * gust);
        wp.y += (flutter - k * 0.3) * aSway;
      }
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
      ${LOGDEPTH_VERT}
    }
  `,
  fragmentShader: LOGDEPTH_FRAG_PARS + NOISE_GLSL + SKY_GLSL + ATMOS_GLSL + CLOUD_GLSL + SHADOW_GLSL + /* glsl */`
    uniform vec3 uEye, uGround;
    uniform float uReflectPass;
    varying vec3 vCol, vN, vWorld;
    void main(){
      if (uReflectPass > 0.5 && vWorld.y < -0.3) discard;   // underwater parts stay out of the mirror
      vec3 N = normalize(vN);
      vec3 V = normalize(uEye - vWorld);
      if (dot(N, V) < 0.0) N = -N;
      vec3 base = vCol;
      // wet where the swell washes up
      base *= mix(0.62, 1.0, smoothstep(0.1, 1.4, vWorld.y));

      float sunD = max(dot(N, uSunDir), 0.0) * (1.0 - 0.8 * cloudShadow(vWorld, uEye));
      if (sunD > 0.0) sunD *= 1.0 - sunShadow(vWorld + N * 1.5);
      float sky = 0.5 + 0.5 * N.y;
      vec3 skyAmb = mix(uHorizon, uZenith, 0.5) * 1.1;
      vec3 light = uSunColor * sunD * 1.1 + skyAmb * (0.25 + 0.6 * sky) + uGround * (1.0 - sky) * 0.6;
      vec3 col = base * light;
      float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      col += uHorizon * rim * 0.06;

      col = atmosphere(col, vWorld, uEye, 0.0);
      gl_FragColor = vec4(col, 1.0);
      ${LOGDEPTH_FRAG}
    }
  `,
});
