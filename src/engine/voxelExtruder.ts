import * as THREE from 'three';
import { getPixelRGBA } from './minecraftUVs';
import { computeLimbSkinWeights } from './poseMath';
import type { BoxUVLayout, VoxelMeshData } from './types';

/** 1 Minecraft pixel = 1/16 world unit (0.0625 m -> 32px tall character = 2.0 m) */
export const PIXEL_SIZE = 1 / 16;

/**
 * Shell Y-slice boundary indices for 12px bendable limbs (torso, arms, legs)
 * where vertical greedy merging is prevented so outer 3D sleeves, pants, and
 * jackets keep crisp horizontal edge loops around the elbow, knee, and waist joints.
 * (Shell indices 1..12 cover -6px..+6px, with boundary 7 at y = 0 exact joint midpoint.)
 */
export const BENDABLE_LIMB_SPLIT_Y_INDICES: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

export const DEFAULT_JOINT_BLEND_HALF_WIDTH = 1.65 * PIXEL_SIZE;

export interface VoxelExtrudeOptions {
  /** Shell Y boundary indices that greedy vertical merges must not cross. */
  splitYIndices?: readonly number[];
}

export interface LimbSkinBindingOptions {
  /** Rest-pose joint Y in limb-local meters (default 0 = midpoint of 12px limb). */
  jointY?: number;
  /** Half-width of smoothstep skinning blend band in meters. */
  blendHalfWidth?: number;
  /**
   * When false (arms/legs), bone 0 = upper (+Y) and bone 1 = lower (-Y).
   * When true (torso), bone 0 = lowerTorso (-Y) and bone 1 = upperTorso (+Y).
   */
  invertBoneOrder?: boolean;
  /** Rest-pose translation [x, y, z] into avatar root space applied after weight computation. */
  restOffset?: [number, number, number];
}

const ALPHA_THRESHOLD = 128;

/** Packs an sRGB RGB triple into a positive 24-bit integer (> 0 for occupied, 0 = empty). */
function packColorKey(r: number, g: number, b: number): number {
  return (1 << 24) | ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
}

/** Converts an 8-bit sRGB channel (0..255) to linear float (0..1) for Three.js vertex colors. */
export function srgbByteToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

interface ShellVolume {
  nx: number; // W + 2
  ny: number; // H + 2
  nz: number; // D + 2
  cells: Uint32Array; // 0 = empty, non-zero = packColorKey(r, g, b)
}

/**
 * Builds a watertight 3D voxel shell volume of dimensions (W+2) x (H+2) x (D+2)
 * wrapping an inner body cuboid (W x H x D).
 *
 * - Interior cells [1..W] x [1..H] x [1..D] remain empty (occupied by inner mesh).
 * - The 6 outer slabs map pixel-for-pixel from the Minecraft outer-layer UV faces.
 * - The 12 edge strips and 8 corner cells are automatically stitched whenever
 *   adjacent face boundary pixels are both opaque, eliminating corner notches
 *   and producing crisp, solid 3D hair, headphones, hoods, and collars.
 */
