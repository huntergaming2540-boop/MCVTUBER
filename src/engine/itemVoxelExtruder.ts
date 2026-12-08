/**
 * Pure TypeScript 2D-to-3D Item Voxel Extruder, Minecraft Resource Pack path classifier,
 * offset transform math, and procedural starter pixel-art generator (Milestone B).
 *
 * Zero Three.js or DOM dependencies so every algorithm is unit-testable via `node:test`.
 */

import { makeBoxUVLayout, setPixelRGBA } from './minecraftUVs';
import type {
  ArmorSlotId,
  EquipmentConfig,
  EquipmentSocketId,
  OffsetTransform,
} from './resourcePackTypes';
import type { BoxUVLayout, VoxelMeshData } from './types';
import { PIXEL_SIZE, srgbByteToLinear } from './voxelExtruder';

export interface ItemVoxelMeshData extends VoxelMeshData {
  uvs: Float32Array;
}

export interface ClassifiedPackPath {
  kind: 'item' | 'block' | 'armor';
  /** Normalized identifier slug (e.g. 'diamond_sword', 'diamond') */
  key: string;
  /** Human-readable display label (e.g. 'Diamond Sword', 'Diamond') */
  displayName: string;
  /** Armor layer number (1 = helmet/chestplate/boots, 2 = leggings) */
  armorLayer?: 1 | 2;
  /** True for naturally glowing items/blocks like glowstone, lantern, torch, magma */
  emissiveHint: boolean;
}

const EMISSIVE_KEYWORDS = [
  'lantern',
  'torch',
  'glow',
  'lamp',
  'lava',
  'magma',
  'beacon',
  'sea_lantern',
  'shroomlight',
  'amethyst',
  'blaze',
  'end_rod',
  'crying_obsidian',
  'soul_fire',
  'campfire',
  'redstone_ore',
];

export function formatMinecraftAssetName(rawSlug: string): string {
  return rawSlug
    .replace(/\.png$/i, '')
    .replace(/_layer_[12]$/i, '')
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function hasEmissiveHint(slug: string): boolean {
  const lower = slug.toLowerCase();
  return EMISSIVE_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Classifies a file path inside a standard Minecraft Resource Pack `.zip`.
 * Supports both root `assets/minecraft/textures/...` and packs wrapped in a top-level folder,
 * as well as legacy (`items/`, `blocks/`) and Minecraft 1.21.2+ (`entity/equipment/humanoid/`) armor paths.
 */
export function classifyResourcePackPath(rawPath: string): ClassifiedPackPath | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !normalized.toLowerCase().endsWith('.png') ||
    normalized.includes('__MACOSX/') ||
    normalized.split('/').some((seg) => seg.startsWith('.'))
  ) {
    return null;
  }

  // Locate `textures/` segment anywhere inside the archive path
  const texMatch = normalized.match(/(?:^|\/)textures\/(.+)$/i);
  if (!texMatch) return null;
  const rel = texMatch[1];

  // 1. Classic Armor: models/armor/<name>_layer_1.png or _layer_2.png
  const armorClassic = rel.match(
    /^models\/armor\/([^/]+)_layer_([12])\.png$/i,
  );
  if (armorClassic) {
    const mat = armorClassic[1].toLowerCase();
    if (mat.endsWith('_overlay')) return null;
    const layer = armorClassic[2] === '2' ? 2 : 1;
    return {
      kind: 'armor',
      key: mat,
      displayName: formatMinecraftAssetName(mat),
      armorLayer: layer,
      emissiveHint: false,
    };
  }

  // 2. Modern 1.21.2+ Armor: entity/equipment/humanoid/<name>.png & humanoid_leggings/<name>.png
  const armorModern = rel.match(
    /^entity\/equipment\/(humanoid|humanoid_leggings)\/([^/]+)\.png$/i,
  );
  if (armorModern) {
    const folder = armorModern[1].toLowerCase();
    const mat = armorModern[2].toLowerCase();
    if (mat.endsWith('_overlay')) return null;
    return {
      kind: 'armor',
      key: mat,
      displayName: formatMinecraftAssetName(mat),
      armorLayer: folder === 'humanoid_leggings' ? 2 : 1,
      emissiveHint: false,
    };
  }

  // 3. Tools, Weapons & Items: item/<name>.png or legacy items/<name>.png
  const itemMatch = rel.match(/^items?\/([^/]+)\.png$/i);
  if (itemMatch) {
    const slug = itemMatch[1].toLowerCase();
    if (slug.endsWith('_overlay') || slug.startsWith('empty_')) return null;
    return {
      kind: 'item',
      key: slug,
      displayName: formatMinecraftAssetName(slug),
      emissiveHint: hasEmissiveHint(slug),
    };
  }

  // 4. World Blocks & Props: block/<name>.png or legacy blocks/<name>.png
  const blockMatch = rel.match(/^blocks?\/([^/]+)\.png$/i);
  if (blockMatch) {
    const slug = blockMatch[1].toLowerCase();
    if (slug.includes('destroy_stage') || slug.endsWith('_overlay')) return null;
    return {
      kind: 'block',
      key: slug,
      displayName: formatMinecraftAssetName(slug),
      emissiveHint: hasEmissiveHint(slug),
    };
  }

  return null;
}

