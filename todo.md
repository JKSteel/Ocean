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
- [ ] Small things: light through the sail, a shadow under the boat.

## Sailing and gameplay

- [ ] **Buoyancy.** The hull is glued to the surface. Add heave and pitch with weight (a spring-damper) so it rides over swell instead of tracing it.
- [ ] **Wind shadow.** The sail should lose drive in the lee of a structure. A nice gameplay beat with almost no art cost.
- [ ] **A reason to sail somewhere.** A discovery log of sites, a simple chart, landmarks to find.

## Tech

- [ ] **Performance on weaker machines.** Measured 60 fps (the refresh cap) on the Intel Arc 140T at 1280×720. Untested elsewhere. Consider adaptive resolution, and check for frame hitches when a site's geometry generates (currently one structure per frame).
- [ ] **Shareable build.** `npm run build` is untested. A single-file build (e.g. `vite-plugin-singlefile`) would make it easy to send to people.
- [ ] **Hide the debug hooks.** `window.__ocean`, the `photo` camera pin and the ocean `uDebug` view are always on. Put them behind a `?debug` URL flag.
- [ ] **Waves near the camera.** The camera's water-clearance check uses the full wave model, but the GPU fades small waves out near the camera. The error is tiny, but worth knowing about if the camera ever dips into the water.
