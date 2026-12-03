# Ocean — to do

What's left from the first review, plus gaps found while building. Roughly in priority order within each section.

## World and look

- [ ] **Upgrade the near props.** Rocks and small ruins (`src/props/islands.js`) are still the original low-poly shapes and look plain next to the megastructures. Rebuild the ruins with the mega builder at small scale, and give the rocks a proper rock shader.
- [ ] **Beach islands around sites.** The reference has sand, cliffs and vegetation next to the structures. Islands with beaches would give the eye a step between the boat and a 500 m tower.
- [ ] **Close-range wall detail.** Geometry panels bottom out at about 5–7 m, so up close the walls rely on shader seams. Options: an extra greeble level for faces within ~300 m, or normal-mapped panel detail.
- [ ] **More archetypes.** Arches and bridges to sail under, sunken domes, half-collapsed towers. The floating shard looks chunky and needs another pass.
- [ ] **Shadows.** Nothing casts a shadow: structures don't shade the water or the boat. One shadow map aimed at the nearest structure would add a lot.
- [ ] **Structures reflected in the water.** The sea only reflects the sky. A planar or screen-space reflection for the nearest structure would help.
- [ ] **Real shallows.** Shelves are colour and foam only. Add seabed geometry or caustics, and have waves shrink and break over the shelf.
- [ ] **Clouds with depth.** Clouds are a flat layer. Towering cumulus on the horizon, and cloud shadows drifting over the sea.
- [ ] **Full day/night cycle.** The sun slider already blends midday and golden hour. Extend it with night: stars, the planet's night side, glyphs as the main light.
- [ ] **Ocean detail.** Move from 6 hand-picked waves to a proper spectrum (more waves, or FFT). The CPU only needs the big waves for buoyancy.
- [x] Small things: light through the sail, a shadow under the boat (hull and sail, projected along the sun).

## Sailing and gameplay

- [x] **Buoyancy.** Heave, pitch and roll are now springs with damping (`seatBoat`), so the hull lags, overshoots and rocks. The bow lifts a little with speed.
- [x] **Wind shadow.** `windshadow.js`: a lee about 7× an obstacle's height downwind, where the wind drops to ~15% and swirls. The rose arrow dims and a note says "in the lee".
- [ ] **A reason to sail somewhere.** A discovery log of sites, a simple chart, landmarks to find.

## Tech

- [x] **Performance on weaker machines.** Adaptive resolution (`src/perf.js`) now steps down to ×0.5 when frames run slow, and back up with headroom. It only helps when the GPU is the bottleneck. Untested on hardware other than the Intel Arc 140T.
- [x] **Shareable build.** `npm run build` makes one self-contained `dist/index.html` (~590 KB) that opens straight from disk.
- [x] **Hide the debug hooks.** Behind `?debug` now, which also shows a frame-rate / triangle overlay.
- [x] **Waves near the camera.** Checked: the faded waves add up to under 0.1 m there, well inside the camera's 1.1 m clearance. No change needed.