/**
 * Extracts a clean square sprite frame (handling animated vertical Minecraft texture strips
 * like 16x128) and caps resolution at `maxDim` (default 64) via crisp nearest-neighbor sampling.
 */
export function normalizeSpriteRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxDim = 64,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  // Handle Minecraft animated vertical texture strips (e.g. 16x64 or 16x512 -> crop frame 0)
  const effectiveHeight =
    height > width && width > 0 && height % width === 0 ? width : height;

  if (width <= maxDim && effectiveHeight <= maxDim && effectiveHeight === height) {
    return { rgba, width, height };
  }

  const scale = Math.min(1, maxDim / Math.max(width, effectiveHeight));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(effectiveHeight * scale));
  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const srcY = Math.min(effectiveHeight - 1, Math.floor((y / outH) * effectiveHeight));
    for (let x = 0; x < outW; x++) {
      const srcX = Math.min(width - 1, Math.floor((x / outW) * width));
      const si = (srcY * width + srcX) * 4;
      const di = (y * outW + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  return { rgba: out, width: outW, height: outH };
}

function packRgb(r: number, g: number, b: number): number {
  return (1 << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

export interface ItemExtrudeOptions {
  /** Total extruded world height in meters (default 14 * PIXEL_SIZE ≈ 0.875 m) */
  worldHeight?: number;
  /** Thickness in meters along local Z (default 1.0 * PIXEL_SIZE) */
  thickness?: number;
  /** Pivot anchor in normalized sprite coordinates [0..1, 0..1] (x left->right, y bottom->top) */
  pivot?: [number, number];
}

/**
 * Automatically extrudes any 2D transparent Minecraft item sprite (`16x16`, `32x32`, `64x64`)
 * into a watertight, greedy-meshed 3D voxel object with crisp extruded sides, hard flat normals,
 * linear vertex colors (zero texture bleeding), and normalized UVs for the Enchantment Glint shader.
 */
export function generateItemVoxelMeshData(
  rawRgba: Uint8ClampedArray,
  rawWidth: number,
  rawHeight: number,
  options: ItemExtrudeOptions = {},
): ItemVoxelMeshData {
  const { rgba, width: W, height: H } = normalizeSpriteRgba(rawRgba, rawWidth, rawHeight, 64);
  const worldHeight = options.worldHeight ?? 13.5 * PIXEL_SIZE;
  const cellSize = worldHeight / Math.max(1, H);
  const halfThick = (options.thickness ?? 1.0 * PIXEL_SIZE) * 0.5;
  const pivotX = (options.pivot?.[0] ?? 0.5) * W * cellSize;
  const pivotY = (options.pivot?.[1] ?? 0.5) * H * cellSize;

  // Build occupied color grid indexed by (x, y) where y = 0 is bottom row, y = H - 1 is top row
  const grid = new Uint32Array(W * H);
  let voxelCount = 0;
  for (let py = 0; py < H; py++) {
    const gy = H - 1 - py;
    for (let px = 0; px < W; px++) {
      const i = (py * W + px) * 4;
      if (rgba[i + 3] >= 128) {
        grid[gy * W + px] = packRgb(rgba[i], rgba[i + 1], rgba[i + 2]);
        voxelCount++;
      }
    }
  }

  if (voxelCount === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Float32Array(0),
      uvs: new Float32Array(0),
      indices: new Uint32Array(0),
      voxelCount: 0,
      quadCount: 0,
    };
  }

  const posList: number[] = [];
  const normList: number[] = [];
  const colList: number[] = [];
  const uvList: number[] = [];
  const idxList: number[] = [];
  let quadCount = 0;

  const pushQuad = (
    c0: [number, number, number],
    c1: [number, number, number],
    c2: [number, number, number],
    c3: [number, number, number],
    normal: [number, number, number],
    colorKey: number,
    shadeMul: number,
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
  ) => {
    const r = srgbByteToLinear((colorKey >> 16) & 0xff) * shadeMul;
    const g = srgbByteToLinear((colorKey >> 8) & 0xff) * shadeMul;
    const b = srgbByteToLinear(colorKey & 0xff) * shadeMul;
    const base = posList.length / 3;
    const corners = [c0, c1, c2, c3];
    const uvs = [uv0, uv1, uv2, uv3];
    for (let i = 0; i < 4; i++) {
      posList.push(corners[i][0], corners[i][1], corners[i][2]);
      normList.push(normal[0], normal[1], normal[2]);
      colList.push(r, g, b);
      uvList.push(uvs[i][0], uvs[i][1]);
    }
    idxList.push(base, base + 1, base + 2, base, base + 2, base + 3);
    quadCount++;
  };

  // 1. Greedy-mesh Front (+Z) & Back (-Z) flat pixel faces together
  const mask = new Uint32Array(grid);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; ) {
      const val = mask[y * W + x];
      if (val === 0) {
        x++;
        continue;
      }
      let runW = 1;
      while (x + runW < W && mask[y * W + (x + runW)] === val) {
        runW++;
      }
      let runH = 1;
      outer: while (y + runH < H) {
        for (let k = 0; k < runW; k++) {
          if (mask[(y + runH) * W + (x + k)] !== val) break outer;
        }
        runH++;
      }
      for (let dy = 0; dy < runH; dy++) {
        for (let dx = 0; dx < runW; dx++) {
          mask[(y + dy) * W + (x + dx)] = 0;
        }
      }

      const x0 = x * cellSize - pivotX;
      const x1 = (x + runW) * cellSize - pivotX;
      const y0 = y * cellSize - pivotY;
      const y1 = (y + runH) * cellSize - pivotY;

      const u0 = x / W;
      const u1 = (x + runW) / W;
      const v0 = y / H;
      const v1 = (y + runH) / H;

      // Front (+Z) CCW
      pushQuad(
        [x0, y0, halfThick],
        [x1, y0, halfThick],
        [x1, y1, halfThick],
        [x0, y1, halfThick],
        [0, 0, 1],
        val,
        1.0,
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      );
      // Back (-Z) CCW
      pushQuad(
        [x1, y0, -halfThick],
        [x0, y0, -halfThick],
        [x0, y1, -halfThick],
        [x1, y1, -halfThick],
        [0, 0, -1],
        val,
        0.96,
        [u1, v0],
        [u0, v0],
        [u0, v1],
        [u1, v1],
      );

      x += runW;
    }
  }

  // 2. Greedy-merged extruded 3D side walls along +X, -X, +Y, -Y exposed pixel borders
  const getCell = (cx: number, cy: number): number => {
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return 0;
    return grid[cy * W + cx];
  };

  // Horizontal edges (+Y top & -Y bottom): merge contiguous same-color runs along X
  for (let y = 0; y < H; y++) {
    for (const dir of [1, -1] as const) {
      for (let x = 0; x < W; ) {
        const c = getCell(x, y);
        if (!c || getCell(x, y + dir) !== 0) {
          x++;
          continue;
        }
        let run = 1;
        while (
          x + run < W &&
          getCell(x + run, y) === c &&
          getCell(x + run, y + dir) === 0
        ) {
          run++;
        }
        const x0 = x * cellSize - pivotX;
        const x1 = (x + run) * cellSize - pivotX;
        const yEdge = (dir > 0 ? y + 1 : y) * cellSize - pivotY;
        const u0 = x / W;
        const u1 = (x + run) / W;
        const vEdge = (y + 0.5) / H;

        if (dir > 0) {
          // +Y top bevel
          pushQuad(
            [x0, yEdge, halfThick],
            [x1, yEdge, halfThick],
            [x1, yEdge, -halfThick],
            [x0, yEdge, -halfThick],
            [0, 1, 0],
            c,
            1.04,
            [u0, vEdge],
            [u1, vEdge],
            [u1, vEdge],
            [u0, vEdge],
          );
        } else {
          // -Y bottom underside
          pushQuad(
            [x0, yEdge, -halfThick],
            [x1, yEdge, -halfThick],
            [x1, yEdge, halfThick],
            [x0, yEdge, halfThick],
            [0, -1, 0],
            c,
            0.84,
            [u0, vEdge],
            [u1, vEdge],
            [u1, vEdge],
            [u0, vEdge],
          );
        }
        x += run;
      }
    }
  }

  // Vertical edges (+X right & -X left): merge contiguous same-color runs along Y
  for (let x = 0; x < W; x++) {
    for (const dir of [1, -1] as const) {
      for (let y = 0; y < H; ) {
        const c = getCell(x, y);
        if (!c || getCell(x + dir, y) !== 0) {
          y++;
          continue;
        }
        let run = 1;
        while (
          y + run < H &&
          getCell(x, y + run) === c &&
          getCell(x + dir, y + run) === 0
        ) {
          run++;
        }
        const xEdge = (dir > 0 ? x + 1 : x) * cellSize - pivotX;
        const y0 = y * cellSize - pivotY;
        const y1 = (y + run) * cellSize - pivotY;
        const uEdge = (x + 0.5) / W;
        const v0 = y / H;
        const v1 = (y + run) / H;

        if (dir > 0) {
          // +X right side wall
          pushQuad(
            [xEdge, y0, halfThick],
            [xEdge, y0, -halfThick],
            [xEdge, y1, -halfThick],
            [xEdge, y1, halfThick],
            [1, 0, 0],
            c,
            0.92,
            [uEdge, v0],
            [uEdge, v0],
            [uEdge, v1],
            [uEdge, v1],
          );
        } else {
          // -X left side wall
          pushQuad(
            [xEdge, y0, -halfThick],
            [xEdge, y0, halfThick],
            [xEdge, y1, halfThick],
            [xEdge, y1, -halfThick],
            [-1, 0, 0],
            c,
            0.9,
            [uEdge, v0],
            [uEdge, v0],
            [uEdge, v1],
            [uEdge, v1],
          );
        }
        y += run;
      }
    }
  }

  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
    colors: new Float32Array(colList),
    uvs: new Float32Array(uvList),
    indices: new Uint32Array(idxList),
    voxelCount,
    quadCount,
  };
}

