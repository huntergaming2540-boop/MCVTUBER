import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  OneEuroFilter,
  OneEuroFilterBank,
  smoothingToOneEuroParams,
} from './oneEuroFilter';
import {
  DEFAULT_TRACKING_SETTINGS,
  applyCalibrationAndSensitivity,
  blendAudioLipSync,
  extractHeadEulerFromMatrix4,
  mapMediaPipeBlendshapes,
} from './trackingMath';
import { isBenignMediaPipeInfoLog } from './faceTracker';

/** Helper building a column-major 4x4 YXZ rotation matrix matching Three.js / MediaPipe layout. */
function makeYXZMatrix4(pitchX: number, yawY: number, rollZ: number): number[] {
  const cx = Math.cos(pitchX);
  const sx = Math.sin(pitchX);
  const cy = Math.cos(yawY);
  const sy = Math.sin(yawY);
  const cz = Math.cos(rollZ);
  const sz = Math.sin(rollZ);

  // R = Ry * Rx * Rz (column-major)
  const m00 = cy * cz + sy * sx * sz;
  const m10 = cx * sz;
  const m20 = -sy * cz + cy * sx * sz;

  const m01 = -cy * sz + sy * sx * cz;
  const m11 = cx * cz;
  const m21 = sy * sz + cy * sx * cz;

  const m02 = sy * cx;
  const m12 = -sx;
  const m22 = cy * cx;

  return [
    m00, m10, m20, 0,
    m01, m11, m21, 0,
    m02, m12, m22, 0,
    0, 0, 0, 1,
  ];
}

