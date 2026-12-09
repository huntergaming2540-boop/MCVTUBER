import {
  createNeutralBlendshapes,
  type FaceBlendshapes,
} from '../engine/faceRigMath';

/** 3-axis head rotation in radians (+pitch = look down, +yaw = turn left/+X, +roll = tilt). */
export interface HeadPose {
  pitch: number;
  yaw: number;
  roll: number;
}

export type AudioLipSyncMode = 'hybrid' | 'audio-only' | 'off';

export type TrackingMode = 'head-only' | 'full-body';

export interface TrackingSettings {
  trackingMode: TrackingMode; // 'head-only' (FaceLandmarker) vs 'full-body' (Face + PoseLandmarker arms & body)
  smoothing: number; // 0..1 One-Euro smoothing
  headSensitivity: number; // 0.4..1.8 multiplier for pitch/yaw/roll
  bodyFollowStrength: number; // 0..1 torso/shoulder follow-through multiplier (Head Only) or arm/body gain (Full Body)
  blinkSensitivity: number; // 0.6..2.0 multiplier for ARKit blink response
  mouthGain: number; // 0.5..2.0 multiplier for jawOpen & audio lip-sync
  mirrorCamera: boolean; // Mirror yaw/roll/gaze/L-R blinks & L-R arms like a studio mirror
  audioLipSyncMode: AudioLipSyncMode;
}

export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = {
  trackingMode: 'head-only',
  smoothing: 0.42,
  headSensitivity: 1.05,
  bodyFollowStrength: 0.65,
  blinkSensitivity: 1.25,
  mouthGain: 1.15,
  mirrorCamera: true,
  audioLipSyncMode: 'hybrid',
};

export interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

