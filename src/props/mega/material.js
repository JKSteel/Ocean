// ═══════════════════════════════════════════════════════════════════
//  MEGASTRUCTURE STONE
// ═══════════════════════════════════════════════════════════════════
// Teal stone lit by sun + sky, with baked contact AO from the builder,
// per-panel tint, moss on anything facing up, a wet dark band at the
// waterline, glowing glyph grids on flagged panels, and the shared haze.
import * as THREE from 'three';
import { PAL } from '../../config.js';
import { skyUniforms } from '../../sky.js';
import {
  NOISE_GLSL, SKY_GLSL, ATMOS_GLSL, CLOUD_GLSL, SHADOW_GLSL,
  LOGDEPTH_VERT_PARS, LOGDEPTH_VERT, LOGDEPTH_FRAG_PARS, LOGDEPTH_FRAG,
} from '../../glsl.js';

export const megaUniforms = Object.assign({
  uEye:      { value: new THREE.Vector3() },
  uStone:    { value: new THREE.Color(PAL.stone) },
  uMoss:     { value: new THREE.Color(PAL.moss) },
  uAlgae:    { value: new THREE.Color(PAL.algae) },
  uGlowCol:  { value: new THREE.Color(PAL.glow) },
  uGround:   { value: new THREE.Color(PAL.deep) },
  uTime:     { value: 0 },
  uGlowBoost:{ value: 1 },      // the glyphs carry the night (palette.js)
}, skyUniforms);