export function buildOuterShellVolume(
  rgba: Uint8ClampedArray,
  layout: BoxUVLayout,
): ShellVolume {
  const { w: W, h: H, d: D } = layout;
  const nx = W + 2;
  const ny = H + 2;
  const nz = D + 2;
  const cells = new Uint32Array(nx * ny * nz);

  const idx = (x: number, y: number, z: number) => (y * nz + z) * nx + x;

  const sampleKey = (u: number, v: number): number => {
    const [r, g, b, a] = getPixelRGBA(rgba, u, v);
    if (a < ALPHA_THRESHOLD) return 0;
    return packColorKey(r, g, b);
  };

  // 1. Front (+Z -> z = D + 1): px 0..W-1 => x = 1..W, py 0..H-1 => y = H..1
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const k = sampleKey(layout.front.x + px, layout.front.y + py);
      if (k) cells[idx(1 + px, H - py, D + 1)] = k;
    }
  }

  // 2. Back (-Z -> z = 0): px 0..W-1 => x = W..1, py 0..H-1 => y = H..1
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const k = sampleKey(layout.back.x + px, layout.back.y + py);
      if (k) cells[idx(W - px, H - py, 0)] = k;
    }
  }

  // 3. Right (-X -> x = 0, character's right): px 0..D-1 => z = 1..D, py 0..H-1 => y = H..1
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < D; px++) {
      const k = sampleKey(layout.right.x + px, layout.right.y + py);
      if (k) cells[idx(0, H - py, 1 + px)] = k;
    }
  }

  // 4. Left (+X -> x = W + 1, character's left): px 0..D-1 => z = D..1, py 0..H-1 => y = H..1
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < D; px++) {
      const k = sampleKey(layout.left.x + px, layout.left.y + py);
      if (k) cells[idx(W + 1, H - py, D - px)] = k;
    }
  }

  // 5. Top (+Y -> y = H + 1): px 0..W-1 => x = 1..W, py 0..D-1 => z = 1..D
  for (let py = 0; py < D; py++) {
    for (let px = 0; px < W; px++) {
      const k = sampleKey(layout.top.x + px, layout.top.y + py);
      if (k) cells[idx(1 + px, H + 1, 1 + py)] = k;
    }
  }

  // 6. Bottom (-Y -> y = 0): px 0..W-1 => x = 1..W, py 0..D-1 => z = D..1
  for (let py = 0; py < D; py++) {
    for (let px = 0; px < W; px++) {
      const k = sampleKey(layout.bottom.x + px, layout.bottom.y + py);
      if (k) cells[idx(1 + px, 0, D - py)] = k;
    }
  }

  // Stitch the 12 edge strips where both neighboring face pixels are opaque
  // Vertical edges (x in {0, W+1}, z in {0, D+1}, y in 1..H)
  for (let y = 1; y <= H; y++) {
    const xEdges: [number, number][] = [
      [0, 1],
      [W + 1, W],
    ];
    const zEdges: [number, number][] = [
      [0, 1],
      [D + 1, D],
    ];
    for (const [xe, xi] of xEdges) {
      for (const [ze, zi] of zEdges) {
        const kZ = cells[idx(xi, y, ze)];
        const kX = cells[idx(xe, y, zi)];
        if (kZ && kX) {
          cells[idx(xe, y, ze)] = kZ; // Front/Back color takes priority at vertical corner
        }
      }
    }
  }

  // Horizontal X-aligned edges (y in {0, H+1}, z in {0, D+1}, x in 1..W)
  for (let x = 1; x <= W; x++) {
    const yEdges: [number, number][] = [
      [0, 1],
      [H + 1, H],
    ];
    const zEdges: [number, number][] = [
      [0, 1],
      [D + 1, D],
    ];
    for (const [ye, yi] of yEdges) {
      for (const [ze, zi] of zEdges) {
        const kZ = cells[idx(x, yi, ze)];
        const kY = cells[idx(x, ye, zi)];
        if (kZ && kY) {
          cells[idx(x, ye, ze)] = kZ;
        }
      }
    }
  }

  // Horizontal Z-aligned edges (x in {0, W+1}, y in {0, H+1}, z in 1..D)
  for (let z = 1; z <= D; z++) {
    const xEdges: [number, number][] = [
      [0, 1],
      [W + 1, W],
    ];
    const yEdges: [number, number][] = [
      [0, 1],
      [H + 1, H],
    ];
    for (const [xe, xi] of xEdges) {
      for (const [ye, yi] of yEdges) {
        const kX = cells[idx(xe, yi, z)];
        const kY = cells[idx(xi, ye, z)];
        if (kX && kY) {
          cells[idx(xe, ye, z)] = kX;
        }
      }
    }
  }

  // Stitch the 8 corners where at least 2 adjacent edge cells are filled
  for (const [xe, xi] of [
    [0, 1],
    [W + 1, W],
  ] as [number, number][]) {
    for (const [ye, yi] of [
      [0, 1],
      [H + 1, H],
    ] as [number, number][]) {
      for (const [ze, zi] of [
        [0, 1],
        [D + 1, D],
      ] as [number, number][]) {
        const c1 = cells[idx(xi, ye, ze)];
        const c2 = cells[idx(xe, yi, ze)];
        const c3 = cells[idx(xe, ye, zi)];
        const present = (c1 ? 1 : 0) + (c2 ? 1 : 0) + (c3 ? 1 : 0);
        if (present >= 2) {
          cells[idx(xe, ye, ze)] = c2 || c1 || c3;
        }
      }
    }
  }

  return { nx, ny, nz, cells };
}