/** Standard Minecraft 64x32 armor texture UV layouts (all 4 armor regions). */
export const ARMOR_UV_LAYOUTS: {
  head: BoxUVLayout;
  body: BoxUVLayout;
  rightArm: BoxUVLayout;
  leftArm: BoxUVLayout;
  rightLeg: BoxUVLayout;
  leftLeg: BoxUVLayout;
} = {
  head: makeBoxUVLayout(0, 0, 8, 8, 8),
  body: makeBoxUVLayout(16, 16, 8, 12, 4),
  rightArm: makeBoxUVLayout(40, 16, 4, 12, 4),
  leftArm: makeBoxUVLayout(40, 16, 4, 12, 4), // Minecraft mirrors rightArm onto leftArm on 64x32 sheets
  rightLeg: makeBoxUVLayout(0, 16, 4, 12, 4),
  leftLeg: makeBoxUVLayout(0, 16, 4, 12, 4),
};

export function createDefaultSocketOffset(socket: EquipmentSocketId): OffsetTransform {
  if (socket === 'rightHand') {
    return { posX: 0.4, posY: -0.6, posZ: 0.8, rotX: 65, rotY: -90, rotZ: 0, scale: 1.05 };
  }
  if (socket === 'leftHand') {
    return { posX: -0.4, posY: -0.6, posZ: 0.8, rotX: 65, rotY: -90, rotZ: 0, scale: 1.05 };
  }
  if (socket === 'back') {
    return { posX: 0, posY: 0, posZ: -1.1, rotX: 0, rotY: 0, rotZ: 0, scale: 1.15 };
  }
  return { posX: 0, posY: 3.4, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 0.78 };
}

