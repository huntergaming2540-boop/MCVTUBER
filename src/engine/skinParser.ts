import * as THREE from 'three';
import { getDemoSkinBlueprints } from './demoSkins';
import { smartAutoDetectFaceMap } from './faceAutoDetect';
import {
  SKIN_SIZE,
  countOuterLayerPixels,
  detectSkinModelType,
  upgradeLegacySkin64x32,
} from './minecraftUVs';
import type { ParsedSkin, SkinFormat } from './types';

/** Renders a normalized 64x64 RGBA buffer onto an offscreen canvas and returns a PNG data URL. */
export function rgbaToDataUrl(rgba: Uint8ClampedArray): string {
  const canvas = document.createElement('canvas');
  canvas.width = SKIN_SIZE;
  canvas.height = SKIN_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), SKIN_SIZE, SKIN_SIZE);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/** Renders a crisp 32x32 avatar head portrait (8x8 face front + 8x8 hat overlay). */
export function rgbaToFacePreviewDataUrl(rgba: Uint8ClampedArray): string {
  const out = document.createElement('canvas');
  out.width = 32;
  out.height = 32;
  const ctx = out.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;

  const src = document.createElement('canvas');
  src.width = SKIN_SIZE;
  src.height = SKIN_SIZE;
  const sctx = src.getContext('2d');
  if (!sctx) return '';
  sctx.imageSmoothingEnabled = false;
  sctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), SKIN_SIZE, SKIN_SIZE), 0, 0);

  // Draw base 8x8 head front (8, 8, 8x8) scaled to 32x32
  ctx.drawImage(src, 8, 8, 8, 8, 0, 0, 32, 32);
  // Composite 8x8 hat front (40, 8, 8x8) on top
  ctx.drawImage(src, 40, 8, 8, 8, 0, 0, 32, 32);
  return out.toDataURL('image/png');
}

/**
 * Creates a crisp, nearest-neighbor Three.js CanvasTexture from a 64x64 RGBA buffer.
 * Enforces NearestFilter, generateMipmaps = false, and SRGBColorSpace for razor-sharp pixels.
 */
export function createCrispSkinTexture(rgba: Uint8ClampedArray): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SKIN_SIZE;
  canvas.height = SKIN_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), SKIN_SIZE, SKIN_SIZE);
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/** Builds all built-in showcase skins as ready-to-render ParsedSkin objects. */
export function loadDemoSkins(): ParsedSkin[] {
  return getDemoSkinBlueprints().map((bp) => {
    const detectedModelType = detectSkinModelType(bp.rgba);
    return {
      id: bp.id,
      name: bp.name,
      source: 'preset',
      format: '64x64',
      detectedModelType,
      rgba: bp.rgba,
      previewDataUrl: rgbaToDataUrl(bp.rgba),
      facePreviewDataUrl: rgbaToFacePreviewDataUrl(bp.rgba),
      outerLayerPixelCount: countOuterLayerPixels(bp.rgba, detectedModelType),
      autoFaceMap: smartAutoDetectFaceMap(bp.rgba),
    };
  });
}

/**
 * Parses an uploaded Minecraft skin PNG file using an offscreen canvas (`imageSmoothingEnabled = false`).
 * Supports standard 64x64 skins, legacy 64x32 skins (auto-upgraded to 64x64), and HD multiples
 * (e.g. 128x128 downsampled cleanly via nearest-neighbor to 64x64).
 */
export async function parseSkinFile(file: File): Promise<ParsedSkin> {
  if (!file.type.includes('png') && !file.name.toLowerCase().endsWith('.png')) {
    throw new Error('Please upload a standard Minecraft PNG skin file (.png).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode PNG image.'));
      el.src = bitmapUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    const isSquare = w === h && w >= 64 && w % 64 === 0;
    const isLegacy = w === h * 2 && w >= 64 && w % 64 === 0;

    if (!isSquare && !isLegacy) {
      throw new Error(
        `Unsupported skin dimensions (${w}×${h}). Minecraft skins must be 64×64 or legacy 64×32.`,
      );
    }

    const canvas = document.createElement('canvas');
    canvas.width = SKIN_SIZE;
    canvas.height = isLegacy ? 32 : SKIN_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const rawPixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const format: SkinFormat = isLegacy ? '64x32-legacy' : '64x64';
    const rgba = isLegacy
      ? upgradeLegacySkin64x32(rawPixels)
      : new Uint8ClampedArray(rawPixels);

    const detectedModelType = isLegacy ? 'classic' : detectSkinModelType(rgba);
    const cleanName = file.name.replace(/\.png$/i, '').slice(0, 32) || 'Custom Skin';

    return {
      id: `upload-${Date.now()}`,
      name: cleanName,
      source: 'upload',
      format,
      detectedModelType,
      rgba,
      previewDataUrl: rgbaToDataUrl(rgba),
      facePreviewDataUrl: rgbaToFacePreviewDataUrl(rgba),
      outerLayerPixelCount: countOuterLayerPixels(rgba, detectedModelType),
      autoFaceMap: smartAutoDetectFaceMap(rgba),
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Decodes an embedded base64 PNG data URL from a saved BlockRig `.json` profile into a ParsedSkin.
 */
export async function parseSkinFromDataUrl(
  dataUrl: string,
  skinName: string,
  forcedId?: string,
): Promise<ParsedSkin> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode embedded PNG skin from profile.'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = SKIN_SIZE;
  canvas.height = SKIN_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SKIN_SIZE, SKIN_SIZE);
  ctx.drawImage(img, 0, 0, SKIN_SIZE, SKIN_SIZE);

  const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, SKIN_SIZE, SKIN_SIZE).data);
  const detectedModelType = detectSkinModelType(rgba);

  return {
    id: forcedId ?? `profile-${Date.now()}`,
    name: skinName,
    source: 'upload',
    format: '64x64',
    detectedModelType,
    rgba,
    previewDataUrl: rgbaToDataUrl(rgba),
    facePreviewDataUrl: rgbaToFacePreviewDataUrl(rgba),
    outerLayerPixelCount: countOuterLayerPixels(rgba, detectedModelType),
    autoFaceMap: smartAutoDetectFaceMap(rgba),
  };
}

