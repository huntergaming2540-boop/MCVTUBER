import { sanitizePupilScale } from './faceRigMath';
import { getLightingPreset } from './lightingPresets';
import { sanitizeFpsLimit, type FpsLimit } from './performanceMath';
import { sanitizePropsTransforms } from './propAdjustMath';
import {
  clampContactShadowIntensity,
  clampShadowSoftness,
} from './shadowMath';
import type {
  AvatarPropsConfig,
  BackPropId,
  FaceFeatureMap,
  FaceFeatureRole,
  FacePropId,
  HandPropId,
  HeadPropId,
  LightingConfig,
  ModelType,
  OuterLayerVisibility,
} from './types';

const STORAGE_KEY_FACE_MAPS = 'blockrig:faceMaps:v1';
const STORAGE_KEY_WORKSPACE = 'blockrig:workspace:v1';

const VALID_HEAD_PROPS = new Set<HeadPropId>(['none', 'crown', 'halo', 'cat-ears']);
const VALID_FACE_PROPS = new Set<FacePropId>([
  'none',
  'classic-glasses',
  'round-glasses',
  'pixel-shades',
]);
const VALID_BACK_PROPS = new Set<BackPropId>(['none', 'cape', 'wings']);
const VALID_HAND_PROPS = new Set<HandPropId>(['none', 'diamond-sword', 'studio-mic']);

const VALID_ROLES = new Set<FaceFeatureRole>([
  'none',
  'leftEyeSclera',
  'rightEyeSclera',
  'leftPupil',
  'rightPupil',
  'leftBrow',
  'rightBrow',
  'mouth',
]);

export interface BlockRigProfileV1 {
  version: 1;
  exportedAt: string;
  skinName: string;
  skinPngDataUrl: string;
  modelType: ModelType;
  extrusionDepth: number;
  outerLayers: OuterLayerVisibility;
  faceMap: FaceFeatureMap;
  lighting: LightingConfig;
  props?: AvatarPropsConfig;
}

export interface SavedWorkspacePrefs {
  props: AvatarPropsConfig;
  extrusionDepth: number;
  fpsLimit?: FpsLimit;
  lowRamMode?: boolean;
  backgroundRunEnabled?: boolean;
}

export function sanitizePropsConfig(candidate: unknown): AvatarPropsConfig {
  const raw = (candidate && typeof candidate === 'object' ? candidate : {}) as Record<
    string,
    unknown
  >;
  return {
    head: VALID_HEAD_PROPS.has(raw.head as HeadPropId)
      ? (raw.head as HeadPropId)
      : 'none',
    face: VALID_FACE_PROPS.has(raw.face as FacePropId)
      ? (raw.face as FacePropId)
      : 'none',
    back: VALID_BACK_PROPS.has(raw.back as BackPropId)
      ? (raw.back as BackPropId)
      : 'none',
    hand: VALID_HAND_PROPS.has(raw.hand as HandPropId)
      ? (raw.hand as HandPropId)
      : 'none',
    transforms: sanitizePropsTransforms(raw.transforms),
  };
}

export function saveWorkspacePrefs(prefs: SavedWorkspacePrefs): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    let next = prefs;
    if (typeof prefs.backgroundRunEnabled !== 'boolean') {
      const existing = window.localStorage.getItem(STORAGE_KEY_WORKSPACE);
      if (existing) {
        const parsed = JSON.parse(existing) as Record<string, unknown>;
        if (typeof parsed.backgroundRunEnabled === 'boolean') {
          next = { ...prefs, backgroundRunEnabled: parsed.backgroundRunEnabled };
        }
      }
    }
    window.localStorage.setItem(STORAGE_KEY_WORKSPACE, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWorkspacePrefs(): SavedWorkspacePrefs | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_WORKSPACE);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const rawDepth =
      typeof obj.extrusionDepth === 'number' ? obj.extrusionDepth : 0.6;
    return {
      props: sanitizePropsConfig(obj.props),
      extrusionDepth: Math.max(0.4, Math.min(1.0, rawDepth)),
      fpsLimit: sanitizeFpsLimit(obj.fpsLimit),
      lowRamMode: Boolean(obj.lowRamMode),
      backgroundRunEnabled: obj.backgroundRunEnabled !== false,
    };
  } catch {
    return null;
  }
}

export function isValidFaceFeatureMap(candidate: unknown): candidate is FaceFeatureMap {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  if (!Array.isArray(obj.grid) || obj.grid.length !== 64) return false;
  for (const item of obj.grid) {
    if (typeof item !== 'string' || !VALID_ROLES.has(item as FaceFeatureRole)) {
      return false;
    }
  }
  if (typeof obj.eyelidColor !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(obj.eyelidColor)) {
    return false;
  }
  if (
    typeof obj.mouthInteriorColor !== 'string' ||
    !/^#[0-9a-fA-F]{6}$/.test(obj.mouthInteriorColor)
  ) {
    return false;
  }
  return true;
}