export function createDefaultWorldPropOffset(): OffsetTransform {
  // Positioned flush underneath seated thighs (`Sitting on Block` pose)
  return { posX: 0, posY: 0, posZ: -0.6, rotX: 0, rotY: 0, rotZ: 0, scale: 0.6 };
}

export function clampOffsetTransform(o: OffsetTransform): OffsetTransform {
  const c = (v: number, min: number, max: number) =>
    Math.round(Math.max(min, Math.min(max, Number.isFinite(v) ? v : 0)) * 100) / 100;
  return {
    posX: c(o.posX, -24, 24),
    posY: c(o.posY, -24, 24),
    posZ: c(o.posZ, -24, 24),
    rotX: c(o.rotX, -180, 180),
    rotY: c(o.rotY, -180, 180),
    rotZ: c(o.rotZ, -180, 180),
    scale: c(o.scale, 0.25, 2.5),
  };
}

export function createDefaultEquipmentConfig(): EquipmentConfig {
  const makeSlot = (): { armorSetId: null; enchanted: false } => ({
    armorSetId: null,
    enchanted: false,
  });
  return {
    sockets: {
      rightHand: {
        assetId: null,
        enchanted: false,
        offset: createDefaultSocketOffset('rightHand'),
      },
      leftHand: {
        assetId: null,
        enchanted: false,
        offset: createDefaultSocketOffset('leftHand'),
      },
      back: {
        assetId: null,
        enchanted: false,
        offset: createDefaultSocketOffset('back'),
      },
      head: {
        assetId: null,
        enchanted: false,
        offset: createDefaultSocketOffset('head'),
      },
    },
    armor: {
      helmet: makeSlot(),
      chestplate: makeSlot(),
      leggings: makeSlot(),
      boots: makeSlot(),
    },
    worldProp: {
      assetId: null,
      emissive: false,
      emissiveColor: '#fbbf24',
      offset: createDefaultWorldPropOffset(),
    },
  };
}

