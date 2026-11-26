// missions.js — the sortie's course: a procedurally laid-out sequence of checkpoint
// rings leading to a runway, the logic that advances the player through them, scores
// passes, and judges a ground contact as a clean landing or a crash.

import { clamp, createRng } from './random.js';
import { projectPoint } from './camera.js';

/**
 * Builds the ring course: `count` rings, each further along +Z, weaving left/right and
 * varying in altitude, with the final rings straightening out to line up with the
 * runway's heading (0, along +Z) so the approach reads as a natural final turn.
 */
function buildRingCourse(count, mission, seed) {
  const rng = createRng(seed ^ 0x52a7f1);
  const rings = [];
  let lateral = 0;
  let altitude = 360;
  for (let i = 0; i < count; i++) {
    const z = mission.RING_FIRST_Z + i * mission.RING_SPACING_Z;
    const straighten = i / Math.max(1, count - 1); // 0 at first ring, 1 at last
    const weave = (rng() * 2 - 1) * 260 * (1 - straighten * 0.85);
    lateral = lerpTowards(lateral, weave, 0.8);
    const targetAltitude = 260 + rng() * 320;
    altitude = lerpTowards(altitude, targetAltitude, 0.6);
    // Ease the final ring's lateral offset and altitude toward the runway's approach line.
    const x = lerpTowards(lateral, 0, straighten * straighten);
    const y = lerpTowards(altitude, 160, straighten * straighten * 0.7);
    rings.push({ index: i, x, y, z, radius: mission.RING_RADIUS, passed: false });
  }
  return rings;
}

function lerpTowards(from, to, t) {
  return from + (to - from) * clamp(t, 0, 1);
}

export class MissionManager {
  constructor(missionConfig, runwayConfig, seed) {
    this.cfg = missionConfig;
    this.runway = runwayConfig;
    this.rings = buildRingCourse(missionConfig.RING_COUNT, missionConfig, seed);
    this.nextRingIndex = 0;
    this.ringsPassed = 0;
    this.score = 0;
    this.outcome = null; // null | 'landed' | 'crashed'
    this.outcomeDetail = '';
    this.finalFuelFraction = 0;
  }

  get allRingsCleared() {
    return this.nextRingIndex >= this.rings.length;
  }

  /** The ring the player must fly through next, or null once all are cleared. */
  get currentRing() {
    return this.allRingsCleared ? null : this.rings[this.nextRingIndex];
  }

  /** The point the HUD's directional indicator should point at right now. */
  get currentTarget() {
    const ring = this.currentRing;
    if (ring) return { x: ring.x, y: ring.y, z: ring.z, label: `RING ${ring.index + 1}/${this.rings.length}` };
    return { x: 0, y: 0, z: this.runway.START_Z + this.runway.LENGTH * 0.25, label: 'RUNWAY' };
  }

  /** Call once per frame while the aircraft is airborne; advances ring progress. */
  update(aircraft) {
    const ring = this.currentRing;
    if (!ring) return;
    const dx = aircraft.x - ring.x;
    const dy = aircraft.y - ring.y;
    const dz = aircraft.z - ring.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance < ring.radius) {
      ring.passed = true;
      this.ringsPassed += 1;
      this.score += this.cfg.RING_SCORE;
      this.nextRingIndex += 1;
    }
  }

  /**
   * Judges ground contact: compares the aircraft's attitude, speed, sink rate and
   * position against the landing tolerances. Sets this.outcome and this.score; returns
   * the outcome string for convenience.
   */
  resolveGroundContact(aircraft, landingTolerances) {
    const onRunwayZ = aircraft.z >= this.runway.START_Z - 80 && aircraft.z <= this.runway.START_Z + this.runway.LENGTH + 80;
    const lateralOffset = Math.abs(aircraft.x - 0);
    const headingError = Math.abs(wrapAngle(aircraft.heading - this.runway.HEADING));
    const sinkRate = Math.abs(Math.min(0, aircraft.verticalSpeed));

    const reasons = [];
    if (!onRunwayZ) reasons.push('missed the runway');
    if (lateralOffset > landingTolerances.MAX_LATERAL_OFFSET) reasons.push('off centreline');
    if (headingError > landingTolerances.MAX_HEADING_ERROR) reasons.push('misaligned heading');
    if (Math.abs(aircraft.roll) > landingTolerances.MAX_BANK) reasons.push('wings not level');
    if (Math.abs(aircraft.pitch) > landingTolerances.MAX_PITCH_ABS) reasons.push('bad pitch attitude');
    if (aircraft.speed > landingTolerances.MAX_TOUCHDOWN_SPEED) reasons.push('too fast');
    if (sinkRate > landingTolerances.MAX_SINK_RATE) reasons.push('hard impact');

    this.finalFuelFraction = aircraft.fuel;
    if (reasons.length === 0) {
      this.outcome = 'landed';
      this.outcomeDetail = this.allRingsCleared ? 'Sortie complete — clean landing.' : 'Early landing — clean touchdown, course incomplete.';
      this.score += this.cfg.LANDING_SCORE + Math.round(aircraft.fuel * this.cfg.FUEL_BONUS_SCALE);
    } else {
      this.outcome = 'crashed';
      this.outcomeDetail = reasons.join(', ');
    }
    return this.outcome;
  }

  /** Signed heading (radians, -PI..PI) the pilot should turn toward to face the target. */
  bearingToCurrentTarget(aircraft) {
    const target = this.currentTarget;
    const dx = target.x - aircraft.x;
    const dz = target.z - aircraft.z;
    const bearing = Math.atan2(dx, dz);
    return wrapAngle(bearing - aircraft.heading);
  }

  distanceToCurrentTarget(aircraft) {
    const target = this.currentTarget;
    const dx = target.x - aircraft.x;
    const dy = target.y - aircraft.y;
    const dz = target.z - aircraft.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}

