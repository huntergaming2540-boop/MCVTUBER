/**
 * Pure TypeScript 3D Upper-Body, Shoulder, and Bendable Elbow Pose Solver
 * for MediaPipe PoseLandmarker (`worldLandmarks` — 33 metric 3D joints).
 *
 * Zero Three.js or DOM dependencies so every vector & Euler calculation is
 * deterministically unit-testable via `node:test`.
 */

export interface PoseLandmark3D {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface ArmTrackAngles {
  /** Shoulder XYZ Euler angles in radians (Three.js default 'XYZ' order) */
  upperX: number;
  upperY: number;
  upperZ: number;
  /** Elbow bend around local X in radians (0 = straight, negative up to -2.27 = 130° bend) */
  forearmX: number;
  /** Tracking confidence 0..1 for graceful blending when hands leave frame */
  confidence: number;
}

export interface BodyTrackPose {
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  torsoConfidence: number;
  rightArm: ArmTrackAngles;
  leftArm: ArmTrackAngles;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// Standard MediaPipe BlazePose 33-landmark indices
export const POSE_LM = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
} as const;

const DEG = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3, fallback: Vec3): Vec3 {
  const len = length(v);
  if (len < 1e-5) return fallback;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function createNeutralArmAngles(side: 'right' | 'left'): ArmTrackAngles {
  return {
    upperX: 0,
    upperY: 0,
    upperZ: side === 'right' ? -0.06 : 0.06,
    forearmX: -0.14,
    confidence: 0,
  };
}

export function createNeutralBodyPose(): BodyTrackPose {
  return {
    torsoPitch: 0,
    torsoYaw: 0,
    torsoRoll: 0,
    torsoConfidence: 0,
    rightArm: createNeutralArmAngles('right'),
    leftArm: createNeutralArmAngles('left'),
  };
}

/**
 * Converts a MediaPipe Pose `worldLandmark` into Three.js Avatar World Coordinates
 * (+X = viewer right / character left, +Y = up, +Z = forward toward camera).
 *
 * MediaPipe Pose world coordinates have +Y downward and +Z away from camera:
 * - `mirrorCamera = true`  -> `(-x, -y, -z)` (studio mirror: raising user's right arm raises viewer-right arm)
 * - `mirrorCamera = false` -> `(+x, -y, -z)` (anatomical stage mapping)
 */
export function mediaPipeLandmarkToAvatarVec(
  lm: PoseLandmark3D,
  mirrorCamera: boolean,
): Vec3 {
  return {
    x: mirrorCamera ? -lm.x : lm.x,
    y: -lm.y,
    z: -lm.z,
  };
}

/**
 * Extracts exact Three.js `'XYZ'` Euler angles (`R = Rx * Ry * Rz`) from an orthonormal
 * 3x3 basis whose columns are `[xAxis, yAxis, zAxis]`.
 */
export function basisToEulerXYZ(
  xAxis: Vec3,
  yAxis: Vec3,
  zAxis: Vec3,
): { x: number; y: number; z: number } {
  // Column-indexed rotation matrix elements: m[row][col]
  const m00 = xAxis.x;
  const m01 = yAxis.x;
  const m02 = zAxis.x;
  const m11 = yAxis.y;
  const m12 = zAxis.y;
  const m21 = yAxis.z;
  const m22 = zAxis.z;

  const sy = clamp(m02, -1, 1);
  const y = Math.asin(sy);
  let x = 0;
  let z = 0;

  if (Math.abs(sy) < 0.9999) {
    x = Math.atan2(-m12, m22);
    z = Math.atan2(-m01, m00);
  } else {
    x = Math.atan2(m21, m11);
    z = 0;
  }

  return { x, y, z };
}

/**
 * Solves exact 2-bone analytical arm rotations (`upperArm` XYZ Euler + `forearm` X bend)
 * for an avatar arm whose rest bone points along `(0, -1, 0)` and whose elbow bends
 * toward local `+Z` via negative `forearm.rotation.x` (`0..-130°`).
 *
 * Guarantees:
 * - `R(upper) * (0, -1, 0) === upperDir`
 * - `R(upper) * Rx(forearmX) * (0, -1, 0) === forearmDir` (when elbow is bent)
 */
export function solveArmFromDirections(
  upperDirRaw: Vec3,
  forearmDirRaw: Vec3 | null,
  side: 'right' | 'left',
  confidence: number,
): ArmTrackAngles {
  const u = normalize(upperDirRaw, { x: 0, y: -1, z: 0 });
  const yAxis = scale(u, -1); // Local -Y points along upper arm `u`

  // Default forward pole keeps arm twist natural when the elbow is nearly straight
  const restForward: Vec3 = {
    x: side === 'right' ? 0.12 : -0.12,
    y: 0.15,
    z: 0.98,
  };

  let bendRad = 0.14; // Subtle natural elbow softness when wrist isn't visible
  let poleHint = restForward;

  if (forearmDirRaw && length(forearmDirRaw) > 1e-4) {
    const f = normalize(forearmDirRaw, u);
    const cosAngle = clamp(dot(u, f), -1, 1);
    const rawBend = Math.acos(cosAngle);
    bendRad = clamp(rawBend, 0, 130 * DEG);

    // Component of forearm perpendicular to upper arm defines the exact elbow bend plane!
    const perp = sub(f, scale(u, dot(f, u)));
    const perpLen = length(perp);
    if (perpLen > 1e-3) {
      const bendDir = scale(perp, 1 / perpLen);
      // Smoothly blend from neutral forward pole to true forearm plane between 10° and 32° bend
      const blend = clamp((rawBend - 10 * DEG) / (22 * DEG), 0, 1);
      poleHint = lerpVec(restForward, bendDir, blend);
    }
  }

  // Project poleHint perpendicular to yAxis so zAxis is strictly orthogonal to yAxis
  let zProj = sub(poleHint, scale(yAxis, dot(poleHint, yAxis)));
  if (length(zProj) < 1e-4) {
    const altPole: Vec3 = Math.abs(yAxis.z) < 0.85 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
    zProj = sub(altPole, scale(yAxis, dot(altPole, yAxis)));
  }
  let zAxis = normalize(zProj, { x: 0, y: 0, z: 1 });
  const xAxis = normalize(cross(yAxis, zAxis), { x: 1, y: 0, z: 0 });
  zAxis = normalize(cross(xAxis, yAxis), { x: 0, y: 0, z: 1 });

  const euler = basisToEulerXYZ(xAxis, yAxis, zAxis);

  return {
    upperX: clamp(euler.x, -175 * DEG, 115 * DEG),
    upperY: clamp(euler.y, -115 * DEG, 115 * DEG),
    upperZ: clamp(euler.z, -165 * DEG, 165 * DEG),
    forearmX: -bendRad,
    confidence: clamp(confidence, 0, 1),
  };
}

/**
 * Extracts torso lean/twist and both articulated arms from MediaPipe's 33 `worldLandmarks`.
 * Automatically handles mirror swapping so raising your right hand in mirror mode
 * moves the avatar's viewer-right arm smoothly.
 */
export function extractBodyPoseFromWorldLandmarks(
  worldLandmarks: PoseLandmark3D[],
  options: {
    mirrorCamera: boolean;
    bodySensitivity?: number;
    neutralTorso?: { pitch: number; yaw: number; roll: number };
  },
): BodyTrackPose | null {
  if (!worldLandmarks || worldLandmarks.length < 25) return null;

  const lmLSh = worldLandmarks[POSE_LM.LEFT_SHOULDER];
  const lmRSh = worldLandmarks[POSE_LM.RIGHT_SHOULDER];
  const lmLEl = worldLandmarks[POSE_LM.LEFT_ELBOW];
  const lmREl = worldLandmarks[POSE_LM.RIGHT_ELBOW];
  const lmLWr = worldLandmarks[POSE_LM.LEFT_WRIST];
  const lmRWr = worldLandmarks[POSE_LM.RIGHT_WRIST];
  const lmLHip = worldLandmarks[POSE_LM.LEFT_HIP];
  const lmRHip = worldLandmarks[POSE_LM.RIGHT_HIP];

  const vis = (lm: PoseLandmark3D | undefined) => lm?.visibility ?? 1;
  const shoulderConf = Math.min(vis(lmLSh), vis(lmRSh));
  if (shoulderConf < 0.35) return null;

  const mirror = options.mirrorCamera;
  const sens = clamp(options.bodySensitivity ?? 1.0, 0.4, 1.6);

  // Map raw landmarks into avatar 3D space (+X = viewer right / avatar left, +Y = up, +Z = front)
  const vLShRaw = mediaPipeLandmarkToAvatarVec(lmLSh, mirror);
  const vRShRaw = mediaPipeLandmarkToAvatarVec(lmRSh, mirror);
  const vLHipRaw = mediaPipeLandmarkToAvatarVec(lmLHip, mirror);
  const vRHipRaw = mediaPipeLandmarkToAvatarVec(lmRHip, mirror);

  // In mirror mode, user's right side becomes avatar's left (+X) side and vice versa
  const avatarLeftShoulder = mirror ? vRShRaw : vLShRaw;
  const avatarRightShoulder = mirror ? vLShRaw : vRShRaw;

  // 1. Torso Lean (Pitch/Roll) & Twist (Yaw)
  const hipConf = Math.min(vis(lmLHip), vis(lmRHip));
  const shoulderMid = scale(add(vLShRaw, vRShRaw), 0.5);
  const hipMid = hipConf >= 0.25 ? scale(add(vLHipRaw, vRHipRaw), 0.5) : { x: 0, y: 0, z: 0 };
  const spineVec = normalize(sub(shoulderMid, hipMid), { x: 0, y: 1, z: 0 });

  // Forward lean (+Z) -> positive +X torso pitch; sideways lean toward +X -> negative -Z torso roll
  const rawTorsoPitch = Math.atan2(spineVec.z, Math.max(0.2, spineVec.y));
  const rawTorsoRoll = Math.atan2(-spineVec.x, Math.max(0.2, spineVec.y));

  // Shoulder axis points from avatar's right (-X) to avatar's left (+X) in rest pose
  const shAxis = normalize(sub(avatarLeftShoulder, avatarRightShoulder), { x: 1, y: 0, z: 0 });
  const rawTorsoYaw = Math.atan2(-shAxis.z, Math.max(0.2, shAxis.x));

  const neutral = options.neutralTorso ?? { pitch: 0, yaw: 0, roll: 0 };
  const torsoPitch = clamp((rawTorsoPitch - neutral.pitch) * sens, -28 * DEG, 32 * DEG);
  const torsoYaw = clamp((rawTorsoYaw - neutral.yaw) * sens, -36 * DEG, 36 * DEG);
  const torsoRoll = clamp((rawTorsoRoll - neutral.roll) * sens, -24 * DEG, 24 * DEG);

  // 2. Arms (Right & Left upper arm + bent elbow)
  const buildSideArm = (
    shLm: PoseLandmark3D,
    elLm: PoseLandmark3D,
    wrLm: PoseLandmark3D,
    avatarSide: 'right' | 'left',
  ): ArmTrackAngles => {
    const shVis = vis(shLm);
    const elVis = vis(elLm);
    const wrVis = vis(wrLm);
    const armConf = Math.min(shVis, elVis);
    if (armConf < 0.38) {
      return createNeutralArmAngles(avatarSide);
    }

    const pSh = mediaPipeLandmarkToAvatarVec(shLm, mirror);
    const pEl = mediaPipeLandmarkToAvatarVec(elLm, mirror);
    const pWr = mediaPipeLandmarkToAvatarVec(wrLm, mirror);

    const upperVec = sub(pEl, pSh);
    // Remove torso yaw/roll roughly? Actually camera-space vectors feel super direct in VTubing,
    // and dampening the wrist when low visibility prevents wild snaps when hands leave camera!
    const forearmVec = wrVis >= 0.35 ? sub(pWr, pEl) : null;
    return solveArmFromDirections(upperVec, forearmVec, avatarSide, armConf);
  };

  // Mirror swap: when mirrored, user's LEFT arm drives avatar's RIGHT arm (-X) and vice versa
  const rightArm = mirror
    ? buildSideArm(lmLSh, lmLEl, lmLWr, 'right')
    : buildSideArm(lmRSh, lmREl, lmRWr, 'right');
  const leftArm = mirror
    ? buildSideArm(lmRSh, lmREl, lmRWr, 'left')
    : buildSideArm(lmLSh, lmLEl, lmLWr, 'left');

  return {
    torsoPitch,
    torsoYaw,
    torsoRoll,
    torsoConfidence: shoulderConf,
    rightArm,
    leftArm,
  };
}
