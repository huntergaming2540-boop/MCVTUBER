/**
 * Pure TypeScript Multi-Frame Neutral Pose Calibration Math.
 *
 * Computes outlier-resistant neutral head & upper-body zero offsets from a burst
 * of live tracking frames, plus a stability score so users know if they held still.
 * Zero DOM or Three.js dependencies for deterministic `node:test` verification.
 */

import { createZeroHeadPose, type HeadPose } from './trackingMath';

export interface TorsoEuler {
  pitch: number;
  yaw: number;
  roll: number;
}

export interface CalibrationSummary {
  headOffset: HeadPose;
  torsoOffset: TorsoEuler | null;
  headSampleCount: number;
  torsoSampleCount: number;
  /** 0..1 stability rating (1 = rock solid, < 0.55 = noticeable movement during capture) */
  stabilityScore: number;
}

export function createZeroTorsoEuler(): TorsoEuler {
  return { pitch: 0, yaw: 0, roll: 0 };
}

/**
 * Computes a trimmed mean (dropping the top & bottom 15% outliers when >= 5 samples)
 * so an accidental micro-twitch or single landmark glitch does not skew zeroing.
 */
function trimmedMean(values: number[]): number {
  if (values.length === 0) return 0;
  if (values.length < 5) {
    let sum = 0;
    for (const v of values) sum += v;
    return sum / values.length;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const trim = Math.max(1, Math.floor(sorted.length * 0.15));
  let sum = 0;
  let count = 0;
  for (let i = trim; i < sorted.length - trim; i++) {
    sum += sorted[i];
    count++;
  }
  return count > 0 ? sum / count : sorted[Math.floor(sorted.length / 2)];
}

export function averageHeadPoses(samples: HeadPose[]): HeadPose {
  if (samples.length === 0) return createZeroHeadPose();
  return {
    pitch: trimmedMean(samples.map((s) => s.pitch)),
    yaw: trimmedMean(samples.map((s) => s.yaw)),
    roll: trimmedMean(samples.map((s) => s.roll)),
  };
}

export function averageTorsoPoses(samples: TorsoEuler[]): TorsoEuler | null {
  if (samples.length === 0) return null;
  return {
    pitch: trimmedMean(samples.map((s) => s.pitch)),
    yaw: trimmedMean(samples.map((s) => s.yaw)),
    roll: trimmedMean(samples.map((s) => s.roll)),
  };
}

/**
 * Evaluates how steady the user remained during the calibration capture window.
 * Uses RMS angular deviation (in radians) across pitch, yaw, and roll.
 * ~0.015 rad (~0.85°) = 1.0 (very steady), >= 0.14 rad (~8°) = 0.0 (too much motion).
 */
export function computeStabilityScore(samples: HeadPose[]): number {
  if (samples.length <= 1) return 1;
  const mean = averageHeadPoses(samples);

  let sqSum = 0;
  for (const s of samples) {
    const dp = s.pitch - mean.pitch;
    const dy = s.yaw - mean.yaw;
    const dr = s.roll - mean.roll;
    sqSum += dp * dp + dy * dy + dr * dr;
  }
  const rmsRad = Math.sqrt(sqSum / samples.length);
  const score = 1 - Math.max(0, rmsRad - 0.015) / 0.125;
  return Math.max(0, Math.min(1, score));
}

export function buildCalibrationSummary(
  headSamples: HeadPose[],
  torsoSamples: TorsoEuler[],
): CalibrationSummary {
  const headOffset = averageHeadPoses(headSamples);
  const torsoOffset = averageTorsoPoses(torsoSamples);
  const stabilityScore = computeStabilityScore(headSamples);

  return {
    headOffset,
    torsoOffset,
    headSampleCount: headSamples.length,
    torsoSampleCount: torsoSamples.length,
    stabilityScore,
  };
}

export function formatSignedDegrees(rad: number): string {
  const deg = Math.round((rad * 180) / Math.PI);
  if (Object.is(deg, -0) || deg === 0) return '0°';
  return deg > 0 ? `+${deg}°` : `${deg}°`;
}
