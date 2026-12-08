/**
 * Pure TypeScript mathematics, bone metadata, presets, mirroring, clamping,
 * continuous skinning weights, and JSON serialization for the BlockRig Studio
 * Articulated Bendable Rig & Manual Pose Studio (Milestone A).
 *
 * Zero Three.js or DOM dependencies so every formula is unit-testable via `node:test`.
 */

export type PoseBoneId =
  | 'pelvis'
  | 'lowerTorso'
  | 'upperTorso'
  | 'head'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightThigh'
  | 'rightShin'
  | 'leftThigh'
  | 'leftShin';

export interface BoneEulerDeg {
  x: number;
  y: number;
  z: number;
}

export type PosePresetId =
  | 'idle-standing'
  | 'sitting-block'
  | 'hero-weapon'
  | 'arms-crossed'
  | 'waving';

export interface AvatarPoseData {
  version: 1;
  name: string;
  /** Vertical offset of the pelvis root in Minecraft pixels (e.g. -5.5 when seated). */
  pelvisOffsetY: number;
  bones: Record<PoseBoneId, BoneEulerDeg>;
}

export interface PoseBoneMeta {
  id: PoseBoneId;
  label: string;
  shortLabel: string;
  group: 'core' | 'arms' | 'legs';
  /** Anatomical Euler rotation limits in degrees */
  limits: {
    x: [number, number];
    y: [number, number];
    z: [number, number];
  };
  /** Optional primary bend joint specification (0..135° intuitive slider) */
  bend?: {
    axis: 'x';
    /** -1 for elbows (negative X bends forward/up), +1 for knees (positive X bends backward) */
    sign: -1 | 1;
    maxDeg: number;
  };
}

export const POSE_BONE_ORDER: PoseBoneId[] = [
  'pelvis',
  'lowerTorso',
  'upperTorso',
  'head',
  'rightUpperArm',
  'rightForearm',
  'leftUpperArm',
  'leftForearm',
  'rightThigh',
  'rightShin',
  'leftThigh',
  'leftShin',
];

export const POSE_BONE_META: Record<PoseBoneId, PoseBoneMeta> = {
  pelvis: {
    id: 'pelvis',
    label: 'Pelvis / Root',
    shortLabel: 'Pelvis',
    group: 'core',
    limits: { x: [-45, 45], y: [-180, 180], z: [-45, 45] },
  },
  lowerTorso: {
    id: 'lowerTorso',
    label: 'Lower Torso',
    shortLabel: 'L. Torso',
    group: 'core',
    limits: { x: [-45, 45], y: [-55, 55], z: [-35, 35] },
  },
  upperTorso: {
    id: 'upperTorso',
    label: 'Upper Torso (Waist)',
    shortLabel: 'Waist',
    group: 'core',
    limits: { x: [-45, 55], y: [-60, 60], z: [-40, 40] },
  },
  head: {
    id: 'head',
    label: 'Head / Neck',
    shortLabel: 'Head',
    group: 'core',
    limits: { x: [-65, 65], y: [-85, 85], z: [-45, 45] },
  },
  rightUpperArm: {
    id: 'rightUpperArm',
    label: 'Right Upper Arm',
    shortLabel: 'R. Shoulder',
    group: 'arms',
    limits: { x: [-175, 110], y: [-110, 110], z: [-30, 160] },
  },
  rightForearm: {
    id: 'rightForearm',
    label: 'Right Forearm (Elbow)',
    shortLabel: 'R. Elbow',
    group: 'arms',
    limits: { x: [-135, 10], y: [-55, 55], z: [-25, 25] },
    bend: { axis: 'x', sign: -1, maxDeg: 135 },
  },
  leftUpperArm: {
    id: 'leftUpperArm',
    label: 'Left Upper Arm',
    shortLabel: 'L. Shoulder',
    group: 'arms',
    limits: { x: [-175, 110], y: [-110, 110], z: [-160, 30] },
  },
  leftForearm: {
    id: 'leftForearm',
    label: 'Left Forearm (Elbow)',
    shortLabel: 'L. Elbow',
    group: 'arms',
    limits: { x: [-135, 10], y: [-55, 55], z: [-25, 25] },
    bend: { axis: 'x', sign: -1, maxDeg: 135 },
  },
  rightThigh: {
    id: 'rightThigh',
    label: 'Right Thigh (Hip)',
    shortLabel: 'R. Hip',
    group: 'legs',
    limits: { x: [-125, 85], y: [-65, 65], z: [-20, 75] },
  },
  rightShin: {
    id: 'rightShin',
    label: 'Right Shin (Knee)',
    shortLabel: 'R. Knee',
    group: 'legs',
    limits: { x: [-10, 135], y: [-30, 30], z: [-20, 20] },
    bend: { axis: 'x', sign: 1, maxDeg: 135 },
  },
  leftThigh: {
    id: 'leftThigh',
    label: 'Left Thigh (Hip)',
    shortLabel: 'L. Hip',
    group: 'legs',
    limits: { x: [-125, 85], y: [-65, 65], z: [-75, 20] },
  },
  leftShin: {
    id: 'leftShin',
    label: 'Left Shin (Knee)',
    shortLabel: 'L. Knee',
    group: 'legs',
    limits: { x: [-10, 135], y: [-30, 30], z: [-20, 20] },
    bend: { axis: 'x', sign: 1, maxDeg: 135 },
  },
};

