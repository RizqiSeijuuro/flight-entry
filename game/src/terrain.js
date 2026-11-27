// terrain.js — the ground: a perspective horizon grid over an earth-toned fill, a
// distant mountain silhouette that recedes like a real horizon, and scattered terrain
// features (a winding river, colour-patch fields, triangle trees) so the ground reads
// as a place, not a blank grid.

import { createRng, makeValueNoise1D, clamp } from './random.js';
import { projectPoint, horizonScreenY, fogAmount } from './camera.js';

const MOUNTAIN_SEGMENT_WIDTH = 220;
const MOUNTAIN_SPAN_SEGMENTS = 46;
const MOUNTAIN_BASE_HEIGHT = 420;
const MOUNTAIN_AMPLITUDE = 520;

/** Builds the fixed mountain-height noise function, once, from the world seed. */
export function createMountainProfile(seed) {
  return makeValueNoise1D(seed ^ 0x3a17c2, 512, MOUNTAIN_SEGMENT_WIDTH);
}

/** Builds the river path (a lateral-offset function of Z) and sampled scatter features. */
export function generateTerrainFeatures(seed, courseLength) {
  const riverNoise = makeValueNoise1D(seed ^ 0x77bb21, 256, 300);
  const river = [];
  for (let z = -200; z <= courseLength; z += 90) {
    river.push({ z, x: riverNoise(z) * 420 + 60 });
  }

  const rng = createRng(seed ^ 0x51f0a9);
  const fields = [];
  for (let i = 0; i < 46; i++) {
    const z = rng() * courseLength;
    const side = rng() < 0.5 ? -1 : 1;
    const x = side * (260 + rng() * 2400);
    fields.push({
      x, z,
      w: 220 + rng() * 420,
      d: 160 + rng() * 320,
      hue: rng(),
    });
  }

  const trees = [];
  for (let i = 0; i < 220; i++) {
    const z = rng() * courseLength;
    const side = rng() < 0.5 ? -1 : 1;
    const x = side * (80 + rng() * 1800);
    trees.push({ x, z, h: 14 + rng() * 16 });
  }

  return { river, fields, trees };
}

/** Fills the ground below the horizon with a near/far earth-tone gradient, roll-tilted. */
export function drawGroundFill(ctx, viewport, camera, palette) {
  const horizonY = horizonScreenY(camera, viewport);
  const w = viewport.width, h = viewport.height;
  const diag = Math.hypot(w, h);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.rotate(camera.roll);
  ctx.translate(-w / 2, -h / 2);

  const grad = ctx.createLinearGradient(0, horizonY, 0, horizonY + diag);
  grad.addColorStop(0, palette.groundFar);
  grad.addColorStop(1, palette.groundNear);
  ctx.fillStyle = grad;
  ctx.fillRect(-diag, horizonY, w + diag * 2, diag);
  ctx.restore();
}

/** Draws the perspective ground grid: lines along the flight path and bands across it. */
export function drawGrid(ctx, viewport, camera, palette, world, aircraft) {
  const spacing = world.GRID_SPACING;
  const baseX = Math.floor(aircraft.x / spacing) * spacing;
  const baseZ = Math.floor(aircraft.z / spacing) * spacing;

  ctx.lineWidth = 1;
  // Longitudinal lines (run with the flight path, converge toward the horizon).
  for (let i = -world.GRID_HALF_WIDTH; i <= world.GRID_HALF_WIDTH; i++) {
    const lineX = baseX + i * spacing;
    // Anchor the near endpoint just ahead of the camera (not the aircraft): the camera
    // trails the aircraft by only ~26m, so a point a fixed 240m behind the aircraft was
    // almost always behind the camera too (and so always invisible, or - before the
    // visibility fix above - drawn as a degenerate line from a discarded (0,0) point).
    const nearPt = projectPoint(camera, viewport, lineX, 0, camera.z + 5);
    const farPt = projectPoint(camera, viewport, lineX, 0, camera.z + world.RENDER_DISTANCE);
    if (!nearPt.visible || !farPt.visible) continue;
    const fog = fogAmount(nearPt.depth, world.FOG_NEAR, world.FOG_FAR);
    ctx.strokeStyle = withAlpha(palette.gridLine, 0.65 * (1 - fog) + 0.05);
    ctx.beginPath();
    ctx.moveTo(nearPt.x, nearPt.y);
    ctx.lineTo(farPt.x, farPt.y);
    ctx.stroke();
  }

  // Latitudinal bands (cross the flight path, get closer together toward the horizon).
  for (let j = 0; j <= world.GRID_ROWS_AHEAD; j++) {
    const lineZ = baseZ + j * spacing;
    const depthAhead = lineZ - aircraft.z;
    if (depthAhead < -spacing) continue;
    const left = projectPoint(camera, viewport, baseX - world.GRID_HALF_WIDTH * spacing, 0, lineZ);
    const right = projectPoint(camera, viewport, baseX + world.GRID_HALF_WIDTH * spacing, 0, lineZ);
    if (!left.visible || !right.visible) continue;
    const fog = fogAmount(left.depth, world.FOG_NEAR, world.FOG_FAR);
    if (fog >= 0.98) continue;
    ctx.strokeStyle = withAlpha(palette.gridLine, 0.6 * (1 - fog) + 0.03);
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  }
}

