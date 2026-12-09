import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  POSE_LM,
  extractBodyPoseFromWorldLandmarks,
  mediaPipeLandmarkToAvatarVec,
  solveArmFromDirections,
  type PoseLandmark3D,
} from './bodyTrackingMath';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Applies Three.js default `'XYZ'` Euler rotation (`R = Rx * Ry * Rz`) to a vector. */
function rotateXYZ(v: Vec3, rx: number, ry: number, rz: number): Vec3 {
  // 1. Rz
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = v.x * cz - v.y * sz;
  const y1 = v.x * sz + v.y * cz;
  const z1 = v.z;

  // 2. Ry
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  // 3. Rx
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  return {
    x: x2,
    y: y2 * cx - z2 * sx,
    z: y2 * sx + z2 * cx,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function assertVecNear(actual: Vec3, expected: Vec3, eps = 1e-3, label = '') {
  const nExp = normalize(expected);
  assert.ok(
    Math.abs(actual.x - nExp.x) < eps &&
      Math.abs(actual.y - nExp.y) < eps &&
      Math.abs(actual.z - nExp.z) < eps,
    `${label} expected (${nExp.x.toFixed(4)}, ${nExp.y.toFixed(4)}, ${nExp.z.toFixed(4)}), got (${actual.x.toFixed(4)}, ${actual.y.toFixed(4)}, ${actual.z.toFixed(4)})`,
  );
}

/** Creates a neutral standing 33-landmark MediaPipe Pose skeleton (+Y down, +Z away from camera). */
function createNeutralLandmarks(): PoseLandmark3D[] {
  const lms: PoseLandmark3D[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    visibility: 1,
  }));

  // Shoulders (above origin, so negative Y in MediaPipe world coordinates)
  lms[POSE_LM.LEFT_SHOULDER] = { x: 0.2, y: -0.5, z: 0, visibility: 0.98 };
  lms[POSE_LM.RIGHT_SHOULDER] = { x: -0.2, y: -0.5, z: 0, visibility: 0.98 };

  // Elbows hanging down (+Y in MediaPipe)
  lms[POSE_LM.LEFT_ELBOW] = { x: 0.22, y: -0.2, z: 0, visibility: 0.95 };
  lms[POSE_LM.RIGHT_ELBOW] = { x: -0.22, y: -0.2, z: 0, visibility: 0.95 };

  // Wrists hanging down (+Y in MediaPipe)
  lms[POSE_LM.LEFT_WRIST] = { x: 0.22, y: 0.1, z: -0.02, visibility: 0.95 };
  lms[POSE_LM.RIGHT_WRIST] = { x: -0.22, y: 0.1, z: -0.02, visibility: 0.95 };

  // Hips near origin
  lms[POSE_LM.LEFT_HIP] = { x: 0.12, y: 0, z: 0, visibility: 0.96 };
  lms[POSE_LM.RIGHT_HIP] = { x: -0.12, y: 0, z: 0, visibility: 0.96 };

  return lms;
}

describe('mediaPipeLandmarkToAvatarVec', () => {
  it('maps MediaPipe +Y down / +Z away into Three.js +Y up / +Z forward', () => {
    const mirrored = mediaPipeLandmarkToAvatarVec({ x: 0.2, y: -0.5, z: -0.3 }, true);
    assert.deepEqual(mirrored, { x: -0.2, y: 0.5, z: 0.3 });

    const anatomical = mediaPipeLandmarkToAvatarVec({ x: 0.2, y: -0.5, z: -0.3 }, false);
    assert.deepEqual(anatomical, { x: 0.2, y: 0.5, z: 0.3 });
  });
});

describe('solveArmFromDirections', () => {
  const restArm: Vec3 = { x: 0, y: -1, z: 0 };

  it('reproduces straight-down, T-pose, forward, and diagonal upper arm vectors via XYZ Euler', () => {
    const testCases: { name: string; upper: Vec3; side: 'right' | 'left' }[] = [
      { name: 'straight down', upper: { x: 0, y: -1, z: 0 }, side: 'right' },
      { name: 'right T-pose', upper: { x: -1, y: 0, z: 0 }, side: 'right' },
      { name: 'left T-pose', upper: { x: 1, y: 0, z: 0 }, side: 'left' },
      { name: 'forward reach', upper: { x: 0, y: -0.2, z: 0.98 }, side: 'left' },
      { name: 'diagonal wave up', upper: { x: 0.7, y: 0.65, z: 0.3 }, side: 'left' },
    ];

    for (const tc of testCases) {
      const solved = solveArmFromDirections(tc.upper, null, tc.side, 0.95);
      const actualUpper = rotateXYZ(restArm, solved.upperX, solved.upperY, solved.upperZ);
      assertVecNear(actualUpper, tc.upper, 1e-3, tc.name);
      // With no wrist, fallback elbow bend is a soft -0.14 rad
      assert.ok(Math.abs(solved.forearmX - -0.14) < 1e-5);
    }
  });

  it('solves both upper arm and 90-degree bent elbow forearm accurately in 3D', () => {
    // Upper arm pointing out to viewer-right (+X), forearm pointing straight up (+Y) — classic wave!
    const upper: Vec3 = { x: 0.9, y: -0.1, z: 0.1 };
    const forearm: Vec3 = { x: 0.1, y: 0.95, z: 0.2 };
    const solved = solveArmFromDirections(upper, forearm, 'left', 0.95);

    const actualUpper = rotateXYZ(restArm, solved.upperX, solved.upperY, solved.upperZ);
    assertVecNear(actualUpper, upper, 1e-3, 'waving upper arm');

    // Forearm bends around local X by solved.forearmX (negative), then rotated by upperArm XYZ Euler
    const localForearm = rotateXYZ(restArm, solved.forearmX, 0, 0);
    const actualForearm = rotateXYZ(localForearm, solved.upperX, solved.upperY, solved.upperZ);
    assertVecNear(actualForearm, forearm, 2e-3, 'waving bent forearm');
    assert.ok(solved.forearmX < -1.0, 'expected strong elbow bend (> 57 deg)');
  });

  it('clamps extreme elbow hyper-flexion to -130 degrees', () => {
    const solved = solveArmFromDirections(
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0.99, z: 0.14 }, // ~172 degree fold
      'right',
      0.9,
    );
    const maxBendRad = (130 * Math.PI) / 180;
    assert.ok(Math.abs(solved.forearmX - -maxBendRad) < 1e-4);
  });
});

