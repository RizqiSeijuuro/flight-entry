// aircraft.js — the Kestrel-7's flight physics and mutable state. Pure simulation: no
// drawing, no DOM, no mission logic. update() advances the model by one timestep given
// the current stick/throttle input; everything else reads the resulting state.

import { clamp } from './random.js';

export class Aircraft {
  constructor(flightConfig) {
    this.cfg = flightConfig;
    this.x = 0;
    this.y = flightConfig.START_ALTITUDE;
    this.z = 0;
    this.heading = 0; // radians, 0 = facing +Z (the runway's direction)
    this.pitch = 0.03; // radians, + = nose up
    this.roll = 0; // radians, + = right wing down
    this.speed = flightConfig.START_SPEED; // m/s along the flight path
    this.verticalSpeed = 0; // m/s, + = climbing
    this.throttle = flightConfig.START_THROTTLE; // 0..1
    this.fuel = flightConfig.START_FUEL; // 0..1
    this.stalling = false;
    this.stallWarning = false;
    this.engineOut = false;
    this.alive = true; // flips false once grounded (landed or crashed); update() then no-ops
  }

  /** Advances the simulation by dt seconds given this frame's control input. */
  update(dt, controls) {
    if (!this.alive) return;
    const cfg = this.cfg;

    this._updateThrottleAndFuel(dt, controls, cfg);
    this._updateAttitude(dt, controls, cfg);
    this._updateStallState(cfg);
    this._updateSpeedAndHeading(dt, cfg);
    this._integratePosition(dt);
  }

  _updateThrottleAndFuel(dt, controls, cfg) {
    this.throttle = clamp(this.throttle + controls.throttleDelta * cfg.THROTTLE_RATE * dt, 0, 1);
    const burnRate = cfg.FUEL_BURN_IDLE + (cfg.FUEL_BURN_FULL - cfg.FUEL_BURN_IDLE) * this.throttle;
    this.fuel = clamp(this.fuel - burnRate * dt, 0, 1);
    this.engineOut = this.fuel <= 0;
  }

  _updateAttitude(dt, controls, cfg) {
    this.pitch = clamp(this.pitch + controls.pitch * cfg.PITCH_RATE * dt, cfg.MAX_PITCH_DOWN, cfg.MAX_PITCH_UP);

    if (controls.roll !== 0) {
      this.roll = clamp(this.roll + controls.roll * cfg.ROLL_RATE * dt, -cfg.MAX_ROLL, cfg.MAX_ROLL);
    } else if (Math.abs(this.roll) > 0.001) {
      const step = cfg.ROLL_RETURN_RATE * dt;
      this.roll = this.roll > 0 ? Math.max(0, this.roll - step) : Math.min(0, this.roll + step);
    }
  }

  /** Below stall speed (or pitched too steeply with low energy), lift bleeds and the nose drops. */
  _updateStallState(cfg) {
    this.stallWarning = this.speed < cfg.STALL_SPEED * 1.25;
    this.stalling = this.speed < cfg.STALL_SPEED;
    if (this.stalling) {
      // The nose autonomously falls toward the stall-recovery attitude; the stick can
      // still fight it, but cannot hold the nose up with no airspeed to support it.
      const pull = Math.min(1, (cfg.STALL_SPEED - this.speed) / cfg.STALL_SPEED);
      this.pitch = this.pitch + (cfg.STALL_RECOVERY_PITCH - this.pitch) * pull * 0.045;
    }
  }

  _updateSpeedAndHeading(dt, cfg) {
    const thrustAccel = this.engineOut ? 0 : this.throttle * cfg.MAX_THRUST_ACCEL;
    const drag = cfg.DRAG_COEFF * this.speed * this.speed;
    const gravityAlongPath = cfg.GRAVITY * Math.sin(this.pitch);
    this.speed = clamp(this.speed + (thrustAccel - drag - gravityAlongPath) * dt, 0, cfg.MAX_SPEED);

    const speedFactor = clamp(this.speed / cfg.TURN_REFERENCE_SPEED, 0.25, 1.6);
    const yawRate = this.roll * cfg.TURN_RATE_PER_ROLL * speedFactor;
    this.heading = wrapAngle(this.heading + yawRate * dt);
  }

  _integratePosition(dt) {
    const horizontalSpeed = this.speed * Math.cos(this.pitch);
    this.verticalSpeed = this.speed * Math.sin(this.pitch) - (this.stalling ? 6 : 0);
    this.x += horizontalSpeed * Math.sin(this.heading) * dt;
    this.z += horizontalSpeed * Math.cos(this.heading) * dt;
    this.y += this.verticalSpeed * dt;
  }

  /** True once the Kestrel-7 has touched (or sunk through) the ground plane. */
  get hasTouchedGround() {
    return this.y <= 0;
  }

  speedKnots(units) {
    return this.speed * units.MPS_TO_KNOTS;
  }

  altitudeFeet(units) {
    return Math.max(0, this.y) * units.METRES_TO_FEET;
  }
}

function wrapAngle(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a > Math.PI) a -= twoPi;
  if (a < -Math.PI) a += twoPi;
  return a;
}
