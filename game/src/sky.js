// sky.js — the backdrop: a dusk sky gradient that tilts with roll and rises/falls with
// pitch, a sun glow with real parallax (it is a projected world point, so it slides as
// you turn), and a handful of drifting cloud sprites with altitude/heading parallax.

import { createRng } from './random.js';
import { projectPoint, horizonScreenY } from './camera.js';

const SUN_WORLD = { x: 2600, y: 2100, z: 9000 };
const CLOUD_COUNT = 16;
const CLOUD_DRIFT_SPEED = 2.4; // metres/second the cloud layer drifts, independent of the plane

/** Builds the (fixed, seeded) cloud field once; sky.drawClouds re-projects it every frame. */
export function generateClouds(seed) {
  const rng = createRng(seed ^ 0x9e21a1);
  const clouds = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    clouds.push({
      x: (rng() * 2 - 1) * 5200,
      y: 900 + rng() * 1400,
      z: rng() * 9000,
      size: 110 + rng() * 220,
      puffs: 3 + Math.floor(rng() * 3),
      seed: rng(),
    });
  }
  return clouds;
}

/** Fills the sky gradient (horizon-aware, roll-tilted) and the sun glow. */
export function drawSky(ctx, viewport, camera, palette) {
  const horizonY = horizonScreenY(camera, viewport);
  const w = viewport.width, h = viewport.height;
  const diag = Math.hypot(w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(camera.roll);
  ctx.translate(-w / 2, -h / 2);

  const grad = ctx.createLinearGradient(0, horizonY - diag, 0, horizonY);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.55, palette.skyMid);
  grad.addColorStop(0.88, palette.skyHorizon);
  grad.addColorStop(1, palette.skyHorizonWarm);
  ctx.fillStyle = grad;
  ctx.fillRect(-diag, horizonY - diag, w + diag * 2, diag);
  ctx.restore();

  const sun = projectPoint(camera, viewport, SUN_WORLD.x, SUN_WORLD.y, SUN_WORLD.z);
  if (sun.visible && sun.x > -200 && sun.x < w + 200 && sun.y > -200 && sun.y < h * 0.85) {
    const glowRadius = Math.max(40, 2600 * sun.scale);
    const glow = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, glowRadius);
    glow.addColorStop(0, palette.sunCore);
    glow.addColorStop(0.25, palette.sunGlow);
    glow.addColorStop(1, 'rgba(255, 214, 140, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, glowRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.sunCore;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, Math.max(6, glowRadius * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draws the drifting cloud layer, each cloud a few overlapping soft ellipses. */
export function drawClouds(ctx, viewport, camera, palette, clouds, time) {
  const w = viewport.width, h = viewport.height;
  for (const cloud of clouds) {
    // Clouds drift slowly on their own and recycle far ahead of the camera once passed.
    const driftedZ = cloud.z + time * CLOUD_DRIFT_SPEED;
    const span = 9000;
    let relativeZ = ((driftedZ - camera.z) % span + span) % span;
    const worldZ = camera.z + relativeZ;
    const point = projectPoint(camera, viewport, cloud.x, cloud.y, worldZ);
    if (!point.visible || point.x < -260 || point.x > w + 260 || point.y < -200 || point.y > h * 0.75) continue;
    const scale = point.scale * cloud.size;
    if (scale < 4) continue;
    for (let p = 0; p < cloud.puffs; p++) {
      const offsetX = (p - (cloud.puffs - 1) / 2) * scale * 0.7;
      const offsetY = Math.sin(p * 1.7 + cloud.seed * 10) * scale * 0.18;
      const radiusX = scale * (0.55 + 0.18 * Math.sin(p * 2.1));
      const radiusY = radiusX * 0.55;
      ctx.fillStyle = palette.cloudShadow;
      ctx.beginPath();
      ctx.ellipse(point.x + offsetX, point.y + offsetY + radiusY * 0.28, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = palette.cloudLit;
      ctx.beginPath();
      ctx.ellipse(point.x + offsetX, point.y + offsetY, radiusX, radiusY, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
