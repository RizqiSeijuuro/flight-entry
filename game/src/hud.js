// hud.js — every 2D overlay: the in-flight instrument HUD (pitch ladder, altitude,
// airspeed, heading dial, throttle/fuel bars, target bearing) and the full-screen
// title, mission-complete and crash screens. No 3D projection happens here; this
// module only draws flat UI on top of whatever render.js has already composed.

import { clamp } from './random.js';

const CYAN = '#4af2ff';
const AMBER = '#ffbf4d';
const RED = '#ff5c5c';

/** A soft-glowing translucent instrument panel, the "lit cockpit" look used everywhere. */
function drawPanel(ctx, x, y, w, h, palette, radius = 8) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fillStyle = palette.hudPanelBg;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.hudPanelBorder;
  ctx.stroke();
  ctx.restore();
}

function glowText(ctx, text, x, y, color, font, align = 'left', blur = 8) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** The artificial-horizon pitch ladder: rolls and climbs/dives with the aircraft's own attitude. */
function drawPitchLadder(ctx, viewport, aircraft, palette) {
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  const pxPerDegree = 7.2;
  const pitchDeg = (aircraft.pitch * 180) / Math.PI;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-aircraft.roll);
  ctx.translate(0, pitchDeg * pxPerDegree);

  ctx.strokeStyle = withAlpha(palette.hudCyan, 0.85);
  ctx.fillStyle = withAlpha(palette.hudCyan, 0.85);
  ctx.lineWidth = 2;
  ctx.font = '11px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let deg = -30; deg <= 30; deg += 10) {
    const y = -deg * pxPerDegree;
    const halfWidth = deg === 0 ? 150 : 70;
    ctx.beginPath();
    if (deg === 0) {
      ctx.moveTo(-halfWidth, y);
      ctx.lineTo(-30, y);
      ctx.moveTo(30, y);
      ctx.lineTo(halfWidth, y);
    } else {
      ctx.moveTo(-halfWidth, y);
      ctx.lineTo(-halfWidth + 16, y);
      ctx.moveTo(halfWidth - 16, y);
      ctx.lineTo(halfWidth, y);
      // Tick marks angling down for negative pitch to read like a real ladder.
      const tick = deg > 0 ? 6 : -6;
      ctx.moveTo(-halfWidth + 16, y);
      ctx.lineTo(-halfWidth + 16, y + tick);
      ctx.moveTo(halfWidth - 16, y);
      ctx.lineTo(halfWidth - 16, y + tick);
    }
    ctx.stroke();
    if (deg !== 0) {
      ctx.fillText(String(Math.abs(deg)), -halfWidth - 14, y);
      ctx.fillText(String(Math.abs(deg)), halfWidth + 14, y);
    }
  }
  ctx.restore();

  // Fixed aircraft boresight: a small gull-wing caret that does not rotate with roll.
  ctx.strokeStyle = palette.hudAmber;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 28, cy);
  ctx.lineTo(cx - 8, cy);
  ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx + 8, cy);
  ctx.lineTo(cx + 28, cy);
  ctx.stroke();
}

/** The rotating heading dial, top-centre: a compass rose with a fixed top pointer. */
function drawHeadingDial(ctx, viewport, aircraft, palette) {
  const cx = viewport.width / 2;
  const cy = 46;
  const radius = 30;
  drawPanel(ctx, cx - 58, 10, 116, 72, palette, 10);

  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 50, cy - 30, 100, 60);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-aircraft.heading);
  ctx.strokeStyle = withAlpha(palette.hudCyan, 0.8);
  ctx.fillStyle = withAlpha(palette.hudCyan, 0.9);
  ctx.lineWidth = 1.5;
  ctx.font = '11px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = (deg * Math.PI) / 180;
    const x1 = Math.sin(rad) * radius, y1 = -Math.cos(rad) * radius;
    const x2 = Math.sin(rad) * (radius - 7), y2 = -Math.cos(rad) * (radius - 7);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] ?? String(deg / 10);
    const lx = Math.sin(rad) * (radius - 18), ly = -Math.cos(rad) * (radius - 18);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rad);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // Fixed pointer and digital readout.
  ctx.fillStyle = palette.hudAmber;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius - 8);
  ctx.lineTo(cx - 5, cy - radius + 2);
  ctx.lineTo(cx + 5, cy - radius + 2);
  ctx.closePath();
  ctx.fill();

  const headingDeg = Math.round(((aircraft.heading * 180) / Math.PI + 360) % 360);
  glowText(ctx, `HDG ${String(headingDeg).padStart(3, '0')}`, cx, cy + radius + 10, palette.hudCyan, 'bold 13px "Courier New", monospace', 'center', 6);
}

