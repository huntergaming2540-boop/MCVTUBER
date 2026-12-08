import type { BoxUVLayout, ModelType, OuterLayerPartKey } from './types';

export const SKIN_SIZE = 64;

/**
 * Computes standard Minecraft 64x64 UV rectangles for a cuboid of pixel dimensions (w, h, d)
 * anchored at UV origin (u0, v0).
 */
export function makeBoxUVLayout(
  u0: number,
  v0: number,
  w: number,
  h: number,
  d: number,
): BoxUVLayout {
  return {
    w,
    h,
    d,
    top: { x: u0 + d, y: v0, w, h: d },
    bottom: { x: u0 + d + w, y: v0, w, h: d },
    right: { x: u0, y: v0 + d, w: d, h },
    front: { x: u0 + d, y: v0 + d, w, h },
    left: { x: u0 + d + w, y: v0 + d, w: d, h },
    back: { x: u0 + d + w + d, y: v0 + d, w, h },
  };
}

export interface CharacterUVSet {
  inner: {
    head: BoxUVLayout;
    torso: BoxUVLayout;
    rightArm: BoxUVLayout;
    leftArm: BoxUVLayout;
    rightLeg: BoxUVLayout;
    leftLeg: BoxUVLayout;
  };
  outer: Record<OuterLayerPartKey, BoxUVLayout>;
}

/**
 * Returns exact Minecraft 64x64 UV layouts for inner body boxes and outer voxel layers.
 */
export function getCharacterUVSet(modelType: ModelType): CharacterUVSet {
  const armW = modelType === 'slim' ? 3 : 4;
  return {
    inner: {
      head: makeBoxUVLayout(0, 0, 8, 8, 8),
      torso: makeBoxUVLayout(16, 16, 8, 12, 4),
      rightArm: makeBoxUVLayout(40, 16, armW, 12, 4),
      leftArm: makeBoxUVLayout(32, 48, armW, 12, 4),
      rightLeg: makeBoxUVLayout(0, 16, 4, 12, 4),
      leftLeg: makeBoxUVLayout(16, 48, 4, 12, 4),
    },
    outer: {
      hat: makeBoxUVLayout(32, 0, 8, 8, 8),
      jacket: makeBoxUVLayout(16, 32, 8, 12, 4),
      rightSleeve: makeBoxUVLayout(40, 32, armW, 12, 4),
      leftSleeve: makeBoxUVLayout(48, 48, armW, 12, 4),
      rightPants: makeBoxUVLayout(0, 32, 4, 12, 4),
      leftPants: makeBoxUVLayout(0, 48, 4, 12, 4),
    },
  };
}

/** Reads an RGBA pixel from a 64x64 RGBA buffer with bounds safety. */
export function getPixelRGBA(
  rgba: Uint8ClampedArray,
  x: number,
  y: number,
  width = SKIN_SIZE,
): [number, number, number, number] {
  if (x < 0 || y < 0 || x >= width) return [0, 0, 0, 0];
  const height = rgba.length / (width * 4);
  if (y >= height) return [0, 0, 0, 0];
  const idx = (y * width + x) * 4;
  return [rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3]];
}

/** Writes an RGBA pixel into a 64x64 RGBA buffer. */
export function setPixelRGBA(
  rgba: Uint8ClampedArray,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
  width = SKIN_SIZE,
): void {
  if (x < 0 || y < 0 || x >= width) return;
  const idx = (y * width + x) * 4;
  if (idx + 3 >= rgba.length) return;
  rgba[idx] = r;
  rgba[idx + 1] = g;
  rgba[idx + 2] = b;
  rgba[idx + 3] = a;
}

function copyRect(
  src: Uint8ClampedArray,
  srcW: number,
  dst: Uint8ClampedArray,
  dstW: number,
  sx: number,
  sy: number,
  dx: number,
  dy: number,
  w: number,
  h: number,
  flipX = false,
): void {
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const readX = flipX ? sx + (w - 1 - col) : sx + col;
      const readY = sy + row;
      const [r, g, b, a] = getPixelRGBA(src, readX, readY, srcW);
      setPixelRGBA(dst, dx + col, dy + row, r, g, b, a, dstW);
    }
  }
}

/**
 * Upgrades a legacy 64x32 Minecraft skin RGBA buffer into a full 64x64 skin buffer
 * by preserving the top 64x32 half and mirroring right leg/arm textures into the left leg/arm slots.
 */
