// ═══════════════════════════════════════════════════════════════════
//  WIND
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { S } from './config.js';
import { sea, updateWaveUniforms } from './waves.js';
import { oceanUniforms } from './ocean.js';
import { skyMat } from './sky.js';

export const wind = {
  angle: 0.6,          // direction the wind blows TOWARD
  speed: 7.5,          // m/s
  targetAngle: 0.6,
  targetSpeed: 7.5,
  gust: 0,
  vec: new THREE.Vector2(),
};

export function updateWind(t, dt) {
  // slow meander plus occasional gusts
  wind.targetAngle = 0.6 + Math.sin(t * 0.021) * 0.75 + Math.sin(t * 0.0073 + 2.1) * 0.55;
  // gusts scale with the mean so light airs stay light
  const gustAmp = 0.28 * S.wind;
  wind.targetSpeed = S.wind + Math.sin(t * 0.031 + 1.3) * gustAmp
                            + Math.sin(t * 0.011) * gustAmp * 0.7;

  wind.angle += (wind.targetAngle - wind.angle) * Math.min(1, dt * 0.35);
  wind.gust += ((Math.sin(t * 0.47) * 0.5 + Math.sin(t * 0.19 + 4.0) * 0.5) * 1.5 - wind.gust) * Math.min(1, dt * 0.8);
  wind.speed = Math.max(0.2, wind.speed + (wind.targetSpeed + wind.gust - wind.speed) * Math.min(1, dt * 0.5));

  wind.vec.set(Math.sin(wind.angle), Math.cos(wind.angle)).multiplyScalar(wind.speed);

  // the sea follows the wind, but reluctantly
  let dA = wind.angle - sea.swellAngle;
  while (dA > Math.PI) dA -= Math.PI * 2;
  while (dA < -Math.PI) dA += Math.PI * 2;
  sea.swellAngle += dA * Math.min(1, dt * 0.045);
  updateWaveUniforms();

  sea.ampScale = THREE.MathUtils.clamp(0.14 + (wind.speed - 3.0) * 0.072, 0.06, 0.95) * S.waves;
  oceanUniforms.uAmpScale.value = sea.ampScale;
  skyMat.uniforms.uWind.value.set(Math.sin(wind.angle), Math.cos(wind.angle));
}