export const ARMOR_SLOT_ORDER: ArmorSlotId[] = [
  'helmet',
  'chestplate',
  'leggings',
  'boots',
];

export const SOCKET_ORDER: EquipmentSocketId[] = [
  'rightHand',
  'leftHand',
  'back',
  'head',
];

// ---------------------------------------------------------------------------
// Procedural Vanilla-Style Starter Pack Generators (Items, Armor, Blocks)
// ---------------------------------------------------------------------------

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function paintAscii16(
  rows: string[],
  palette: Record<string, string>,
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 0; y < 16; y++) {
    const row = rows[y] ?? '';
    for (let x = 0; x < 16; x++) {
      const ch = row[x];
      if (!ch || ch === '.') continue;
      const hex = palette[ch];
      if (!hex) continue;
      const [r, g, b] = hexToRgb(hex);
      setPixelRGBA(rgba, x, y, r, g, b, 255, 16);
    }
  }
  return rgba;
}

function fillRect64x32(
  rgba: Uint8ClampedArray,
  x: number,
  y: number,
  w: number,
  h: number,
  hex: string,
  alpha = 255,
): void {
  const [r, g, b] = hexToRgb(hex);
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      setPixelRGBA(rgba, px, py, r, g, b, alpha, 64);
    }
  }
}

