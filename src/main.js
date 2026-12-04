// ═══════════════════════════════════════════════════════════════════
//  MAIN LOOP
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { renderer, camera } from './core.js';
import { sun, updateSunDir, placeLights, skyMat, skyDome, updateClouds } from './sky.js';
import { ocean, oceanUniforms, NOISE_FIELDS } from './ocean.js';
import { noiseCentre } from './noise.js';
import { updateWavePhases } from './waves.js';
import { wind, updateWind } from './wind.js';
import { updateLocalWind, localWind } from './windshadow.js';
import { rig, rudder, pennant, updateSail, updatePennant, updateSheet, sailLight, lanternOn, lanternWorld } from './boat/model.js';
import { sunDir, sunLight } from './sky.js';
import { B, stepBoat, seatBoat } from './boat/physics.js';
import { updateBoatShadow } from './boat/shadow.js';
import { updateWake } from './wake.js';
import { collideBoat } from './collision.js';
import { emitSpray } from './particles.js';
import { oceanHeightAt } from './waves.js';
import { updateShore } from './shore.js';
import { updateSunShadow } from './sunshadow.js';
import { updateDiscovery, discoveryLog, resetDiscoveries } from './discovery.js';
import { updateReflection, resizeReflection } from './reflection.js';
import { updateParticles, onParticlesResize } from './particles.js';
import { refreshIslands, updateProps, nearProps } from './props/placement.js';
import { refreshSites, updateSites, addFixedSite, siteStats, siteParts } from './props/mega/sites.js';
import { updateBirds } from './birds.js';
import { composer, gradePass, resizePost } from './post.js';
import { updateCamera, cam } from './camera-rig.js';
import { readControls, updateUI, applySettings, applyTime, syncSetting } from './ui.js';
import { S, DEBUG } from './config.js';
import { updatePerf, onResolutionChange, setDebugStats } from './perf.js';

const clock = new THREE.Clock();
renderer.info.autoReset = false;       // the composer renders several passes; count the whole frame
let t = 0;
let islandAcc = 99;
let timeSync = 0;
const _lan = new THREE.Vector3();
let siteAcc = 0;

const _hit = { strength: 0, x: 0, z: 0, nx: 0, nz: 0 };