/** Saves a skin's FaceFeatureMap into localStorage keyed by skin ID. */
export function saveFaceMapToStorage(skinId: string, faceMap: FaceFeatureMap): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_FACE_MAPS);
    const map: Record<string, FaceFeatureMap> = raw ? JSON.parse(raw) : {};
    map[skinId] = {
      grid: [...faceMap.grid],
      eyelidColor: faceMap.eyelidColor,
      mouthInteriorColor: faceMap.mouthInteriorColor,
      pupilScale: sanitizePupilScale(faceMap.pupilScale),
      pupilAutoAdapt: faceMap.pupilAutoAdapt !== false,
    };
    window.localStorage.setItem(STORAGE_KEY_FACE_MAPS, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

/** Loads a previously saved FaceFeatureMap for a skin ID from localStorage, if valid. */
export function loadFaceMapFromStorage(skinId: string): FaceFeatureMap | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_FACE_MAPS);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, unknown>;
    const candidate = map?.[skinId];
    if (isValidFaceFeatureMap(candidate)) {
      return {
        grid: [...candidate.grid],
        eyelidColor: candidate.eyelidColor,
        mouthInteriorColor: candidate.mouthInteriorColor,
        pupilScale: sanitizePupilScale(candidate.pupilScale),
        pupilAutoAdapt: candidate.pupilAutoAdapt !== false,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/** Serializes the full avatar skin + facial mapping + rig lighting configuration to formatted JSON. */
export function serializeProfileToJson(profile: BlockRigProfileV1): string {
  return JSON.stringify(profile, null, 2);
}

/** Strictly validates and parses an imported BlockRig Studio `.json` profile. */
export function parseProfileJson(rawJson: string): BlockRigProfileV1 {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Could not parse profile data.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Profile JSON must be a valid object.');
  }
  const obj = parsed as Record<string, unknown>;

  if (obj.version !== 1) {
    throw new Error('Unsupported profile version. Expected BlockRig profile v1.');
  }
  if (typeof obj.skinName !== 'string' || !obj.skinName.trim()) {
    throw new Error('Profile is missing a valid skinName.');
  }
  if (
    typeof obj.skinPngDataUrl !== 'string' ||
    !obj.skinPngDataUrl.startsWith('data:image/png;base64,')
  ) {
    throw new Error('Profile is missing an embedded PNG skin image.');
  }
  if (!isValidFaceFeatureMap(obj.faceMap)) {
    throw new Error('Profile contains an invalid 8×8 facial feature map.');
  }

  const modelType: ModelType = obj.modelType === 'slim' ? 'slim' : 'classic';
  const rawDepth = typeof obj.extrusionDepth === 'number' ? obj.extrusionDepth : 0.6;
  const extrusionDepth = Math.max(0.4, Math.min(1.0, rawDepth));

  const rawLayers = (obj.outerLayers ?? {}) as Record<string, unknown>;
  const outerLayers: OuterLayerVisibility = {
    hat: rawLayers.hat !== false,
    jacket: rawLayers.jacket !== false,
    leftSleeve: rawLayers.leftSleeve !== false,
    rightSleeve: rawLayers.rightSleeve !== false,
    leftPants: rawLayers.leftPants !== false,
    rightPants: rawLayers.rightPants !== false,
  };

  const defaultLighting = getLightingPreset('studio-soft');
  const rawLighting = (obj.lighting ?? {}) as Partial<LightingConfig>;
  const lighting: LightingConfig = {
    ...defaultLighting,
    ...rawLighting,
    shadowSoftness: clampShadowSoftness(
      rawLighting.shadowSoftness ?? defaultLighting.shadowSoftness,
    ),
    contactShadowIntensity: clampContactShadowIntensity(
      rawLighting.contactShadowIntensity ?? defaultLighting.contactShadowIntensity,
    ),
  };

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    skinName: obj.skinName.trim().slice(0, 32),
    skinPngDataUrl: obj.skinPngDataUrl,
    modelType,
    extrusionDepth,
    outerLayers,
    faceMap: {
      grid: [...obj.faceMap.grid],
      eyelidColor: obj.faceMap.eyelidColor,
      mouthInteriorColor: obj.faceMap.mouthInteriorColor,
      pupilScale: sanitizePupilScale(obj.faceMap.pupilScale),
      pupilAutoAdapt: obj.faceMap.pupilAutoAdapt !== false,
    },
    lighting,
    props: sanitizePropsConfig(obj.props),
  };
}