export function upgradeLegacySkin64x32(
  legacyRgba: Uint8ClampedArray,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(SKIN_SIZE * SKIN_SIZE * 4);
  // Copy top 64x32 intact
  out.set(legacyRgba.subarray(0, SKIN_SIZE * 32 * 4), 0);

  // Mirror Right Leg (0,16, 16x16) -> Left Leg (16,48, 16x16)
  // Top (4,16,4x4) -> (20,48), Bottom (8,16,4x4) -> (24,48)
  copyRect(legacyRgba, 64, out, 64, 4, 16, 20, 48, 4, 4, true);
  copyRect(legacyRgba, 64, out, 64, 8, 16, 24, 48, 4, 4, true);
  // Right (0,20,4x12) -> Left (24,52), Front (4,20,4x12) -> Front (20,52)
  copyRect(legacyRgba, 64, out, 64, 0, 20, 24, 52, 4, 12, true);
  copyRect(legacyRgba, 64, out, 64, 4, 20, 20, 52, 4, 12, true);
  // Left (8,20,4x12) -> Right (16,52), Back (12,20,4x12) -> Back (28,52)
  copyRect(legacyRgba, 64, out, 64, 8, 20, 16, 52, 4, 12, true);
  copyRect(legacyRgba, 64, out, 64, 12, 20, 28, 52, 4, 12, true);

  // Mirror Right Arm (40,16, 16x16) -> Left Arm (32,48, 16x16)
  copyRect(legacyRgba, 64, out, 64, 44, 16, 36, 48, 4, 4, true);
  copyRect(legacyRgba, 64, out, 64, 48, 16, 40, 48, 4, 4, true);
  copyRect(legacyRgba, 64, out, 64, 40, 20, 40, 52, 4, 12, true);
  copyRect(legacyRgba, 64, out, 64, 44, 20, 36, 52, 4, 12, true);
  copyRect(legacyRgba, 64, out, 64, 48, 20, 32, 52, 4, 12, true);
  copyRect(legacyRgba, 64, out, 64, 52, 20, 44, 52, 4, 12, true);

  return out;
}

/**
 * Auto-detects Classic (4px arm) vs Slim (3px arm) from a normalized 64x64 RGBA buffer.
 * In Minecraft 64x64 skins, Classic right-arm back covers x=52..55, y=20..31,
 * while Slim right-arm back only covers x=51..53, leaving columns x=54 and x=55 completely transparent.
 * Likewise, Classic right-arm top/bottom cover x=44..51, while Slim leaves x=50..51 transparent.
 */
export function detectSkinModelType(rgba: Uint8ClampedArray): ModelType {
  // Check the definitive 2-column strip (x=54..55, y=20..31) on the Right Arm inner back
  let opaqueInClassicOnlyStrip = 0;
  for (let y = 20; y < 32; y++) {
    for (let x = 54; x <= 55; x++) {
      const [, , , a] = getPixelRGBA(rgba, x, y);
      if (a >= 128) opaqueInClassicOnlyStrip++;
    }
  }
  // Also check top/bottom 2-column strip (x=50..51, y=16..19)
  for (let y = 16; y < 20; y++) {
    for (let x = 50; x <= 51; x++) {
      const [, , , a] = getPixelRGBA(rgba, x, y);
      if (a >= 128) opaqueInClassicOnlyStrip++;
    }
  }
  // Also verify right-arm front actually has opaque pixels (avoid false Slim on blank image)
  let opaqueInArmFront = 0;
  for (let y = 20; y < 32; y++) {
    for (let x = 44; x < 47; x++) {
      const [, , , a] = getPixelRGBA(rgba, x, y);
      if (a >= 128) opaqueInArmFront++;
    }
  }
  if (opaqueInArmFront === 0) return 'classic';
  return opaqueInClassicOnlyStrip === 0 ? 'slim' : 'classic';
}

/** Counts opaque pixels across all outer layer UV faces for a given skin & model type. */
export function countOuterLayerPixels(
  rgba: Uint8ClampedArray,
  modelType: ModelType,
): number {
  const { outer } = getCharacterUVSet(modelType);
  let count = 0;
  const parts = Object.values(outer);
  for (const layout of parts) {
    const faces = [
      layout.top,
      layout.bottom,
      layout.right,
      layout.front,
      layout.left,
      layout.back,
    ];
    for (const rect of faces) {
      for (let py = 0; py < rect.h; py++) {
        for (let px = 0; px < rect.w; px++) {
          const [, , , a] = getPixelRGBA(rgba, rect.x + px, rect.y + py);
          if (a >= 128) count++;
        }
      }
    }
  }
  return count;
}
