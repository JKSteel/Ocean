// ═══════════════════════════════════════════════════════════════════
//  LANDMARKS  —  endless, deterministic, recycled from a pool
// ═══════════════════════════════════════════════════════════════════
import * as THREE from 'three';
import { PAL } from '../config.js';
import { scene } from '../core.js';
import { hash2i, makePropMaterial } from './builder.js';
import { PROPS } from './islands.js';
import { GIANTS } from './giants.js';

const propMat = makePropMaterial(scene.fog.near, scene.fog.far, 1.0, PAL.rock);
// The giants stand kilometres off: a far longer haze curve that deliberately
// never closes, so they hold as pale silhouettes instead of dissolving into
// the sky. Their stone is lighter too — that is what distance does to colour.
const giantMat = makePropMaterial(2600, 26000, 0.88, 0x4a4658);

function pickTable(props) {
  const t = [];
  props.forEach((p, i) => { for (let k = 0; k < p.w; k++) t.push(i); });
  return t;
}

function makePool(n, mat, geo) {
  const pool = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.visible = false;
    scene.add(m);
    pool.push(m);
  }
  return pool;
}

// Two scales, one placement routine. The salts must not overlap or the
// giants would land on exactly the same cells as the near islands.
const ISLAND_CFG = {
  cell: 900, range: 4, chance: 0.15, vis: 3200,     // beyond vis the fog has eaten them
  salt: 1, props: PROPS, pick: pickTable(PROPS),
  pool: makePool(16, propMat, PROPS[0].geo),
};
// Tuned so roughly two stand on the horizon at a time and the sea is empty
// about one time in seven — they stop being wondrous if they are always there.
const GIANT_CFG = {
  cell: 10000, range: 3, chance: 0.13, vis: 20000,
  salt: 21, props: GIANTS, pick: pickTable(GIANTS),
  pool: makePool(7, giantMat, GIANTS[0].geo),
};

function placeProps(cfg, px, pz) {
  const cx = Math.round(px / cfg.cell), cz = Math.round(pz / cfg.cell);
  const found = [];
  for (let i = -cfg.range; i <= cfg.range; i++) {
    for (let j = -cfg.range; j <= cfg.range; j++) {
      const gx = cx + i, gz = cz + j;
      if (hash2i(gx, gz, cfg.salt) > cfg.chance) continue;     // most cells stay open water
      const x = (gx + (hash2i(gx, gz, cfg.salt + 1) - 0.5) * 0.8) * cfg.cell;
      const z = (gz + (hash2i(gx, gz, cfg.salt + 2) - 0.5) * 0.8) * cfg.cell;
      const d = Math.hypot(x - px, z - pz);
      if (d > cfg.vis) continue;
      found.push({ x, z, d, gx, gz });
    }
  }
  found.sort((a, b) => a.d - b.d);
  for (let k = 0; k < cfg.pool.length; k++) {
    const m = cfg.pool[k];
    if (k >= found.length) { m.visible = false; continue; }
    const f = found[k];
    const pick = cfg.pick[Math.floor(hash2i(f.gx, f.gz, cfg.salt + 3) * cfg.pick.length) % cfg.pick.length];
    const p = cfg.props[pick];
    const s = p.min + hash2i(f.gx, f.gz, cfg.salt + 4) * (p.max - p.min);

    m.geometry = p.geo;
    m.userData.prop = p;
    m.userData.ph = hash2i(f.gx, f.gz, cfg.salt + 5) * 6.283;
    m.position.set(f.x, 0, f.z);
    m.rotation.set(0, hash2i(f.gx, f.gz, cfg.salt + 6) * 6.283, 0);
    if (p.uniform) m.scale.setScalar(s);
    else m.scale.set(s * (0.7 + hash2i(f.gx, f.gz, cfg.salt + 7) * 0.7), s,
                     s * (0.7 + hash2i(f.gx, f.gz, cfg.salt + 8) * 0.7));
    m.visible = true;
  }
}

export function refreshIslands(px, pz) { placeProps(ISLAND_CFG, px, pz); }
export function refreshGiants(px, pz) { placeProps(GIANT_CFG, px, pz); }

// drifting props hover and turn very slowly
export function updateProps(t, dt) {
  for (const pool of [ISLAND_CFG.pool, GIANT_CFG.pool]) {
    for (const m of pool) {
      if (!m.visible) continue;
      const p = m.userData.prop;
      if (!p || !p.float) continue;
      m.position.y = Math.sin(t * 0.28 + m.userData.ph) * (p.bob || 0.022) * m.scale.y;
      m.rotation.y += dt * (p.spin === undefined ? 0.014 : p.spin);
    }
  }
}