// Physics in substeps: none longer than 1/60 s, none moving the boat more
// than 1.5 m (so a boosted boat can't skip through a wall).
function stepPhysics(t0, dt) {
  const travel = Math.abs(B.speed) * S.boatSpeed * dt;
  const n = Math.min(48, Math.max(1, Math.ceil(dt * 60 - 1e-6), Math.ceil(travel / 1.5)));
  const h = dt / n;
  const ctl = readControls();
  let info, seat;
  _hit.strength = 0;
  for (let i = 1; i <= n; i++) {
    const ti = t0 + h * i;
    updateWind(ti, h);
    updateLocalWind(B.x, B.z, ti, h);
    info = stepBoat(h, ti, ctl);
    const hit = collideBoat();
    if (hit.strength > _hit.strength) Object.assign(_hit, hit);
    seat = seatBoat(ti, h);
  }
  return { info, seat, hit: _hit };
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const frameDt = Math.min(rawDt, 1 / 20);   // real time
  const dt = frameDt * S.simSpeed;           // world time
  const t0 = t;
  t += dt;
  updatePerf(rawDt);
  renderer.info.reset();

  // the day passes, if it's been asked to
  if (S.dayLen > 0) {
    S.time = (S.time + dt * 24 / (S.dayLen * 60)) % 24;
    applyTime();
    if ((timeSync += dt) > 0.5) { timeSync = 0; syncSetting('time'); }
  }

  const { info, seat, hit } = stepPhysics(t0, dt);
  if (hit.strength > 0.5) {
    // spray thrown up the wall, and a jolt
    const y = oceanHeightAt(hit.x, hit.z, t).y;
    const n = Math.min(24, Math.floor(hit.strength * 6));
    for (let i = 0; i < n; i++) {
      emitSpray(hit.x, y + 0.2, hit.z,
        hit.nx * (1 + Math.random() * 2) + (Math.random() - 0.5) * 2.5,
        2 + Math.random() * 2.5 * hit.strength,
        hit.nz * (1 + Math.random() * 2) + (Math.random() - 0.5) * 2.5);
    }
    cam.shake = Math.min(1, cam.shake + hit.strength * 0.3);
  }
  updateCamera(dt, t);
  // debug: __ocean.photo = { pos: [x,y,z], look: [x,y,z] } pins the camera
  if (DEBUG && window.__ocean?.photo) {
    const photo = window.__ocean.photo;
    camera.position.fromArray(photo.pos); camera.lookAt(...photo.look);
  }

  // ── shader uniforms ────────────────────────────────────────────
  oceanUniforms.uTime.value = t;
  oceanUniforms.uEye.value.copy(camera.position);
  updateWavePhases(camera.position.x, camera.position.z, t);
  for (const f of NOISE_FIELDS) {
    noiseCentre(oceanUniforms[f.uniform].value, camera.position.x, camera.position.z, f.scale, f.vx, f.vz, t);
  }
  skyMat.uniforms.uTime.value = t;
  updateClouds(dt, camera.position, skyMat.uniforms.uWind.value);
  gradePass.uniforms.uTime.value = t;

  ocean.position.set(B.x, 0, B.z);
  skyDome.position.copy(camera.position);

  // ── rig ────────────────────────────────────────────────────────
  rig.rotation.y = B.sailAngle;
  const camberSign = B.sailAngle < 0 ? 1 : -1;
  const camber = THREE.MathUtils.clamp(0.55 + info.appSpeed * 0.035, 0.4, 1.15) * (1 - B.luff * 0.75);
  updateSail(camberSign, camber, B.luff, t);
  updatePennant(t);
  pennant.rotation.y = info.beta;          // pennant points downwind, in the boat's frame
  rudder.rotation.y = -B.rudder * 0.42;
  updateSheet(B.sailAngle);
  updateBoatShadow();
  lanternWorld(_lan);
  oceanUniforms.uLantern.value.set(_lan.x, _lan.y, _lan.z, lanternOn);
  sailLight.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  sailLight.uSunCol.value.copy(sunLight.color).multiplyScalar(sunLight.intensity);

  updateWake(dt);
  updateShore(B.x, B.z);
  updateSunShadow(B.x, B.z);
  updateParticles(dt, t, seat);
  updateBirds(t, dt, B.x, B.z);

  islandAcc += frameDt;       // real time: a boosted boat needs refreshing just as often
  if (islandAcc > 0.6) {
    islandAcc = 0;
    refreshIslands(B.x, B.z);
    if (++siteAcc > 4) { siteAcc = 0; refreshSites(B.x, B.z); }   // they move slowly in view
  }
  updateProps(t, dt, camera.position);
  updateSites(t, dt, camera.position);

  updateDiscovery(frameDt, B.x, B.z, B.heading);
  updateUI(frameDt, info);
  updateReflection();
  composer.render();
}

function resize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  resizePost(window.innerWidth, window.innerHeight);
  onParticlesResize();
  resizeReflection();
}
addEventListener('resize', resize);
onResolutionChange(resize);      // adaptive resolution changed the pixel ratio

// start with a little way on, on a reach
B.heading = wind.angle + Math.PI * 0.55;
B.speed = 3.0;
// A hero structure a few kilometres off the starboard bow, so the first
// thing you see is something enormous.
{
  const a = B.heading + 0.35;
  addFixedSite(Math.sin(a) * 2600, Math.cos(a) * 2600, 1234567, 'spire');
}
refreshIslands(0, 0);
refreshSites(0, 0);

// Handle for debugging and automated checks from the console (?debug only).
if (DEBUG) {
  window.__ocean = { B, wind, localWind, camera, cam, siteStats, siteParts, nearProps, addFixedSite, refreshSites, discoveryLog, resetDiscoveries, S, applySettings, oceanUniforms, photo: null, get t() { return t; } };
  setDebugStats(() => {
    const s = siteStats();
    return `${renderer.info.render.triangles.toLocaleString()} tris  ${renderer.info.render.calls} draws
sites ${s.live} live, ${s.pending} pending`;
  });
}

animate();

// Launched via Run Ocean.bat: keep a line open to the server so it can
// shut down (and close its window) when this tab goes away. See vite.config.js.
if (import.meta.env.MODE === 'play') new EventSource('/__lifeline');