export function createZeroHeadPose(): HeadPose {
  return { pitch: 0, yaw: 0, roll: 0 };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Extracts Head Euler angles (pitch X, yaw Y, roll Z) in radians from MediaPipe's
 * 4x4 column-major `facialTransformationMatrixes` output.
 *
 * Column-major layout:
 *   m[0] m[4] m[8]  m[12]
 *   m[1] m[5] m[9]  m[13]
 *   m[2] m[6] m[10] m[14]
 *   m[3] m[7] m[11] m[15]
 */
export function extractHeadEulerFromMatrix4(matrixData: ArrayLike<number>): HeadPose {
  if (!matrixData || matrixData.length < 16) {
    return createZeroHeadPose();
  }

  // Extract normalized 3x3 upper-left rotation matrix columns
  const m00 = matrixData[0];
  const m10 = matrixData[1];
  const m20 = matrixData[2];
  const m01 = matrixData[4];
  const m11 = matrixData[5];
  const m21 = matrixData[6];
  const m02 = matrixData[8];
  const m12 = matrixData[9];
  const m22 = matrixData[10];

  // YXZ Euler decomposition (ideal for head yaw -> pitch -> roll without gimbal lock near front view)
  const sinPitch = clamp(-m12, -1, 1);
  const pitch = Math.asin(sinPitch);
  let yaw = 0;
  let roll = 0;

  if (Math.abs(sinPitch) < 0.9999) {
    yaw = Math.atan2(m02, m22);
    roll = Math.atan2(m10, m11);
  } else {
    yaw = Math.atan2(-m20, m00);
    roll = 0;
  }

  return { pitch, yaw, roll };
}

/**
 * Subtracts calibrated neutral head orientation, applies studio mirror flip & sensitivity,
 * and clamps to natural Minecraft avatar anatomical joint limits.
 */
export function applyCalibrationAndSensitivity(
  rawPose: HeadPose,
  neutralOffset: HeadPose,
  settings: Pick<TrackingSettings, 'headSensitivity' | 'mirrorCamera'>,
): HeadPose {
  const mirrorSign = settings.mirrorCamera ? -1 : 1;
  const sens = clamp(settings.headSensitivity, 0.3, 2.0);

  // MediaPipe extractHeadEulerFromMatrix4 already uses +pitch = look down (-m12),
  // matching Three.js +X rotation (head tilts down) and -X rotation (head tilts up).
  const deltaPitch = (rawPose.pitch - neutralOffset.pitch) * sens;
  const deltaYaw = (rawPose.yaw - neutralOffset.yaw) * sens * mirrorSign;
  const deltaRoll = (rawPose.roll - neutralOffset.roll) * sens * mirrorSign;

  return {
    pitch: clamp(deltaPitch, -0.62, 0.62), // ±35.5°
    yaw: clamp(deltaYaw, -0.82, 0.82), // ±47°
    roll: clamp(deltaRoll, -0.52, 0.52), // ±30°
  };
}

/**
 * Maps MediaPipe's 52 ARKit blendshape categories into BlockRig's normalized `FaceBlendshapes`.
 */
export function mapMediaPipeBlendshapes(
  categories: BlendshapeCategory[],
  settings: Pick<
    TrackingSettings,
    'blinkSensitivity' | 'mouthGain' | 'mirrorCamera'
  >,
): FaceBlendshapes {
  const out = createNeutralBlendshapes();
  if (!categories || categories.length === 0) return out;

  const scores = new Map<string, number>();
  for (const cat of categories) {
    scores.set(cat.categoryName, cat.score);
  }
  const get = (name: string): number => scores.get(name) ?? 0;

  // Remap blinks with a subtle low-end deadzone + sensitivity curve so gentle winks close cleanly
  const shapeBlink = (raw: number): number => {
    const adjusted = Math.max(0, raw - 0.08) * 1.15 * settings.blinkSensitivity;
    return clamp(adjusted, 0, 1);
  };

  const rawBlinkL = shapeBlink(get('eyeBlinkLeft'));
  const rawBlinkR = shapeBlink(get('eyeBlinkRight'));

  // Gaze horizontal/vertical from opposing ARKit look blendshapes
  const lookRight = (get('eyeLookOutRight') + get('eyeLookInLeft')) * 0.5;
  const lookLeft = (get('eyeLookOutLeft') + get('eyeLookInRight')) * 0.5;
  const lookUp = (get('eyeLookUpLeft') + get('eyeLookUpRight')) * 0.5;
  const lookDown = (get('eyeLookDownLeft') + get('eyeLookDownRight')) * 0.5;

  const gazeMirror = settings.mirrorCamera ? -1 : 1;
  out.eyeLookX = clamp((lookLeft - lookRight) * 1.65 * gazeMirror, -1, 1);
  out.eyeLookY = clamp((lookUp - lookDown) * 1.65, -1, 1);

  const rawBrowDownL = clamp(get('browDownLeft') * 1.25, 0, 1);
  const rawBrowDownR = clamp(get('browDownRight') * 1.25, 0, 1);
  const rawBrowOuterUpL = clamp(get('browOuterUpLeft') * 1.2, 0, 1);
  const rawBrowOuterUpR = clamp(get('browOuterUpRight') * 1.2, 0, 1);

  if (settings.mirrorCamera) {
    // Mirror user's right eye -> avatar's viewer-left (character's right) eye for natural mirror feel
    out.eyeBlinkLeft = rawBlinkR;
    out.eyeBlinkRight = rawBlinkL;
    out.browDownLeft = rawBrowDownR;
    out.browDownRight = rawBrowDownL;
    out.browOuterUpLeft = rawBrowOuterUpR;
    out.browOuterUpRight = rawBrowOuterUpL;
  } else {
    out.eyeBlinkLeft = rawBlinkL;
    out.eyeBlinkRight = rawBlinkR;
    out.browDownLeft = rawBrowDownL;
    out.browDownRight = rawBrowDownR;
    out.browOuterUpLeft = rawBrowOuterUpL;
    out.browOuterUpRight = rawBrowOuterUpR;
  }

  out.browInnerUp = clamp(get('browInnerUp') * 1.2, 0, 1);
  out.jawOpen = clamp(get('jawOpen') * 1.35 * settings.mouthGain, 0, 1);
  out.mouthSmile = clamp(
    ((get('mouthSmileLeft') + get('mouthSmileRight')) * 0.5) * 1.25,
    0,
    1,
  );

  return out;
}

/**
 * Combines visual webcam `jawOpen` with Web Audio API microphone speech energy (`audioLevel` 0..1).
 */
export function blendAudioLipSync(
  visualJawOpen: number,
  audioLevel: number,
  mouthGain: number,
  mode: AudioLipSyncMode,
): number {
  const vis = clamp(visualJawOpen, 0, 1);
  const audioOpen = clamp(audioLevel * mouthGain, 0, 1);

  if (mode === 'off') return vis;
  if (mode === 'audio-only') return audioOpen;
  // Hybrid: smoothly take the stronger cue with subtle additive lift so clear speech always registers
  return clamp(Math.max(vis, audioOpen * 0.92 + vis * 0.2), 0, 1);
}
