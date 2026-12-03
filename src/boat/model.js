// ═══════════════════════════════════════════════════════════════════
//  BOAT  —  hull, rig, sail, pennant, rudder, helmsman
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { PAL } from '../config.js';
import { scene } from '../core.js';

export const BOAT_LEN = 5.4;
export const BOAT_BEAM = 1.85;
export const MAST_H = 6.4;
export const BOOM_LEN = 2.6;
export const BOOM_Y = 0.95;

export const boat = new THREE.Group();
scene.add(boat);

// A zero-length normal turns into NaN inside the shader's normalize(), and the
// bloom pass then smears that one NaN texel across a whole mip block — which
// reads on screen as a big black square drifting over the scene. Never ship one.
function fixNormals(geo) {
  const n = geo.attributes.normal;
  const p = geo.attributes.position;
  if (!n) return geo;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    if (x * x + y * y + z * z > 1e-10) continue;
    const fx = p.getX(i), fy = p.getY(i), fz = p.getZ(i);
    const l = Math.hypot(fx, fy, fz);
    if (l > 1e-6) n.setXYZ(i, fx / l, fy / l, fz / l);   // point away from centre
    else n.setXYZ(i, 0, 1, 0);
  }
  n.needsUpdate = true;
  return geo;
}

export const hullGroup = new THREE.Group();   // everything that heels with the hull
boat.add(hullGroup);

function makeHullGeometry() {
  const NL = 44, NC = 26;              // sections along length, points around
  const pos = [], nor = [], idx = [];
  const half = BOAT_LEN / 2;

  const sectionPoint = (t, s) => {
    // t: -1 stern .. +1 bow;  s: 0 port gunwale .. 1 starboard gunwale
    const taper = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.5);
    const bowPinch = t > 0 ? Math.pow(1 - t, 0.42) : 1.0;
    const beam = (BOAT_BEAM / 2) * taper * (0.55 + 0.45 * bowPinch);
    const depth = 0.62 * Math.pow(Math.max(0, 1 - t * t * 0.85), 0.55);
    const sheer = 0.30 + 0.44 * Math.pow(Math.abs(t), 2.2);  // gunwale rises fore & aft

    const th = s * Math.PI;
    const x = beam * Math.cos(th);
    const y = sheer * Math.pow(Math.abs(Math.cos(th)), 1.5) - depth * Math.pow(Math.sin(th), 1.25);
    return new THREE.Vector3(x, y, t * half);
  };

  for (let i = 0; i < NL; i++) {
    const t = -1 + 2 * (i / (NL - 1));
    for (let j = 0; j < NC; j++) {
      const s = j / (NC - 1);
      const p = sectionPoint(t, s);
      pos.push(p.x, p.y, p.z);
      // Finite-difference normal. Step backwards at the far edges instead of
      // clamping — clamping collapses the difference to zero and yields a
      // zero-length normal along the whole seam.
      const sEps = s < 1 ? 0.01 : -0.01;
      const tEps = t < 1 ? 0.01 : -0.01;
      const du = sectionPoint(t, s + sEps).sub(p);
      const dv = sectionPoint(t + tEps, s).sub(p);
      const n = new THREE.Vector3().crossVectors(dv, du);
      if ((sEps < 0) !== (tEps < 0)) n.negate();   // one reversed step flips it
      n.normalize();
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < NL - 1; i++) {
    for (let j = 0; j < NC - 1; j++) {
      const a = i * NC + j, b = a + NC;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const hullMat = new THREE.MeshStandardMaterial({
  color: PAL.hull, roughness: 0.72, metalness: 0.0, side: THREE.DoubleSide, flatShading: false,
});
const hull = new THREE.Mesh(fixNormals(makeHullGeometry()), hullMat);
hullGroup.add(hull);

// gunwale rail — a lighter strip that reads the sheer line
{
  const pts = [];
  const half = BOAT_LEN / 2;
  for (let i = 0; i <= 60; i++) {
    const t = -1 + 2 * (i / 60);
    const taper = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.5);
    const bowPinch = t > 0 ? Math.pow(1 - t, 0.42) : 1.0;
    const beam = (BOAT_BEAM / 2) * taper * (0.55 + 0.45 * bowPinch);
    const sheer = 0.30 + 0.44 * Math.pow(Math.abs(t), 2.2);
    pts.push(new THREE.Vector3(beam, sheer, t * half));
  }
  const railMat = new THREE.MeshStandardMaterial({ color: PAL.hullTrim, roughness: 0.6, side: THREE.DoubleSide });
  const curveR = new THREE.CatmullRomCurve3(pts);
  const railR = new THREE.Mesh(new THREE.TubeGeometry(curveR, 70, 0.045, 6, false), railMat);
  const railL = railR.clone();
  railL.scale.x = -1;
  hullGroup.add(railR, railL);
}

// deck / thwart
{
  const deckMat = new THREE.MeshStandardMaterial({ color: PAL.deckWood, roughness: 0.85 });
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.06, 24), deckMat);
  deck.scale.set(1.0, 1, 3.0);
  deck.position.y = 0.06;
  hullGroup.add(deck);

  const thwart = new THREE.Mesh(new THREE.BoxGeometry(BOAT_BEAM * 0.82, 0.07, 0.34), deckMat);
  thwart.position.set(0, 0.30, -0.55);
  hullGroup.add(thwart);
}

