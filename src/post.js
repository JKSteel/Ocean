// ═══════════════════════════════════════════════════════════════════
//  POST PROCESSING
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { renderer, scene, camera } from './core.js';

export const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
export const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight), 0.52, 0.62, 0.80
);
composer.addPass(bloom);

const GradePass = {
  uniforms: {
    tDiffuse: { value: null },
    uTime:    { value: 0 },
    uVig:     { value: 1.0 },
    uWarm:    { value: 1.0 },     // golden-hour shadow lift, faded out by day
  },
  vertexShader: `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVig, uWarm;
    varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // gentle warm lift in the shadows
      c = mix(c, c * vec3(1.04, 1.0, 0.95) + vec3(0.012, 0.006, 0.0), 0.6 * uWarm);
      // vignette
      vec2 d = vUv - 0.5;
      float v = 1.0 - dot(d, d) * 0.95 * uVig;
      c *= v;
      // a whisper of grain so gradients don't band
      float g = fract(sin(dot(vUv * 1024.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      c += (g - 0.5) * 0.010;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
export const gradePass = new ShaderPass(GradePass);
composer.addPass(gradePass);
composer.addPass(new OutputPass());

export function resizePost(w, h) {
  composer.setPixelRatio(renderer.getPixelRatio());   // follows adaptive resolution
  composer.setSize(w, h);
}