function wrapAngle(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a > Math.PI) a -= twoPi;
  if (a < -Math.PI) a += twoPi;
  return a;
}

// ---------------------------------------------------------------- drawing

/** Draws the runway: slab, edge lines, dashed centreline and threshold zebra stripes. */
export function drawRunway(ctx, viewport, camera, palette, runway) {
  const halfWidth = runway.WIDTH / 2;
  const z0 = runway.START_Z, z1 = runway.START_Z + runway.LENGTH;
  const corners = [
    projectPoint(camera, viewport, -halfWidth, 0.1, z0),
    projectPoint(camera, viewport, halfWidth, 0.1, z0),
    projectPoint(camera, viewport, halfWidth, 0.1, z1),
    projectPoint(camera, viewport, -halfWidth, 0.1, z1),
  ];
  if (corners.some((c) => !c.visible)) return;

  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  for (let i = 1; i < corners.length; i++) ctx.lineTo(corners[i].x, corners[i].y);
  ctx.closePath();
  ctx.fillStyle = palette.runway;
  ctx.fill();
  ctx.strokeStyle = palette.runwayEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Threshold zebra stripes at the near end (the first ~10% of the runway's length).
  const stripeCount = 6;
  for (let i = 0; i < stripeCount; i++) {
    const stripeZ0 = z0 + (runway.LENGTH * 0.08) * (i / stripeCount) + 8;
    const stripeZ1 = z0 + (runway.LENGTH * 0.08) * ((i + 0.6) / stripeCount) + 8;
    const stripeX0 = -halfWidth * 0.6;
    const stripeX1 = halfWidth * 0.6;
    const p0 = projectPoint(camera, viewport, stripeX0, 0.15, stripeZ0);
    const p1 = projectPoint(camera, viewport, stripeX1, 0.15, stripeZ0);
    const p2 = projectPoint(camera, viewport, stripeX1, 0.15, stripeZ1);
    const p3 = projectPoint(camera, viewport, stripeX0, 0.15, stripeZ1);
    if (!p0.visible || !p1.visible || !p2.visible || !p3.visible) continue;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y);
    ctx.closePath();
    ctx.fillStyle = palette.runwayEdge;
    ctx.fill();
  }

  // Dashed centreline.
  const dashCount = 18;
  for (let i = 0; i < dashCount; i++) {
    const dashZ0 = z0 + (runway.LENGTH * (i / dashCount)) + runway.LENGTH * 0.02;
    const dashZ1 = dashZ0 + runway.LENGTH / dashCount * 0.5;
    const a = projectPoint(camera, viewport, 0, 0.15, dashZ0);
    const b = projectPoint(camera, viewport, 0, 0.15, dashZ1);
    if (!a.visible || !b.visible) continue;
    ctx.strokeStyle = palette.runwayCentre;
    ctx.lineWidth = Math.max(1.5, 3 * a.scale * 40);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

/** Draws every ring: the active target glowing bright, queued rings dim, passed ones skipped. */
export function drawRings(ctx, viewport, camera, palette, mission, time) {
  const ordered = [...mission.rings].sort((a, b) => b.z - a.z); // far first
  for (const ring of ordered) {
    if (ring.passed) continue;
    const isActive = ring === mission.currentRing;
    drawRing(ctx, viewport, camera, palette, ring, isActive, time);
  }
}

function drawRing(ctx, viewport, camera, palette, ring, isActive, time) {
  const segments = 28;
  const pulse = isActive ? 0.75 + 0.25 * Math.sin(time * 4) : 1;
  const radius = ring.radius * (isActive ? pulse : 0.92);
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const wx = ring.x + Math.cos(a) * radius;
    const wy = ring.y + Math.sin(a) * radius;
    const point = projectPoint(camera, viewport, wx, wy, ring.z);
    points.push(point);
  }
  if (points.every((p) => !p.visible)) return;

  const color = isActive ? palette.ringActive : palette.ringQueued;
  ctx.lineJoin = 'round';
  if (isActive) {
    ctx.shadowColor = palette.ringActive;
    ctx.shadowBlur = 22;
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = isActive ? 6 : 3;
  ctx.beginPath();
  let started = false;
  for (const p of points) {
    if (!p.visible) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (isActive) {
    // A bright inner halo so the active ring is unmistakable, even in a still screenshot.
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    started = false;
    for (const p of points) {
      if (!p.visible) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}
