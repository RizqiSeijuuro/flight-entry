// render.js — frame composition. This is the only module that knows the draw order:
// sky, then distant terrain, then ground detail, then the mission's runway and rings,
// then the aircraft sprite and its exhaust trail, back to front. Every other visual
// module (sky.js, terrain.js, missions.js) only knows how to draw itself.

import { clamp } from './random.js';
import * as sky from './sky.js';
import * as terrain from './terrain.js';
import * as missions from './missions.js';

const SPRITE_ANCHOR_Y_FRACTION = 0.76;
const BASE_DOWN_TILT = 0.085; // must match camera.js's own constant

/** Builds the scene's static/seeded generated content once, reused every frame after. */
export function buildSceneAssets(world, seed) {
  return {
    clouds: sky.generateClouds(seed),
    mountainProfile: terrain.createMountainProfile(seed),
    features: terrain.generateTerrainFeatures(seed, world.RENDER_DISTANCE + 2000),
  };
}

/** A simple screen-space particle: a glowing dot that drifts and fades. */
export function createExhaustSystem() {
  return { particles: [] };
}

function updateExhaust(system, dt, anchorX, anchorY, throttle, engineOut) {
  for (const p of system.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 40 * dt;
  }
  system.particles = system.particles.filter((p) => p.life > 0);

  if (engineOut) return;
  const emitCount = throttle > 0.05 ? Math.ceil(throttle * 2.2) : 0;
  for (let i = 0; i < emitCount; i++) {
    system.particles.push({
      x: anchorX + (Math.random() - 0.5) * 6,
      y: anchorY,
      vx: (Math.random() - 0.5) * 14,
      vy: 38 + Math.random() * 24,
      life: 0.35 + Math.random() * 0.25,
      maxLife: 0.6,
    });
  }
}

function drawExhaust(ctx, system, palette) {
  for (const p of system.particles) {
    const t = clamp(p.life / p.maxLife, 0, 1);
    ctx.globalAlpha = t * 0.6;
    ctx.fillStyle = palette.aircraftGlow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2 + (1 - t) * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Draws the Kestrel-7 as a fixed-position silhouette that banks and noses with the stick. */
function drawAircraftSprite(ctx, viewport, aircraft, camera, palette, exhaust, dt, time) {
  const anchorX = viewport.width / 2;
  const anchorY = viewport.height * SPRITE_ANCHOR_Y_FRACTION;
  const relativeRoll = aircraft.roll - camera.roll;
  const relativePitch = clamp(aircraft.pitch - (camera.pitch - BASE_DOWN_TILT), -0.8, 0.8);
  const bobOffset = clamp(relativePitch, -0.5, 0.5) * 70;

  updateExhaust(exhaust, dt, anchorX, anchorY + bobOffset + 34, aircraft.throttle, aircraft.engineOut);

  ctx.save();
  ctx.translate(anchorX, anchorY + bobOffset);

  // Exhaust glow and particles render in world-ish space behind the sprite, tail-first.
  const glowIntensity = aircraft.engineOut ? 0 : 0.35 + aircraft.throttle * 0.65;
  if (glowIntensity > 0) {
    const flicker = 0.85 + 0.15 * Math.sin(time * 26);
    const glow = ctx.createRadialGradient(0, 36, 0, 0, 36, 22);
    glow.addColorStop(0, withAlpha(palette.aircraftGlow, glowIntensity * flicker));
    glow.addColorStop(1, 'rgba(255,138,61,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 36, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.rotate(relativeRoll);
  ctx.scale(1, 1 - 0.22 * clamp(relativePitch, -1, 1));

  // Wings (swept trapezoids), drawn first so the fuselage overlaps their root.
  ctx.fillStyle = palette.aircraftShade;
  ctx.beginPath();
  ctx.moveTo(-8, -2);
  ctx.lineTo(-74, 22);
  ctx.lineTo(-62, 30);
  ctx.lineTo(-6, 10);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -2);
  ctx.lineTo(74, 22);
  ctx.lineTo(62, 30);
  ctx.lineTo(6, 10);
  ctx.closePath();
  ctx.fill();

  // Tailplane.
  ctx.beginPath();
  ctx.moveTo(-3, 28);
  ctx.lineTo(-26, 38);
  ctx.lineTo(-22, 43);
  ctx.lineTo(-2, 36);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3, 28);
  ctx.lineTo(26, 38);
  ctx.lineTo(22, 43);
  ctx.lineTo(2, 36);
  ctx.closePath();
  ctx.fill();

  // Vertical fin.
  ctx.fillStyle = palette.aircraftShade;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(0, 44);
  ctx.lineTo(-14, 40);
  ctx.closePath();
  ctx.fill();

  // Fuselage, nose at the top.
  ctx.fillStyle = palette.aircraftBody;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.lineTo(7, -24);
  ctx.lineTo(9, 18);
  ctx.lineTo(5, 36);
  ctx.lineTo(-5, 36);
  ctx.lineTo(-9, 18);
  ctx.lineTo(-7, -24);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 16, 22, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Canopy.
  ctx.fillStyle = 'rgba(70, 230, 255, 0.55)';
  ctx.beginPath();
  ctx.ellipse(0, -16, 4, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  ctx.save();
  ctx.translate(anchorX, anchorY + bobOffset);
  drawExhaust(ctx, exhaust, palette);
  ctx.restore();
}

/**
 * Composes one full 3D frame — sky, terrain, mission objects and the aircraft — into
 * `ctx`. Does not draw any HUD/UI; call hud.js's drawers afterward for that layer.
 */
export function renderFlightFrame(ctx, viewport, scene) {
  const { aircraft, camera, mission, palette, world, assets, exhaust, time, dt } = scene;

  sky.drawSky(ctx, viewport, camera, palette);
  sky.drawClouds(ctx, viewport, camera, palette, assets.clouds, time);
  terrain.drawMountains(ctx, viewport, camera, palette, world, assets.mountainProfile);
  terrain.drawGroundFill(ctx, viewport, camera, palette);
  terrain.drawGrid(ctx, viewport, camera, palette, world, aircraft);
  terrain.drawFeatures(ctx, viewport, camera, palette, world, assets.features, aircraft);

  missions.drawRunway(ctx, viewport, camera, palette, mission.runway);
  missions.drawRings(ctx, viewport, camera, palette, mission, time);

  drawAircraftSprite(ctx, viewport, aircraft, camera, palette, exhaust, dt, time);
}

function withAlpha(hex, alpha) {
  const a = clamp(alpha, 0, 1);
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
