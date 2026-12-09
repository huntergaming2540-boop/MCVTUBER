/**
 * Pure shadow softness & grounded contact shadow math.
 * Decoupled from Three.js/DOM so all slider curves, preset ranges,
 * and safety clamps are unit-tested deterministically.
 */

export const DEFAULT_SHADOW_SOFTNESS = 0.48;
export const DEFAULT_CONTACT_SHADOW_INTENSITY = 0.68;

export interface ComputedShadowParams {
  /** Clamped normalized shadow softness (0 = crisp voxel edge, 1 = diffused softbox) */
  softness: number;
  /** Clamped normalized contact shadow intensity (0 = off, 1 = deep grounding AO) */
  contactIntensity: number;
  /** DirectionalLight shadow.radius in texels (PCF / Vogel disk blur radius) */
  shadowRadius: number;
  /** Slight normal bias increase with wider filter radius to prevent voxel shadow acne */
  shadowNormalBias: number;
  /** Opacity of the Three.js ShadowMaterial floor catcher plane */
  catcherOpacity: number;
  /** Opacity uniform for the procedural twin-boot + ambient contact shadow disc */
  contactOpacity: number;
  /** Uniform XZ scale multiplier for the contact shadow plane */
  contactScale: number;
  /** Shader feather hardness control (tighter core at low softness, wide falloff at high softness) */
  contactCoreTightness: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function clampShadowSoftness(candidate: unknown): number {
  if (typeof candidate !== 'number' || !Number.isFinite(candidate)) {
    return DEFAULT_SHADOW_SOFTNESS;
  }
  return clamp01(candidate);
}

export function clampContactShadowIntensity(candidate: unknown): number {
  if (typeof candidate !== 'number' || !Number.isFinite(candidate)) {
    return DEFAULT_CONTACT_SHADOW_INTENSITY;
  }
  return clamp01(candidate);
}

/**
 * Maps user-facing Shadow Softness (0..1) and Contact Shadow Intensity (0..1)
 * into physically balanced directional shadow map + grounded contact occlusion parameters.
 */
export function computeShadowParameters(
  rawSoftness: number,
  rawContactIntensity: number,
): ComputedShadowParams {
  const softness = clampShadowSoftness(rawSoftness);
  const contactIntensity = clampContactShadowIntensity(rawContactIntensity);

  // Crisp 0.5px voxel shadow edge at 0% -> velvety 8.0px studio softbox penumbra at 100%
  const shadowRadius = Number((0.5 + softness * 7.5).toFixed(3));
  const shadowNormalBias = Number((0.012 + softness * 0.014).toFixed(4));

  // Crisp shadows read slightly denser on the studio floor; diffused shadows spread lighter
  const baseCatcher = 0.42 - softness * 0.16;
  const catcherOpacity = Number(
    clamp01(baseCatcher * (0.45 + contactIntensity * 0.75)).toFixed(3),
  );

  // Grounded contact shadow disc directly beneath the boots
  const contactOpacity = Number((contactIntensity * 0.88).toFixed(3));
  const contactScale = Number((0.86 + softness * 0.44).toFixed(3));
  const contactCoreTightness = Number((1 - softness * 0.72).toFixed(3));

  return {
    softness,
    contactIntensity,
    shadowRadius,
    shadowNormalBias,
    catcherOpacity,
    contactOpacity,
    contactScale,
    contactCoreTightness,
  };
}