/**
 * Generates non-uniform axis boundary coordinates for a shell of inner size N
 * and adjustable outer extrusion thickness `extrusionDepth` (in Minecraft voxel units, e.g. 0.4..1.0).
 *
 * Returns array of length N + 3:
 *  coord[0]     = -N/2 - gap - extrusionDepth  (outer boundary of -side slab)
 *  coord[1]     = -N/2 - gap                   (inner boundary of -side slab, flush outside inner box)
 *  coord[1..N+1]= -N/2 .. +N/2                 (interior 1-pixel divisions)
 *  coord[N+1]   = +N/2 + gap                   (inner boundary of +side slab)
 *  coord[N+2]   = +N/2 + gap + extrusionDepth  (outer boundary of +side slab)
 */
export function buildShellAxisCoords(
  innerCount: number,
  extrusionDepth: number,
  pixelSize = PIXEL_SIZE,
): Float32Array {
  const coords = new Float32Array(innerCount + 3);
  const half = innerCount * 0.5;
  // Tiny clearance prevents Z-fighting on inner back faces while remaining visually watertight
  const clearance = 0.015;
  const depth = Math.max(0.15, Math.min(1.5, extrusionDepth));

  coords[0] = (-half - clearance - depth) * pixelSize;
  coords[1] = (-half - clearance) * pixelSize;
  for (let i = 1; i < innerCount; i++) {
    coords[1 + i] = (-half + i) * pixelSize;
  }
  coords[innerCount + 1] = (half + clearance) * pixelSize;
  coords[innerCount + 2] = (half + clearance + depth) * pixelSize;
  return coords;
}

/**
 * Runs 3D Neighbor-Culled Greedy Meshing over the outer voxel shell volume.
 *
 * For each of the 3 principal axes (X, Y, Z) and both face polarities (+1, -1):
 *  - Computes a 2D slice mask of visible exposed faces (where cell A is occupied
 *    and neighbor B along normal is empty).
 *  - Greedily merges contiguous rectangles of identical packed RGB color.
 *  - Emits exact outward-wound quads with hard flat normals and linear vertex colors
 *    (zero UV bleeding on extruded side walls!).
 */