export const PELVIS_OFFSET_MIN_PX = -9;
export const PELVIS_OFFSET_MAX_PX = 6;

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Unified analytical 2-bone skinning weight function shared identically by:
 *  - Subdivided inner limb/torso meshes
 *  - Greedy-meshed 3D voxel-extruded outer layers (sleeves, pants, jacket)
 *  - Future skinned armor layers
 *
 * Uses a C1-continuous Hermite smoothstep ramp across `[jointY - blendHalfWidth, jointY + blendHalfWidth]`:
 *  - `localY >= jointY + blendHalfWidth` -> `{ upperWeight: 1, lowerWeight: 0 }`
 *  - `localY <= jointY - blendHalfWidth` -> `{ upperWeight: 0, lowerWeight: 1 }`
 *  - `localY === jointY`                 -> `{ upperWeight: 0.5, lowerWeight: 0.5 }`
 *  - Guarantees `upperWeight + lowerWeight === 1.0` everywhere.
 */
export function computeLimbSkinWeights(
  localY: number,
  jointY = 0,
  blendHalfWidth = 1.65 / 16,
): { upperWeight: number; lowerWeight: number } {
  const hw = Math.max(1e-5, blendHalfWidth);
  const t = clamp((localY - (jointY - hw)) / (2 * hw), 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return {
    upperWeight: smooth,
    lowerWeight: 1 - smooth,
  };
}

/** Clamps a bone's Euler rotation in degrees to its anatomical limits. */
export function clampBoneRotation(
  boneId: PoseBoneId,
  euler: BoneEulerDeg,
): BoneEulerDeg {
  const { limits } = POSE_BONE_META[boneId];
  return {
    x: round1(clamp(Number.isFinite(euler.x) ? euler.x : 0, limits.x[0], limits.x[1])),
    y: round1(clamp(Number.isFinite(euler.y) ? euler.y : 0, limits.y[0], limits.y[1])),
    z: round1(clamp(Number.isFinite(euler.z) ? euler.z : 0, limits.z[0], limits.z[1])),
  };
}

/** Reads the intuitive 0..135° positive bend angle for an elbow or knee bone. */
export function getBoneBendAngleDeg(
  boneId: PoseBoneId,
  euler: BoneEulerDeg,
): number {
  const bend = POSE_BONE_META[boneId].bend;
  if (!bend) return 0;
  return round1(clamp(euler[bend.axis] * bend.sign, 0, bend.maxDeg));
}

/** Applies an intuitive 0..135° bend angle onto an elbow or knee bone, preserving Y/Z twist. */
export function applyBoneBendAngleDeg(
  boneId: PoseBoneId,
  current: BoneEulerDeg,
  bendDeg: number,
): BoneEulerDeg {
  const bend = POSE_BONE_META[boneId].bend;
  if (!bend) return clampBoneRotation(boneId, current);
  const clampedBend = clamp(bendDeg, 0, bend.maxDeg);
  return clampBoneRotation(boneId, {
    ...current,
    [bend.axis]: clampedBend * bend.sign,
  });
}

export function createZeroBones(): Record<PoseBoneId, BoneEulerDeg> {
  return {
    pelvis: { x: 0, y: 0, z: 0 },
    lowerTorso: { x: 0, y: 0, z: 0 },
    upperTorso: { x: 0, y: 0, z: 0 },
    head: { x: 0, y: 0, z: 0 },
    rightUpperArm: { x: 0, y: 0, z: 0 },
    rightForearm: { x: 0, y: 0, z: 0 },
    leftUpperArm: { x: 0, y: 0, z: 0 },
    leftForearm: { x: 0, y: 0, z: 0 },
    rightThigh: { x: 0, y: 0, z: 0 },
    rightShin: { x: 0, y: 0, z: 0 },
    leftThigh: { x: 0, y: 0, z: 0 },
    leftShin: { x: 0, y: 0, z: 0 },
  };
}

export function createNeutralPose(): AvatarPoseData {
  return {
    version: 1,
    name: 'Idle Standing',
    pelvisOffsetY: 0,
    bones: createZeroBones(),
  };
}

export function clonePoseData(pose: AvatarPoseData): AvatarPoseData {
  const bones = createZeroBones();
  for (const id of POSE_BONE_ORDER) {
    const src = pose.bones[id];
    bones[id] = { x: src.x, y: src.y, z: src.z };
  }
  return {
    version: 1,
    name: pose.name,
    pelvisOffsetY: pose.pelvisOffsetY,
    bones,
  };
}

function makePreset(
  name: string,
  pelvisOffsetY: number,
  overrides: Partial<Record<PoseBoneId, Partial<BoneEulerDeg>>>,
): AvatarPoseData {
  const bones = createZeroBones();
  for (const id of POSE_BONE_ORDER) {
    const o = overrides[id];
    if (o) {
      bones[id] = clampBoneRotation(id, {
        x: o.x ?? 0,
        y: o.y ?? 0,
        z: o.z ?? 0,
      });
    }
  }
  return {
    version: 1,
    name,
    pelvisOffsetY: clamp(pelvisOffsetY, PELVIS_OFFSET_MIN_PX, PELVIS_OFFSET_MAX_PX),
    bones,
  };
}

/**
 * Five starter Mine-imator / cinematic trailer pose presets showcasing smooth
 * elbow, knee, and waist bending.
 */
export const POSE_PRESETS: Record<PosePresetId, AvatarPoseData> = {
  'idle-standing': makePreset('Idle Standing', 0, {
    upperTorso: { x: 1, y: 0, z: 0 },
    rightUpperArm: { x: 2, y: 0, z: 4 },
    rightForearm: { x: -8, y: 0, z: 0 },
    leftUpperArm: { x: 2, y: 0, z: -4 },
    leftForearm: { x: -8, y: 0, z: 0 },
    rightThigh: { x: -2, y: 3, z: 1 },
    rightShin: { x: 4, y: 0, z: 0 },
    leftThigh: { x: 2, y: -3, z: -1 },
    leftShin: { x: 4, y: 0, z: 0 },
  }),

  'sitting-block': makePreset('Sitting on Block', -0.5, {
    lowerTorso: { x: -4, y: 0, z: 0 },
    upperTorso: { x: 8, y: 0, z: 0 },
    head: { x: -3, y: 4, z: 0 },
    rightUpperArm: { x: -24, y: 4, z: 20 },
    rightForearm: { x: -46, y: -4, z: 0 },
    leftUpperArm: { x: -24, y: -4, z: -20 },
    leftForearm: { x: -46, y: 4, z: 0 },
    rightThigh: { x: -88, y: 6, z: 6 },
    rightShin: { x: 88, y: 0, z: 0 },
    leftThigh: { x: -88, y: -6, z: -6 },
    leftShin: { x: 88, y: 0, z: 0 },
  }),

  'hero-weapon': makePreset('Hero Weapon Stance', -1.0, {
    pelvis: { x: 0, y: -18, z: 0 },
    lowerTorso: { x: 4, y: 4, z: -2 },
    upperTorso: { x: 6, y: 14, z: 3 },
    head: { x: -5, y: 4, z: -2 },
    rightUpperArm: { x: -32, y: -16, z: 34 },
    rightForearm: { x: -44, y: 10, z: -6 },
    leftUpperArm: { x: 18, y: 10, z: -26 },
    leftForearm: { x: -42, y: 12, z: -4 },
    rightThigh: { x: -26, y: 10, z: 10 },
    rightShin: { x: 34, y: 0, z: 0 },
    leftThigh: { x: 24, y: -12, z: -12 },
    leftShin: { x: 22, y: 0, z: 0 },
  }),

  'arms-crossed': makePreset('Arms Crossed', 0, {
    pelvis: { x: 0, y: 8, z: 0 },
    lowerTorso: { x: -2, y: -2, z: 0 },
    upperTorso: { x: -4, y: -6, z: 2 },
    head: { x: 3, y: 4, z: -4 },
    rightUpperArm: { x: -42, y: -38, z: 26 },
    rightForearm: { x: -96, y: -24, z: 12 },
    leftUpperArm: { x: -34, y: 38, z: -24 },
    leftForearm: { x: -92, y: 24, z: -12 },
    rightThigh: { x: -4, y: 6, z: 5 },
    rightShin: { x: 6, y: 0, z: 0 },
    leftThigh: { x: 4, y: -6, z: -5 },
    leftShin: { x: 8, y: 0, z: 0 },
  }),

  waving: makePreset('Waving', 0, {
    lowerTorso: { x: 0, y: -4, z: -3 },
    upperTorso: { x: -2, y: -8, z: -5 },
    head: { x: -4, y: 8, z: 8 },
    rightUpperArm: { x: -138, y: -12, z: 32 },
    rightForearm: { x: -54, y: 16, z: -10 },
    leftUpperArm: { x: 8, y: 8, z: -14 },
    leftForearm: { x: -26, y: 0, z: 0 },
    rightThigh: { x: -6, y: 4, z: 4 },
    rightShin: { x: 10, y: 0, z: 0 },
    leftThigh: { x: 6, y: -4, z: -4 },
    leftShin: { x: 6, y: 0, z: 0 },
  }),
};

export const POSE_PRESET_LIST: { id: PosePresetId; label: string }[] = [
  { id: 'idle-standing', label: 'Idle Standing' },
  { id: 'sitting-block', label: 'Sitting on Block' },
  { id: 'hero-weapon', label: 'Hero Weapon' },
  { id: 'arms-crossed', label: 'Arms Crossed' },
  { id: 'waving', label: 'Waving' },
];

function negateYZ(euler: BoneEulerDeg): BoneEulerDeg {
  return {
    x: round1(euler.x),
    y: round1(euler.y === 0 ? 0 : -euler.y),
    z: round1(euler.z === 0 ? 0 : -euler.z),
  };
}

/**
 * Mirrors an avatar pose left-to-right across the YZ sagittal plane:
 * - Swaps Left <-> Right arm and leg pairs while negating Y and Z rotations
 * - Negates Y and Z rotations on centerline bones (pelvis, lowerTorso, upperTorso, head)
 */
export function mirrorPoseLR(pose: AvatarPoseData): AvatarPoseData {
  const b = pose.bones;
  return {
    version: 1,
    name: pose.name,
    pelvisOffsetY: pose.pelvisOffsetY,
    bones: {
      pelvis: clampBoneRotation('pelvis', negateYZ(b.pelvis)),
      lowerTorso: clampBoneRotation('lowerTorso', negateYZ(b.lowerTorso)),
      upperTorso: clampBoneRotation('upperTorso', negateYZ(b.upperTorso)),
      head: clampBoneRotation('head', negateYZ(b.head)),
      rightUpperArm: clampBoneRotation('rightUpperArm', negateYZ(b.leftUpperArm)),
      rightForearm: clampBoneRotation('rightForearm', negateYZ(b.leftForearm)),
      leftUpperArm: clampBoneRotation('leftUpperArm', negateYZ(b.rightUpperArm)),
      leftForearm: clampBoneRotation('leftForearm', negateYZ(b.rightForearm)),
      rightThigh: clampBoneRotation('rightThigh', negateYZ(b.leftThigh)),
      rightShin: clampBoneRotation('rightShin', negateYZ(b.leftShin)),
      leftThigh: clampBoneRotation('leftThigh', negateYZ(b.rightThigh)),
      leftShin: clampBoneRotation('leftShin', negateYZ(b.rightShin)),
    },
  };
}

/** Serializes an AvatarPoseData object to formatted JSON for export. */
export function serializePoseToJson(pose: AvatarPoseData): string {
  return JSON.stringify(
    {
      version: 1,
      name: pose.name || 'Custom Pose',
      pelvisOffsetY: round1(
        clamp(pose.pelvisOffsetY, PELVIS_OFFSET_MIN_PX, PELVIS_OFFSET_MAX_PX),
      ),
      bones: pose.bones,
    },
    null,
    2,
  );
}

/** Parses and validates a Custom Pose `.json` file with strict schema checks. */
export function parsePoseJson(jsonText: string): AvatarPoseData {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Pose file is not valid JSON.');
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid pose file format.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error('Unsupported pose version (expected version 1).');
  }
  if (!obj.bones || typeof obj.bones !== 'object') {
    throw new Error('Pose JSON is missing bone rotation data.');
  }

  const rawBones = obj.bones as Record<string, unknown>;
  const bones = createZeroBones();
  for (const id of POSE_BONE_ORDER) {
    const entry = rawBones[id];
    if (entry && typeof entry === 'object') {
      const e = entry as Record<string, unknown>;
      bones[id] = clampBoneRotation(id, {
        x: typeof e.x === 'number' ? e.x : 0,
        y: typeof e.y === 'number' ? e.y : 0,
        z: typeof e.z === 'number' ? e.z : 0,
      });
    }
  }

  const pelvisOffsetY =
    typeof obj.pelvisOffsetY === 'number' && Number.isFinite(obj.pelvisOffsetY)
      ? round1(clamp(obj.pelvisOffsetY, PELVIS_OFFSET_MIN_PX, PELVIS_OFFSET_MAX_PX))
      : 0;

  return {
    version: 1,
    name:
      typeof obj.name === 'string' && obj.name.trim().length > 0
        ? obj.name.trim().slice(0, 48)
        : 'Imported Pose',
    pelvisOffsetY,
    bones,
  };
}

const POSE_STORAGE_KEY = 'blockrig:pose:v1';

export function savePoseToStorage(pose: AvatarPoseData): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(POSE_STORAGE_KEY, serializePoseToJson(pose));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadPoseFromStorage(): AvatarPoseData | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(POSE_STORAGE_KEY);
    if (!raw) return null;
    return parsePoseJson(raw);
  } catch {
    return null;
  }
}