/** Altitude and airspeed digital readouts, left/right of centre, in a lit panel each. */
function drawAltitudeAndSpeed(ctx, viewport, aircraft, units, palette) {
  const altFeet = Math.round(aircraft.altitudeFeet(units));
  const speedKt = Math.round(aircraft.speedKnots(units));

  drawPanel(ctx, 16, viewport.height - 92, 150, 70, palette);
  glowText(ctx, 'ALT (FT)', 26, viewport.height - 70, palette.hudCyan, '11px "Courier New", monospace', 'left', 4);
  glowText(ctx, String(altFeet).padStart(5, '0'), 26, viewport.height - 46, palette.hudCyan, 'bold 22px "Courier New", monospace', 'left', 8);

  drawPanel(ctx, viewport.width - 166, viewport.height - 92, 150, 70, palette);
  const speedColor = aircraft.stalling ? palette.hudRed : aircraft.stallWarning ? palette.hudAmber : palette.hudCyan;
  glowText(ctx, 'SPD (KT)', viewport.width - 24, viewport.height - 70, speedColor, '11px "Courier New", monospace', 'right', 4);
  glowText(ctx, String(speedKt).padStart(3, '0'), viewport.width - 24, viewport.height - 46, speedColor, 'bold 22px "Courier New", monospace', 'right', 8);
}

/** Throttle and fuel vertical bars, bottom-centre, each with a glowing fill level. */
function drawThrottleAndFuel(ctx, viewport, aircraft, palette) {
  const barW = 16, barH = 60;
  const baseY = viewport.height - 92;

  const throttleX = viewport.width / 2 - 46;
  drawBar(ctx, throttleX, baseY, barW, barH, aircraft.throttle, palette.hudAmber, palette, 'THR');

  const fuelX = viewport.width / 2 + 30;
  const fuelColor = aircraft.fuel < 0.18 ? palette.hudRed : palette.hudCyan;
  drawBar(ctx, fuelX, baseY, barW, barH, aircraft.fuel, fuelColor, palette, 'FUEL');

  if (aircraft.engineOut) {
    glowText(ctx, 'ENGINE OUT', viewport.width / 2, baseY - 12, palette.hudRed, 'bold 13px "Courier New", monospace', 'center', 8);
  }
}

