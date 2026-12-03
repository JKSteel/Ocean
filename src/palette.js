// ═══════════════════════════════════════════════════════════════════
//  PALETTE  —  night, golden hour and midday, blended by the sun's height
// ═══════════════════════════════════════════════════════════════════
// The sky, sea, light and haze slide between hand-picked palettes as the
// sun moves: night below about -8°, golden hour around the horizon, full
// midday above ~32°. At night the light is the moon (see sky.js).
import * as THREE from 'three';
import { scene } from './core.js';
import { skyUniforms, skyMat, sunLight, hemi, fillLight, sun } from './sky.js';
import { oceanUniforms } from './ocean.js';
import { propUniforms } from './props/builder.js';
import { gradePass } from './post.js';
import { megaUniforms } from './props/mega/material.js';
import { setLantern } from './boat/model.js';

const DAY = {
  zenith: 0x1452c2, horizon: 0xa8d3ef, horizonLow: 0x86b9d2, sun: 0xfff3de,
  cloudLit: 0xffffff, cloudDark: 0x8ea8c6,
  deep: 0x07385a, shallow: 0x138ca6, scatter: 0x46dccb,
  rock: 0x514a44,
  sunLight: 0xfff2de, sunI: 3.1, hemiSky: 0xa8d2ff, hemiGround: 0x1b5868, hemiI: 1.5,
  fill: 0xd6ecff, fogDensity: 0.6e-4, warm: 0.0, veil: '#e9f5fb',
};
const GOLD = {
  zenith: 0x2a5c86, horizon: 0xf2c188, horizonLow: 0xc98a5f, sun: 0xffe0ab,
  cloudLit: 0xffe9c9, cloudDark: 0xa9819a,
  deep: 0x082b3d, shallow: 0x1b7f88, scatter: 0x7fd6b8,
  rock: 0x2c2a3a,
  sunLight: 0xffd6a0, sunI: 1.6, hemiSky: 0x9fc9e8, hemiGround: 0x14414f, hemiI: 0.95,
  fill: 0xffc9a0, fogDensity: 1.5e-4, warm: 1.0, veil: '#f7dcae',
};

const NIGHT = {
  zenith: 0x040a1a, horizon: 0x15233a, horizonLow: 0x0c1626, sun: 0xb8c8ec,
  cloudLit: 0x4a5a78, cloudDark: 0x141b2a,
  deep: 0x020911, shallow: 0x06303b, scatter: 0x0d5d5a,
  rock: 0x1c1d24,
  sunLight: 0x9fb6e0, sunI: 0.55, hemiSky: 0x3a5078, hemiGround: 0x061420, hemiI: 0.4,
  fill: 0x6078a8, fogDensity: 1.0e-4, warm: 0.0, veil: '#0a1424',
};

// Pre-convert once; THREE.Color(hex) converts sRGB → linear.
const toCols = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) =>
  [k, typeof v === 'number' && v > 255 ? new THREE.Color(v) : v]));
const D = toCols(DAY), G = toCols(GOLD), N = toCols(NIGHT);

// gold→day by t, then toward night by n
let night = 0;
const _c = new THREE.Color();
const lerpC = (target, k, t) => target.lerpColors(G[k], D[k], t).lerp(_c.copy(N[k]), night);
const lerpN = (k, t) => { const v = G[k] + (D[k] - G[k]) * t; return v + (N[k] - v) * night; };

export let dayFactor = 1;
export let nightFactor = 0;

export function applyPalette(sunElevDeg) {
  const t = THREE.MathUtils.smoothstep(sunElevDeg, 6, 32);
  night = THREE.MathUtils.smoothstep(-sunElevDeg, 1, 9);
  dayFactor = t;
  nightFactor = night;

  lerpC(skyUniforms.uZenith.value, 'zenith', t);
  lerpC(skyUniforms.uHorizon.value, 'horizon', t);
  lerpC(skyUniforms.uHorizonLow.value, 'horizonLow', t);
  lerpC(skyUniforms.uSunColor.value, 'sun', t);
  skyUniforms.uSunColor.value.multiplyScalar(sun.lightFade);
  skyUniforms.uFogDensity.value = lerpN('fogDensity', t);

  lerpC(skyMat.uniforms.uCloudLit.value, 'cloudLit', t);
  lerpC(skyMat.uniforms.uCloudDark.value, 'cloudDark', t);

  lerpC(oceanUniforms.uDeep.value, 'deep', t);
  lerpC(oceanUniforms.uShallow.value, 'shallow', t);
  lerpC(oceanUniforms.uScatter.value, 'scatter', t);

  lerpC(propUniforms.uRock.value, 'rock', t);

  lerpC(sunLight.color, 'sunLight', t);
  sunLight.intensity = lerpN('sunI', t) * sun.lightFade;
  lerpC(hemi.color, 'hemiSky', t);
  lerpC(hemi.groundColor, 'hemiGround', t);
  hemi.intensity = lerpN('hemiI', t);
  lerpC(fillLight.color, 'fill', t);
  scene.fog.color.copy(skyUniforms.uHorizon.value);

  gradePass.uniforms.uWarm.value = lerpN('warm', t);
  skyMat.uniforms.uNight.value = night;
  megaUniforms.uGlowBoost.value = 1 + 1.6 * night;
  setLantern(THREE.MathUtils.smoothstep(-sunElevDeg, -4, 4));
}

// The load-in veil fades from the colour of the sky you are about to see.
export function veilColour(sunElevDeg) {
  return sunElevDeg > 19 ? DAY.veil : sunElevDeg > -4 ? GOLD.veil : NIGHT.veil;
}