export const megaMaterial = new THREE.ShaderMaterial({
  uniforms: megaUniforms,
  vertexShader: LOGDEPTH_VERT_PARS + /* glsl */`
    attribute float aAo, aGlow, aTint, aGlyph;
    varying float vAo, vGlow, vTint, vGlyph;
    varying vec3  vN, vLN, vLocal, vWorld;
    void main(){
      vAo = aAo; vGlow = aGlow; vTint = aTint; vGlyph = aGlyph;
      vLocal = position;
      vLN = normal;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
      ${LOGDEPTH_VERT}
    }
  `,
  fragmentShader: LOGDEPTH_FRAG_PARS + NOISE_GLSL + SKY_GLSL + ATMOS_GLSL + CLOUD_GLSL + SHADOW_GLSL + /* glsl */`
    uniform vec3  uEye, uStone, uMoss, uAlgae, uGlowCol, uGround;
    uniform float uTime, uReflectPass, uGlowBoost;
    varying float vAo, vGlow, vTint, vGlyph;
    varying vec3  vN, vLN, vLocal, vWorld;

    // 2D coordinates on whichever plane this face lies in (object space)
    vec2 faceCoords(vec3 p, vec3 n){
      vec3 a = abs(n);
      if (a.x > a.y && a.x > a.z) return p.zy;
      if (a.z > a.y) return p.xy;
      return p.xz;
    }

    // A grid of small lit glyphs: bars and dots in about half the cells.
    float glyphs(vec2 uv, float fp){
      const float CELL = 2.6;
      vec2 c = floor(uv / CELL), f = fract(uv / CELL);
      float h = hash21(c + 1000.0);
      float h2 = hash21(c + 2000.0);
      float on = step(0.6, h);
      vec2 lo = vec2(0.2), hi = vec2(0.8);
      if (h2 < 0.4)      { lo.y = 0.42; hi.y = 0.58; }          // horizontal bar
      else if (h2 < 0.7) { lo.x = 0.42; hi.x = 0.58; }          // vertical bar
      else               { lo = vec2(0.35); hi = vec2(0.65); }  // dot
      vec2 inside = step(lo, f) * step(f, hi);
      float shape = inside.x * inside.y * on;
      // further than a few pixels per cell, blend to the average glow
      float far = smoothstep(0.15, 0.5, fp / CELL);
      return mix(shape, 0.06, far);
    }

    // Engraved seams on a grid, with every cell's lines nudged by a hash so
    // it reads as cut stone rather than graph paper. Returns 0 in a groove.
    float seams(vec2 uv, float cell, float width, float fp){
      vec2 c = floor(uv / cell);
      vec2 f = fract(uv / cell);
      float h = hash21(c + 31.0);
      // some cells merge with a neighbour: skip one of their lines
      float gx = min(f.x, 1.0 - f.x) * cell, gy = min(f.y, 1.0 - f.y) * cell;
      if (h < 0.3) gx = 1e3;
      else if (h < 0.5) gy = 1e3;
      float g = min(gx, gy);
      float w = max(width, fp * 0.75);
      return mix(smoothstep(0.0, w, g), 1.0, smoothstep(0.3, 1.0, fp / cell));
    }

    void main(){
      if (uReflectPass > 0.5 && vWorld.y < -0.3) discard;   // underwater parts stay out of the mirror
      vec3 N = normalize(vN);
      vec3 V = normalize(uEye - vWorld);
      if (dot(N, V) < 0.0) N = -N;
      vec2 fuv = faceCoords(vLocal, vLN);
      float ffp = length(fwidth(fuv));

      // ── albedo ──
      vec3 base = uStone * (1.0 + vTint * 0.16);
      // broad weathering: patches of lighter and darker stone
      float wv = fbm(vLocal.xz / 70.0 + vLocal.y / 110.0 + 7.0);
      base *= 0.8 + 0.4 * wv;
      // moss on surfaces that face the sky, thickest low down
      float mossN = fbm(vLocal.xz / 9.0 + vLocal.y / 13.0);
      float moss = smoothstep(0.5, 0.85, N.y) * smoothstep(0.38, 0.62, mossN);
      moss += (1.0 - smoothstep(0.0, 60.0, vWorld.y)) * smoothstep(0.55, 0.75, mossN) * 0.6;
      base = mix(base, uMoss, clamp(moss, 0.0, 1.0) * 0.75);
      // the tide line: wet, dark, a little green
      float wet = 1.0 - smoothstep(0.5, 11.0, vWorld.y + (mossN - 0.5) * 4.0);
      base = mix(base, uAlgae, wet * 0.75);

      // close-range surface: two scales of cut seams and streaks of grime
      // running down from every ledge — what makes a 5 m panel read as stone
      float s1 = seams(fuv, 1.6, 0.05, ffp);
      float s2 = seams(fuv + 0.8, 0.55, 0.025, ffp);
      float grime = fbm(vec2(fuv.x * 0.6, fuv.y * 0.04) + 3.0);
      float detail = mix(1.0, 0.55, 1.0 - s1) * mix(1.0, 0.8, 1.0 - s2);
      // each 1.6 m plate cut from slightly different stone, its top edge
      // catching the sky and its bottom edge in shade: reads as relief
      vec2 pc = floor(fuv / 1.6), pf = fract(fuv / 1.6);
      detail *= 0.9 + 0.2 * hash21(pc + 77.0);
      float vert = 1.0 - abs(N.y);
      detail *= 1.0 + vert * (0.22 * smoothstep(0.86, 0.96, pf.y) - 0.18 * smoothstep(0.14, 0.04, pf.y));
      detail *= 0.85 + 0.3 * grime * (1.0 - abs(N.y));
      base *= mix(detail, 1.0, smoothstep(0.5, 2.0, ffp));

      // ── light ──
      float sunD = max(dot(N, uSunDir), 0.0) * (1.0 - 0.8 * cloudShadow(vWorld, uEye));
      if (sunD > 0.0) sunD *= 1.0 - sunShadow(vWorld + N * 2.0);
      float sky  = 0.5 + 0.5 * N.y;
      // Sky light: the whole dome, not just the zenith colour — at midday
      // that's most of what lights a face turned away from the sun.
      vec3 skyAmb = mix(uHorizon, uZenith, 0.45) * 1.5;
      vec3 light = uSunColor * sunD * 1.35
                 + skyAmb * (0.35 + 0.65 * sky)
                 + uGround * (1.0 - sky) * 0.8;
      vec3 col = base * light * vAo;

      // rim from the sky so silhouettes separate
      float rim = pow(1.0 - max(dot(N, V), 0.0), 4.0);
      col += uHorizon * rim * 0.08;

      // ── glow ──
      float glow = vGlow;
      if (vGlyph > 0.5){
        col *= 0.45;                        // glyph panels are dark slate
        glow = max(glow, glyphs(fuv, ffp) * 0.9);
      }
      // a slow breathing pulse so the place feels powered
      float pulse = 0.85 + 0.15 * sin(uTime * 0.7 + vLocal.y * 0.01);
      col = mix(col, uGlowCol * 2.4 * pulse * uGlowBoost, clamp(glow, 0.0, 1.0));

      // lit seams punch through the haze a little
      col = atmosphere(col, vWorld, uEye, glow * 0.45);
      gl_FragColor = vec4(col, 1.0);
      ${LOGDEPTH_FRAG}
    }
  `,
});