function drawBar(ctx, x, y, w, h, fraction, color, palette, label) {
  drawPanel(ctx, x - 5, y - 18, w + 10, h + 36, palette, 6);
  ctx.strokeStyle = withAlpha(color, 0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  const fillH = h * clamp(fraction, 0, 1);
  ctx.fillStyle = withAlpha(color, 0.85);
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.fillRect(x, y + h - fillH, w, fillH);
  ctx.shadowBlur = 0;
  glowText(ctx, label, x + w / 2, y + h + 14, color, '11px "Courier New", monospace', 'center', 4);
}

/** A directional chevron pointing at the next ring or the runway, with distance/label. */
function drawTargetBearing(ctx, viewport, aircraft, mission, palette) {
  const bearing = mission.bearingToCurrentTarget(aircraft);
  const distance = Math.round(mission.distanceToCurrentTarget(aircraft));
  const target = mission.currentTarget;
  const cx = viewport.width / 2;
  const y = 96;
  const radius = 22;
  const clampedBearing = clamp(bearing, -1.4, 1.4);

  ctx.save();
  ctx.translate(cx, y);
  ctx.rotate(clampedBearing);
  ctx.fillStyle = palette.hudAmber;
  ctx.shadowColor = palette.hudAmber;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.lineTo(-10, radius * 0.4);
  ctx.lineTo(0, radius * 0.1);
  ctx.lineTo(10, radius * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  glowText(ctx, `${target.label}  ${distance}M`, cx, y + 36, palette.hudAmber, 'bold 12px "Courier New", monospace', 'center', 6);
}

/** Score, in a small panel top-left, plus mission progress ("RINGS 2/5"). */
function drawScoreAndProgress(ctx, viewport, mission, palette) {
  drawPanel(ctx, 16, 10, 150, 56, palette, 8);
  glowText(ctx, `SCORE ${String(mission.score).padStart(5, '0')}`, 26, 32, palette.hudAmber, 'bold 14px "Courier New", monospace', 'left', 4);
  glowText(ctx, `RINGS ${mission.ringsPassed}/${mission.rings.length}`, 26, 52, palette.hudCyan, '12px "Courier New", monospace', 'left', 4);
}

function drawStallWarning(ctx, viewport, aircraft, palette, time) {
  if (!aircraft.stalling) return;
  const blink = Math.sin(time * 10) > 0;
  if (!blink) return;
  glowText(ctx, 'STALL', viewport.width / 2, viewport.height / 2 - 70, palette.hudRed, 'bold 26px "Courier New", monospace', 'center', 14);
}

/** The full in-flight HUD: call this once per frame while the state machine is 'flying'. */
export function drawFlightHud(ctx, viewport, palette, aircraft, mission, units, time) {
  drawPitchLadder(ctx, viewport, aircraft, palette);
  drawHeadingDial(ctx, viewport, aircraft, palette);
  drawAltitudeAndSpeed(ctx, viewport, aircraft, units, palette);
  drawThrottleAndFuel(ctx, viewport, aircraft, palette);
  drawTargetBearing(ctx, viewport, aircraft, mission, palette);
  drawScoreAndProgress(ctx, viewport, mission, palette);
  drawStallWarning(ctx, viewport, aircraft, palette, time);
}

/** The title screen: game name, aircraft, premise, and the control scheme. */
export function drawTitleScreen(ctx, viewport, palette, controlHints) {
  dimBackdrop(ctx, viewport);
  const cx = viewport.width / 2;
  glowText(ctx, 'SKYBOUND RUN', cx, 150, palette.hudCyan, 'bold 46px "Courier New", monospace', 'center', 18);
  glowText(ctx, 'Aircraft: KESTREL-7', cx, 196, palette.hudAmber, '18px "Courier New", monospace', 'center', 8);
  glowText(ctx, 'Thread the marker rings over Veyra Valley, then bring her home to Camber Field.', cx, 226, 'rgba(220,235,245,0.85)', '14px "Courier New", monospace', 'center', 0);

  const panelW = 440, panelH = 26 * controlHints.length + 30;
  const panelX = cx - panelW / 2, panelY = 262;
  drawPanel(ctx, panelX, panelY, panelW, panelH, palette, 10);
  controlHints.forEach(([action, keys], i) => {
    const y = panelY + 26 + i * 26;
    glowText(ctx, action, panelX + 18, y, palette.hudCyan, '13px "Courier New", monospace', 'left', 3);
    glowText(ctx, keys, panelX + panelW - 18, y, palette.hudAmber, '13px "Courier New", monospace', 'right', 3);
  });

  blinkPrompt(ctx, viewport, 'PRESS ENTER OR SPACE TO TAKE OFF', palette);
}

/** The mission-complete / landed screen: score breakdown and a restart prompt. */
export function drawLandedScreen(ctx, viewport, palette, mission) {
  dimBackdrop(ctx, viewport);
  const cx = viewport.width / 2;
  const headline = mission.allRingsCleared ? 'SORTIE COMPLETE' : 'LANDED SAFE';
  glowText(ctx, headline, cx, 160, palette.hudCyan, 'bold 40px "Courier New", monospace', 'center', 18);
  glowText(ctx, mission.outcomeDetail, cx, 200, palette.hudAmber, '15px "Courier New", monospace', 'center', 6);

  const lines = [
    `Rings cleared:  ${mission.ringsPassed} / ${mission.rings.length}`,
    `Fuel remaining: ${Math.round(mission.finalFuelFraction * 100)}%`,
    `FINAL SCORE:    ${mission.score}`,
  ];
  const panelW = 320, panelH = 26 * lines.length + 30;
  drawPanel(ctx, cx - panelW / 2, 230, panelW, panelH, palette, 10);
  lines.forEach((line, i) => {
    glowText(ctx, line, cx, 258 + i * 26, palette.hudCyan, '15px "Courier New", monospace', 'center', 5);
  });

  blinkPrompt(ctx, viewport, 'PRESS ENTER OR SPACE TO FLY AGAIN', palette);
}

/** The crash/game-over screen: what went wrong, and a restart prompt. */
export function drawCrashScreen(ctx, viewport, palette, mission) {
  dimBackdrop(ctx, viewport, 'rgba(30, 4, 4, 0.55)');
  const cx = viewport.width / 2;
  glowText(ctx, 'AIRCRAFT LOST', cx, 160, palette.hudRed, 'bold 42px "Courier New", monospace', 'center', 20);
  glowText(ctx, `Cause: ${mission.outcomeDetail || 'impact with terrain'}`, cx, 200, palette.hudAmber, '15px "Courier New", monospace', 'center', 6);

  const lines = [
    `Rings cleared: ${mission.ringsPassed} / ${mission.rings.length}`,
    `Score at loss: ${mission.score}`,
  ];
  const panelW = 300, panelH = 26 * lines.length + 30;
  drawPanel(ctx, cx - panelW / 2, 230, panelW, panelH, palette, 10);
  lines.forEach((line, i) => {
    glowText(ctx, line, cx, 258 + i * 26, palette.hudRed, '15px "Courier New", monospace', 'center', 5);
  });

  blinkPrompt(ctx, viewport, 'PRESS ENTER OR SPACE TO TRY AGAIN', palette);
}

function dimBackdrop(ctx, viewport, color = 'rgba(2, 6, 14, 0.58)') {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
}

function blinkPrompt(ctx, viewport, text, palette) {
  const alpha = 0.55 + 0.45 * Math.sin(performance.now() / 260);
  glowText(ctx, text, viewport.width / 2, viewport.height - 56, withAlpha(palette.hudCyan, alpha), 'bold 15px "Courier New", monospace', 'center', 10);
}

function withAlpha(rgbaOrHex, alpha) {
  const a = clamp(alpha, 0, 1);
  if (rgbaOrHex.startsWith('rgba') || rgbaOrHex.startsWith('rgb(')) {
    return rgbaOrHex.replace(/[\d.]+\)$/, `${a})`);
  }
  const hex = rgbaOrHex.replace('#', '');
  const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
