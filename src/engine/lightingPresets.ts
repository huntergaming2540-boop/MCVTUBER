import type { CameraPresetId, LightingConfig, LightingPresetId } from './types';

export interface LightingPresetMeta {
  id: LightingPresetId;
  label: string;
  description: string;
  swatch: [string, string];
  config: LightingConfig;
}

export const LIGHTING_PRESETS: LightingPresetMeta[] = [
  {
    id: 'studio-soft',
    label: 'Studio Soft',
    description: 'Trailer-style warm key, cool fill, crisp rim',
    swatch: ['#ffeedb', '#7dd3fc'],
    config: {
      presetId: 'studio-soft',
      keyColor: '#fff2e0',
      keyIntensity: 2.35,
      fillSkyColor: '#9cc8f5',
      fillGroundColor: '#252936',
      fillIntensity: 0.95,
      rimColor: '#9ad8ff',
      rimIntensity: 1.5,
      fresnelStrength: 0.42,
      fresnelPower: 3.1,
      roughness: 0.78,
      exposure: 1.08,
      bloomStrength: 0.14,
      celShading: 0,
      shadowSoftness: 0.48,
      contactShadowIntensity: 0.68,
    },
  },
  {
    id: 'cyber-neon',
    label: 'Cyber Neon Rim',
    description: 'High-contrast streaming rim with magenta & cyan edge',
    swatch: ['#38bdf8', '#f472b6'],
    config: {
      presetId: 'cyber-neon',
      keyColor: '#e2ecff',
      keyIntensity: 1.9,
      fillSkyColor: '#6366f1',
      fillGroundColor: '#1e132b',
      fillIntensity: 0.9,
      rimColor: '#22d3ee',
      rimIntensity: 2.6,
      fresnelStrength: 0.78,
      fresnelPower: 2.6,
      roughness: 0.68,
      exposure: 1.12,
      bloomStrength: 0.34,
      celShading: 0,
      shadowSoftness: 0.35,
      contactShadowIntensity: 0.78,
    },
  },
  {
    id: 'warm-cozy',
    label: 'Warm Cozy',
    description: 'Golden-hour tungsten key & ember bounce fill',
    swatch: ['#fbbf24', '#fb923c'],
    config: {
      presetId: 'warm-cozy',
      keyColor: '#ffd49b',
      keyIntensity: 2.55,
      fillSkyColor: '#f5b07e',
      fillGroundColor: '#36231a',
      fillIntensity: 0.85,
      rimColor: '#ffad5c',
      rimIntensity: 1.65,
      fresnelStrength: 0.5,
      fresnelPower: 2.9,
      roughness: 0.82,
      exposure: 1.06,
      bloomStrength: 0.22,
      celShading: 0,
      shadowSoftness: 0.68,
      contactShadowIntensity: 0.62,
    },
  },
  {
    id: 'anime-cel',
    label: 'Anime Cel',
    description: 'Stepped trailer toon ramp with sharp rim silhouette',
    swatch: ['#f8fafc', '#fbbf24'],
    config: {
      presetId: 'anime-cel',
      keyColor: '#ffffff',
      keyIntensity: 2.4,
      fillSkyColor: '#bfdbfe',
      fillGroundColor: '#334155',
      fillIntensity: 1.1,
      rimColor: '#fef08a',
      rimIntensity: 1.9,
      fresnelStrength: 0.68,
      fresnelPower: 2.3,
      roughness: 0.88,
      exposure: 1.08,
      bloomStrength: 0.16,
      celShading: 1.0,
      shadowSoftness: 0.12,
      contactShadowIntensity: 0.82,
    },
  },
];

export function getLightingPreset(id: LightingPresetId): LightingConfig {
  const found = LIGHTING_PRESETS.find((p) => p.id === id) ?? LIGHTING_PRESETS[0];
  return { ...found.config };
}

export interface CameraFramingTarget {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Character height = 32 Minecraft pixels = 2.0 world units (feet at y = 0, crown at y = 2.0).
 * Head center sits at y = 1.75, chest at y = 1.125.
 */
export const CAMERA_PRESETS: Record<CameraPresetId, CameraFramingTarget> = {
  bust: {
    id: 'bust',
    label: 'Bust / Facecam',
    position: [0.42, 1.72, 2.15],
    target: [0, 1.58, 0],
  },
  'half-body': {
    id: 'half-body',
    label: 'Half-Body',
    position: [0.78, 1.48, 3.05],
    target: [0, 1.26, 0],
  },
  'full-body': {
    id: 'full-body',
    label: 'Full-Body',
    position: [1.18, 1.38, 4.15],
    target: [0, 1.0, 0],
  },
};
