// ═══════════════════════════════════════════════════════════════════
//  PALETTE  —  midday and golden hour, blended by sun height
// ═══════════════════════════════════════════════════════════════════
// Rather than one fixed look, the sky, sea, light and haze slide between
// two hand-picked palettes as the sun climbs: golden hour below ~6°,
// full midday above ~32°. The Sun height slider is the time of day.
import * as THREE from 'three';
import { scene } from './core.js';
import { skyUniforms, skyMat, sunLight, hemi, fillLight } from './sky.js';
import { oceanUniforms } from './ocean.js';
import { propUniforms } from './props/builder.js';
import { gradePass } from './post.js';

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

// Pre-convert once; THREE.Color(hex) converts sRGB → linear.
const toCols = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) =>
  [k, typeof v === 'number' && v > 255 ? new THREE.Color(v) : v]));
const D = toCols(DAY), G = toCols(GOLD);

const lerpC = (target, k, t) => target.lerpColors(G[k], D[k], t);
const lerpN = (k, t) => G[k] + (D[k] - G[k]) * t;

export let dayFactor = 1;

export function applyPalette(sunElevDeg) {
  const t = THREE.MathUtils.smoothstep(sunElevDeg, 6, 32);
  dayFactor = t;

  lerpC(skyUniforms.uZenith.value, 'zenith', t);
  lerpC(skyUniforms.uHorizon.value, 'horizon', t);
  lerpC(skyUniforms.uHorizonLow.value, 'horizonLow', t);
  lerpC(skyUniforms.uSunColor.value, 'sun', t);
  skyUniforms.uFogDensity.value = lerpN('fogDensity', t);

  lerpC(skyMat.uniforms.uCloudLit.value, 'cloudLit', t);
  lerpC(skyMat.uniforms.uCloudDark.value, 'cloudDark', t);

  lerpC(oceanUniforms.uDeep.value, 'deep', t);
  lerpC(oceanUniforms.uShallow.value, 'shallow', t);
  lerpC(oceanUniforms.uScatter.value, 'scatter', t);

  lerpC(propUniforms.uRock.value, 'rock', t);

  lerpC(sunLight.color, 'sunLight', t);
  sunLight.intensity = lerpN('sunI', t);
  lerpC(hemi.color, 'hemiSky', t);
  lerpC(hemi.groundColor, 'hemiGround', t);
  hemi.intensity = lerpN('hemiI', t);
  lerpC(fillLight.color, 'fill', t);
  scene.fog.color.copy(skyUniforms.uHorizon.value);

  gradePass.uniforms.uWarm.value = lerpN('warm', t);
}

// The load-in veil fades from the colour of the sky you are about to see.
export function veilColour(sunElevDeg) {
  return sunElevDeg > 19 ? DAY.veil : GOLD.veil;
}
