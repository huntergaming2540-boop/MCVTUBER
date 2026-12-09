import * as THREE from 'three';
import {
  createDefaultPropsTransforms,
  sanitizePropsTransforms,
  type PropTransformAdjustment,
} from './propAdjustMath';
import {
  computeCapeTargetAngles,
  createSpringState,
  stepSpringDamper,
  type SpringState,
} from './propPhysics';
import type {
  AvatarPropsConfig,
  BackPropId,
  FacePropId,
  HandPropId,
  HeadPropId,
} from './types';
import { PIXEL_SIZE } from './voxelExtruder';

interface VoxelBoxSpec {
  x: number; // center in voxel units
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
}

/**
 * Merges a list of crisp colored voxel boxes into a single shadow-casting BufferGeometry
 * with sRGB-to-Linear vertex colors so accessories share the avatar's cinematic PBR + Fresnel material!
 */
function buildMergedVoxelPropGeometry(boxes: VoxelBoxSpec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpColor = new THREE.Color();
  let vertOffset = 0;

  for (const b of boxes) {
    const geo = new THREE.BoxGeometry(b.w * PIXEL_SIZE, b.h * PIXEL_SIZE, b.d * PIXEL_SIZE);
    geo.translate(b.x * PIXEL_SIZE, b.y * PIXEL_SIZE, b.z * PIXEL_SIZE);
    tmpColor.set(b.color); // Three.js converts CSS hex sRGB -> linear automatically

    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }

    const idx = geo.index;
    if (idx) {
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertOffset);
      }
    }
    vertOffset += posAttr.count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

