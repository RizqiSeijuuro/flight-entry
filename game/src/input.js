// input.js — reads the keyboard and exposes it as a small, stable interface: continuous
// flight axes (pitch, roll, throttle) plus one-shot "just pressed" events (restart, mute).
// No other module touches window/document key events directly.

const PITCH_UP_KEYS = new Set(['ArrowUp', 'KeyW']);
const PITCH_DOWN_KEYS = new Set(['ArrowDown', 'KeyS']);
const ROLL_LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const ROLL_RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const THROTTLE_UP_KEYS = new Set(['ShiftLeft', 'ShiftRight', 'KeyZ']);
const THROTTLE_DOWN_KEYS = new Set(['ControlLeft', 'ControlRight', 'KeyX']);
const CONFIRM_KEYS = new Set(['Enter', 'Space']);
const MUTE_KEYS = new Set(['KeyM']);

export class InputState {
  constructor(target = window) {
    this._down = new Set();
    this._justPressed = new Set();
    this._target = target;
    this._onKeyDown = (event) => {
      if (!this._down.has(event.code)) this._justPressed.add(event.code);
      this._down.add(event.code);
      if (CONFIRM_KEYS.has(event.code) || MUTE_KEYS.has(event.code)) event.preventDefault();
      if (event.code.startsWith('Arrow')) event.preventDefault();
    };
    this._onKeyUp = (event) => {
      this._down.delete(event.code);
    };
    this._onBlur = () => {
      this._down.clear();
    };
    target.addEventListener('keydown', this._onKeyDown);
    target.addEventListener('keyup', this._onKeyUp);
    target.addEventListener('blur', this._onBlur);
  }

  /** Call once per frame, after reading this frame's one-shot events. */
  endFrame() {
    this._justPressed.clear();
  }

  isDown(code) {
    return this._down.has(code);
  }

  wasJustPressed(codeSet) {
    for (const code of this._justPressed) if (codeSet.has(code)) return true;
    return false;
  }

  /** True the single frame a "confirm" key (Enter/Space) is first pressed. */
  confirmPressed() {
    return this.wasJustPressed(CONFIRM_KEYS);
  }

  /** True the single frame the mute key (M) is first pressed. */
  mutePressed() {
    return this.wasJustPressed(MUTE_KEYS);
  }

  /**
   * The current flight axes, each in [-1, 1] / {-1, 0, 1}: pitch (+1 = nose up / climb),
   * roll (+1 = roll right / turn right), throttleDelta (+1 = increase, -1 = decrease).
   */
  getFlightControls() {
    let pitch = 0;
    if (anyDown(this, PITCH_UP_KEYS)) pitch += 1;
    if (anyDown(this, PITCH_DOWN_KEYS)) pitch -= 1;
    let roll = 0;
    if (anyDown(this, ROLL_RIGHT_KEYS)) roll += 1;
    if (anyDown(this, ROLL_LEFT_KEYS)) roll -= 1;
    let throttleDelta = 0;
    if (anyDown(this, THROTTLE_UP_KEYS)) throttleDelta += 1;
    if (anyDown(this, THROTTLE_DOWN_KEYS)) throttleDelta -= 1;
    return { pitch, roll, throttleDelta };
  }

  dispose() {
    this._target.removeEventListener('keydown', this._onKeyDown);
    this._target.removeEventListener('keyup', this._onKeyUp);
    this._target.removeEventListener('blur', this._onBlur);
  }
}

function anyDown(input, codeSet) {
  for (const code of codeSet) if (input.isDown(code)) return true;
  return false;
}
