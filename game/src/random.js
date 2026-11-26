// random.js — a small seeded RNG and a 1D value-noise helper, so the terrain (mountains,
// river path, tree/field scatter) is procedurally generated yet identical on every run
// and every reload: no Math.random() anywhere in world generation.

/**
 * mulberry32: a fast, tiny, good-enough seeded PRNG. Returns a function that yields
 * floats in [0, 1) and advances its own internal state on every call.
 */
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hashes a string to a 32-bit unsigned seed (djb2 variant), for human-readable seeds. */
export function hashSeed(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = (h * 33) ^ text.charCodeAt(i);
  }
  return h >>> 0;
}

/**
 * Builds a deterministic 1D value-noise function over `samples` lattice points spaced
 * `step` world-units apart, smoothly interpolated (smoothstep) between them. Useful for
 * mountain-skyline heights and a winding river's lateral offset as a function of distance.
 */
export function makeValueNoise1D(seed, samples = 256, step = 64) {
  const rng = createRng(seed);
  const lattice = new Float32Array(samples);
  for (let i = 0; i < samples; i++) lattice[i] = rng() * 2 - 1;
  return function sample(x) {
    const u = x / step;
    const i0 = Math.floor(u) % samples;
    const i0p = ((i0 % samples) + samples) % samples;
    const i1p = (i0p + 1) % samples;
    const frac = u - Math.floor(u);
    const smooth = frac * frac * (3 - 2 * frac);
    return lattice[i0p] * (1 - smooth) + lattice[i1p] * smooth;
  };
}

/** Linear interpolation. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Clamps a value into [lo, hi]. */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