function buildCrownGeometry(): THREE.BufferGeometry {
  const gold = '#f5b82e';
  const goldDark = '#c98a14';
  const ruby = '#f43f5e';
  const emerald = '#10b981';
  const boxes: VoxelBoxSpec[] = [
    // Base circlet ring sitting cleanly above the 3D outer Hat layer
    { x: 0, y: 0.6, z: 4.3, w: 9.2, h: 1.2, d: 0.9, color: goldDark },
    { x: 0, y: 0.6, z: -4.3, w: 9.2, h: 1.2, d: 0.9, color: goldDark },
    { x: -4.3, y: 0.6, z: 0, w: 0.9, h: 1.2, d: 7.7, color: goldDark },
    { x: 4.3, y: 0.6, z: 0, w: 0.9, h: 1.2, d: 7.7, color: goldDark },
    // Upper band
    { x: 0, y: 1.5, z: 4.3, w: 9.0, h: 0.8, d: 0.8, color: gold },
    { x: 0, y: 1.5, z: -4.3, w: 9.0, h: 0.8, d: 0.8, color: gold },
    { x: -4.3, y: 1.5, z: 0, w: 0.8, h: 0.8, d: 7.8, color: gold },
    { x: 4.3, y: 1.5, z: 0, w: 0.8, h: 0.8, d: 7.8, color: gold },
    // Crown spires (front, corners, back)
    { x: 0, y: 2.5, z: 4.3, w: 1.6, h: 1.5, d: 0.8, color: gold },
    { x: -3.6, y: 2.3, z: 4.3, w: 1.3, h: 1.1, d: 0.8, color: gold },
    { x: 3.6, y: 2.3, z: 4.3, w: 1.3, h: 1.1, d: 0.8, color: gold },
    { x: 0, y: 2.3, z: -4.3, w: 1.4, h: 1.1, d: 0.8, color: gold },
    { x: -4.3, y: 2.3, z: 0, w: 0.8, h: 1.1, d: 1.4, color: gold },
    { x: 4.3, y: 2.3, z: 0, w: 0.8, h: 1.1, d: 1.4, color: gold },
    // Embedded jewels on front & sides
    { x: 0, y: 1.2, z: 4.82, w: 1.1, h: 1.1, d: 0.35, color: ruby },
    { x: -2.4, y: 1.1, z: 4.8, w: 0.8, h: 0.8, d: 0.3, color: emerald },
    { x: 2.4, y: 1.1, z: 4.8, w: 0.8, h: 0.8, d: 0.3, color: emerald },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

function buildHaloGeometry(): THREE.BufferGeometry {
  const glow = '#fde047';
  const rim = '#f59e0b';
  const boxes: VoxelBoxSpec[] = [
    { x: 0, y: 0, z: 3.6, w: 5.2, h: 0.85, d: 0.85, color: glow },
    { x: 0, y: 0, z: -3.6, w: 5.2, h: 0.85, d: 0.85, color: glow },
    { x: -3.6, y: 0, z: 0, w: 0.85, h: 0.85, d: 5.2, color: glow },
    { x: 3.6, y: 0, z: 0, w: 0.85, h: 0.85, d: 5.2, color: glow },
    // 45-degree voxel corners
    { x: -2.8, y: 0, z: 2.8, w: 1.1, h: 0.85, d: 1.1, color: rim },
    { x: 2.8, y: 0, z: 2.8, w: 1.1, h: 0.85, d: 1.1, color: rim },
    { x: -2.8, y: 0, z: -2.8, w: 1.1, h: 0.85, d: 1.1, color: rim },
    { x: 2.8, y: 0, z: -2.8, w: 1.1, h: 0.85, d: 1.1, color: rim },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

function buildCatEarsGeometry(): THREE.BufferGeometry {
  const outer = '#2b3040';
  const trim = '#3f475e';
  const innerPink = '#f472b6';
  const boxes: VoxelBoxSpec[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 3.1;
    // Outer stepped triangle ear
    boxes.push({ x: cx, y: 0.7, z: 0.4, w: 2.8, h: 1.4, d: 1.3, color: outer });
    boxes.push({ x: cx + side * 0.25, y: 1.9, z: 0.4, w: 2.0, h: 1.1, d: 1.2, color: outer });
    boxes.push({ x: cx + side * 0.45, y: 2.9, z: 0.4, w: 1.1, h: 1.0, d: 1.0, color: trim });
    // Inner pink voxel pad
    boxes.push({ x: cx + side * 0.1, y: 1.0, z: 1.05, w: 1.4, h: 1.4, d: 0.35, color: innerPink });
    boxes.push({ x: cx + side * 0.25, y: 1.95, z: 1.02, w: 0.9, h: 0.7, d: 0.3, color: innerPink });
  }
  return buildMergedVoxelPropGeometry(boxes);
}

function buildCapeGeometry(): THREE.BufferGeometry {
  // Hinged at top edge (y = 0), hangs downward to y = -15.5 px
  const primary = '#991b1b';
  const accent = '#b91c1c';
  const gold = '#f5b82e';
  const boxes: VoxelBoxSpec[] = [
    // Main crimson banner body (10px wide x 15px tall x 1px thick)
    { x: 0, y: -7.5, z: -0.5, w: 9.6, h: 15.0, d: 0.9, color: primary },
    // Center lighter heraldic stripe
    { x: 0, y: -7.2, z: -0.92, w: 3.4, h: 11.4, d: 0.25, color: accent },
    // Gold border trim top & bottom
    { x: 0, y: -0.6, z: -0.55, w: 10.0, h: 1.2, d: 1.0, color: gold },
    { x: 0, y: -14.7, z: -0.55, w: 10.0, h: 1.3, d: 1.0, color: gold },
    // Center gold diamond emblem
    { x: 0, y: -6.5, z: -1.08, w: 2.6, h: 2.6, d: 0.28, color: gold },
    { x: 0, y: -6.5, z: -1.16, w: 1.2, h: 1.2, d: 0.22, color: '#38bdf8' },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

function buildWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  // Hinged at inner shoulder root (x = 0), extends outward along `side` (+1 or -1)
  const frame = '#e2e8f0';
  const feather = '#f8fafc';
  const tip = '#7dd3fc';
  const s = side;
  const boxes: VoxelBoxSpec[] = [
    // Upper bone bar
    { x: s * 3.0, y: 1.4, z: -0.4, w: 6.0, h: 1.4, d: 0.9, color: frame },
    { x: s * 7.2, y: 2.3, z: -0.5, w: 3.6, h: 1.5, d: 0.9, color: tip },
    // Stepped voxel feathers descending down
    { x: s * 4.2, y: -0.2, z: -0.45, w: 7.4, h: 1.8, d: 0.8, color: feather },
    { x: s * 3.4, y: -2.1, z: -0.45, w: 6.0, h: 1.9, d: 0.8, color: feather },
    { x: s * 2.5, y: -4.0, z: -0.45, w: 4.4, h: 1.8, d: 0.75, color: frame },
    { x: s * 1.8, y: -5.6, z: -0.45, w: 2.8, h: 1.4, d: 0.7, color: tip },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

function buildDiamondSwordGeometry(): THREE.BufferGeometry {
  // Grip centered at origin; blade extends forward (+Z) & upward (+Y) at classic Minecraft held angle
  const wood = '#784824';
  const guard = '#0d9488';
  const guardHi = '#14b8a6';
  const diamond = '#38bdf8';
  const diamondHi = '#bae6fd';
  const boxes: VoxelBoxSpec[] = [
    // Pommel & handle
    { x: 0, y: -1.6, z: -1.2, w: 1.2, h: 1.2, d: 1.2, color: guard },
    { x: 0, y: -0.6, z: -0.3, w: 1.0, h: 1.0, d: 1.0, color: wood },
    { x: 0, y: 0.3, z: 0.6, w: 1.0, h: 1.0, d: 1.0, color: wood },
    // Crossguard
    { x: 0, y: 1.4, z: 1.5, w: 1.3, h: 3.6, d: 1.3, color: guard },
    { x: 0, y: 1.4, z: 1.5, w: 1.38, h: 1.4, d: 1.38, color: guardHi },
    // Stepped diamond blade extending diagonally forward-upward
    { x: 0, y: 2.4, z: 2.5, w: 0.85, h: 1.8, d: 1.8, color: diamond },
    { x: 0, y: 3.8, z: 3.9, w: 0.85, h: 1.8, d: 1.8, color: diamondHi },
    { x: 0, y: 5.2, z: 5.3, w: 0.85, h: 1.8, d: 1.8, color: diamond },
    { x: 0, y: 6.6, z: 6.7, w: 0.85, h: 1.8, d: 1.8, color: diamondHi },
    { x: 0, y: 8.0, z: 8.1, w: 0.85, h: 1.8, d: 1.8, color: diamond },
    { x: 0, y: 9.3, z: 9.4, w: 0.8, h: 1.4, d: 1.4, color: diamondHi },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

function buildStudioMicGeometry(): THREE.BufferGeometry {
  const body = '#1e2433';
  const ring = '#f59e0b';
  const grille = '#64748b';
  const foam = '#334155';
  const boxes: VoxelBoxSpec[] = [
    // Handle
    { x: 0, y: 0.2, z: 0.8, w: 1.1, h: 1.1, d: 3.6, color: body },
    // Amber accent collar
    { x: 0, y: 0.4, z: 2.8, w: 1.35, h: 1.35, d: 0.7, color: ring },
    // Condenser mic capsule head
    { x: 0, y: 0.6, z: 4.3, w: 2.2, h: 2.2, d: 2.4, color: foam },
    { x: 0, y: 0.6, z: 5.55, w: 1.7, h: 1.7, d: 0.4, color: grille },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

/**
 * Classic dark-rimmed rectangular voxel glasses with nose bridge & wrap-around temple arms.
 * Centered at local (0, 0, 0) = exact head center; front rims sit cleanly proud of 3D brows & hair.
 */
function buildClassicGlassesFrameGeometry(): THREE.BufferGeometry {
  const frame = '#1e2433';
  const accent = '#3b455e';
  const zFront = 4.68;
  const cy = -0.92;
  const boxes: VoxelBoxSpec[] = [
    // Nose bridge
    { x: 0, y: cy + 0.36, z: zFront, w: 1.15, h: 0.4, d: 0.42, color: accent },
  ];

  for (const side of [-1, 1]) {
    const cx = side * 2.15;
    // Top, bottom, inner, outer rectangular rim bars (frames rows 4 & 5 cleanly)
    boxes.push({ x: cx, y: cy + 1.22, z: zFront, w: 3.4, h: 0.4, d: 0.44, color: frame });
    boxes.push({ x: cx, y: cy - 1.22, z: zFront, w: 3.4, h: 0.38, d: 0.42, color: frame });
    boxes.push({ x: cx - side * 1.5, y: cy, z: zFront, w: 0.4, h: 2.52, d: 0.42, color: frame });
    boxes.push({ x: cx + side * 1.5, y: cy, z: zFront, w: 0.42, h: 2.52, d: 0.44, color: frame });
    // Corner hinge extending out to side of 3D hat layer
    boxes.push({ x: side * 4.18, y: cy + 0.88, z: zFront - 0.14, w: 1.05, h: 0.4, d: 0.52, color: accent });
    // Side temple arm wrapping cleanly back along head sides
    boxes.push({ x: side * 4.62, y: cy + 0.84, z: 1.85, w: 0.36, h: 0.38, d: 5.5, color: frame });
    // Ear hook tip
    boxes.push({ x: side * 4.62, y: cy + 0.24, z: -0.95, w: 0.36, h: 1.1, d: 0.42, color: accent });
  }
  return buildMergedVoxelPropGeometry(boxes);
}

function buildClassicGlassesLensGeometry(): THREE.BufferGeometry {
  const cy = -0.92;
  const boxes: VoxelBoxSpec[] = [
    { x: -2.15, y: cy, z: 4.64, w: 2.62, h: 2.04, d: 0.14, color: '#bae6fd' },
    { x: 2.15, y: cy, z: 4.64, w: 2.62, h: 2.04, d: 0.14, color: '#bae6fd' },
  ];
  return buildMergedVoxelPropGeometry(boxes);
}

/** Warm brushed-gold scholar round/octagonal voxel glasses. */
function buildRoundGlassesFrameGeometry(): THREE.BufferGeometry {
  const gold = '#eab308';
  const goldAccent = '#ca8a04';
  const zFront = 4.68;
  const cy = -0.92;
  const boxes: VoxelBoxSpec[] = [
    // Curved nose bridge
    { x: 0, y: cy + 0.34, z: zFront, w: 1.12, h: 0.32, d: 0.36, color: goldAccent },
  ];

  for (const side of [-1, 1]) {
    const cx = side * 2.15;
    // Sleek octagonal gold rim framing both 1px & 2px eyes cleanly
    boxes.push({ x: cx, y: cy + 1.24, z: zFront, w: 1.92, h: 0.32, d: 0.38, color: gold });
    boxes.push({ x: cx, y: cy - 1.24, z: zFront, w: 1.92, h: 0.32, d: 0.38, color: gold });
    boxes.push({ x: cx - 1.42, y: cy, z: zFront, w: 0.32, h: 1.62, d: 0.38, color: gold });
    boxes.push({ x: cx + 1.42, y: cy, z: zFront, w: 0.32, h: 1.62, d: 0.38, color: gold });
    // Refined corner bevel voxels
    boxes.push({ x: cx - 1.12, y: cy + 0.94, z: zFront, w: 0.42, h: 0.4, d: 0.38, color: goldAccent });
    boxes.push({ x: cx + 1.12, y: cy + 0.94, z: zFront, w: 0.42, h: 0.4, d: 0.38, color: goldAccent });
    boxes.push({ x: cx - 1.12, y: cy - 0.94, z: zFront, w: 0.42, h: 0.4, d: 0.38, color: goldAccent });
    boxes.push({ x: cx + 1.12, y: cy - 0.94, z: zFront, w: 0.42, h: 0.4, d: 0.38, color: goldAccent });
    // Hinge & slender gold temples
    boxes.push({ x: side * 4.06, y: cy + 0.56, z: zFront - 0.14, w: 1.18, h: 0.32, d: 0.4, color: goldAccent });
    boxes.push({ x: side * 4.62, y: cy + 0.56, z: 1.85, w: 0.3, h: 0.32, d: 5.5, color: gold });
    boxes.push({ x: side * 4.62, y: cy, z: -0.95, w: 0.3, h: 0.98, d: 0.36, color: goldAccent });
  }
  return buildMergedVoxelPropGeometry(boxes);
}

function buildRoundGlassesLensGeometry(): THREE.BufferGeometry {
  const cy = -0.92;
  const boxes: VoxelBoxSpec[] = [];
  for (const side of [-1, 1]) {
    const cx = side * 2.15;
    boxes.push({ x: cx, y: cy, z: 4.64, w: 2.5, h: 1.48, d: 0.14, color: '#fef3c7' });
    boxes.push({ x: cx, y: cy, z: 4.64, w: 1.82, h: 2.16, d: 0.14, color: '#fef3c7' });
  }
  return buildMergedVoxelPropGeometry(boxes);
}

/** Iconic dark voxel pixel sunglasses with crisp diagonal white reflection glint pixels. */
function buildPixelShadesGeometry(): THREE.BufferGeometry {
  const frame = '#0f121a';
  const lens = '#181e2c';
  const glint = '#e0f2fe';
  const glintSoft = '#7dd3fc';
  const zFront = 4.7;
  const cy = -0.88;
  const boxes: VoxelBoxSpec[] = [
    // Full-width top brow bar
    { x: 0, y: cy + 0.98, z: zFront, w: 8.85, h: 0.62, d: 0.48, color: frame },
    // Nose bridge notch
    { x: 0, y: cy + 0.62, z: zFront, w: 1.35, h: 0.5, d: 0.48, color: frame },
  ];

  for (const side of [-1, 1]) {
    const cx = side * 2.2;
    // Stepped dark shade lens blocks fully covering rows 4 & 5
    boxes.push({ x: cx, y: cy + 0.04, z: zFront, w: 3.45, h: 1.54, d: 0.46, color: lens });
    boxes.push({ x: cx, y: cy - 0.92, z: zFront, w: 2.65, h: 0.54, d: 0.46, color: frame });
    // Outer frame bevel
    boxes.push({ x: cx + side * 1.66, y: cy + 0.12, z: zFront, w: 0.44, h: 1.62, d: 0.48, color: frame });
    // Iconic diagonal pixel-art specular glint on front of lenses
    boxes.push({ x: cx - 0.85, y: cy + 0.34, z: zFront + 0.24, w: 0.52, h: 0.52, d: 0.1, color: glint });
    boxes.push({ x: cx - 0.35, y: cy - 0.18, z: zFront + 0.24, w: 0.52, h: 0.52, d: 0.1, color: glintSoft });
    boxes.push({ x: cx + 0.35, y: cy + 0.34, z: zFront + 0.24, w: 0.48, h: 0.48, d: 0.1, color: glint });
    // Thick sporty side arms
    boxes.push({ x: side * 4.62, y: cy + 0.9, z: 1.85, w: 0.42, h: 0.58, d: 5.7, color: frame });
    boxes.push({ x: side * 4.62, y: cy + 0.28, z: -0.98, w: 0.42, h: 1.0, d: 0.48, color: frame });
  }
  return buildMergedVoxelPropGeometry(boxes);
}

const BASE_HEAD_POS = new THREE.Vector3(0, 8.65 * PIXEL_SIZE, 0);
const BASE_FACE_POS = new THREE.Vector3(0, 4.0 * PIXEL_SIZE, 0);
const BASE_BACK_POS = new THREE.Vector3(0, 5.4 * PIXEL_SIZE, -2.75 * PIXEL_SIZE);
const BASE_HAND_POS = new THREE.Vector3(0, -5.0 * PIXEL_SIZE, 1.4 * PIXEL_SIZE);

/**
 * Manages optional adjustable 3D voxel accessories mounted directly onto the Minecraft avatar bones:
 * - Head props (`head`): Crown, Floating Halo, Gamer Cat Ears
 * - Face / Eyewear props (`head`): Classic Glasses, Round Glasses, Pixel Shades
 * - Back props (`upperTorso`): Spring-Physics Royal Cape, Articulated Flutter Wings
 * - Hand props (`rightForearm`): 3D Diamond Sword, Streamer Handheld Mic
 */
export class VoxelPropsManager {
  readonly headGroup = new THREE.Group();
  readonly faceGroup = new THREE.Group();
  readonly backGroup = new THREE.Group();
  readonly handGroup = new THREE.Group();

  private material: THREE.Material;
  private haloMaterial: THREE.MeshStandardMaterial;
  private glassLensMaterial: THREE.MeshStandardMaterial;

  private headMesh: THREE.Mesh | null = null;
  private faceFrameMesh: THREE.Mesh | null = null;
  private faceLensMesh: THREE.Mesh | null = null;
  private capePivot = new THREE.Group();
  private capeMesh: THREE.Mesh | null = null;
  private leftWingPivot = new THREE.Group();
  private rightWingPivot = new THREE.Group();
  private leftWingMesh: THREE.Mesh | null = null;
  private rightWingMesh: THREE.Mesh | null = null;
  private handMesh: THREE.Mesh | null = null;

  private config: AvatarPropsConfig = {
    head: 'none',
    face: 'none',
    back: 'none',
    hand: 'none',
    transforms: createDefaultPropsTransforms(),
  };

  // Spring physics states
  private capePitchSpring: SpringState = createSpringState(0.14);
  private capeRollSpring: SpringState = createSpringState(0);
  private prevTorsoRotY = 0;
  private prevPelvisY = 12 * PIXEL_SIZE;
  private elapsed = 0;

  constructor(sharedOuterMaterial: THREE.Material) {
    this.material = sharedOuterMaterial;
    this.haloMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.2,
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.55,
    });
    this.glassLensMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.15,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.4,
    });

    this.headGroup.name = 'Props_Head';
    this.headGroup.position.copy(BASE_HEAD_POS);

    this.faceGroup.name = 'Props_Face';
    this.faceGroup.position.copy(BASE_FACE_POS);

    this.backGroup.name = 'Props_Back';
    this.backGroup.position.copy(BASE_BACK_POS);
    this.backGroup.add(this.capePivot);

    this.rightWingPivot.position.set(-1.4 * PIXEL_SIZE, -1.6 * PIXEL_SIZE, -0.2 * PIXEL_SIZE);
    this.leftWingPivot.position.set(1.4 * PIXEL_SIZE, -1.6 * PIXEL_SIZE, -0.2 * PIXEL_SIZE);
    this.backGroup.add(this.rightWingPivot);
    this.backGroup.add(this.leftWingPivot);

    this.handGroup.name = 'Props_Hand';
    this.handGroup.position.copy(BASE_HAND_POS);
  }

  private applyGroupTransform(
    group: THREE.Group,
    basePos: THREE.Vector3,
    adj: PropTransformAdjustment,
  ): void {
    group.position.set(
      basePos.x + adj.x * PIXEL_SIZE,
      basePos.y + adj.y * PIXEL_SIZE,
      basePos.z + adj.z * PIXEL_SIZE,
    );
    group.scale.setScalar(adj.scale);
    group.rotation.set(
      THREE.MathUtils.degToRad(adj.rotX),
      THREE.MathUtils.degToRad(adj.rotY),
      THREE.MathUtils.degToRad(adj.rotZ),
    );
  }

  setProps(next: AvatarPropsConfig): void {
    const nextFace: FacePropId = next.face ?? 'none';
    const transforms = sanitizePropsTransforms(next.transforms);

    if (next.head !== this.config.head) {
      this.rebuildHeadProp(next.head);
    }
    if (nextFace !== (this.config.face ?? 'none')) {
      this.rebuildFaceProp(nextFace);
    }
    if (next.back !== this.config.back) {
      this.rebuildBackProp(next.back);
    }
    if (next.hand !== this.config.hand) {
      this.rebuildHandProp(next.hand);
    }

    this.applyGroupTransform(this.headGroup, BASE_HEAD_POS, transforms.head);
    this.applyGroupTransform(this.faceGroup, BASE_FACE_POS, transforms.face);
    this.applyGroupTransform(this.backGroup, BASE_BACK_POS, transforms.back);
    this.applyGroupTransform(this.handGroup, BASE_HAND_POS, transforms.hand);

    this.config = {
      head: next.head,
      face: nextFace,
      back: next.back,
      hand: next.hand,
      transforms,
    };
  }

  private rebuildFaceProp(id: FacePropId): void {
    if (this.faceFrameMesh) {
      this.faceGroup.remove(this.faceFrameMesh);
      this.faceFrameMesh.geometry.dispose();
      this.faceFrameMesh = null;
    }
    if (this.faceLensMesh) {
      this.faceGroup.remove(this.faceLensMesh);
      this.faceLensMesh.geometry.dispose();
      this.faceLensMesh = null;
    }
    if (id === 'none') return;

    let frameGeo: THREE.BufferGeometry;
    let lensGeo: THREE.BufferGeometry | null = null;
    if (id === 'classic-glasses') {
      frameGeo = buildClassicGlassesFrameGeometry();
      lensGeo = buildClassicGlassesLensGeometry();
    } else if (id === 'round-glasses') {
      frameGeo = buildRoundGlassesFrameGeometry();
      lensGeo = buildRoundGlassesLensGeometry();
    } else {
      frameGeo = buildPixelShadesGeometry();
    }

    const frameMesh = new THREE.Mesh(frameGeo, this.material);
    frameMesh.name = `faceProp_${id}_frame`;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.faceFrameMesh = frameMesh;
    this.faceGroup.add(frameMesh);

    if (lensGeo) {
      const lensMesh = new THREE.Mesh(lensGeo, this.glassLensMaterial);
      lensMesh.name = `faceProp_${id}_lens`;
      lensMesh.castShadow = false;
      lensMesh.receiveShadow = false;
      lensMesh.renderOrder = 2;
      this.faceLensMesh = lensMesh;
      this.faceGroup.add(lensMesh);
    }
  }

  private rebuildHeadProp(id: HeadPropId): void {
    if (this.headMesh) {
      this.headGroup.remove(this.headMesh);
      this.headMesh.geometry.dispose();
      this.headMesh = null;
    }
    if (id === 'none') return;

    let geo: THREE.BufferGeometry;
    let mat: THREE.Material = this.material;
    if (id === 'crown') {
      geo = buildCrownGeometry();
    } else if (id === 'halo') {
      geo = buildHaloGeometry();
      mat = this.haloMaterial;
    } else {
      geo = buildCatEarsGeometry();
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `headProp_${id}`;
    mesh.castShadow = id !== 'halo';
    mesh.receiveShadow = true;
    if (id === 'halo') {
      mesh.position.y = 2.4 * PIXEL_SIZE;
    }
    this.headMesh = mesh;
    this.headGroup.add(mesh);
  }

  private rebuildBackProp(id: BackPropId): void {
    if (this.capeMesh) {
      this.capePivot.remove(this.capeMesh);
      this.capeMesh.geometry.dispose();
      this.capeMesh = null;
    }
    if (this.leftWingMesh) {
      this.leftWingPivot.remove(this.leftWingMesh);
      this.leftWingMesh.geometry.dispose();
      this.leftWingMesh = null;
    }
    if (this.rightWingMesh) {
      this.rightWingPivot.remove(this.rightWingMesh);
      this.rightWingMesh.geometry.dispose();
      this.rightWingMesh = null;
    }

    if (id === 'cape') {
      const mesh = new THREE.Mesh(buildCapeGeometry(), this.material);
      mesh.name = 'backProp_cape';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.capeMesh = mesh;
      this.capePivot.add(mesh);
      this.capePitchSpring = createSpringState(0.14);
      this.capeRollSpring = createSpringState(0);
    } else if (id === 'wings') {
      const lMesh = new THREE.Mesh(buildWingGeometry(1), this.material);
      lMesh.name = 'backProp_leftWing';
      lMesh.castShadow = true;
      lMesh.receiveShadow = true;
      this.leftWingMesh = lMesh;
      this.leftWingPivot.add(lMesh);

      const rMesh = new THREE.Mesh(buildWingGeometry(-1), this.material);
      rMesh.name = 'backProp_rightWing';
      rMesh.castShadow = true;
      rMesh.receiveShadow = true;
      this.rightWingMesh = rMesh;
      this.rightWingPivot.add(rMesh);
    }
  }

  private rebuildHandProp(id: HandPropId): void {
    if (this.handMesh) {
      this.handGroup.remove(this.handMesh);
      this.handMesh.geometry.dispose();
      this.handMesh = null;
    }
    if (id === 'none') return;

    const geo =
      id === 'diamond-sword'
        ? buildDiamondSwordGeometry()
        : buildStudioMicGeometry();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = `handProp_${id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.handMesh = mesh;
    this.handGroup.add(mesh);
  }

  /** Advances secondary spring-damper physics for cape, wings, and floating halo. */
  update(
    dt: number,
    torsoRotX: number,
    torsoRotY: number,
    pelvisY: number,
    isEnergeticEmote: boolean,
  ): void {
    const safeDt = Math.max(1 / 240, Math.min(dt, 0.05));
    this.elapsed += safeDt;

    // 1. Floating halo gentle levitation & slow spin
    if (this.config.head === 'halo' && this.headMesh) {
      this.headMesh.position.y =
        (2.35 + Math.sin(this.elapsed * 2.8) * 0.32) * PIXEL_SIZE;
      this.headMesh.rotation.y = this.elapsed * 0.55;
      this.headMesh.rotation.z = Math.sin(this.elapsed * 1.4) * 0.06;
    }

    // 2. Spring-damper cape pendulum driven by torso turn & jump velocity
    const torsoYawVel = (torsoRotY - this.prevTorsoRotY) / safeDt;
    const pelvisVelY = (pelvisY - this.prevPelvisY) / safeDt;
    this.prevTorsoRotY = torsoRotY;
    this.prevPelvisY = pelvisY;

    if (this.config.back === 'cape') {
      const target = computeCapeTargetAngles(
        torsoRotX,
        torsoYawVel,
        pelvisVelY,
        this.elapsed,
      );
      this.capePitchSpring = stepSpringDamper(
        this.capePitchSpring,
        target.pitch,
        safeDt,
        { stiffness: 36, damping: 6.2, min: 0.06, max: 1.05 },
      );
      this.capeRollSpring = stepSpringDamper(
        this.capeRollSpring,
        target.roll,
        safeDt,
        { stiffness: 28, damping: 5.5, min: -0.45, max: 0.45 },
      );
      this.capePivot.rotation.x = this.capePitchSpring.value;
      this.capePivot.rotation.z = this.capeRollSpring.value;
    } else if (this.config.back === 'wings') {
      const freq = isEnergeticEmote ? 8.5 : 2.3;
      const amp = isEnergeticEmote ? 0.36 : 0.14;
      const baseSweep = 0.38 + Math.sin(this.elapsed * freq) * amp;
      this.leftWingPivot.rotation.y = -baseSweep;
      this.rightWingPivot.rotation.y = baseSweep;
      const tilt = Math.sin(this.elapsed * freq) * 0.08;
      this.leftWingPivot.rotation.z = tilt;
      this.rightWingPivot.rotation.z = -tilt;
    }
  }

  dispose(): void {
    this.rebuildHeadProp('none');
    this.rebuildFaceProp('none');
    this.rebuildBackProp('none');
    this.rebuildHandProp('none');
    this.haloMaterial.dispose();
    this.glassLensMaterial.dispose();
  }
}
