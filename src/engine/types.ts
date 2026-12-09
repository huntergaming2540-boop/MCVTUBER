import type { AvatarPropsTransforms } from './propAdjustMath';

export type ModelType = 'classic' | 'slim';

export type SkinFormat = '64x64' | '64x32-legacy';

export type OuterLayerPartKey =
  | 'hat'
  | 'jacket'
  | 'leftSleeve'
  | 'rightSleeve'
  | 'leftPants'
  | 'rightPants';

export interface OuterLayerVisibility {
  hat: boolean;
  jacket: boolean;
  leftSleeve: boolean;
  rightSleeve: boolean;
  leftPants: boolean;
  rightPants: boolean;
}

export interface UVRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoxUVLayout {
  w: number;
  h: number;
  d: number;
  top: UVRect;
  bottom: UVRect;
  right: UVRect;
  front: UVRect;
  left: UVRect;
  back: UVRect;
}

export type FaceFeatureRole =
  | 'none'
  | 'leftEyeSclera'
  | 'rightEyeSclera'
  | 'leftPupil'
  | 'rightPupil'
  | 'leftBrow'
  | 'rightBrow'
  | 'mouth';

export interface PixelCoord {
  x: number; // 0..7 on 8x8 head front
  y: number; // 0..7 on 8x8 head front
}

/**
 * Semantic facial feature mapping bound to the 8x8 head front UV region (8..15, 8..15).
 * Populated by Smart Auto-Detect in Phase 1 and interactively editable in Phase 2.
 */
export interface FaceFeatureMap {
  grid: FaceFeatureRole[]; // length 64 (row-major y * 8 + x)
  eyelidColor: string; // sampled hex from face skin tone
  mouthInteriorColor: string;
  /** Custom pupil size multiplier (0.5..1.5, default 1.0) */
  pupilScale?: number;
  /** When true, subtly dilates/contracts pupils with live expressions & gaze bounds */
  pupilAutoAdapt?: boolean;
}

export interface ParsedSkin {
  id: string;
  name: string;
  source: 'preset' | 'upload';
  format: SkinFormat;
  detectedModelType: ModelType;
  /** Always normalized to 64x64 RGBA (length = 64 * 64 * 4 = 16384) */
  rgba: Uint8ClampedArray;
  /** Data URL of the normalized 64x64 skin for crisp 2D previews */
  previewDataUrl: string;
  /** Crisp 32x32 composite portrait of 8x8 head front + 8x8 hat front */
  facePreviewDataUrl: string;
  /** Non-transparent voxel count across all 6 outer layers */
  outerLayerPixelCount: number;
  /** Initial auto-detected facial mapping coordinates */
  autoFaceMap: FaceFeatureMap;
}

export type LightingPresetId =
  | 'studio-soft'
  | 'cyber-neon'
  | 'warm-cozy'
  | 'anime-cel';

export interface LightingConfig {
  presetId: LightingPresetId;
  keyColor: string;
  keyIntensity: number;
  fillSkyColor: string;
  fillGroundColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  fresnelStrength: number;
  fresnelPower: number;
  roughness: number;
  exposure: number;
  bloomStrength: number;
  celShading: number; // 0 = cinematic PBR, 1 = stylized trailer cel-shade
  shadowSoftness: number; // 0 = crisp voxel shadow, 1 = diffused softbox penumbra
  contactShadowIntensity: number; // 0 = off, 1 = deep grounded contact occlusion
}

export type BackgroundMode =
  | 'studio'
  | 'transparent'
  | 'chroma-green'
  | 'chroma-blue'
  | 'custom';

export type ParticleEffectMode = 'off' | 'sparks' | 'confetti';

export type CameraPresetId = 'bust' | 'half-body' | 'full-body';

export type EmoteId = 'none' | 'wave' | 'jump' | 'nod' | 'cheer';

export type HeadPropId = 'none' | 'crown' | 'halo' | 'cat-ears';
export type FacePropId = 'none' | 'classic-glasses' | 'round-glasses' | 'pixel-shades';
export type BackPropId = 'none' | 'cape' | 'wings';
export type HandPropId = 'none' | 'diamond-sword' | 'studio-mic';

export interface AvatarPropsConfig {
  head: HeadPropId;
  face?: FacePropId;
  back: BackPropId;
  hand: HandPropId;
  transforms?: AvatarPropsTransforms;
}

export interface VoxelMeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
  voxelCount: number;
  quadCount: number;
}

export interface RigMetrics {
  outerVoxelCount: number;
  outerQuadCount: number;
  outerTriangleCount: number;
}