/** Draws the distant mountain silhouette, which always sits a fixed distance ahead. */
export function drawMountains(ctx, viewport, camera, palette, world, mountainProfile) {
  const points = [];
  const baseWorldX = Math.floor(camera.x / MOUNTAIN_SEGMENT_WIDTH) * MOUNTAIN_SEGMENT_WIDTH;
  const farZ = camera.z + world.MOUNTAIN_DISTANCE;
  for (let i = -MOUNTAIN_SPAN_SEGMENTS; i <= MOUNTAIN_SPAN_SEGMENTS; i++) {
    const worldX = baseWorldX + i * MOUNTAIN_SEGMENT_WIDTH;
    const height = MOUNTAIN_BASE_HEIGHT + mountainProfile(worldX) * MOUNTAIN_AMPLITUDE;
    const point = projectPoint(camera, viewport, worldX, height, farZ);
    if (point.visible) points.push(point);
  }
  if (points.length < 2) return;

  const horizonY = horizonScreenY(camera, viewport);
  ctx.beginPath();
  ctx.moveTo(points[0].x, Math.max(points[0].y, horizonY - 400));
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineTo(points[points.length - 1].x, horizonY + 40);
  ctx.lineTo(points[0].x, horizonY + 40);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, horizonY - 420, 0, horizonY + 40);
  grad.addColorStop(0, palette.mountainFar);
  grad.addColorStop(1, palette.mountainNear);
  ctx.fillStyle = grad;
  ctx.fill();
}

/** Draws the river ribbon, field colour patches and triangle trees, far-to-near. */
export function drawFeatures(ctx, viewport, camera, palette, world, features, aircraft) {
  drawRiver(ctx, viewport, camera, palette, world, features.river);

  const items = [];
  for (const field of features.fields) items.push({ type: 'field', data: field, z: field.z });
  for (const tree of features.trees) items.push({ type: 'tree', data: tree, z: tree.z });
  items.sort((a, b) => b.z - a.z); // far first, so nearer features paint over them

  for (const item of items) {
    const depthAhead = item.z - aircraft.z;
    if (depthAhead < -60 || depthAhead > world.RENDER_DISTANCE) continue;
    if (item.type === 'field') drawField(ctx, viewport, camera, palette, world, item.data);
    else drawTree(ctx, viewport, camera, palette, world, item.data);
  }
}

function drawRiver(ctx, viewport, camera, palette, world, river) {
  const left = [];
  const right = [];
  for (const sample of river) {
    const depthAhead = sample.z - camera.z;
    if (depthAhead < -200 || depthAhead > world.RENDER_DISTANCE) continue;
    const width = 34;
    const l = projectPoint(camera, viewport, sample.x - width, 0.3, sample.z);
    const r = projectPoint(camera, viewport, sample.x + width, 0.3, sample.z);
    if (!l.visible || !r.visible) continue;
    left.push(l);
    right.push(r);
  }
  if (left.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fillStyle = palette.river;
  ctx.fill();
  ctx.strokeStyle = palette.riverShine;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawField(ctx, viewport, camera, palette, world, field) {
  const depthAhead = field.z - camera.z;
  if (depthAhead < -80 || depthAhead > world.RENDER_DISTANCE * 0.8) return;
  const corners = [
    [field.x - field.w / 2, field.z - field.d / 2],
    [field.x + field.w / 2, field.z - field.d / 2],
    [field.x + field.w / 2, field.z + field.d / 2],
    [field.x - field.w / 2, field.z + field.d / 2],
  ].map(([x, z]) => projectPoint(camera, viewport, x, 0.2, z));
  if (corners.some((c) => !c.visible)) return;
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fillStyle = hueShiftedField(palette.field, field.hue);
  ctx.fill();
}

function drawTree(ctx, viewport, camera, palette, world, tree) {
  const base = projectPoint(camera, viewport, tree.x, 0, tree.z);
  if (!base.visible) return;
  const fog = fogAmount(base.depth, world.FOG_NEAR, world.FOG_FAR * 0.6);
  if (fog >= 0.95) return;
  const height = tree.h * base.scale;
  const width = height * 0.6;
  if (height < 2) return;
  ctx.fillStyle = withAlpha(palette.tree, 1 - fog);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y - height);
  ctx.lineTo(base.x - width / 2, base.y);
  ctx.lineTo(base.x + width / 2, base.y);
  ctx.closePath();
  ctx.fill();
}

function withAlpha(rgbaOrHex, alpha) {
  const a = clamp(alpha, 0, 1);
  if (rgbaOrHex.startsWith('rgba')) {
    return rgbaOrHex.replace(/[\d.]+\)$/, `${a})`);
  }
  const hex = rgbaOrHex.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function hueShiftedField(rgbaBase, hue) {
  // A cheap hue variety trick: blend the base field colour toward a warmer or cooler tone.
  const warmth = hue - 0.5;
  const r = 214 + warmth * 30;
  const g = 196 - warmth * 20;
  const b = 120 + warmth * 10;
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, 0.5)`;
}
