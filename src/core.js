import * as THREE from 'three';
import { PAL, S } from './config.js';

// Log depth: with a linear-ish depth buffer, 0.25 m near and 34 km far leaves
// ~24 m of depth resolution at 10 km, and the megastructures' detail z-fights.
export const renderer = new THREE.WebGLRenderer({
  antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
// Only the lit meshes (islands, birds) read this — the sky and ocean are
// ShaderMaterials that blend to the horizon themselves.
scene.fog = new THREE.Fog(new THREE.Color(PAL.horizon), 260, 2600);

// Far plane reaches the background megastructures 20 km out.
export const camera = new THREE.PerspectiveCamera(S.fov, window.innerWidth / window.innerHeight, 0.25, 34000);
