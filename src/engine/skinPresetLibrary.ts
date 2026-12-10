/**
 * Pure In-App User Skin Preset Library & Persistence Engine.
 *
 * Saves complete user Minecraft skins together with their custom 8x8 Face Feature Map,
 * Pupil Size & Auto-Adapt settings, Arm Model, 3D Voxel Depth, Outer Layer toggles,
 * and 3D Accessories (including Glasses & Adjust Fit transforms) directly inside the app
 * so users never have to re-upload or re-map their avatar again.
 */

import { sanitizePupilScale } from './faceRigMath';
import { isValidFaceFeatureMap, sanitizePropsConfig } from './profileSerializer';
import type {
  AvatarPropsConfig,
  FaceFeatureMap,
  ModelType,
  OuterLayerVisibility,
} from './types';

export const STORAGE_KEY_USER_SKIN_PRESETS = 'blockrig:userSkinPresets:v1';
export const STORAGE_KEY_LAST_ACTIVE_PRESET = 'blockrig:lastActivePreset:v1';
export const MAX_SAVED_SKIN_PRESETS = 24;

export type SkinGalleryFilter = 'all' | 'saved' | 'curated' | 'slim' | 'classic';

export interface SavedSkinPreset {
  id: string;
  name: string;
  savedAt: number;
  skinPngDataUrl: string;
  facePreviewDataUrl: string;
  modelType: ModelType;
  extrusionDepth: number;
  outerLayers: OuterLayerVisibility;
  faceMap: FaceFeatureMap;
  props: AvatarPropsConfig;
  outerLayerPixelCount: number;
}

export interface LastActiveAvatarRef {
  kind: 'curated' | 'saved';
  id: string;
}

export function sanitizePresetName(raw: unknown, fallback = 'My Skin Preset'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\s+/g, ' ').slice(0, 32);
  return trimmed.length > 0 ? trimmed : fallback;
}

export function sanitizeSavedSkinPreset(candidate: unknown): SavedSkinPreset | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const obj = candidate as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  if (
    typeof obj.skinPngDataUrl !== 'string' ||
    !obj.skinPngDataUrl.startsWith('data:image/png;base64,')
  ) {
    return null;
  }
  if (!isValidFaceFeatureMap(obj.faceMap)) return null;

  const modelType: ModelType = obj.modelType === 'slim' ? 'slim' : 'classic';
  const rawDepth = typeof obj.extrusionDepth === 'number' ? obj.extrusionDepth : 0.6;
  const extrusionDepth = Math.max(0.4, Math.min(1.0, Number.isFinite(rawDepth) ? rawDepth : 0.6));

  const rawLayers = (obj.outerLayers ?? {}) as Record<string, unknown>;
  const outerLayers: OuterLayerVisibility = {
    hat: rawLayers.hat !== false,
    jacket: rawLayers.jacket !== false,
    leftSleeve: rawLayers.leftSleeve !== false,
    rightSleeve: rawLayers.rightSleeve !== false,
    leftPants: rawLayers.leftPants !== false,
    rightPants: rawLayers.rightPants !== false,
  };

  const facePreviewDataUrl =
    typeof obj.facePreviewDataUrl === 'string' &&
    obj.facePreviewDataUrl.startsWith('data:image/png;base64,')
      ? obj.facePreviewDataUrl
      : obj.skinPngDataUrl;

  const savedAt =
    typeof obj.savedAt === 'number' && Number.isFinite(obj.savedAt)
      ? obj.savedAt
      : Date.now();

  const outerLayerPixelCount =
    typeof obj.outerLayerPixelCount === 'number' &&
    Number.isFinite(obj.outerLayerPixelCount) &&
    obj.outerLayerPixelCount >= 0
      ? Math.round(obj.outerLayerPixelCount)
      : 0;

  return {
    id: obj.id.trim().slice(0, 64),
    name: sanitizePresetName(obj.name),
    savedAt,
    skinPngDataUrl: obj.skinPngDataUrl,
    facePreviewDataUrl,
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
    props: sanitizePropsConfig(obj.props),
    outerLayerPixelCount,
  };
}

/** Inserts or updates a preset in the saved list (most recently saved first, bounded cleanly). */
export function upsertSavedSkinPreset(
  existing: SavedSkinPreset[],
  preset: SavedSkinPreset,
  maxPresets = MAX_SAVED_SKIN_PRESETS,
): SavedSkinPreset[] {
  const sanitized = sanitizeSavedSkinPreset(preset);
  if (!sanitized) return existing;
  const filtered = existing.filter((item) => item.id !== sanitized.id);
  return [sanitized, ...filtered].slice(0, Math.max(1, maxPresets));
}

export function renameSavedSkinPreset(
  existing: SavedSkinPreset[],
  id: string,
  nextName: string,
): SavedSkinPreset[] {
  const cleanName = sanitizePresetName(nextName, '');
  if (!cleanName) return existing;
  return existing.map((item) =>
    item.id === id ? { ...item, name: cleanName } : item,
  );
}

export function deleteSavedSkinPreset(
  existing: SavedSkinPreset[],
  id: string,
): SavedSkinPreset[] {
  return existing.filter((item) => item.id !== id);
}

export interface GalleryCardFilterItem {
  source: 'saved' | 'curated';
  modelType: ModelType;
  name: string;
}

export function matchesGalleryFilter(
  item: GalleryCardFilterItem,
  filter: SkinGalleryFilter,
  query = '',
): boolean {
  if (filter === 'saved' && item.source !== 'saved') return false;
  if (filter === 'curated' && item.source !== 'curated') return false;
  if (filter === 'slim' && item.modelType !== 'slim') return false;
  if (filter === 'classic' && item.modelType !== 'classic') return false;

  const q = query.trim().toLowerCase();
  if (q && !item.name.toLowerCase().includes(q)) return false;
  return true;
}

/** Counts how many 3D accessories are actively equipped on a preset for quick summary chips. */
export function countPresetAccessories(props: AvatarPropsConfig): number {
  let count = 0;
  if (props.head && props.head !== 'none') count++;
  if (props.face && props.face !== 'none') count++;
  if (props.back && props.back !== 'none') count++;
  if (props.hand && props.hand !== 'none') count++;
  return count;
}

export function loadSavedSkinPresetsFromStorage(): SavedSkinPreset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_USER_SKIN_PRESETS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedSkinPreset[] = [];
    for (const item of parsed) {
      const clean = sanitizeSavedSkinPreset(item);
      if (clean) valid.push(clean);
    }
    return valid.slice(0, MAX_SAVED_SKIN_PRESETS);
  } catch {
    return [];
  }
}

export function saveSkinPresetsToStorage(presets: SavedSkinPreset[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(
      STORAGE_KEY_USER_SKIN_PRESETS,
      JSON.stringify(presets.slice(0, MAX_SAVED_SKIN_PRESETS)),
    );
    return true;
  } catch {
    return false;
  }
}

export function saveLastActiveAvatarRef(ref: LastActiveAvatarRef): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY_LAST_ACTIVE_PRESET, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLastActiveAvatarRef(): LastActiveAvatarRef | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_LAST_ACTIVE_PRESET);
    if (!raw) return null;
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if ((obj.kind === 'curated' || obj.kind === 'saved') && typeof obj.id === 'string' && obj.id) {
      return { kind: obj.kind, id: obj.id };
    }
    return null;
  } catch {
    return null;
  }
}
