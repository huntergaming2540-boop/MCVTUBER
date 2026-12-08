import { getPixelRGBA } from './minecraftUVs';
import type { FaceFeatureMap, FaceFeatureRole } from './types';

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function colorDistSq(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

/**
 * Pure Smart Auto-Map heuristic for standard Minecraft 8x8 faces (UV region 8..15, 8..15).
 *
 * Strategy:
 * 1. Estimate dominant skin tone from the nose/cheek center region (x=3..4, y=3..5).
 * 2. Score candidate eye rows (y=3..5) by combining:
 *    - Symmetric contrast against skin tone at standard columns (right eye x=1..2, left eye x=5..6)
 *    - Strong bonus for internal eye-pair contrast (bright sclera next to darker/colored pupil),
 *      which cleanly separates real Minecraft eyes from uniform dark eyebrows above them!
 * 3. Detect 2px-tall anime eyes when row+1 also shows strong eye-pair contrast.
 * 4. Check the row immediately above detected eyes for contrasting eyebrow pixels.
 * 5. Assign mouth anchor at center-bottom (x=3..4, y=6 or y=7).
 */
export function smartAutoDetectFaceMap(rgba: Uint8ClampedArray): FaceFeatureMap {
  const grid: FaceFeatureRole[] = new Array(64).fill('none');

  const face: [number, number, number][] = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const [r, g, b] = getPixelRGBA(rgba, 8 + x, 8 + y);
      face.push([r, g, b]);
    }
  }
  const at = (x: number, y: number): [number, number, number] => face[y * 8 + x];

  const medianChannel = (vals: number[]): number => {
    const sorted = [...vals].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) * 0.5;
  };

  // Sample pure skin tone from center nose bridge & lower chin/cheek pixels
  // (strictly excluding eye columns x=1,2,5,6 on rows 4..5 so 2px-tall anime eyes never tint the eyelid color!)
  const skinSamples: [number, number, number][] = [
    at(3, 3),
    at(4, 3),
    at(3, 4),
    at(4, 4),
    at(3, 5),
    at(4, 5),
    at(2, 7),
    at(5, 7),
  ];
  const avgSkin: [number, number, number] = [
    medianChannel(skinSamples.map((c) => c[0])),
    medianChannel(skinSamples.map((c) => c[1])),
    medianChannel(skinSamples.map((c) => c[2])),
  ];
  const skinLuma = luma(avgSkin[0], avgSkin[1], avgSkin[2]);

  const scoreEyeRow = (row: number): number => {
    const rOuter = at(1, row);
    const rInner = at(2, row);
    const lInner = at(5, row);
    const lOuter = at(6, row);

    const contrastR =
      colorDistSq(rOuter, avgSkin) + colorDistSq(rInner, avgSkin);
    const contrastL =
      colorDistSq(lOuter, avgSkin) + colorDistSq(lInner, avgSkin);

    // Crucial differentiator: eyes have a bright sclera paired with a distinct pupil/iris pixel,
    // whereas eyebrows are usually uniform dark bars across both columns!
    const internalPairContrast =
      colorDistSq(rOuter, rInner) + colorDistSq(lOuter, lInner);

    // Reward bright white/light sclera pixels (brighter than skin tone)
    const maxLumaR = Math.max(luma(...rOuter), luma(...rInner));
    const maxLumaL = Math.max(luma(...lOuter), luma(...lInner));
    const scleraBonus =
      (maxLumaR > skinLuma + 8 ? 12000 : 0) +
      (maxLumaL > skinLuma + 8 ? 12000 : 0);

    // Symmetry penalty between mirrored left/right eye pairs
    const symPenalty =
      colorDistSq(rOuter, lOuter) * 0.35 + colorDistSq(rInner, lInner) * 0.35;

    // Slight natural prior toward Minecraft's canonical row 4
    const rowPrior = row === 4 ? 3500 : 0;

    return (
      contrastR +
      contrastL +
      internalPairContrast * 1.45 +
      scleraBonus +
      rowPrior -
      symPenalty
    );
  };

  let bestRow = 4;
  let bestScore = -Infinity;
  for (let row = 3; row <= 5; row++) {
    const s = scoreEyeRow(row);
    if (s > bestScore) {
      bestScore = s;
      bestRow = row;
    }
  }

  // Detect 2px-tall anime-style eyes (e.g. rows 4 & 5 both have symmetric sclera+iris pairs contrasting with skin)
  const eyeRows: number[] = [bestRow];
  if (bestRow + 1 <= 5) {
    const nextRow = bestRow + 1;
    const rOuter = at(1, nextRow);
    const rInner = at(2, nextRow);
    const lInner = at(5, nextRow);
    const lOuter = at(6, nextRow);
    const rPairDiff = colorDistSq(rOuter, rInner);
    const lPairDiff = colorDistSq(lOuter, lInner);
    const rSkinContrast = colorDistSq(rOuter, avgSkin) + colorDistSq(rInner, avgSkin);
    const lSkinContrast = colorDistSq(lOuter, avgSkin) + colorDistSq(lInner, avgSkin);
    const isSymmetric =
      colorDistSq(rOuter, lOuter) < 12000 && colorDistSq(rInner, lInner) < 12000;
    if (
      rPairDiff > 2200 &&
      lPairDiff > 2200 &&
      rSkinContrast > 3500 &&
      lSkinContrast > 3500 &&
      isSymmetric
    ) {
      eyeRows.push(nextRow);
    }
  }

  // Classify sclera vs pupil on each detected eye row
  // Viewer-left (x=1,2) is character's RIGHT eye; viewer-right (x=5,6) is character's LEFT eye
  for (const row of eyeRows) {
    const r1 = at(1, row);
    const r2 = at(2, row);
    const l1 = at(5, row);
    const l2 = at(6, row);

    const r1Luma = luma(...r1);
    const r2Luma = luma(...r2);
    if (r1Luma >= r2Luma) {
      grid[row * 8 + 1] = 'rightEyeSclera';
      grid[row * 8 + 2] = 'rightPupil';
    } else {
      grid[row * 8 + 1] = 'rightPupil';
      grid[row * 8 + 2] = 'rightEyeSclera';
    }

    const l1Luma = luma(...l1);
    const l2Luma = luma(...l2);
    if (l2Luma >= l1Luma) {
      grid[row * 8 + 6] = 'leftEyeSclera';
      grid[row * 8 + 5] = 'leftPupil';
    } else {
      grid[row * 8 + 6] = 'leftPupil';
      grid[row * 8 + 5] = 'leftEyeSclera';
    }
  }

  // Eyebrow detection: row directly above top eye row
  const browRow = eyeRows[0] - 1;
  if (browRow >= 1) {
    const rBrowContrast =
      colorDistSq(at(1, browRow), avgSkin) + colorDistSq(at(2, browRow), avgSkin);
    const lBrowContrast =
      colorDistSq(at(5, browRow), avgSkin) + colorDistSq(at(6, browRow), avgSkin);
    if (rBrowContrast > 1800) {
      grid[browRow * 8 + 1] = 'rightBrow';
      grid[browRow * 8 + 2] = 'rightBrow';
    }
    if (lBrowContrast > 1800) {
      grid[browRow * 8 + 5] = 'leftBrow';
      grid[browRow * 8 + 6] = 'leftBrow';
    }
  }

  // Mouth anchor at lower center (row 6 if eyes end by row 5, else row 7)
  const mouthRow = eyeRows[eyeRows.length - 1] < 6 ? 6 : 7;
  grid[mouthRow * 8 + 3] = 'mouth';
  grid[mouthRow * 8 + 4] = 'mouth';

  const eyelidColor = rgbToHex(avgSkin[0], avgSkin[1], avgSkin[2]);
  const mouthInteriorColor = rgbToHex(
    avgSkin[0] * 0.42,
    avgSkin[1] * 0.25,
    avgSkin[2] * 0.28,
  );

  return {
    grid,
    eyelidColor,
    mouthInteriorColor,
  };
}
