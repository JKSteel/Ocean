import { NOISE_PERIOD } from './glsl.js';

// The shader evaluates a noise field as fbm((world - eye) * scale + centre).
// `centre` is the eye's own noise-space position, plus drift, wrapped into
// one period. Computed here in float64, so the GPU only ever sees small
// numbers and the field is identical to fbm(world * scale + drift * t).
const mod = (a, n) => ((a % n) + n) % n;

export function noiseCentre(out, ex, ez, scale, vx, vz, t) {
  out.set(
    mod(ex * scale + vx * t, NOISE_PERIOD),
    mod(ez * scale + vz * t, NOISE_PERIOD)
  );
  return out;
}
