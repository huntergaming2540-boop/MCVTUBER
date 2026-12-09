import { getPixelRGBA, setPixelRGBA } from './minecraftUVs';
import type { FaceFeatureMap, FaceFeatureRole, PixelCoord } from './types';

/**
 * ARKit / MediaPipe-compatible facial blendshape vector.
 * Driven interactively by the Phase 2 Face Mapper sandbox and by live MediaPipe FaceLandmarker in Phase 3.
 */
export interface FaceBlendshapes {
  eyeBlinkLeft: number; // 0..1 (character's left eye, viewer-right)
  eyeBlinkRight: number; // 0..1 (character's right eye, viewer-left)
  eyeLookX: number; // -1 (look right / -X) .. +1 (look left / +X)
  eyeLookY: number; // -1 (look down / -Y) .. +1 (look up / +Y)
  browInnerUp: number; // 0..1
  browDownLeft: number; // 0..1
  browDownRight: number; // 0..1
  browOuterUpLeft: number; // 0..1
  browOuterUpRight: number; // 0..1
  jawOpen: number; // 0..1
  mouthSmile: number; // 0..1
}

export function createNeutralBlendshapes(): FaceBlendshapes {
  return {
    eyeBlinkLeft: 0,
    eyeBlinkRight: 0,
    eyeLookX: 0,
    eyeLookY: 0,
    browInnerUp: 0,
    browDownLeft: 0,
    browDownRight: 0,
    browOuterUpLeft: 0,
    browOuterUpRight: 0,
    jawOpen: 0,
    mouthSmile: 0,
  };
}

export interface PixelRectBounds {
  minX: number;
  maxX: number; // inclusive
  minY: number;
  maxY: number; // inclusive
  width: number;
  height: number;
  centerX: number; // in 0..8 pixel space
  centerY: number; // in 0..8 pixel space
}

export interface ColoredFacePixel {
  x: number; // 0..7
  y: number; // 0..7
  r: number;
  g: number;
  b: number;
}

export interface FaceRigRegions {
  rightEyeBounds: PixelRectBounds | null;
  leftEyeBounds: PixelRectBounds | null;
  rightPupilBounds: PixelRectBounds | null;
  leftPupilBounds: PixelRectBounds | null;
  rightPupilPixels: ColoredFacePixel[];
  leftPupilPixels: ColoredFacePixel[];
  rightBrowPixels: ColoredFacePixel[];
  leftBrowPixels: ColoredFacePixel[];
  rightBrowBounds: PixelRectBounds | null;
  leftBrowBounds: PixelRectBounds | null;
  mouthPixels: ColoredFacePixel[];
  mouthBounds: PixelRectBounds | null;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [235, 192, 162];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [235, 192, 162];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const h = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function computeBounds(coords: PixelCoord[]): PixelRectBounds | null {
  if (coords.length === 0) return null;
  let minX = 8;
  let maxX = -1;
  let minY = 8;
  let maxY = -1;
  for (const c of coords) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  return {
    minX,
    maxX,
    minY,
    maxY,
    width,
    height,
    centerX: minX + width * 0.5,
    centerY: minY + height * 0.5,
  };
}

/**
 * Extracts all semantic facial feature pixel sets and bounding boxes from a 64x64 skin
 * and its 8x8 FaceFeatureMap.
 */
export function extractFaceRigRegions(
  sourceRgba: Uint8ClampedArray,
  faceMap: FaceFeatureMap,
): FaceRigRegions {
  const rightEyeAll: PixelCoord[] = [];
  const leftEyeAll: PixelCoord[] = [];
  const rightPupilPixels: ColoredFacePixel[] = [];
  const leftPupilPixels: ColoredFacePixel[] = [];
  const rightBrowPixels: ColoredFacePixel[] = [];
  const leftBrowPixels: ColoredFacePixel[] = [];
  const mouthPixels: ColoredFacePixel[] = [];

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const role = faceMap.grid[y * 8 + x];
      if (role === 'none') continue;
      const [r, g, b] = getPixelRGBA(sourceRgba, 8 + x, 8 + y);
      const px: ColoredFacePixel = { x, y, r, g, b };

      switch (role) {
        case 'rightEyeSclera':
          rightEyeAll.push({ x, y });
          break;
        case 'rightPupil':
          rightEyeAll.push({ x, y });
          rightPupilPixels.push(px);
          break;
        case 'leftEyeSclera':
          leftEyeAll.push({ x, y });
          break;
        case 'leftPupil':
          leftEyeAll.push({ x, y });
          leftPupilPixels.push(px);
          break;
        case 'rightBrow':
          rightBrowPixels.push(px);
          break;
        case 'leftBrow':
          leftBrowPixels.push(px);
          break;
        case 'mouth':
          mouthPixels.push(px);
          break;
      }
    }
  }

  return {
    rightEyeBounds: computeBounds(rightEyeAll),
    leftEyeBounds: computeBounds(leftEyeAll),
    rightPupilBounds: computeBounds(rightPupilPixels),
    leftPupilBounds: computeBounds(leftPupilPixels),
    rightPupilPixels,
    leftPupilPixels,
    rightBrowPixels,
    leftBrowPixels,
    rightBrowBounds: computeBounds(rightBrowPixels),
    leftBrowBounds: computeBounds(leftBrowPixels),
    mouthPixels,
    mouthBounds: computeBounds(mouthPixels),
  };
}