describe('extractBodyPoseFromWorldLandmarks', () => {
  it('mirrors user right arm onto avatar viewer-right (leftArm) when mirrorCamera is true', () => {
    const lms = createNeutralLandmarks();
    // Raise user's RIGHT arm straight up & out (in MediaPipe, -Y is up)
    lms[POSE_LM.RIGHT_ELBOW] = { x: -0.45, y: -0.65, z: -0.1, visibility: 0.95 };
    lms[POSE_LM.RIGHT_WRIST] = { x: -0.5, y: -0.95, z: -0.15, visibility: 0.95 };

    const mirroredPose = extractBodyPoseFromWorldLandmarks(lms, { mirrorCamera: true });
    assert.ok(mirroredPose !== null);

    // In mirror mode, user's right arm drives avatar's leftArm (+X viewer-right)
    const leftUpperVec = rotateXYZ(
      { x: 0, y: -1, z: 0 },
      mirroredPose.leftArm.upperX,
      mirroredPose.leftArm.upperY,
      mirroredPose.leftArm.upperZ,
    );
    const rightUpperVec = rotateXYZ(
      { x: 0, y: -1, z: 0 },
      mirroredPose.rightArm.upperX,
      mirroredPose.rightArm.upperY,
      mirroredPose.rightArm.upperZ,
    );

    assert.ok(leftUpperVec.y > 0.3, `expected mirrored leftArm raised, got y=${leftUpperVec.y}`);
    assert.ok(leftUpperVec.x > 0.5, `expected mirrored leftArm pointing viewer-right (+X), got x=${leftUpperVec.x}`);
    assert.ok(rightUpperVec.y < -0.9, `expected idle rightArm hanging down, got y=${rightUpperVec.y}`);

    // Without mirror, user's right arm drives avatar's rightArm (-X)
    const anatomicalPose = extractBodyPoseFromWorldLandmarks(lms, { mirrorCamera: false });
    assert.ok(anatomicalPose !== null);
    const anatRightUpper = rotateXYZ(
      { x: 0, y: -1, z: 0 },
      anatomicalPose.rightArm.upperX,
      anatomicalPose.rightArm.upperY,
      anatomicalPose.rightArm.upperZ,
    );
    assert.ok(anatRightUpper.y > 0.3, `expected anatomical rightArm raised, got y=${anatRightUpper.y}`);
  });

  it('tracks torso forward lean, shoulder twist, and subtracts neutral calibration', () => {
    const lms = createNeutralLandmarks();
    // Lean shoulders forward toward camera (MediaPipe -Z = forward toward camera)
    lms[POSE_LM.LEFT_SHOULDER].z = -0.18;
    lms[POSE_LM.RIGHT_SHOULDER].z = -0.18;

    const leaned = extractBodyPoseFromWorldLandmarks(lms, { mirrorCamera: true });
    assert.ok(leaned !== null);
    assert.ok(leaned.torsoPitch > 0.2, `expected positive torsoPitch on forward lean, got ${leaned.torsoPitch}`);

    // Calibrating at the leaned pose should zero out torsoPitch
    const calibrated = extractBodyPoseFromWorldLandmarks(lms, {
      mirrorCamera: true,
      neutralTorso: { pitch: leaned.torsoPitch, yaw: leaned.torsoYaw, roll: leaned.torsoRoll },
    });
    assert.ok(calibrated !== null);
    assert.ok(Math.abs(calibrated.torsoPitch) < 1e-4);
  });

  it('returns null when shoulders are not visible and softens elbow when wrist leaves frame', () => {
    const hidden = createNeutralLandmarks();
    hidden[POSE_LM.LEFT_SHOULDER].visibility = 0.1;
    assert.equal(extractBodyPoseFromWorldLandmarks(hidden, { mirrorCamera: true }), null);

    const noWrist = createNeutralLandmarks();
    noWrist[POSE_LM.RIGHT_WRIST].visibility = 0.1;
    const pose = extractBodyPoseFromWorldLandmarks(noWrist, { mirrorCamera: true });
    assert.ok(pose !== null);
    assert.ok(Math.abs(pose.leftArm.forearmX - -0.14) < 1e-5);
  });
});
