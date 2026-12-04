// ═══════════════════════════════════════════════════════════════════
//  ADAPTIVE RESOLUTION  (+ the ?debug overlay)
// ═══════════════════════════════════════════════════════════════════
// Watches the frame time and steps the render resolution down when the
// machine can't keep up, and back up when it has headroom. The ocean and
// sky shaders cost per pixel, so resolution is the lever that matters.
import { renderer } from './core.js';
import { DEBUG } from './config.js';

const STEPS = [1, 0.85, 0.72, 0.6, 0.5];
const SLOW = 1 / 45;          // sustained frames slower than this: drop a step
const FAST = 1 / 57;          // sustained frames faster than this: try going back up
const HOLD_DOWN = 1.5;        // seconds of slow frames before dropping
const HOLD_UP = 6;            // seconds of fast frames before raising
const COOLDOWN = 20;          // after dropping, don't raise again for this long
const WARMUP = 5;             // seconds: startup hitches (shaders compiling) don't count

const base = Math.min(window.devicePixelRatio, 2);
let step = 0;
let avg = 1 / 60;
let slowFor = 0, fastFor = 0, sinceDrop = 99;
let onChange = () => {};

export function onResolutionChange(fn) { onChange = fn; }
export function resolutionScale() { return STEPS[step]; }

function apply() {
  renderer.setPixelRatio(base * STEPS[step]);
  onChange();
}

let age = 0;
export function updatePerf(rawDt) {
  if (DEBUG) updateOverlay(rawDt);
  if ((age += rawDt) < WARMUP) return;
  avg += (rawDt - avg) * 0.1;
  sinceDrop += rawDt;
  slowFor = avg > SLOW ? slowFor + rawDt : 0;
  fastFor = avg < FAST ? fastFor + rawDt : 0;
  if (slowFor > HOLD_DOWN && step < STEPS.length - 1) {
    step++; slowFor = 0; sinceDrop = 0; apply();
  } else if (fastFor > HOLD_UP && step > 0 && sinceDrop > COOLDOWN) {
    step--; fastFor = 0; apply();
  }
}

// ── debug overlay ─────────────────────────────────────────────────
let el = null, acc = 0, frames = 0;
let statsFn = () => '';
export function setDebugStats(fn) { statsFn = fn; }
function updateOverlay(dt) {
  if (!el) {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:8px;top:8px;font:11px/1.4 monospace;color:#fff;' +
      'background:rgba(0,0,0,.45);padding:4px 7px;border-radius:3px;pointer-events:none;z-index:9;white-space:pre';
    document.body.appendChild(el);
  }
  acc += dt; frames++;
  if (acc < 0.5) return;
  el.textContent = `${(frames / acc).toFixed(0)} fps  res ×${STEPS[step]}\n${statsFn()}`;
  acc = 0; frames = 0;
}
