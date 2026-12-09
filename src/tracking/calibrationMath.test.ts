import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  averageHeadPoses,
  averageTorsoPoses,
  buildCalibrationSummary,
  computeStabilityScore,
  formatSignedDegrees,
  type TorsoEuler,
} from './calibrationMath';
import type { HeadPose } from './trackingMath';

describe('calibrationMath', () => {
  it('computes trimmed mean neutral head pose that rejects single-frame spikes', () => {
    const samples: HeadPose[] = [
      { pitch: 0.1, yaw: -0.05, roll: 0.02 },
      { pitch: 0.11, yaw: -0.04, roll: 0.02 },
      { pitch: 0.09, yaw: -0.06, roll: 0.01 },
      { pitch: 0.1, yaw: -0.05, roll: 0.03 },
      { pitch: 0.1, yaw: -0.05, roll: 0.02 },
      { pitch: 0.1, yaw: -0.05, roll: 0.02 },
      { pitch: 0.95, yaw: 0.8, roll: -0.7 }, // Single huge glitch frame
      { pitch: -0.8, yaw: -0.9, roll: 0.8 }, // Single huge glitch frame
    ];

    const avg = averageHeadPoses(samples);
    assert.ok(Math.abs(avg.pitch - 0.1) < 0.01, `expected pitch ~0.10, got ${avg.pitch}`);
    assert.ok(Math.abs(avg.yaw - -0.05) < 0.01, `expected yaw ~-0.05, got ${avg.yaw}`);
    assert.ok(Math.abs(avg.roll - 0.02) < 0.01, `expected roll ~0.02, got ${avg.roll}`);
  });

  it('averages torso samples and returns null when no torso samples exist', () => {
    assert.equal(averageTorsoPoses([]), null);

    const torso: TorsoEuler[] = [
      { pitch: 0.12, yaw: -0.08, roll: 0.04 },
      { pitch: 0.14, yaw: -0.06, roll: 0.02 },
      { pitch: 0.13, yaw: -0.07, roll: 0.03 },
    ];
    const avg = averageTorsoPoses(torso);
    assert.ok(avg !== null);
    assert.ok(Math.abs(avg.pitch - 0.13) < 1e-6);
    assert.ok(Math.abs(avg.yaw - -0.07) < 1e-6);
    assert.ok(Math.abs(avg.roll - 0.03) < 1e-6);
  });

  it('scores steady captures near 1.0 and moving captures significantly lower', () => {
    const steady: HeadPose[] = Array.from({ length: 12 }, (_, i) => ({
      pitch: 0.05 + (i % 2) * 0.002,
      yaw: -0.02,
      roll: 0.01,
    }));
    const moving: HeadPose[] = Array.from({ length: 12 }, (_, i) => ({
      pitch: i * 0.05,
      yaw: -i * 0.04,
      roll: 0.02,
    }));

    const steadyScore = computeStabilityScore(steady);
    const movingScore = computeStabilityScore(moving);
    assert.ok(steadyScore > 0.95, `expected steadyScore > 0.95, got ${steadyScore}`);
    assert.ok(movingScore < 0.35, `expected movingScore < 0.35, got ${movingScore}`);
  });

  it('builds a full calibration summary and formats signed degrees cleanly', () => {
    const summary = buildCalibrationSummary(
      [
        { pitch: 0.087266, yaw: -0.05236, roll: 0 },
        { pitch: 0.087266, yaw: -0.05236, roll: 0 },
      ],
      [{ pitch: 0.10472, yaw: 0, roll: -0.0349 }],
    );

    assert.equal(summary.headSampleCount, 2);
    assert.equal(summary.torsoSampleCount, 1);
    assert.equal(formatSignedDegrees(summary.headOffset.pitch), '+5°');
    assert.equal(formatSignedDegrees(summary.headOffset.yaw), '-3°');
    assert.equal(formatSignedDegrees(-0.0001), '0°');
    assert.ok(summary.torsoOffset !== null);
    assert.equal(formatSignedDegrees(summary.torsoOffset.pitch), '+6°');
  });
});
