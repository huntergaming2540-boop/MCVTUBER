import * as THREE from 'three';
import type { LightingConfig } from './types';

export interface CinematicMaterialUniforms {
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uRimPower: { value: number };
  uCelBlend: { value: number };
}

export interface CinematicAvatarMaterial extends THREE.MeshStandardMaterial {
  userData: {
    cinematicUniforms?: CinematicMaterialUniforms;
  };
}

/**
 * Creates a trailer-style PBR MeshStandardMaterial enhanced via `onBeforeCompile` with:
 * - View-dependent Fresnel Rim Lighting (lifts the avatar silhouette cleanly off any OBS backdrop)
 * - Optional Trailer Cel-Shade luminance quantization (`uCelBlend` 0..1)
 * - Calibrated matte-plastic voxel roughness (~0.75-0.85) so pixel bevels and shadows read tactilely
 */
export function createCinematicVoxelMaterial(options: {
  vertexColors?: boolean;
  map?: THREE.Texture | null;
  lighting: LightingConfig;
  cacheKey: string;
}): CinematicAvatarMaterial {
  const uniforms: CinematicMaterialUniforms = {
    uRimColor: { value: new THREE.Color(options.lighting.rimColor) },
    uRimStrength: { value: options.lighting.fresnelStrength },
    uRimPower: { value: options.lighting.fresnelPower },
    uCelBlend: { value: options.lighting.celShading },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: options.map ?? null,
    vertexColors: Boolean(options.vertexColors),
    roughness: options.lighting.roughness,
    metalness: 0.04,
    envMapIntensity: 0.45,
    side: THREE.FrontSide,
  }) as CinematicAvatarMaterial;

  material.userData.cinematicUniforms = uniforms;
  material.customProgramCacheKey = () => `blockrig-cinematic-voxel-${options.cacheKey}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    shader.uniforms.uCelBlend = uniforms.uCelBlend;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uRimPower;
        uniform float uCelBlend;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // View-space Fresnel rim glow for cinematic silhouette separation
        vec3 rimViewDir = normalize(vViewPosition);
        vec3 rimNormal = normalize(normal);
        float ndv = clamp(dot(rimNormal, rimViewDir), 0.0, 1.0);
        float fresnel = pow(1.0 - ndv, max(1.0, uRimPower));
        // Subtle upward bias so top hair & shoulder edges catch studio rim softly
        float rimMask = smoothstep(0.18, 0.92, fresnel);

        // Optional Anime Cel-Shade stepped tone quantization blended smoothly
        if (uCelBlend > 0.001) {
          float lum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          float stepped = floor(lum * 3.8 + 0.35) / 3.8;
          float ratio = lum > 0.001 ? clamp(stepped / lum, 0.55, 1.35) : 1.0;
          vec3 celColor = gl_FragColor.rgb * ratio;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, celColor, uCelBlend * 0.75);
        }

        gl_FragColor.rgb += uRimColor * rimMask * uRimStrength * 0.65;
        #include <dithering_fragment>`,
      );
  };

  return material;
}

/** Synchronizes live lighting preset & slider values onto a cinematic material without recompiling shaders. */
export function updateCinematicMaterial(
  material: CinematicAvatarMaterial,
  lighting: LightingConfig,
): void {
  material.roughness = lighting.roughness;
  material.envMapIntensity = lighting.celShading > 0.5 ? 0.25 : 0.45;
  const u = material.userData.cinematicUniforms;
  if (u) {
    u.uRimColor.value.set(lighting.rimColor);
    u.uRimStrength.value = lighting.fresnelStrength;
    u.uRimPower.value = lighting.fresnelPower;
    u.uCelBlend.value = lighting.celShading;
  }
}