/**
 * Dynamically composites a clean 64x64 base skin RGBA buffer for live facial animation:
 * - Mapped `Pupil` cells are masked out and backfilled with the average color of their paired `Sclera` cells
 *   (fallback crisp white `#f8fafc`), so shifting 3D pupils never leave static pupil ghosts underneath.
 * - Mapped `Eyebrow` cells are masked out and backfilled with `faceMap.eyelidColor` (clean forehead skin),
 *   so detached 3D eyebrows can lift, furrow, and tilt cleanly.
 * - Mapped `Mouth` cells are backfilled with `faceMap.eyelidColor` so the animated mouth layer
 *   opens and closes cleanly over base skin.
 */
export function compositeBaseFaceRgba(
  sourceRgba: Uint8ClampedArray,
  faceMap: FaceFeatureMap,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba);

  const avgRoleColor = (
    role: FaceFeatureRole,
    fallback: [number, number, number],
  ): [number, number, number] => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let count = 0;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if (faceMap.grid[y * 8 + x] === role) {
          const [r, g, b] = getPixelRGBA(sourceRgba, 8 + x, 8 + y);
          sr += r;
          sg += g;
          sb += b;
          count++;
        }
      }
    }
    if (count === 0) return fallback;
    return [Math.round(sr / count), Math.round(sg / count), Math.round(sb / count)];
  };

  const rightScleraRgb = avgRoleColor('rightEyeSclera', [248, 250, 252]);
  const leftScleraRgb = avgRoleColor('leftEyeSclera', [248, 250, 252]);
  const skinRgb = parseHexRgb(faceMap.eyelidColor);

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const role = faceMap.grid[y * 8 + x];
      if (role === 'rightPupil') {
        setPixelRGBA(out, 8 + x, 8 + y, rightScleraRgb[0], rightScleraRgb[1], rightScleraRgb[2], 255);
      } else if (role === 'leftPupil') {
        setPixelRGBA(out, 8 + x, 8 + y, leftScleraRgb[0], leftScleraRgb[1], leftScleraRgb[2], 255);
      } else if (role === 'rightBrow' || role === 'leftBrow' || role === 'mouth') {
        setPixelRGBA(out, 8 + x, 8 + y, skinRgb[0], skinRgb[1], skinRgb[2], 255);
      }
    }
  }

  return out;
}

export const DEFAULT_PUPIL_SCALE = 1.0;
export const PUPIL_SCALE_MIN = 0.5;
export const PUPIL_SCALE_MAX = 1.5;

export function sanitizePupilScale(candidate: unknown): number {
  if (typeof candidate !== 'number' || !Number.isFinite(candidate)) {
    return DEFAULT_PUPIL_SCALE;
  }
  return Number(Math.max(PUPIL_SCALE_MIN, Math.min(PUPIL_SCALE_MAX, candidate)).toFixed(2));
}

