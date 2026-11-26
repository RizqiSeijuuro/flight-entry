// audio.js — fully procedural sound via the Web Audio API: an engine drone that pitches
// and swells with throttle, a soft chime when a ring is cleared, and a low thud on
// landing or a harsher crash rumble. No audio files anywhere; every sound is synthesised.
// Entirely optional and defensive: any failure to construct an AudioContext (or a
// browser blocking autoplay before a user gesture) silently disables sound, never the game.

export class EngineAudio {
  constructor() {
    this.ready = false;
    this.muted = false;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this._buildEngineVoice();
      this.ready = true;
    } catch {
      this.ctx = null;
    }
  }

  _buildEngineVoice() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.22;
    this.master.connect(ctx.destination);

    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 900;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.osc1.connect(this.filter);
    this.osc2.connect(this.filter);
    this.filter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.osc1.start();
    this.osc2.start();
  }

  /** Resumes the context on a user gesture (browsers block audio until one occurs). */
  resumeOnGesture() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ready) this.master.gain.value = muted ? 0 : 0.22;
  }

  /** Called every frame with the current throttle (0..1) and airspeed (m/s). */
  update(throttle, speed) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const baseHz = 70 + throttle * 95 + Math.min(speed, 140) * 0.35;
    this.osc1.frequency.setTargetAtTime(baseHz, now, 0.08);
    this.osc2.frequency.setTargetAtTime(baseHz * 1.503, now, 0.08);
    this.filter.frequency.setTargetAtTime(500 + throttle * 2600, now, 0.12);
    this.engineGain.gain.setTargetAtTime(0.18 + throttle * 0.5, now, 0.15);
  }

  /** A short bright chime for clearing a checkpoint ring. */
  playRingChime() {
    this._pluck(880, 0.18, 'sine');
    this._pluck(1320, 0.14, 'sine', 0.04);
  }

  /** A soft, low thud for a clean touchdown. */
  playLandingThud() {
    this._pluck(140, 0.4, 'sine');
  }

  /** A harsh, descending rumble for a crash. */
  playCrashRumble() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const noise = ctx.createOscillator();
    noise.type = 'sawtooth';
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    noise.frequency.setValueAtTime(180, now);
    noise.frequency.exponentialRampToValueAtTime(30, now + 0.9);
    gain.gain.setValueAtTime(0.5, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    noise.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + 1.1);
  }

  _pluck(freq, duration, type, delay = 0) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    const gain = ctx.createGain();
    const now = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.4, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
