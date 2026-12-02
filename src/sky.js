import * as THREE from 'three';
import { PAL, S } from './config.js';
import { scene } from './core.js';
import { NOISE_GLSL, SKY_GLSL, LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG } from './glsl.js';

// Sun sits low for a permanent golden hour, drifting imperceptibly.
export const sun = { azim: THREE.MathUtils.degToRad(24) };
export const sunDir = new THREE.Vector3();
export function updateSunDir() {
  const el = THREE.MathUtils.degToRad(S.sunElev);
  sunDir.set(
    Math.cos(el) * Math.sin(sun.azim),
    Math.sin(el),
    Math.cos(el) * Math.cos(sun.azim)
  ).normalize();
}
updateSunDir();

// Shared by every shader that calls skyColor().
export const skyUniforms = {
  uZenith:     { value: new THREE.Color(PAL.zenith) },
  uHorizon:    { value: new THREE.Color(PAL.horizon) },
  uHorizonLow: { value: new THREE.Color(PAL.horizonLow) },
  uSunColor:   { value: new THREE.Color(PAL.sun) },
  uSunDir:     { value: sunDir },
  // aerial perspective (ATMOS_GLSL)
  uFogDensity: { value: 1.4e-4 },
  uFogHeight:  { value: 400 },
};

// ── sky dome ──────────────────────────────────────────────────────
export const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: Object.assign({
    uTime:      { value: 0 },
    uWind:      { value: new THREE.Vector2(1, 0) },
    uCloudLit:  { value: new THREE.Color(PAL.cloudLit) },
    uCloudDark: { value: new THREE.Color(PAL.cloudDark) },
  }, skyUniforms),
  vertexShader: LOGDEPTH_VERT_PARS + /* glsl */`
    varying vec3 vDir;
    void main(){
      vDir = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      ${LOGDEPTH_VERT}
    }
  `,
  fragmentShader: LOGDEPTH_FRAG_PARS + NOISE_GLSL + SKY_GLSL + /* glsl */`
    uniform float uTime;
    uniform vec2 uWind;
    uniform vec3 uCloudLit, uCloudDark;
    varying vec3 vDir;

    void main(){
      vec3 dir = normalize(vDir);
      vec3 col = skyColor(dir);

      // High, slow cloud sheet — projected onto a flat ceiling.
      if (dir.y > 0.008){
        vec2 cp = dir.xz / (dir.y + 0.10) * 0.055 - uWind * uTime * 0.0016;
        float f  = fbm(cp);
        float f2 = fbm(cp * 2.7 + 5.0);
        float mask = smoothstep(0.47, 0.86, f * 0.75 + f2 * 0.25);
        mask *= smoothstep(0.008, 0.20, dir.y) * smoothstep(1.0, 0.45, dir.y);

        float lit = pow(max(dot(dir, uSunDir), 0.0), 2.2);
        vec3 cc = mix(uCloudDark, uCloudLit, 0.35 + 0.65 * lit);
        // wispy edges rather than hard blobs
        col = mix(col, cc, mask * 0.72);
      }

      gl_FragColor = vec4(col, 1.0);
      ${LOGDEPTH_FRAG}
    }
  `,
});
export const skyDome = new THREE.Mesh(new THREE.SphereGeometry(24000, 48, 28), skyMat);
skyDome.frustumCulled = false;
scene.add(skyDome);

// ── lights ────────────────────────────────────────────────────────
export const sunLight = new THREE.DirectionalLight(0xffd6a0, 2.6);
scene.add(sunLight);
export const hemi = new THREE.HemisphereLight(0x9fc9e8, 0x14414f, 1.25);
scene.add(hemi);
export const fillLight = new THREE.DirectionalLight(0xffc9a0, 0.35);
scene.add(fillLight);

export function placeLights() {
  sunLight.position.copy(sunDir).multiplyScalar(120);
  fillLight.position.set(-sunDir.x, 0.4, -sunDir.z).multiplyScalar(80);
}
placeLights();