/**
 * Computes effective pupil scale combining the user's custom pupil size with optional
 * expression-reactive pupil dilation/contraction (dilates softly when happy, contracts on shock/focus).
 */
export function computeAdaptivePupilScale(
  baseScale: number,
  autoAdapt: boolean,
  shapes: FaceBlendshapes,
): number {
  const safeBase = sanitizePupilScale(baseScale);
  if (!autoAdapt) return safeBase;

  const smileBoost = Math.max(0, Math.min(1, shapes.mouthSmile)) * 0.12;
  const surpriseTrigger =
    Math.max(0, Math.min(1, shapes.browInnerUp)) * 0.55 +
    Math.max(0, Math.min(1, shapes.jawOpen)) * 0.45;
  const surpriseShrink = surpriseTrigger * 0.14;
  const focusTrigger = Math.max(
    Math.max(0, Math.min(1, shapes.browDownLeft)),
    Math.max(0, Math.min(1, shapes.browDownRight)),
  );
  const focusShrink = focusTrigger * 0.09;

  const multiplier = 1 + smileBoost - surpriseShrink - focusShrink;
  return Number(Math.max(0.42, Math.min(1.58, safeBase * multiplier)).toFixed(3));
}

/**
 * Computes clamped pupil translation (in Minecraft pixel units, +X = character's left / viewer-right, +Y = up)
 * strictly bounded inside the eye's mapped sclera bounds, adapting automatically to `pupilScale`
 * so smaller pupils gain smooth travel range and larger pupils never bleed past sclera edges.
 */
export function evaluatePupilOffset(
  eyeBounds: PixelRectBounds | null,
  pupilBounds: PixelRectBounds | null,
  lookX: number,
  lookY: number,
  pupilScale = 1.0,
): { dx: number; dy: number } {
  if (!eyeBounds || !pupilBounds) return { dx: 0, dy: 0 };

  const clampedLookX = Math.max(-1, Math.min(1, lookX));
  const clampedLookY = Math.max(-1, Math.min(1, lookY));
  const safeScale = Math.max(0.42, Math.min(1.58, pupilScale));

  const halfW = pupilBounds.width * 0.5 * safeScale;
  const halfH = pupilBounds.height * 0.5 * safeScale;

  // Exact pixel travel room inside the sclera bounding rectangle accounting for scaled pupil bounds
  const roomLeft = Math.max(0, pupilBounds.centerX - halfW - eyeBounds.minX);
  const roomRight = Math.max(0, eyeBounds.maxX + 1 - (pupilBounds.centerX + halfW));
  const roomUp = Math.max(0, pupilBounds.centerY - halfH - eyeBounds.minY);
  const roomDown = Math.max(0, eyeBounds.maxY + 1 - (pupilBounds.centerY + halfH));

  // Allow subtle micro-shift even on 1px-tall eyes (scaled down smoothly when pupils are enlarged)
  const microShift = safeScale > 1.0 ? Math.max(0.08, 0.18 / safeScale) : 0.18;
  const maxNegX = Math.max(roomLeft, microShift);
  const maxPosX = Math.max(roomRight, microShift);
  const maxPosY = Math.max(roomUp, microShift);
  const maxNegY = Math.max(roomDown, microShift);

  const dx = clampedLookX >= 0 ? clampedLookX * maxPosX : clampedLookX * maxNegX;
  const dy = clampedLookY >= 0 ? clampedLookY * maxPosY : clampedLookY * maxNegY;

  return { dx, dy };
}

/** Returns the horizontally mirrored role across the 8x8 face centerline (x -> 7 - x). */
export function getMirroredRole(role: FaceFeatureRole): FaceFeatureRole {
  switch (role) {
    case 'leftEyeSclera':
      return 'rightEyeSclera';
    case 'rightEyeSclera':
      return 'leftEyeSclera';
    case 'leftPupil':
      return 'rightPupil';
    case 'rightPupil':
      return 'leftPupil';
    case 'leftBrow':
      return 'rightBrow';
    case 'rightBrow':
      return 'leftBrow';
    default:
      return role;
  }
}
