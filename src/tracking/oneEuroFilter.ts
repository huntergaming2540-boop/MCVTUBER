/**
 * One-Euro Adaptive Low-Pass Filter (Casiez, Roussel, Vogel — CHI 2012).
 *
 * Eliminates webcam landmark jitter during stillness (low cutoff frequency)
 * while maintaining ultra-low latency during fast head turns, blinks, and speech
 * (velocity-proportional cutoff boost via `beta`).
 */

function computeAlpha(cutoffHz: number, dtSec: number): number {
  const safeDt = Math.max(1e-4, dtSec);
  const tau = 1.0 / (2.0 * Math.PI * Math.max(1e-4, cutoffHz));
  return 1.0 / (1.0 + tau / safeDt);
}

export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;

  private initialized = false;
  private lastTimestampSec = 0;
  private xPrev = 0;
  private dxPrev = 0;

  constructor(minCutoff = 1.2, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  setParams(minCutoff: number, beta: number, dCutoff = 1.0): void {
    this.minCutoff = Math.max(0.05, minCutoff);
    this.beta = Math.max(0, beta);
    this.dCutoff = Math.max(0.1, dCutoff);
  }

  reset(): void {
    this.initialized = false;
    this.lastTimestampSec = 0;
    this.xPrev = 0;
    this.dxPrev = 0;
  }

  filter(value: number, timestampSec: number): number {
    if (!Number.isFinite(value)) return this.xPrev;

    if (!this.initialized) {
      this.initialized = true;
      this.lastTimestampSec = timestampSec;
      this.xPrev = value;
      this.dxPrev = 0;
      return value;
    }

    const dt = Math.max(1 / 240, timestampSec - this.lastTimestampSec);
    this.lastTimestampSec = timestampSec;

    // 1. Estimate & low-pass filter signal velocity (dx/dt)
    const rawDx = (value - this.xPrev) / dt;
    const alphaD = computeAlpha(this.dCutoff, dt);
    const dxHat = alphaD * rawDx + (1 - alphaD) * this.dxPrev;
    this.dxPrev = dxHat;

    // 2. Adapt signal cutoff frequency based on velocity magnitude
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const alpha = computeAlpha(cutoff, dt);
    const xHat = alpha * value + (1 - alpha) * this.xPrev;
    this.xPrev = xHat;

    return xHat;
  }
}

/**
 * Maps a user-friendly 0..1 smoothing slider into tuned One-Euro `(minCutoff, beta)` parameters.
 * - smoothing = 0.0 -> ultra-snappy (minCutoff 4.5Hz, beta 0.14)
 * - smoothing = 0.45 -> balanced VTuber studio default (minCutoff 1.35Hz, beta 0.05)
 * - smoothing = 1.0 -> silky cinematic damping (minCutoff 0.35Hz, beta 0.008)
 */
export function smoothingToOneEuroParams(smoothing: number): {
  minCutoff: number;
  beta: number;
} {
  const s = Math.max(0, Math.min(1, smoothing));
  // Exponential interpolation feels linear to human perception across frequency space
  const minCutoff = 4.5 * Math.pow(0.35 / 4.5, s);
  const beta = 0.14 * Math.pow(0.008 / 0.14, s);
  return { minCutoff, beta };
}

/** Manages a keyed bank of One-Euro filters for multi-channel rig pose & blendshapes. */
export class OneEuroFilterBank<K extends string> {
  private filters = new Map<K, OneEuroFilter>();
  private minCutoff: number;
  private beta: number;

  constructor(minCutoff = 1.35, beta = 0.05) {
    this.minCutoff = minCutoff;
    this.beta = beta;
  }

  setSmoothing(smoothing: number): void {
    const { minCutoff, beta } = smoothingToOneEuroParams(smoothing);
    this.minCutoff = minCutoff;
    this.beta = beta;
    for (const f of this.filters.values()) {
      f.setParams(minCutoff, beta);
    }
  }

  filter(key: K, value: number, timestampSec: number): number {
    let f = this.filters.get(key);
    if (!f) {
      f = new OneEuroFilter(this.minCutoff, this.beta);
      this.filters.set(key, f);
    }
    return f.filter(value, timestampSec);
  }

  reset(): void {
    for (const f of this.filters.values()) {
      f.reset();
    }
  }
}
