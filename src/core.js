import * as THREE from 'three';
import { PAL, S } from './config.js';

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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

// Far plane reaches the background megastructures 20 km out. Near plane is
// pulled back off 0.08 to keep depth precision comfortable across that range;
// nothing ever renders closer than a couple of metres.
export const camera = new THREE.PerspectiveCamera(S.fov, window.innerWidth / window.innerHeight, 0.25, 34000);