function makeArmorSheets(
  base: string,
  highlight: string,
  dark: string,
  trim: string,
): { layer1: Uint8ClampedArray; layer2: Uint8ClampedArray } {
  const layer1 = new Uint8ClampedArray(64 * 32 * 4);
  const layer2 = new Uint8ClampedArray(64 * 32 * 4);

  // --- LAYER 1: Helmet (0..31, 0..15), Chestplate (16..55, 16..31), Boots (0..15, 25..31) ---
  // Helmet top, back, sides, brow + cheek guards (open visor over eyes/mouth!)
  fillRect64x32(layer1, 8, 0, 8, 8, base); // top
  fillRect64x32(layer1, 9, 1, 6, 6, highlight);
  fillRect64x32(layer1, 0, 8, 8, 8, base); // right
  fillRect64x32(layer1, 0, 8, 8, 2, dark);
  fillRect64x32(layer1, 16, 8, 8, 8, base); // left
  fillRect64x32(layer1, 16, 8, 8, 2, dark);
  fillRect64x32(layer1, 24, 8, 8, 8, dark); // back
  // Helmet front (8..15, 8..15): brow bar, center noseguard, cheek plates, open eyes
  fillRect64x32(layer1, 8, 8, 8, 3, base);
  fillRect64x32(layer1, 9, 8, 6, 1, trim);
  fillRect64x32(layer1, 11, 10, 2, 3, highlight); // noseguard
  fillRect64x32(layer1, 8, 11, 1, 5, dark);
  fillRect64x32(layer1, 15, 11, 1, 5, dark);

  // Chestplate Torso (16..39, 16..31): front/back/sides armored breastplate with emblem & trim
  fillRect64x32(layer1, 20, 16, 8, 4, dark); // top shoulders
  fillRect64x32(layer1, 16, 20, 24, 10, base); // front+sides+back upper/mid chest
  fillRect64x32(layer1, 21, 21, 6, 5, highlight); // front chest highlight
  fillRect64x32(layer1, 23, 22, 2, 3, trim); // center heraldic crest
  fillRect64x32(layer1, 20, 28, 8, 2, dark); // waist belt line
  fillRect64x32(layer1, 23, 28, 2, 2, trim); // belt buckle
  fillRect64x32(layer1, 32, 21, 6, 6, dark); // back plate shading

  // Chestplate Arm Pauldrons (40..55, 16..31): upper shoulder armor (top 6px of sleeve)
  fillRect64x32(layer1, 44, 16, 4, 4, highlight); // top shoulder cap
  fillRect64x32(layer1, 40, 20, 16, 5, base); // pauldron wrap
  fillRect64x32(layer1, 40, 24, 16, 1, trim); // pauldron bottom trim

  // Boots (0..15, 16..31): lower 5px of legs + sole
  fillRect64x32(layer1, 8, 16, 4, 4, dark); // boot bottom sole
  fillRect64x32(layer1, 0, 27, 16, 5, base); // boot cuff & foot
  fillRect64x32(layer1, 0, 27, 16, 1, trim); // boot top trim
  fillRect64x32(layer1, 4, 29, 4, 2, highlight); // front shin guard

  // --- LAYER 2: Leggings (Torso waist belt + upper/mid legs, stopping above boots) ---
  fillRect64x32(layer2, 16, 27, 24, 5, base); // waist hip guard
  fillRect64x32(layer2, 20, 27, 8, 2, trim); // belt trim
  fillRect64x32(layer2, 0, 20, 16, 8, base); // thigh & knee greaves
  fillRect64x32(layer2, 4, 21, 4, 5, highlight); // front thigh plates
  fillRect64x32(layer2, 4, 25, 4, 2, dark); // knee crease reinforcement

  return { layer1, layer2 };
}

export interface RawStarterPackData {
  items: { key: string; name: string; rgba: Uint8ClampedArray; emissiveHint: boolean }[];
  blocks: { key: string; name: string; rgba: Uint8ClampedArray; emissiveHint: boolean }[];
  armorSets: {
    key: string;
    name: string;
    layer1: Uint8ClampedArray;
    layer2: Uint8ClampedArray;
  }[];
}

