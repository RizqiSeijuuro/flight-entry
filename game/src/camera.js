// camera.js — the chase camera and the one perspective-projection routine every visual
// module (sky, terrain, missions, render) shares. Keeping this separate from render.js
// avoids every drawing module importing render.js just to project a point.

import { clamp } from './random.js';

/** How quickly the camera's position/orientation settle toward the aircraft (per second). */
const FOLLOW_RATES = {
  position: 4.2,
  yaw: 5.5,
  pitch: 5.0,
  roll: 3.0,
};

const CHASE_DISTANCE = 26; // metres behind the aircraft
const CHASE_HEIGHT = 7; // metres above the aircraft
const BASE_DOWN_TILT = 0.085; // radians; camera looks slightly down so the ground reads well
const ROLL_FOLLOW_FRACTION = 0.45; // the camera only partially banks with the aircraft
const PITCH_FOLLOW_FRACTION = 0.65;

export class ChaseCamera {
  constructor(aircraft) {
    this.x = aircraft.x;
    this.y = aircraft.y + CHASE_HEIGHT;
    this.z = aircraft.z - CHASE_DISTANCE;
    this.yaw = aircraft.heading;
    this.pitch = BASE_DOWN_TILT;
    this.roll = 0;
  }

  /** Smoothly settles the camera toward its ideal chase position/orientation; never snaps. */
  update(dt, aircraft) {
    const desiredX = aircraft.x - Math.sin(aircraft.heading) * CHASE_DISTANCE;
    const desiredZ = aircraft.z - Math.cos(aircraft.heading) * CHASE_DISTANCE;
    const desiredY = aircraft.y + CHASE_HEIGHT;

    this.x = settle(this.x, desiredX, FOLLOW_RATES.position, dt);
    this.y = settle(this.y, desiredY, FOLLOW_RATES.position, dt);
    this.z = settle(this.z, desiredZ, FOLLOW_RATES.position, dt);

    this.yaw = settleAngle(this.yaw, aircraft.heading, FOLLOW_RATES.yaw, dt);
    const desiredPitch = BASE_DOWN_TILT + aircraft.pitch * PITCH_FOLLOW_FRACTION;
    this.pitch = settle(this.pitch, desiredPitch, FOLLOW_RATES.pitch, dt);
    const desiredRoll = aircraft.roll * ROLL_FOLLOW_FRACTION;
    this.roll = settle(this.roll, desiredRoll, FOLLOW_RATES.roll, dt);
  }
}

function settle(current, target, rate, dt) {
  const t = 1 - Math.exp(-rate * dt);
  return current + (target - current) * t;
}

function settleAngle(current, target, rate, dt) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const t = 1 - Math.exp(-rate * dt);
  return current + diff * t;
}

/**
 * Transforms a world-space point into camera space (x: right, y: up, z: forward/depth)
 * by undoing the camera's translation then its yaw, pitch and roll in that order (the
 * inverse of how the camera's own orientation is composed from world axes).
 */
export function worldToCamera(camera, wx, wy, wz) {
  const x = wx - camera.x;
  const y = wy - camera.y;
  const z = wz - camera.z;

  const cosY = Math.cos(-camera.yaw), sinY = Math.sin(-camera.yaw);
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;

  const cosP = Math.cos(-camera.pitch), sinP = Math.sin(-camera.pitch);
  const y2 = y * cosP - z1 * sinP;
  const z2 = y * sinP + z1 * cosP;

  const cosR = Math.cos(-camera.roll), sinR = Math.sin(-camera.roll);
  const x3 = x1 * cosR - y2 * sinR;
  const y3 = x1 * sinR + y2 * cosR;

  return { x: x3, y: y3, depth: z2 };
}

/**
 * Projects a world point to screen pixel coordinates via the given viewport (its
 * width/height/focalLength). Returns visible: false when the point is behind (or too
 * near) the camera, in which case x/y are not meaningful.
 */
export function projectPoint(camera, viewport, wx, wy, wz) {
  const cam = worldToCamera(camera, wx, wy, wz);
  if (cam.depth < 1) return { visible: false, x: 0, y: 0, depth: cam.depth, scale: 0 };
  const scale = viewport.focalLength / cam.depth;
  return {
    visible: true,
    x: viewport.width / 2 + cam.x * scale,
    y: viewport.height / 2 - cam.y * scale,
    depth: cam.depth,
    scale,
  };
}

/** A 0..1 fog amount for a given camera-space depth, using the world's fog near/far. */
export function fogAmount(depth, fogNear, fogFar) {
  return clamp((depth - fogNear) / (fogFar - fogNear), 0, 1);
}

/**
 * The screen Y of the true horizon (where a flat, infinite ground plane meets the sky),
 * which depends only on camera pitch, not altitude: looking level, the horizon sits at
 * the viewport's vertical centre; looking up, it drops lower on screen, and vice versa.
 */
export function horizonScreenY(camera, viewport) {
  const boundedPitch = clamp(camera.pitch, -1.3, 1.3);
  return viewport.height / 2 + viewport.focalLength * Math.tan(boundedPitch);
}
