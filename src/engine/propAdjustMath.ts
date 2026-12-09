/**
 * Pure transform clamping & sanitization for adjustable 3D voxel accessories
 * (Head props, Glasses, Back props, Hand props).
 * Zero Three.js/DOM dependencies for deterministic unit testing.
 */

export type PropSlotKey = 'head' | 'face' | 'back' | 'hand';

export interface PropTransformAdjustment {
  /** Horizontal offset in Minecraft pixels (-4..+4) */
  x: number;
  /** Vertical offset in Minecraft pixels (-4..+4) */
  y: number;
  /** Depth offset in Minecraft pixels (-4..+4) */
  z: number;
  /** Uniform scale multiplier (0.5..1.6, default 1.0) */
  scale: number;
  /** Pitch tilt in degrees (-45..+45) */
  rotX: number;
  /** Yaw turn in degrees (-45..+45) */
  rotY: number;
  /** Roll tilt in degrees (-45..+45) */
  rotZ: number;
}

export type AvatarPropsTransforms = Record<PropSlotKey, PropTransformAdjustment>;

export const PROP_OFFSET_MIN = -4;
export const PROP_OFFSET_MAX = 4;
export const PROP_SCALE_MIN = 0.5;
export const PROP_SCALE_MAX = 1.6;
export const PROP_ROT_MIN = -45;
export const PROP_ROT_MAX = 45;

export function createDefaultPropTransform(): PropTransformAdjustment {
  return {
    x: 0,
    y: 0,
    z: 0,
    scale: 1,
    rotX: 0,
    rotY: 0,
    rotZ: 0,
  };
}

export function createDefaultPropsTransforms(): AvatarPropsTransforms {
  return {
    head: createDefaultPropTransform(),
    face: createDefaultPropTransform(),
    back: createDefaultPropTransform(),
    hand: createDefaultPropTransform(),
  };
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function sanitizePropTransform(candidate: unknown): PropTransformAdjustment {
  const raw = (candidate && typeof candidate === 'object' ? candidate : {}) as Record<
    string,
    unknown
  >;
  return {
    x: Number(clampFinite(raw.x, PROP_OFFSET_MIN, PROP_OFFSET_MAX, 0).toFixed(2)),
    y: Number(clampFinite(raw.y, PROP_OFFSET_MIN, PROP_OFFSET_MAX, 0).toFixed(2)),
    z: Number(clampFinite(raw.z, PROP_OFFSET_MIN, PROP_OFFSET_MAX, 0).toFixed(2)),
    scale: Number(clampFinite(raw.scale, PROP_SCALE_MIN, PROP_SCALE_MAX, 1).toFixed(2)),
    rotX: Math.round(clampFinite(raw.rotX, PROP_ROT_MIN, PROP_ROT_MAX, 0)),
    rotY: Math.round(clampFinite(raw.rotY, PROP_ROT_MIN, PROP_ROT_MAX, 0)),
    rotZ: Math.round(clampFinite(raw.rotZ, PROP_ROT_MIN, PROP_ROT_MAX, 0)),
  };
}

export function sanitizePropsTransforms(candidate: unknown): AvatarPropsTransforms {
  const raw = (candidate && typeof candidate === 'object' ? candidate : {}) as Record<
    string,
    unknown
  >;
  return {
    head: sanitizePropTransform(raw.head),
    face: sanitizePropTransform(raw.face),
    back: sanitizePropTransform(raw.back),
    hand: sanitizePropTransform(raw.hand),
  };
}

export function isDefaultPropTransform(t: PropTransformAdjustment): boolean {
  return (
    Math.abs(t.x) < 0.005 &&
    Math.abs(t.y) < 0.005 &&
    Math.abs(t.z) < 0.005 &&
    Math.abs(t.scale - 1) < 0.005 &&
    t.rotX === 0 &&
    t.rotY === 0 &&
    t.rotZ === 0
  );
}