export function generateVoxelOuterMeshData(
  rgba: Uint8ClampedArray,
  layout: BoxUVLayout,
  extrusionDepth: number,
  pixelSize = PIXEL_SIZE,
  options?: VoxelExtrudeOptions,
): VoxelMeshData {
  const volume = buildOuterShellVolume(rgba, layout);
  const { nx, ny, nz, cells } = volume;
  const splitYSet =
    options?.splitYIndices && options.splitYIndices.length > 0
      ? new Set(options.splitYIndices)
      : null;

  // Count occupied shell voxels
  let voxelCount = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 0) voxelCount++;
  }

  if (voxelCount === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      colors: new Float32Array(0),
      indices: new Uint32Array(0),
      voxelCount: 0,
      quadCount: 0,
    };
  }

  const dims = [nx, ny, nz];
  const axisCoords = [
    buildShellAxisCoords(layout.w, extrusionDepth, pixelSize),
    buildShellAxisCoords(layout.h, extrusionDepth, pixelSize),
    buildShellAxisCoords(layout.d, extrusionDepth, pixelSize),
  ];

  const getCell = (x: number, y: number, z: number): number => {
    if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return 0;
    return cells[(y * nz + z) * nx + x];
  };

  const posList: number[] = [];
  const normList: number[] = [];
  const colList: number[] = [];
  const idxList: number[] = [];
  let quadCount = 0;

  // Sweep each axis d in {0: X, 1: Y, 2: Z}
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const dimD = dims[d];
    const dimU = dims[u];
    const dimV = dims[v];

    // Mask stores signed packed color: +color for +d face, -color for -d face
    const mask = new Int32Array(dimU * dimV);
    const coord = [0, 0, 0];

    // Slice plane s ranges from 0..dimD (boundary between cell s-1 and cell s)
    for (let s = 0; s <= dimD; s++) {
      let hasFaces = false;
      for (let iv = 0; iv < dimV; iv++) {
        for (let iu = 0; iu < dimU; iu++) {
          coord[u] = iu;
          coord[v] = iv;

          coord[d] = s - 1;
          const backCell = s > 0 ? getCell(coord[0], coord[1], coord[2]) : 0;

          coord[d] = s;
          const frontCell = s < dimD ? getCell(coord[0], coord[1], coord[2]) : 0;

          let faceVal = 0;
          if (backCell !== 0 && frontCell === 0) {
            faceVal = backCell; // Exposed face pointing +d
            hasFaces = true;
          } else if (backCell === 0 && frontCell !== 0) {
            faceVal = -frontCell; // Exposed face pointing -d
            hasFaces = true;
          }
          mask[iv * dimU + iu] = faceVal;
        }
      }

      if (!hasFaces) continue;

      // 2D Greedy Meshing over the slice mask
      for (let iv = 0; iv < dimV; iv++) {
        for (let iu = 0; iu < dimU; ) {
          const val = mask[iv * dimU + iu];
          if (val === 0) {
            iu++;
            continue;
          }

          // Compute maximal run width along U (stop at Y joint-zone split planes when U is Y)
          let width = 1;
          while (iu + width < dimU && mask[iv * dimU + (iu + width)] === val) {
            if (u === 1 && splitYSet && splitYSet.has(iu + width)) {
              break;
            }
            width++;
          }

          // Compute maximal height along V (stop at Y joint-zone split planes when V is Y)
          let height = 1;
          outerLoop: while (iv + height < dimV) {
            if (v === 1 && splitYSet && splitYSet.has(iv + height)) {
              break;
            }
            for (let k = 0; k < width; k++) {
              if (mask[(iv + height) * dimU + (iu + k)] !== val) {
                break outerLoop;
              }
            }
            height++;
          }

          // Clear merged cells from mask
          for (let h = 0; h < height; h++) {
            for (let k = 0; k < width; k++) {
              mask[(iv + h) * dimU + (iu + k)] = 0;
            }
          }

          // Emit quad with exact non-uniform shell coordinates
          const isPositive = val > 0;
          const colorKey = isPositive ? val : -val;
          const rLin = srgbByteToLinear((colorKey >> 16) & 0xff);
          const gLin = srgbByteToLinear((colorKey >> 8) & 0xff);
          const bLin = srgbByteToLinear(colorKey & 0xff);

          const pD = axisCoords[d][s];
          const u0 = axisCoords[u][iu];
          const u1 = axisCoords[u][iu + width];
          const v0 = axisCoords[v][iv];
          const v1 = axisCoords[v][iv + height];

          const corners: [number, number, number][] = [
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
            [0, 0, 0],
          ];
          // Corner 0: (u0, v0), Corner 1: (u1, v0), Corner 2: (u1, v1), Corner 3: (u0, v1)
          const uVals = [u0, u1, u1, u0];
          const vVals = [v0, v0, v1, v1];
          for (let c = 0; c < 4; c++) {
            corners[c][d] = pD;
            corners[c][u] = uVals[c];
            corners[c][v] = vVals[c];
          }

          const normal: [number, number, number] = [0, 0, 0];
          normal[d] = isPositive ? 1 : -1;

          // Directional micro-AO + cavity darkening on inner-facing walls
          // gives extruded 3D voxel edges unmistakable trailer-style tactile depth
          const isInnerFacingWall =
            (s === 1 && !isPositive) || (s === dimD - 1 && isPositive);
          let shadeMul = 1.0;
          if (isInnerFacingWall) {
            shadeMul = 0.76;
          } else if (d === 1 && !isPositive) {
            shadeMul = 0.82; // Undersides of hair bangs, headphones & sleeves
          } else if (d === 1 && isPositive) {
            shadeMul = 1.03; // Top voxel bevel catch-light
          } else if (d === 0) {
            shadeMul = 0.95; // Left/right side faces
          }

          const baseVertex = posList.length / 3;
          for (let c = 0; c < 4; c++) {
            posList.push(corners[c][0], corners[c][1], corners[c][2]);
            normList.push(normal[0], normal[1], normal[2]);
            colList.push(rLin * shadeMul, gLin * shadeMul, bLin * shadeMul);
          }

          // Cross product of (u-axis) x (v-axis) is always +d because (d, (d+1)%3, (d+2)%3) is cyclic right-handed!
          if (isPositive) {
            idxList.push(
              baseVertex,
              baseVertex + 1,
              baseVertex + 2,
              baseVertex,
              baseVertex + 2,
              baseVertex + 3,
            );
          } else {
            idxList.push(
              baseVertex,
              baseVertex + 2,
              baseVertex + 1,
              baseVertex,
              baseVertex + 3,
              baseVertex + 2,
            );
          }

          quadCount++;
          iu += width;
        }
      }
    }
  }

  return {
    positions: new Float32Array(posList),
    normals: new Float32Array(normList),
    colors: new Float32Array(colList),
    indices: new Uint32Array(idxList),
    voxelCount,
    quadCount,
  };
}