// mast + boom + rigging
const sparMat = new THREE.MeshStandardMaterial({ color: PAL.spar, roughness: 0.65 });
const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.062, MAST_H, 10), sparMat);
mast.position.set(0, MAST_H / 2 + 0.05, 0.55);
hullGroup.add(mast);

// the rig rotates as one about the mast
export const rig = new THREE.Group();
rig.position.set(0, 0, 0.55);
hullGroup.add(rig);

const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, BOOM_LEN, 8), sparMat);
boom.rotation.x = Math.PI / 2;
boom.position.set(0, BOOM_Y, -BOOM_LEN / 2);
rig.add(boom);

// ── sail ──────────────────────────────────────────────────────────
const SAIL_NU = 16, SAIL_NV = 22;
const SAIL_HEAD = MAST_H - 0.55;      // height of head above boom
function makeSailGeometry() {
  const pos = [], uv = [], idx = [];
  for (let v = 0; v < SAIL_NV; v++) {
    for (let u = 0; u < SAIL_NU; u++) {
      pos.push(0, 0, 0);
      uv.push(u / (SAIL_NU - 1), v / (SAIL_NV - 1));
    }
  }
  for (let v = 0; v < SAIL_NV - 1; v++) {
    for (let u = 0; u < SAIL_NU - 1; u++) {
      const a = v * SAIL_NU + u, b = a + SAIL_NU;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A woven-cloth look: red field with a cream band and a soft weave.
function makeSailTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#d35a3c'; g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#f0dcb6';
  g.fillRect(0, 330, 256, 26);
  g.fillRect(0, 368, 256, 9);
  g.fillStyle = 'rgba(120,40,26,0.20)';
  for (let y = 0; y < 512; y += 6) g.fillRect(0, y, 256, 1);
  g.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 0; x < 256; x += 9) g.fillRect(x, 0, 1, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const sailMat = new THREE.MeshStandardMaterial({
  map: makeSailTexture(),
  roughness: 0.92,
  side: THREE.DoubleSide,
});
// Light through the cloth: with the sun behind the sail, its lit back face
// glows through to the side you're looking at.
export const sailLight = { uSunView: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() } };
sailMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, sailLight);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSunView, uSunCol;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        // normal faces the viewer here, so the sun is behind the cloth when
        // it points away from that normal
        float back = max(dot(-normal, uSunView), 0.0);
        totalEmissiveRadiance += diffuseColor.rgb * uSunCol * pow(back, 1.5) * 0.55;
      }`);
};
const sail = new THREE.Mesh(makeSailGeometry(), sailMat);
sail.frustumCulled = false;
rig.add(sail);

const sailPos = sail.geometry.attributes.position;
// camberSign: +1 belly to port, -1 belly to starboard.  luff: 0 drawing, 1 flogging.
export function updateSail(camberSign, camber, luff, t) {
  for (let v = 0; v < SAIL_NV; v++) {
    const fv = v / (SAIL_NV - 1);
    for (let u = 0; u < SAIL_NU; u++) {
      const fu = u / (SAIL_NU - 1);
      const i = v * SAIL_NU + u;

      // Triangular planform with a little roach in the leech. The head keeps a
      // small headboard rather than tapering to a point — a fully collapsed row
      // makes degenerate triangles and zero-length normals.
      const width = Math.max(0.05,
        BOOM_LEN * Math.pow(1 - fv, 0.82) * (1 + 0.10 * Math.sin(Math.PI * fv)));
      const z = -width * fu;
      const y = BOOM_Y + fv * SAIL_HEAD;

      // belly: fullest mid-chord, mid-hoist
      let bel = Math.sin(Math.PI * Math.pow(fu, 0.85)) * Math.sin(Math.PI * Math.pow(fv, 0.75) * 0.92 + 0.08);
      let x = camberSign * camber * bel * width * 0.34;

      if (luff > 0.001) {
        // flogging: travelling ripples, strongest at the leech
        const rip = Math.sin(fu * 9.0 - t * 11.0 + fv * 3.2) * 0.5
                  + Math.sin(fu * 15.0 - t * 17.0 - fv * 2.1) * 0.25;
        x += rip * luff * width * 0.16 * Math.pow(fu, 1.3);
        x += Math.sin(fv * 7.0 - t * 9.0) * luff * 0.05;
      }
      sailPos.setXYZ(i, x, y, z);
    }
  }
  sailPos.needsUpdate = true;
  sail.geometry.computeVertexNormals();
  fixNormals(sail.geometry);
}

// mainsheet — a line from boom end down to the transom
const sheetLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xd8c69e, transparent: true, opacity: 0.65, fog: false })
);
sheetLine.frustumCulled = false;
hullGroup.add(sheetLine);

export function updateSheet(sailAngle) {
  const p = sheetLine.geometry.attributes.position;
  const bx = -Math.sin(sailAngle) * BOOM_LEN * 0.92;
  const bz = 0.55 - Math.cos(sailAngle) * BOOM_LEN * 0.92;
  p.setXYZ(0, bx, BOOM_Y, bz);
  p.setXYZ(1, 0, 0.30, -BOAT_LEN / 2 + 0.35);
  p.needsUpdate = true;
}

// forestay
{
  const stay = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, MAST_H + 0.05, 0.55),
      new THREE.Vector3(0, 0.52, BOAT_LEN / 2 - 0.15),
    ]),
    new THREE.LineBasicMaterial({ color: 0xd8c69e, transparent: true, opacity: 0.5 })
  );
  hullGroup.add(stay);
}

// masthead pennant — the honest wind indicator
export const pennant = new THREE.Group();
pennant.position.set(0, MAST_H - 0.1, 0.55);
hullGroup.add(pennant);
{
  const g = new THREE.BufferGeometry();
  const P = 10;
  const pos = [], idx = [];
  for (let i = 0; i < P; i++) { pos.push(0, 0.055, 0); pos.push(0, -0.055, 0); }
  for (let i = 0; i < P - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ color: PAL.sailBand, side: THREE.DoubleSide, fog: false });
  const flag = new THREE.Mesh(g, m);
  flag.frustumCulled = false;
  pennant.add(flag);
  pennant.userData.geo = g;
  pennant.userData.P = P;
}
export function updatePennant(t) {
  const g = pennant.userData.geo, P = pennant.userData.P;
  const p = g.attributes.position;
  for (let i = 0; i < P; i++) {
    const f = i / (P - 1);
    const z = -f * 0.62;
    const flut = Math.sin(f * 7.0 - t * 13.0) * 0.055 * f;
    const taper = 0.055 * (1 - f * 0.75);
    p.setXYZ(i * 2,     flut, taper, z);
    p.setXYZ(i * 2 + 1, flut, -taper, z);
  }
  p.needsUpdate = true;
}

// rudder + tiller
export const rudder = new THREE.Group();
rudder.position.set(0, 0.18, -BOAT_LEN / 2 + 0.12);
hullGroup.add(rudder);
{
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.72, 0.34), sparMat);
  blade.position.set(0, -0.34, -0.06);
  rudder.add(blade);
  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 1.05, 6), sparMat);
  tiller.rotation.x = Math.PI / 2 - 0.16;
  tiller.position.set(0, 0.22, 0.5);
  rudder.add(tiller);
}

// a lantern on a short post at the stern, lit from dusk
const lanternGlass = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: true });
const lanternLight = new THREE.PointLight(0xffaa55, 0, 16, 2);
{
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.1, 6), sparMat);
  post.position.set(0.55, 0.85, -BOAT_LEN / 2 + 0.45);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), lanternGlass);
  glass.position.set(0.55, 1.45, -BOAT_LEN / 2 + 0.45);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.1, 8), sparMat);
  cap.position.set(0.55, 1.58, -BOAT_LEN / 2 + 0.45);
  lanternLight.position.copy(glass.position);
  hullGroup.add(post, glass, cap, lanternLight);
}
const _lantern = new THREE.Color(0xffb060);
export let lanternOn = 0;
export function setLantern(k) {
  lanternOn = k;
  lanternLight.intensity = k * 6;
  lanternGlass.color.copy(_lantern).multiplyScalar(0.25 + k * 5);   // bright enough to bloom at night
}
export function lanternWorld(out) {
  return out.set(0.55, 1.45, -BOAT_LEN / 2 + 0.45).applyMatrix4(hullGroup.matrixWorld);
}

// a small robed figure at the tiller — the Journey nod
{
  const robeMat = new THREE.MeshStandardMaterial({ color: 0xc0472f, roughness: 0.95 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xf0dcb6, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.78, 12), robeMat);
  body.position.set(0, 0.40, -1.05);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), robeMat);
  head.position.set(0, 0.86, -1.05);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), scarfMat);
  hood.position.set(0, 0.88, -1.06);
  hullGroup.add(body, head, hood);
}
