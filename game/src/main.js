// main.js — the game loop and state machine. Owns the canvas, the frame clock and the
// current state ('title' | 'flying' | 'landed' | 'crashed'); every other module is pure
// logic or pure drawing that main.js wires together. Nothing here does 3D math or flight
// physics directly — it delegates to aircraft.js, missions.js, camera.js and render.js.

import { WORLD, FLIGHT, LANDING, RUNWAY, MISSION, UNITS, PALETTE, CONTROL_HINTS, VIEWPORT } from './config.js';
import { InputState } from './input.js';
import { Aircraft } from './aircraft.js';
import { MissionManager } from './missions.js';
import { ChaseCamera } from './camera.js';
import { buildSceneAssets, createExhaustSystem, renderFlightFrame } from './render.js';
import { drawFlightHud, drawTitleScreen, drawLandedScreen, drawCrashScreen } from './hud.js';
import { EngineAudio } from './audio.js';

const FOCAL_RATIO = VIEWPORT.FOCAL_LENGTH / VIEWPORT.HEIGHT;
const MAX_FRAME_DT = 0.05; // clamp long frames (tab switches) so physics never jumps

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const input = new InputState(window);
const audio = new EngineAudio();

/** The logical (CSS-pixel) drawing surface; recomputed on resize to fill the window. */
const viewport = { width: window.innerWidth, height: window.innerHeight, focalLength: window.innerHeight * FOCAL_RATIO };

/** World-seeded, generated once: cloud field, mountain skyline noise, river/field/tree scatter. */
const sceneAssets = buildSceneAssets(WORLD, WORLD.SEED);

/** Mutable session state, rebuilt by resetSortie() for every take-off/restart. */
let aircraft, mission, camera, exhaust;
let gameState = 'title';
let elapsedTime = 0;
let previousRingsPassed = 0;

function resetSortie() {
  aircraft = new Aircraft(FLIGHT);
  mission = new MissionManager(MISSION, RUNWAY, WORLD.SEED);
  camera = new ChaseCamera(aircraft);
  exhaust = createExhaustSystem();
  previousRingsPassed = 0;
}

function resizeToWindow() {
  viewport.width = window.innerWidth;
  viewport.height = window.innerHeight;
  viewport.focalLength = window.innerHeight * FOCAL_RATIO;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(viewport.width * dpr);
  canvas.height = Math.round(viewport.height * dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/** Advances the flight simulation by one frame while airborne; resolves landings/crashes. */
function stepFlying(dt) {
  const controls = input.getFlightControls();
  aircraft.update(dt, controls);
  mission.update(aircraft);
  camera.update(dt, aircraft);
  audio.update(aircraft.throttle, aircraft.speed);

  if (mission.ringsPassed > previousRingsPassed) {
    audio.playRingChime();
    previousRingsPassed = mission.ringsPassed;
  }

  if (aircraft.hasTouchedGround) {
    aircraft.alive = false;
    aircraft.y = Math.max(aircraft.y, 0);
    const outcome = mission.resolveGroundContact(aircraft, LANDING);
    if (outcome === 'landed') {
      audio.playLandingThud();
      gameState = 'landed';
    } else {
      audio.playCrashRumble();
      gameState = 'crashed';
    }
  }
}

function update(dt) {
  elapsedTime += dt;

  if (gameState === 'title') {
    camera.update(dt, aircraft);
    if (input.confirmPressed()) {
      audio.resumeOnGesture();
      gameState = 'flying';
    }
  } else if (gameState === 'flying') {
    stepFlying(dt);
  } else {
    // 'landed' or 'crashed': the scene stays frozen; only the restart prompt is live.
    if (input.confirmPressed()) {
      resetSortie();
      gameState = 'flying';
      audio.resumeOnGesture();
    }
  }

  if (input.mutePressed()) audio.setMuted(!audio.muted);
}

function render(dt) {
  renderFlightFrame(ctx, viewport, {
    aircraft, camera, mission, exhaust,
    palette: PALETTE, world: WORLD, assets: sceneAssets, time: elapsedTime, dt,
  });

  if (gameState === 'flying') {
    drawFlightHud(ctx, viewport, PALETTE, aircraft, mission, UNITS, elapsedTime);
  } else if (gameState === 'title') {
    drawTitleScreen(ctx, viewport, PALETTE, CONTROL_HINTS);
  } else if (gameState === 'landed') {
    drawLandedScreen(ctx, viewport, PALETTE, mission);
  } else if (gameState === 'crashed') {
    drawCrashScreen(ctx, viewport, PALETTE, mission);
  }
}

let lastFrameMillis = performance.now();
function frame(nowMillis) {
  const dt = Math.min(MAX_FRAME_DT, Math.max(0, (nowMillis - lastFrameMillis) / 1000));
  lastFrameMillis = nowMillis;

  update(dt);
  render(dt);
  input.endFrame();

  requestAnimationFrame(frame);
}

window.addEventListener('resize', resizeToWindow);
resizeToWindow();
resetSortie();
requestAnimationFrame((nowMillis) => {
  lastFrameMillis = nowMillis;
  requestAnimationFrame(frame);
});