/** Generates a complete crisp 16x16 + 64x32 vanilla-inspired starter resource pack. */
export function buildStarterPackPixels(): RawStarterPackData {
  const diamondSword = paintAscii16(
    [
      '.............ddD',
      '............dDLD',
      '...........dDLd.',
      '..........dDLd..',
      '.........dDLd...',
      '........dDLd....',
      '.......dDLd.....',
      '......dDLd......',
      '.....dDLd.......',
      '..ggdDLd........',
      '...gGGd.........',
      '....gGg.........',
      '...wWg.g........',
      '..wW............',
      '.gW.............',
      'gG..............',
    ],
    {
      d: '#0284c7',
      D: '#38bdf8',
      L: '#bae6fd',
      g: '#0f766e',
      G: '#14b8a6',
      w: '#6b3e1f',
      W: '#92582c',
    },
  );

  const netheritePickaxe = paintAscii16(
    [
      '.......nnnnn....',
      '......nNNNNnn...',
      '.....nNLLNNNnn..',
      '...........nNNn.',
      '..........wWnNNn',
      '.........wW..nNn',
      '........wW...nNn',
      '.......wW.....nn',
      '......wW........',
      '.....wW.........',
      '....wW..........',
      '...wW...........',
      '..wW............',
      '.gW.............',
      'gG..............',
      '................',
    ],
    {
      n: '#27242c',
      N: '#47424f',
      L: '#787182',
      w: '#5c3419',
      W: '#8a522a',
      g: '#b45309',
      G: '#f59e0b',
    },
  );

  const goldenAxe = paintAscii16(
    [
      '........gggg....',
      '.......gGLLGg...',
      '......gGLGGLGg..',
      '......gGGGGGLg..',
      '.......ggwWGGg..',
      '........wW.gg...',
      '.......wW.......',
      '......wW........',
      '.....wW.........',
      '....wW..........',
      '...wW...........',
      '..wW............',
      '.wW.............',
      'wW..............',
      '................',
      '................',
    ],
    {
      g: '#b45309',
      G: '#f59e0b',
      L: '#fef08a',
      w: '#6b3e1f',
      W: '#9a5f32',
    },
  );

  const emeraldTotem = paintAscii16(
    [
      '.....gggggg.....',
      '....gGLLLLGg....',
      '....gGEEEEGg....',
      '....gEGGGGeg....',
      '..gggGLLLLGggg..',
      '.gGLLGGGGGGLLGg.',
      '..ggGGLGGLGGgg..',
      '....gGGGGGGg....',
      '....gGLLLLGg....',
      '....gGGGGGGg....',
      '.....gGGGGg.....',
      '.....gGLLGg.....',
      '......gGGg......',
      '......gggg......',
      '................',
      '................',
    ],
    {
      g: '#b45309',
      G: '#eab308',
      L: '#fef08a',
      E: '#10b981',
      e: '#047857',
    },
  );

  const soulLantern = paintAscii16(
    [
      '.......mm.......',
      '......mMMm......',
      '.......mm.......',
      '.....mmmmmm.....',
      '....mMMMMMMm....',
      '....mCCLLCCm....',
      '....mCLLLLCm....',
      '....mCLLLLCm....',
      '....mCCLLCCm....',
      '....mCCCCCCm....',
      '....mMMMMMMm....',
      '.....mmmmmm.....',
      '................',
      '................',
      '................',
      '................',
    ],
    {
      m: '#1e293b',
      M: '#475569',
      C: '#06b6d4',
      L: '#a5f3fc',
    },
  );

  const amethystStaff = paintAscii16(
    [
      '...........ppP..',
      '..........pPLLP.',
      '.........pPLLLP.',
      '.........pPPPLp.',
      '........ggPPPp..',
      '.......gGGgpp...',
      '......wWgg......',
      '.....wW.........',
      '....wW..........',
      '...wW...........',
      '..wW............',
      '.wW.............',
      'gW..............',
      'G...............',
      '................',
      '................',
    ],
    {
      p: '#7e22ce',
      P: '#a855f7',
      L: '#f3e8ff',
      g: '#b45309',
      G: '#f59e0b',
      w: '#4a2b14',
      W: '#784824',
    },
  );

  // Blocks (16x16 seamless tile textures)
  const oakPlanks = paintAscii16(
    [
      'bbbbbbbbbbbbbbbb',
      'lLLlLLlLllLLlLLl',
      'mMMmMMmMmmMMmMMm',
      'mMMdMMmMdmMMdMMm',
      'bbbbbbbbbbbbbbbb',
      'LLlLLlLllLLlLLlL',
      'MMmMMmMmmMMmMMmM',
      'MMdMMmMdmMMdMMmM',
      'bbbbbbbbbbbbbbbb',
      'lLLlLLlLllLLlLLl',
      'mMMmMMmMmmMMmMMm',
      'dMMmMMdMdmMMmMMd',
      'bbbbbbbbbbbbbbbb',
      'LLlLLlLllLLlLLlL',
      'MMmMMmMmmMMmMMmM',
      'MMdMMmMdmMMdMMmM',
    ],
    {
      b: '#6b4926',
      d: '#805931',
      m: '#9c7140',
      M: '#ad7f4a',
      l: '#bd8f56',
      L: '#c99b60',
    },
  );

  const mossyStone = paintAscii16(
    [
      'ddmmmmddGGmmdddd',
      'dmmLLmmGGgmmmmmd',
      'mmLLLLmgggmmLLmd',
      'dmmmmmddddmmmmdd',
      'ddddGGdddddddddd',
      'mmddggmmmmddmmmm',
      'mLLmggmLLmdmmLLm',
      'mmmmddmmmmddmmmm',
      'ddddddddddddGGdd',
      'mmmmddmmmmddggmm',
      'mLLmddmLLmdmggLm',
      'mmmmGGmmmmddmmmm',
      'ddddggdddddddddd',
      'ddmmmmmmddmmmmmd',
      'dmLLmmmmGGmmLLmd',
      'ddddddddggdddddd',
    ],
    {
      d: '#475569',
      m: '#64748b',
      L: '#94a3b8',
      g: '#15803d',
      G: '#4ade80',
    },
  );

  const glowstoneBlock = paintAscii16(
    [
      'bbGGGGbbGGLLGGbb',
      'bGLLLLGGLLWWLLGb',
      'GLLWWLLGLWWWWLLG',
      'GLLWWLLGGLLLLGGb',
      'bGLLLLGGbbGGbbGb',
      'bbGGGGbbGLLLLGGb',
      'bGLLGGbbLLWWLLGb',
      'GLLWWLLGLLWWLLGG',
      'GLLWWLLGGLLLLGGb',
      'bGLLLLGGbbGGGGbb',
      'bbGGGGbbGLLLLGGb',
      'bGLLLLGGLLWWLLGb',
      'GLLWWLLGLWWWWLLG',
      'GLLWWLLGGLLLLGGb',
      'bGLLLLGGbbGGbbGb',
      'bbGGGGbbGGLLGGbb',
    ],
    {
      b: '#92400e',
      G: '#f59e0b',
      L: '#fde047',
      W: '#fef9c3',
    },
  );

  const amethystBlock = paintAscii16(
    [
      'ddPPPPddPPPPPPdd',
      'dPPLLLPPPLLLPPPd',
      'PPLWWLPPPLWWLPPd',
      'PPLLLLPPPLLLPPdd',
      'dPPPPPddPPPPPPdP',
      'ddPPPPPPddPPPPPP',
      'PPPLLLPPPPLLLPPd',
      'PPLWWLPPPLWWLPPd',
      'PPLLLLPPPLLLLPPd',
      'dPPPPPddPPPPPPdd',
      'ddPPPPPPddPPPPPP',
      'dPPLLLPPPPLLLPPd',
      'PPLWWLPPPLWWLPPd',
      'PPLLLLPPPLLLPPdd',
      'dPPPPPddPPPPPPdd',
      'ddPPPPddPPPPPPdd',
    ],
    {
      d: '#581c87',
      P: '#9333ea',
      L: '#d8b4fe',
      W: '#faf5ff',
    },
  );

  const diamondArmor = makeArmorSheets('#22d3ee', '#a5f3fc', '#0e7490', '#38bdf8');
  const netheriteArmor = makeArmorSheets('#3f3a47', '#6b6378', '#221f27', '#f59e0b');
  const goldenArmor = makeArmorSheets('#eab308', '#fef08a', '#a16207', '#ef4444');

  return {
    items: [
      { key: 'diamond_sword', name: 'Diamond Sword', rgba: diamondSword, emissiveHint: false },
      { key: 'netherite_pickaxe', name: 'Netherite Pickaxe', rgba: netheritePickaxe, emissiveHint: false },
      { key: 'golden_axe', name: 'Golden Axe', rgba: goldenAxe, emissiveHint: false },
      { key: 'emerald_totem', name: 'Emerald Totem', rgba: emeraldTotem, emissiveHint: false },
      { key: 'soul_lantern', name: 'Soul Lantern', rgba: soulLantern, emissiveHint: true },
      { key: 'amethyst_staff', name: 'Amethyst Staff', rgba: amethystStaff, emissiveHint: true },
    ],
    blocks: [
      { key: 'oak_planks', name: 'Oak Planks', rgba: oakPlanks, emissiveHint: false },
      { key: 'mossy_stone', name: 'Mossy Stone', rgba: mossyStone, emissiveHint: false },
      { key: 'glowstone', name: 'Glowstone Lamp', rgba: glowstoneBlock, emissiveHint: true },
      { key: 'amethyst_block', name: 'Amethyst Block', rgba: amethystBlock, emissiveHint: true },
    ],
    armorSets: [
      { key: 'diamond', name: 'Diamond', ...diamondArmor },
      { key: 'netherite', name: 'Netherite', ...netheriteArmor },
      { key: 'gold', name: 'Royal Gold', ...goldenArmor },
    ],
  };
}