describe('Phase 3 One-Euro Filter & MediaPipe ARKit Tracking Math', () => {
  it('OneEuroFilter dampens high-frequency jitter while converging cleanly on step inputs', () => {
    const f = new OneEuroFilter(1.2, 0.05);
    const first = f.filter(0, 0);
    assert.equal(first, 0);

    // Alternating +/-0.1 jitter around 0 should be strongly attenuated
    let maxJitterOut = 0;
    for (let i = 1; i <= 20; i++) {
      const noisy = i % 2 === 0 ? 0.1 : -0.1;
      const out = f.filter(noisy, i * (1 / 60));
      maxJitterOut = Math.max(maxJitterOut, Math.abs(out));
    }
    assert.ok(maxJitterOut < 0.045, `expected jitter < 0.045, got ${maxJitterOut}`);

    // Step to 1.0 should converge smoothly past 0.9 within 1 second
    f.reset();
    f.filter(0, 0);
    let val = 0;
    for (let i = 1; i <= 60; i++) {
      val = f.filter(1, i * (1 / 60));
    }
    assert.ok(val > 0.92 && val <= 1.0, `expected step convergence > 0.92, got ${val}`);

    // Higher smoothing monotonically lowers minCutoff
    const snappy = smoothingToOneEuroParams(0);
    const smooth = smoothingToOneEuroParams(1);
    assert.ok(snappy.minCutoff > smooth.minCutoff);
    assert.ok(snappy.beta > smooth.beta);

    const bank = new OneEuroFilterBank<'yaw' | 'pitch'>();
    bank.setSmoothing(0.5);
    assert.equal(bank.filter('yaw', 0.25, 0), 0.25);
  });

  it('extractHeadEulerFromMatrix4 recovers pitch, yaw, and roll accurately from column-major 4x4 matrices', () => {
    const identity = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];
    const idPose = extractHeadEulerFromMatrix4(identity);
    assert.ok(Math.abs(idPose.pitch) < 1e-6);
    assert.ok(Math.abs(idPose.yaw) < 1e-6);
    assert.ok(Math.abs(idPose.roll) < 1e-6);

    const expectedPitch = 0.28;
    const expectedYaw = -0.35;
    const expectedRoll = 0.19;
    const mat = makeYXZMatrix4(expectedPitch, expectedYaw, expectedRoll);
    const pose = extractHeadEulerFromMatrix4(mat);

    assert.ok(Math.abs(pose.pitch - expectedPitch) < 1e-5, `pitch ${pose.pitch}`);
    assert.ok(Math.abs(pose.yaw - expectedYaw) < 1e-5, `yaw ${pose.yaw}`);
    assert.ok(Math.abs(pose.roll - expectedRoll) < 1e-5, `roll ${pose.roll}`);
  });

  it('applyCalibrationAndSensitivity subtracts neutral offset, mirrors yaw/roll, and clamps anatomical limits', () => {
    const neutral = { pitch: 0.1, yaw: 0.2, roll: -0.05 };
    const centered = applyCalibrationAndSensitivity(neutral, neutral, {
      headSensitivity: 1.0,
      mirrorCamera: true,
    });
    assert.ok(Math.abs(centered.pitch) < 1e-6);
    assert.ok(Math.abs(centered.yaw) < 1e-6);
    assert.ok(Math.abs(centered.roll) < 1e-6);

    const extreme = applyCalibrationAndSensitivity(
      { pitch: 2.0, yaw: 2.0, roll: 2.0 },
      { pitch: 0, yaw: 0, roll: 0 },
      { headSensitivity: 1.5, mirrorCamera: true },
    );
    assert.equal(extreme.pitch, 0.62);
    assert.equal(extreme.yaw, -0.82);
    assert.equal(extreme.roll, -0.52);

    // Looking up (negative raw pitch) must produce negative Three.js X rotation (head tilts up)
    const lookUp = applyCalibrationAndSensitivity(
      { pitch: -0.3, yaw: 0, roll: 0 },
      { pitch: 0, yaw: 0, roll: 0 },
      { headSensitivity: 1.0, mirrorCamera: true },
    );
    assert.ok(lookUp.pitch < 0, 'looking up should stay negative pitch (-X in Three.js)');
  });

  it('mapMediaPipeBlendshapes maps ARKit 52 categories with L<->R mirroring and blink/mouth scaling', () => {
    const categories = [
      { categoryName: 'eyeBlinkLeft', score: 0.8 },
      { categoryName: 'eyeBlinkRight', score: 0.05 },
      { categoryName: 'eyeLookOutLeft', score: 0.6 },
      { categoryName: 'eyeLookInRight', score: 0.6 },
      { categoryName: 'browInnerUp', score: 0.5 },
      { categoryName: 'jawOpen', score: 0.65 },
      { categoryName: 'mouthSmileLeft', score: 0.7 },
      { categoryName: 'mouthSmileRight', score: 0.5 },
    ];

    const mirrored = mapMediaPipeBlendshapes(categories, {
      ...DEFAULT_TRACKING_SETTINGS,
      mirrorCamera: true,
    });
    // In mirror mode, MediaPipe eyeBlinkLeft (0.8) maps to character right eye (viewer-left)
    assert.ok(mirrored.eyeBlinkRight > 0.9, 'mirrored right eye closes cleanly');
    assert.equal(mirrored.eyeBlinkLeft, 0, 'sub-deadzone blink stays 0');
    assert.ok(mirrored.jawOpen > 0.85, 'jawOpen scales cleanly with mouthGain');
    assert.ok(mirrored.mouthSmile > 0.7, 'average smile maps cleanly');
    assert.ok(mirrored.browInnerUp > 0.55);
    assert.ok(mirrored.eyeLookX < -0.5, 'gaze X flips cleanly in mirror mode');
  });

  it('blendAudioLipSync handles hybrid, audio-only, and off modes accurately', () => {
    assert.equal(blendAudioLipSync(0.35, 0.9, 1.0, 'off'), 0.35);
    assert.equal(blendAudioLipSync(0.35, 0.7, 1.0, 'audio-only'), 0.7);
    const hybridLoud = blendAudioLipSync(0.15, 0.8, 1.1, 'hybrid');
    const hybridQuiet = blendAudioLipSync(0.65, 0.0, 1.1, 'hybrid');
    assert.ok(hybridLoud > 0.8, 'loud speech drives mouth open even when visual jaw is small');
    assert.equal(hybridQuiet, 0.65, 'quiet mic preserves visual webcam jawOpen');
  });

  it('isBenignMediaPipeInfoLog catches TFLite XNNPACK INFO stderr lines while preserving real errors', () => {
    assert.equal(
      isBenignMediaPipeInfoLog(['INFO: Created TensorFlow Lite XNNPACK delegate for CPU.']),
      true,
    );
    assert.equal(
      isBenignMediaPipeInfoLog(['W0000 00:00:1700000000.000000 1 gl_context.cc:357] GL version: 3.0']),
      true,
    );
    assert.equal(
      isBenignMediaPipeInfoLog(['TypeError: Cannot read properties of undefined']),
      false,
    );
    assert.equal(isBenignMediaPipeInfoLog([new Error('Camera failed')]), false);
    assert.equal(isBenignMediaPipeInfoLog([]), false);
  });
});