/**
 * Converts pure VoxelMeshData into a Three.js BufferGeometry with vertex colors & bounding spheres.
 */
export function buildVoxelBufferGeometry(data: VoxelMeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Creates a crisp, pixel-accurate inner body box BufferGeometry mapped to exact Minecraft 64x64 UVs.
 * Uses subtle half-pixel epsilon inset or exact texel coordinates with NearestFilter so there is zero UV bleed.
 */
export function buildInnerPartBoxGeometry(
  layout: BoxUVLayout,
  pixelSize = PIXEL_SIZE,
): THREE.BufferGeometry {
  const { w, h, d } = layout;
  const geom = new THREE.BoxGeometry(w * pixelSize, h * pixelSize, d * pixelSize);
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;

  // BoxGeometry face order in Three.js:
  // 0: +X (character's Left), 1: -X (character's Right), 2: +Y (Top), 3: -Y (Bottom), 4: +Z (Front), 5: -Z (Back)
  const setFaceUV = (
    faceIndex: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    flipY = false,
  ) => {
    const texSize = 64;
    // Tiny inset keeps NearestFilter firmly inside the target texel even at oblique grazing angles
    const eps = 0.0005;
    const u0 = rx / texSize + eps;
    const u1 = (rx + rw) / texSize - eps;
    const vTop = 1 - ry / texSize - eps;
    const vBot = 1 - (ry + rh) / texSize + eps;

    const v0 = flipY ? vBot : vTop;
    const v1 = flipY ? vTop : vBot;

    const base = faceIndex * 4;
    // Three.js BoxGeometry quad vertex order: top-left, top-right, bottom-left, bottom-right
    uvAttr.setXY(base + 0, u0, v0);
    uvAttr.setXY(base + 1, u1, v0);
    uvAttr.setXY(base + 2, u0, v1);
    uvAttr.setXY(base + 3, u1, v1);
  };

  setFaceUV(0, layout.left.x, layout.left.y, layout.left.w, layout.left.h);
  setFaceUV(1, layout.right.x, layout.right.y, layout.right.w, layout.right.h);
  setFaceUV(2, layout.top.x, layout.top.y, layout.top.w, layout.top.h);
  setFaceUV(3, layout.bottom.x, layout.bottom.y, layout.bottom.w, layout.bottom.h, true);
  setFaceUV(4, layout.front.x, layout.front.y, layout.front.w, layout.front.h);
  setFaceUV(5, layout.back.x, layout.back.y, layout.back.w, layout.back.h);

  uvAttr.needsUpdate = true;
  return geom;
}

/**
 * Attaches unified 2-bone `skinIndex` and `skinWeight` attributes to any limb geometry
 * (inner subdivided mesh, 3D extruded outer voxel shell, or future armor mesh) using
 * the exact same continuous analytical Hermite smoothstep function `computeLimbSkinWeights`.
 *
 * Optionally translates vertices into rest-pose avatar root space after weight computation
 * so `SkinnedMesh` instances can stay cleanly at origin under `DetachedBindMode`.
 */
export function attachLimbSkinAttributes(
  geometry: THREE.BufferGeometry,
  options: LimbSkinBindingOptions = {},
): THREE.BufferGeometry {
  const jointY = options.jointY ?? 0;
  const blendHalfWidth = options.blendHalfWidth ?? DEFAULT_JOINT_BLEND_HALF_WIDTH;
  const invertBoneOrder = options.invertBoneOrder ?? false;

  const posAttr = geometry.attributes.position as THREE.BufferAttribute | undefined;
  const count = posAttr ? posAttr.count : 0;

  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const localY = posAttr!.getY(i);
    const { upperWeight, lowerWeight } = computeLimbSkinWeights(
      localY,
      jointY,
      blendHalfWidth,
    );
    const base = i * 4;
    skinIndices[base] = 0;
    skinIndices[base + 1] = 1;
    skinIndices[base + 2] = 0;
    skinIndices[base + 3] = 0;

    if (invertBoneOrder) {
      // Torso: bone 0 = lowerTorso (-Y), bone 1 = upperTorso (+Y)
      skinWeights[base] = lowerWeight;
      skinWeights[base + 1] = upperWeight;
    } else {
      // Arms & Legs: bone 0 = upperArm/thigh (+Y), bone 1 = forearm/shin (-Y)
      skinWeights[base] = upperWeight;
      skinWeights[base + 1] = lowerWeight;
    }
    skinWeights[base + 2] = 0;
    skinWeights[base + 3] = 0;
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  if (options.restOffset) {
    geometry.translate(
      options.restOffset[0],
      options.restOffset[1],
      options.restOffset[2],
    );
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Converts greedy-meshed 3D outer voxel data into a bendable skinned BufferGeometry
 * whose vertices share the exact bone weights of the inner subdivided limb.
 */
export function buildSkinnedVoxelBufferGeometry(
  data: VoxelMeshData,
  options: LimbSkinBindingOptions = {},
): THREE.BufferGeometry {
  const geometry = buildVoxelBufferGeometry(data);
  return attachLimbSkinAttributes(geometry, options);
}

/**
 * Creates a vertically subdivided bendable inner limb BufferGeometry (`heightSegments = 24`
 * = 0.5px resolution across 12px limbs) with pixel-accurate 64x64 Minecraft UV interpolation
 * and smooth 2-bone skinning weights for clean 0°–135° elbow, knee, and waist bending.
 */
export function buildBendableInnerPartGeometry(
  layout: BoxUVLayout,
  options: LimbSkinBindingOptions & { heightSegments?: number; pixelSize?: number } = {},
): THREE.BufferGeometry {
  const pixelSize = options.pixelSize ?? PIXEL_SIZE;
  const heightSegments = options.heightSegments ?? 24;
  const { w, h, d } = layout;

  const geom = new THREE.BoxGeometry(
    w * pixelSize,
    h * pixelSize,
    d * pixelSize,
    1,
    heightSegments,
    1,
  );
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;

  const texSize = 64;
  const eps = 0.0005;
  const sideVerts = 2 * (heightSegments + 1);

  const remapRange = (
    startVert: number,
    vertCount: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    flipY = false,
  ) => {
    const u0 = rx / texSize + eps;
    const u1 = (rx + rw) / texSize - eps;
    const vTop = 1 - ry / texSize - eps;
    const vBot = 1 - (ry + rh) / texSize + eps;
    const v0 = flipY ? vBot : vTop;
    const v1 = flipY ? vTop : vBot;

    for (let i = startVert; i < startVert + vertCount; i++) {
      const uNorm = uvAttr.getX(i);
      const vNorm = uvAttr.getY(i);
      uvAttr.setXY(i, u0 + uNorm * (u1 - u0), v1 + vNorm * (v0 - v1));
    }
  };

  // Three.js BoxGeometry vertex layout:
  // 0: +X (Left), 1: -X (Right), 2: +Y (Top), 3: -Y (Bottom), 4: +Z (Front), 5: -Z (Back)
  remapRange(0, sideVerts, layout.left.x, layout.left.y, layout.left.w, layout.left.h);
  remapRange(sideVerts, sideVerts, layout.right.x, layout.right.y, layout.right.w, layout.right.h);
  remapRange(2 * sideVerts, 4, layout.top.x, layout.top.y, layout.top.w, layout.top.h);
  remapRange(2 * sideVerts + 4, 4, layout.bottom.x, layout.bottom.y, layout.bottom.w, layout.bottom.h, true);
  remapRange(2 * sideVerts + 8, sideVerts, layout.front.x, layout.front.y, layout.front.w, layout.front.h);
  remapRange(3 * sideVerts + 8, sideVerts, layout.back.x, layout.back.y, layout.back.w, layout.back.h);

  uvAttr.needsUpdate = true;
  return attachLimbSkinAttributes(geom, options);
}

