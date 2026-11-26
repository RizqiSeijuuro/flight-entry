// config.js — every tunable constant for Skybound Run lives here, so balancing the
// flight model, the world layout and the palette never means hunting through logic.

/** Logical render resolution the game is designed at; the canvas scales to the window. */
export const VIEWPORT = {
  WIDTH: 960,
  HEIGHT: 600,
  FOCAL_LENGTH: 780, // perspective projection focal length, in pixels at VIEWPORT scale
};

/** World-scale constants: the ground grid, draw distance and fog. */
export const WORLD = {
  GRID_SPACING: 120, // metres between grid lines
  GRID_HALF_WIDTH: 10, // grid lines drawn each side of the aircraft's track
  GRID_ROWS_AHEAD: 42, // horizontal bands drawn ahead of the camera
  RENDER_DISTANCE: 7000, // metres; nothing drawn beyond this
  FOG_NEAR: 2600, // metres; fog starts blending in here
  FOG_FAR: 7000, // metres; fully faded to sky colour here
  MOUNTAIN_DISTANCE: 5200, // metres; distance of the horizon mountain silhouette band
  SEED: 0xC0FFEE,
};

/** Flight-model constants (arcade-realistic, tuned for feel over simulation accuracy). */
export const FLIGHT = {
  MAX_THRUST_ACCEL: 19, // m/s^2 at full throttle
  DRAG_COEFF: 0.0145, // quadratic drag coefficient
  GRAVITY: 9.81,
  MAX_SPEED: 145, // m/s hard cap (~282 kts)
  STALL_SPEED: 27, // m/s; below this, lift bleeds away
  STALL_RECOVERY_PITCH: -0.32, // rad; nose the stall autocorrect noses toward
  PITCH_RATE: 0.95, // rad/s stick authority
  MAX_PITCH_UP: 0.56, // ~32 deg nose up
  MAX_PITCH_DOWN: -0.62, // ~35 deg nose down
  ROLL_RATE: 1.7, // rad/s stick authority
  MAX_ROLL: 1.05, // ~60 deg
  ROLL_RETURN_RATE: 0.9, // rad/s roll self-centres toward 0 with no input
  TURN_RATE_PER_ROLL: 0.95, // yaw rad/s per rad of bank at reference speed
  TURN_REFERENCE_SPEED: 70, // m/s; turn authority scales around this airspeed
  THROTTLE_RATE: 0.55, // throttle fraction per second held
  FUEL_BURN_IDLE: 0.0032, // fuel fraction per second at zero throttle
  FUEL_BURN_FULL: 0.0205, // fuel fraction per second at full throttle
  START_FUEL: 1,
  START_ALTITUDE: 420,
  START_SPEED: 72,
  START_THROTTLE: 0.62,
};

/** Landing-tolerance window; outside any of these at ground contact, it is a crash. */
export const LANDING = {
  MAX_TOUCHDOWN_SPEED: 46, // m/s ground speed
  MAX_SINK_RATE: 4.2, // m/s descent rate
  MAX_BANK: 0.16, // rad
  MAX_PITCH_ABS: 0.22, // rad
  MAX_HEADING_ERROR: 0.22, // rad off runway heading
  MAX_LATERAL_OFFSET: 46, // m off runway centreline
};

/** Runway geometry; the runway lies along +Z, centred on X=0, heading 0. */
export const RUNWAY = {
  START_Z: 5200,
  LENGTH: 1000,
  WIDTH: 60,
  HEADING: 0,
};

/** Checkpoint ring course; generated procedurally by missions.js but bounded here. */
export const MISSION = {
  RING_COUNT: 5,
  RING_RADIUS: 60, // pass-through catch radius, metres
  RING_SPACING_Z: 820,
  RING_FIRST_Z: 900,
  RING_SCORE: 200,
  LANDING_SCORE: 400,
  FUEL_BONUS_SCALE: 300, // remaining-fuel fraction * this, added on a clean landing
};

/** Unit conversions for the instrument readouts. */
export const UNITS = {
  METRES_TO_FEET: 3.28084,
  MPS_TO_KNOTS: 1.94384,
};

/** Colour palette — a dusk/neon instrument aesthetic over a believable terrain gradient. */
export const PALETTE = {
  skyTop: '#040716',
  skyMid: '#0c2a4d',
  skyHorizon: '#5fa6c9',
  skyHorizonWarm: '#e7b878',
  sunCore: '#fff3c4',
  sunGlow: 'rgba(255, 214, 140, 0.55)',
  cloudLit: 'rgba(255, 244, 222, 0.85)',
  cloudShadow: 'rgba(170, 180, 205, 0.55)',
  groundNear: '#3c6b35',
  groundFar: '#9db35a',
  gridLine: 'rgba(207, 240, 255, 0.55)',
  mountainFar: '#2b3f55',
  mountainNear: '#1b2b3d',
  river: '#3fa6c9',
  riverShine: 'rgba(255,255,255,0.35)',
  field: 'rgba(214, 196, 120, 0.55)',
  tree: '#1d3b1f',
  runway: '#2a2d33',
  runwayEdge: '#f4f4f4',
  runwayCentre: '#ffd35c',
  ringActive: '#39e3ff',
  ringQueued: 'rgba(90, 170, 200, 0.55)',
  hudCyan: '#4af2ff',
  hudAmber: '#ffbf4d',
  hudRed: '#ff5c5c',
  hudPanelBg: 'rgba(6, 18, 28, 0.55)',
  hudPanelBorder: 'rgba(90, 220, 255, 0.35)',
  aircraftBody: '#d9e4ea',
  aircraftShade: '#7b8a93',
  aircraftGlow: '#ff8a3d',
};

/** Keybinding labels shown on the title screen; input.js owns the actual key codes. */
export const CONTROL_HINTS = [
  ['Pitch up / down', 'Arrow Up/Down or W/S'],
  ['Roll & turn left / right', 'Arrow Left/Right or A/D'],
  ['Throttle up / down', 'Shift / Ctrl  (or Z / X)'],
  ['Start / Restart', 'Enter or Space'],
  ['Mute engine audio', 'M'],
];
