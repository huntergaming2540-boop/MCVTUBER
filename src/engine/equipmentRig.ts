import * as THREE from 'three';
import {
  ARMOR_UV_LAYOUTS,
  SOCKET_ORDER,
  generateItemVoxelMeshData,
} from './itemVoxelExtruder';
import { DEG_TO_RAD } from './poseMath';
import type {
  ArmorSlotId,
  EquipmentConfig,
  EquipmentSocketId,
  IndexedArmorSet,
  IndexedTextureAsset,
  LoadedResourcePack,
  OffsetTransform,
} from './resourcePackTypes';
import type { BoxUVLayout, ModelType } from './types';
import {
  PIXEL_SIZE,
  attachLimbSkinAttributes,
  type LimbSkinBindingOptions,
} from './voxelExtruder';

interface GlintMaterialExtras {
  uGlintTime: { value: number };
  uGlintStrength: { value: number };
}

type GlintMeshMaterial = THREE.MeshStandardMaterial & {
  userData: {
    glintUniforms?: GlintMaterialExtras;
  };
};

/**
 * Creates a crisp PBR MeshStandardMaterial augmented with an animated purple/iridescent
 * Minecraft Enchantment Glint sheen (zero shader recompilation when toggled).
 */
function createGlintStandardMaterial(options: {
  vertexColors?: boolean;
  alphaTest?: number;
  side?: THREE.Side;
  roughness?: number;
  metalness?: number;
  cacheKey: string;
}): GlintMeshMaterial {
  const uniforms: GlintMaterialExtras = {
    uGlintTime: { value: 0 },
    uGlintStrength: { value: 0 },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: options.vertexColors ?? false,
    alphaTest: options.alphaTest ?? 0,
    transparent: false,
    side: options.side ?? THREE.FrontSide,
    roughness: options.roughness ?? 0.52,
    metalness: options.metalness ?? 0.14,
  }) as GlintMeshMaterial;

  mat.userData.glintUniforms = uniforms;
  mat.customProgramCacheKey = () => `blockrig-glint-${options.cacheKey}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlintTime = uniforms.uGlintTime;
    shader.uniforms.uGlintStrength = uniforms.uGlintStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vGlintPos;
        varying vec2 vGlintUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlintPos = position;
        #ifdef USE_UV
          vGlintUv = uv;
        #else
          vGlintUv = position.xy * 1.4;
        #endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlintTime;
        uniform float uGlintStrength;
        varying vec3 vGlintPos;
        varying vec2 vGlintUv;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `if (uGlintStrength > 0.001) {
          float d1 = sin((vGlintUv.x * 18.0 + vGlintUv.y * 12.0 + vGlintPos.z * 8.0) - uGlintTime * 3.0);
          float d2 = sin((vGlintUv.x * 11.0 - vGlintUv.y * 15.0 + vGlintPos.y * 6.0) + uGlintTime * 2.1);
          float ribbon = pow(max(0.0, 0.5 + 0.5 * d1), 2.8) * 0.72 +
                         pow(max(0.0, 0.5 + 0.5 * d2), 3.4) * 0.45;
          ribbon = clamp(ribbon, 0.0, 1.0);
          vec3 purpleTint = vec3(0.56, 0.18, 0.96);
          vec3 glazed = mix(gl_FragColor.rgb * vec3(0.84, 0.74, 1.08), purpleTint, 0.44) + purpleTint * 0.14;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, glazed, ribbon * 0.82 * uGlintStrength);
        }
        #include <dithering_fragment>`,
      );
  };

  return mat;
}

/** Creates a crisp NearestFilter DataTexture from an RGBA pixel array. */
function createNearestRgbaTexture(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a subdivided 64x32-UV-mapped Minecraft armor box geometry with optional
 * 2-bone limb skinning weights matching the avatar's inner body & 3D outer voxel layers.
 */
function buildArmorSubdividedGeometry(
  layout: BoxUVLayout,
  dimsPx: [number, number, number],
  options: {
    heightSegments: number;
    skinned?: LimbSkinBindingOptions;
    mirrorX?: boolean;
  },
): THREE.BufferGeometry {
  const [wPx, hPx, dPx] = dimsPx;
  const heightSegments = options.heightSegments;
  const geom = new THREE.BoxGeometry(
    wPx * PIXEL_SIZE,
    hPx * PIXEL_SIZE,
    dPx * PIXEL_SIZE,
    1,
    heightSegments,
    1,
  );
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;

  // Standard Minecraft armor sheets are 64x32 (2:1 aspect ratio)
  const texW = 64;
  const texH = 32;
  const epsU = 0.0005;
  const epsV = 0.001;
  const sideVerts = 2 * (heightSegments + 1);

  const remapRange = (
    startVert: number,
    vertCount: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    flipY = false,
    flipU = false,
  ) => {
    const rawU0 = rx / texW + epsU;
    const rawU1 = (rx + rw) / texW - epsU;
    const u0 = flipU ? rawU1 : rawU0;
    const u1 = flipU ? rawU0 : rawU1;

    const vTop = 1 - ry / texH - epsV;
    const vBot = 1 - (ry + rh) / texH + epsV;
    const v0 = flipY ? vBot : vTop;
    const v1 = flipY ? vTop : vBot;

    for (let i = startVert; i < startVert + vertCount; i++) {
      const uNorm = uvAttr.getX(i);
      const vNorm = uvAttr.getY(i);
      uvAttr.setXY(i, u0 + uNorm * (u1 - u0), v1 + vNorm * (v0 - v1));
    }
  };

  const mx = Boolean(options.mirrorX);
  const leftRect = mx ? layout.right : layout.left;
  const rightRect = mx ? layout.left : layout.right;

  remapRange(0, sideVerts, leftRect.x, leftRect.y, leftRect.w, leftRect.h, false, mx);
  remapRange(sideVerts, sideVerts, rightRect.x, rightRect.y, rightRect.w, rightRect.h, false, mx);
  remapRange(2 * sideVerts, 4, layout.top.x, layout.top.y, layout.top.w, layout.top.h, false, mx);
  remapRange(2 * sideVerts + 4, 4, layout.bottom.x, layout.bottom.y, layout.bottom.w, layout.bottom.h, true, mx);
  remapRange(2 * sideVerts + 8, sideVerts, layout.front.x, layout.front.y, layout.front.w, layout.front.h, false, mx);
  remapRange(3 * sideVerts + 8, sideVerts, layout.back.x, layout.back.y, layout.back.w, layout.back.h, false, mx);

  uvAttr.needsUpdate = true;
  if (options.skinned) {
    attachLimbSkinAttributes(geom, options.skinned);
  }
  return geom;
}

export interface RigAttachmentPoints {
  root: THREE.Group;
  headBone: THREE.Bone;
  upperTorsoBone: THREE.Bone;
  rightForearmBone: THREE.Bone;
  leftForearmBone: THREE.Bone;
  torsoSkeleton: THREE.Skeleton;
  rightArmSkeleton: THREE.Skeleton;
  leftArmSkeleton: THREE.Skeleton;
  rightLegSkeleton: THREE.Skeleton;
  leftLegSkeleton: THREE.Skeleton;
}

interface SocketSlotRig {
  anchor: THREE.Group;
  offsetGroup: THREE.Group;
  mesh: THREE.Mesh | null;
  material: GlintMeshMaterial;
  texture: THREE.DataTexture | null;
  currentAssetId: string | null;
}

const IDENTITY_MATRIX = new THREE.Matrix4();

/**
 * Manages all Milestone B Resource Pack 3D Equipment directly on the articulated avatar rig:
 *  - 4 Bone-Parented Item/Block Sockets (Right Hand, Left Hand, Back, Head) with 2D-to-3D voxel extrusion
 *  - 4 Bendable SkinnedMesh Armor Slots (Helmet, Chestplate, Leggings, Boots) sharing exact limb skeletons
 *  - World / Seat Block Prop with optional emissive glow & subtle accent point light
 *  - Animated Minecraft Enchantment Glint shader on both items and armor
 */
export class EquipmentRigManager {
  private rigRef: RigAttachmentPoints;
  private modelType: ModelType = 'classic';
  private activePack: LoadedResourcePack | null = null;
  private config: EquipmentConfig | null = null;

  // Bone-parented item sockets
  private sockets: Record<EquipmentSocketId, SocketSlotRig>;

  // Bendable 3D Armor meshes + per-slot materials & textures
  private helmetMesh: THREE.Mesh;
  private chestTorsoMesh: THREE.SkinnedMesh;
  private chestRightArmMesh: THREE.SkinnedMesh;
  private chestLeftArmMesh: THREE.SkinnedMesh;
  private legsWaistMesh: THREE.SkinnedMesh;
  private legsRightMesh: THREE.SkinnedMesh;
  private legsLeftMesh: THREE.SkinnedMesh;
  private bootsRightMesh: THREE.SkinnedMesh;
  private bootsLeftMesh: THREE.SkinnedMesh;

  private armorMaterials: Record<ArmorSlotId, GlintMeshMaterial>;
  private armorTextures: Record<ArmorSlotId, THREE.DataTexture | null> = {
    helmet: null,
    chestplate: null,
    leggings: null,
    boots: null,
  };
  private currentArmorIds: Record<ArmorSlotId, string | null> = {
    helmet: null,
    chestplate: null,
    leggings: null,
    boots: null,
  };

  // World / Seat Block Prop
  private worldPropGroup = new THREE.Group();
  private worldPropMesh: THREE.Mesh;
  private worldPropMaterial: THREE.MeshStandardMaterial;
  private worldPropTexture: THREE.DataTexture | null = null;
  private worldPropLight: THREE.PointLight;
  private currentWorldPropAssetId: string | null = null;

  private elapsed = 0;

  constructor(rigRef: RigAttachmentPoints) {
    this.rigRef = rigRef;

    // 1. Setup 4 Bone-Parented Equipment Sockets
    const makeSocket = (
      id: EquipmentSocketId,
      parent: THREE.Object3D,
      basePos: [number, number, number],
    ): SocketSlotRig => {
      const anchor = new THREE.Group();
      anchor.name = `EquipSocket_${id}`;
      anchor.position.set(basePos[0], basePos[1], basePos[2]);
      parent.add(anchor);

      const offsetGroup = new THREE.Group();
      offsetGroup.name = `EquipOffset_${id}`;
      anchor.add(offsetGroup);

      const material = createGlintStandardMaterial({
        vertexColors: true,
        roughness: 0.56,
        metalness: 0.12,
        cacheKey: `socket-${id}`,
      });

      return {
        anchor,
        offsetGroup,
        mesh: null,
        material,
        texture: null,
        currentAssetId: null,
      };
    };

    this.sockets = {
      rightHand: makeSocket('rightHand', rigRef.rightForearmBone, [
        0,
        -4.8 * PIXEL_SIZE,
        1.1 * PIXEL_SIZE,
      ]),
      leftHand: makeSocket('leftHand', rigRef.leftForearmBone, [
        0,
        -4.8 * PIXEL_SIZE,
        1.1 * PIXEL_SIZE,
      ]),
      back: makeSocket('back', rigRef.upperTorsoBone, [
        0,
        1.2 * PIXEL_SIZE,
        -2.85 * PIXEL_SIZE,
      ]),
      head: makeSocket('head', rigRef.headBone, [0, 8.7 * PIXEL_SIZE, 0]),
    };

    // 2. Setup 4 Bendable Skinned Armor Slots
    const makeArmorMat = (slot: ArmorSlotId) =>
      createGlintStandardMaterial({
        vertexColors: false,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.58,
        metalness: 0.16,
        cacheKey: `armor-${slot}`,
      });

    this.armorMaterials = {
      helmet: makeArmorMat('helmet'),
      chestplate: makeArmorMat('chestplate'),
      leggings: makeArmorMat('leggings'),
      boots: makeArmorMat('boots'),
    };

    // Rigid Helmet on Head bone
    this.helmetMesh = new THREE.Mesh(
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.head, [10.4, 10.4, 10.4], {
        heightSegments: 1,
      }),
      this.armorMaterials.helmet,
    );
    this.helmetMesh.name = 'Armor_Helmet';
    this.helmetMesh.position.set(0, 4 * PIXEL_SIZE, 0);
    this.helmetMesh.castShadow = true;
    this.helmetMesh.receiveShadow = true;
    this.helmetMesh.visible = false;
    rigRef.headBone.add(this.helmetMesh);

    const makeSkinnedArmorMesh = (
      name: string,
      mat: THREE.Material,
      skeleton: THREE.Skeleton,
    ): THREE.SkinnedMesh => {
      const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat);
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.visible = false;
      m.bindMode = THREE.DetachedBindMode;
      m.bind(skeleton, IDENTITY_MATRIX);
      rigRef.root.add(m);
      return m;
    };

    this.chestTorsoMesh = makeSkinnedArmorMesh(
      'Armor_Chestplate_Torso',
      this.armorMaterials.chestplate,
      rigRef.torsoSkeleton,
    );
    this.chestRightArmMesh = makeSkinnedArmorMesh(
      'Armor_Chestplate_RightArm',
      this.armorMaterials.chestplate,
      rigRef.rightArmSkeleton,
    );
    this.chestLeftArmMesh = makeSkinnedArmorMesh(
      'Armor_Chestplate_LeftArm',
      this.armorMaterials.chestplate,
      rigRef.leftArmSkeleton,
    );

    this.legsWaistMesh = makeSkinnedArmorMesh(
      'Armor_Leggings_Waist',
      this.armorMaterials.leggings,
      rigRef.torsoSkeleton,
    );
    this.legsRightMesh = makeSkinnedArmorMesh(
      'Armor_Leggings_RightLeg',
      this.armorMaterials.leggings,
      rigRef.rightLegSkeleton,
    );
    this.legsLeftMesh = makeSkinnedArmorMesh(
      'Armor_Leggings_LeftLeg',
      this.armorMaterials.leggings,
      rigRef.leftLegSkeleton,
    );

    this.bootsRightMesh = makeSkinnedArmorMesh(
      'Armor_Boots_RightLeg',
      this.armorMaterials.boots,
      rigRef.rightLegSkeleton,
    );
    this.bootsLeftMesh = makeSkinnedArmorMesh(
      'Armor_Boots_LeftLeg',
      this.armorMaterials.boots,
      rigRef.leftLegSkeleton,
    );

    this.rebuildArmorGeometries('classic');

    // 3. World / Seat Block Prop (bottom rests at y = 0 inside worldPropGroup!)
    this.worldPropGroup.name = 'Equipment_WorldProp';
    this.worldPropGroup.visible = false;
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    blockGeo.translate(0, 0.5, 0); // Bottom sits flush at local y = 0 regardless of scale!
    this.worldPropMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color('#000000'),
      emissiveIntensity: 0,
    });
    this.worldPropMesh = new THREE.Mesh(blockGeo, this.worldPropMaterial);
    this.worldPropMesh.castShadow = true;
    this.worldPropMesh.receiveShadow = true;
    this.worldPropGroup.add(this.worldPropMesh);

    this.worldPropLight = new THREE.PointLight('#fbbf24', 0, 3.2, 2);
    this.worldPropLight.position.set(0, 0.65, 0.2);
    this.worldPropGroup.add(this.worldPropLight);
    rigRef.root.add(this.worldPropGroup);
  }

  /** Rebuilds skinned armor geometries whenever Classic (4px) <-> Slim (3px) switches. */
  setModelType(modelType: ModelType): void {
    if (this.modelType === modelType && this.chestTorsoMesh.geometry.attributes.position) {
      return;
    }
    this.modelType = modelType;
    this.rebuildArmorGeometries(modelType);
  }

  private rebuildArmorGeometries(modelType: ModelType): void {
    const armW = modelType === 'slim' ? 3 : 4;
    const shoulderX = (4 + armW * 0.5) * PIXEL_SIZE;

    const swap = (mesh: THREE.Mesh, next: THREE.BufferGeometry) => {
      const prev = mesh.geometry;
      mesh.geometry = next;
      prev.dispose();
    };

    // Chestplate (layer_1 outer armor shell: inflated cleanly outside 3D Jacket & Sleeves)
    swap(
      this.chestTorsoMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.body, [10.4, 13.4, 6.4], {
        heightSegments: 24,
        skinned: { invertBoneOrder: true, restOffset: [0, 18 * PIXEL_SIZE, 0] },
      }),
    );
    swap(
      this.chestRightArmMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.rightArm, [armW + 2.25, 13.4, 6.25], {
        heightSegments: 24,
        skinned: { restOffset: [-shoulderX, 18 * PIXEL_SIZE, 0] },
      }),
    );
    swap(
      this.chestLeftArmMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.leftArm, [armW + 2.25, 13.4, 6.25], {
        heightSegments: 24,
        mirrorX: true,
        skinned: { restOffset: [shoulderX, 18 * PIXEL_SIZE, 0] },
      }),
    );

    // Leggings (layer_2 inner armor shell: sits cleanly between Pants & Boots)
    swap(
      this.legsWaistMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.body, [9.7, 12.8, 5.7], {
        heightSegments: 24,
        skinned: { invertBoneOrder: true, restOffset: [0, 18 * PIXEL_SIZE, 0] },
      }),
    );
    swap(
      this.legsRightMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.rightLeg, [5.65, 12.8, 5.65], {
        heightSegments: 24,
        skinned: { restOffset: [-2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0] },
      }),
    );
    swap(
      this.legsLeftMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.leftLeg, [5.65, 12.8, 5.65], {
        heightSegments: 24,
        mirrorX: true,
        skinned: { restOffset: [2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0] },
      }),
    );

    // Boots (layer_1 outer shell: sits outside Leggings cuffs cleanly)
    swap(
      this.bootsRightMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.rightLeg, [6.4, 13.2, 6.4], {
        heightSegments: 24,
        skinned: { restOffset: [-2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0] },
      }),
    );
    swap(
      this.bootsLeftMesh,
      buildArmorSubdividedGeometry(ARMOR_UV_LAYOUTS.leftLeg, [6.4, 13.2, 6.4], {
        heightSegments: 24,
        mirrorX: true,
        skinned: { restOffset: [2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0] },
      }),
    );
  }

  /** Synchronizes active Resource Pack library and full Equipment configuration. */
  setEquipment(pack: LoadedResourcePack, config: EquipmentConfig): void {
    const packChanged = !this.activePack || this.activePack.id !== pack.id;
    this.activePack = pack;
    this.config = config;

    const findTexture = (id: string | null): IndexedTextureAsset | null => {
      if (!id) return null;
      return (
        pack.items.find((a) => a.id === id) ??
        pack.blocks.find((a) => a.id === id) ??
        null
      );
    };
    const findArmor = (id: string | null): IndexedArmorSet | null => {
      if (!id) return null;
      return pack.armorSets.find((a) => a.id === id) ?? null;
    };

    // 1. Sync Bone Sockets (2D-to-3D extruded items & blocks + per-socket offsets + glint)
    for (const socketId of SOCKET_ORDER) {
      const slot = this.sockets[socketId];
      const state = config.sockets[socketId];
      const asset = findTexture(state.assetId);

      if (packChanged || slot.currentAssetId !== (asset?.id ?? null)) {
        this.rebuildSocketMesh(socketId, asset);
      }
      this.applyOffset(slot.offsetGroup, state.offset);
      if (slot.material.userData.glintUniforms) {
        slot.material.userData.glintUniforms.uGlintStrength.value = state.enchanted ? 1 : 0;
      }
    }

    // 2. Sync Bendable Skinned Armor Slots (Helmet, Chestplate, Leggings, Boots)
    this.syncArmorSlot('helmet', findArmor(config.armor.helmet.armorSetId), config.armor.helmet.enchanted, packChanged);
    this.syncArmorSlot('chestplate', findArmor(config.armor.chestplate.armorSetId), config.armor.chestplate.enchanted, packChanged);
    this.syncArmorSlot('leggings', findArmor(config.armor.leggings.armorSetId), config.armor.leggings.enchanted, packChanged);
    this.syncArmorSlot('boots', findArmor(config.armor.boots.armorSetId), config.armor.boots.enchanted, packChanged);

    // 3. Sync World / Seat Block Prop
    const wp = config.worldProp;
    const wpAsset = findTexture(wp.assetId);
    if (packChanged || this.currentWorldPropAssetId !== (wpAsset?.id ?? null)) {
      this.rebuildWorldProp(wpAsset);
    }
    this.worldPropGroup.visible = wpAsset !== null;
    this.applyOffset(this.worldPropGroup, wp.offset);

    if (wpAsset && wp.emissive) {
      this.worldPropMaterial.emissive.set(wp.emissiveColor || '#fbbf24');
      this.worldPropMaterial.emissiveIntensity = 0.72;
      this.worldPropLight.color.set(wp.emissiveColor || '#fbbf24');
      this.worldPropLight.intensity = 1.65;
    } else {
      this.worldPropMaterial.emissive.set('#000000');
      this.worldPropMaterial.emissiveIntensity = 0;
      this.worldPropLight.intensity = 0;
    }
  }

  private applyOffset(target: THREE.Object3D, o: OffsetTransform): void {
    target.position.set(
      o.posX * PIXEL_SIZE,
      o.posY * PIXEL_SIZE,
      o.posZ * PIXEL_SIZE,
    );
    target.rotation.set(
      o.rotX * DEG_TO_RAD,
      o.rotY * DEG_TO_RAD,
      o.rotZ * DEG_TO_RAD,
    );
    target.scale.setScalar(o.scale);
  }

  private rebuildSocketMesh(
    socketId: EquipmentSocketId,
    asset: IndexedTextureAsset | null,
  ): void {
    const slot = this.sockets[socketId];
    if (slot.mesh) {
      slot.offsetGroup.remove(slot.mesh);
      slot.mesh.geometry.dispose();
      slot.mesh = null;
    }
    if (slot.texture) {
      slot.texture.dispose();
      slot.texture = null;
    }
    slot.currentAssetId = asset?.id ?? null;
    if (!asset) return;

    let geo: THREE.BufferGeometry;
    if (asset.category === 'block') {
      // Crisp 3D miniature block cube (8px) with NearestFilter texture
      geo = new THREE.BoxGeometry(8 * PIXEL_SIZE, 8 * PIXEL_SIZE, 8 * PIXEL_SIZE);
      slot.texture = createNearestRgbaTexture(asset.rgba, asset.width, asset.height);
      slot.material.map = slot.texture;
      slot.material.vertexColors = false;
      slot.material.needsUpdate = true;
    } else {
      // Automatic 2D-to-3D greedy-meshed voxel item extrusion!
      const isHand = socketId === 'rightHand' || socketId === 'leftHand';
      const data = generateItemVoxelMeshData(asset.rgba, asset.width, asset.height, {
        worldHeight: 13.5 * PIXEL_SIZE,
        thickness: 1.0 * PIXEL_SIZE,
        // Grip pivot near bottom-left handle for held weapons/tools; centered on back/head
        pivot: isHand ? [0.22, 0.22] : [0.5, 0.5],
      });
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
      geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
      geo.computeBoundingSphere();

      slot.material.map = null;
      slot.material.vertexColors = true;
      slot.material.needsUpdate = true;
    }

    const mesh = new THREE.Mesh(geo, slot.material);
    mesh.name = `EquipItem_${socketId}_${asset.id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    slot.mesh = mesh;
    slot.offsetGroup.add(mesh);
  }

  private syncArmorSlot(
    slot: ArmorSlotId,
    armorSet: IndexedArmorSet | null,
    enchanted: boolean,
    forceReload: boolean,
  ): void {
    const useLayer2 = slot === 'leggings';
    const rgba = armorSet
      ? useLayer2
        ? armorSet.layer2Rgba ?? armorSet.layer1Rgba
        : armorSet.layer1Rgba
      : null;
    const w = armorSet
      ? useLayer2
        ? armorSet.layer2Rgba
          ? armorSet.layer2Width
          : armorSet.layer1Width
        : armorSet.layer1Width
      : 0;
    const h = armorSet
      ? useLayer2
        ? armorSet.layer2Rgba
          ? armorSet.layer2Height
          : armorSet.layer1Height
        : armorSet.layer1Height
      : 0;

    const visible = Boolean(armorSet && rgba && w > 0 && h > 0);
    const mat = this.armorMaterials[slot];
    if (mat.userData.glintUniforms) {
      mat.userData.glintUniforms.uGlintStrength.value = enchanted ? 1 : 0;
    }

    const nextId = visible && armorSet ? armorSet.id : null;
    if (forceReload || this.currentArmorIds[slot] !== nextId) {
      this.currentArmorIds[slot] = nextId;
      if (this.armorTextures[slot]) {
        this.armorTextures[slot]!.dispose();
        this.armorTextures[slot] = null;
      }
      if (visible && rgba) {
        const tex = createNearestRgbaTexture(rgba, w, h);
        this.armorTextures[slot] = tex;
        mat.map = tex;
        mat.needsUpdate = true;
      } else {
        mat.map = null;
        mat.needsUpdate = true;
      }
    }

    if (slot === 'helmet') {
      this.helmetMesh.visible = visible;
    } else if (slot === 'chestplate') {
      this.chestTorsoMesh.visible = visible;
      this.chestRightArmMesh.visible = visible;
      this.chestLeftArmMesh.visible = visible;
    } else if (slot === 'leggings') {
      this.legsWaistMesh.visible = visible;
      this.legsRightMesh.visible = visible;
      this.legsLeftMesh.visible = visible;
    } else if (slot === 'boots') {
      this.bootsRightMesh.visible = visible;
      this.bootsLeftMesh.visible = visible;
    }
  }

  private rebuildWorldProp(asset: IndexedTextureAsset | null): void {
    this.currentWorldPropAssetId = asset?.id ?? null;
    if (this.worldPropTexture) {
      this.worldPropTexture.dispose();
      this.worldPropTexture = null;
    }
    if (!asset) {
      this.worldPropMaterial.map = null;
      this.worldPropMaterial.emissiveMap = null;
      this.worldPropMaterial.needsUpdate = true;
      return;
    }
    const tex = createNearestRgbaTexture(asset.rgba, asset.width, asset.height);
    this.worldPropTexture = tex;
    this.worldPropMaterial.map = tex;
    this.worldPropMaterial.emissiveMap = tex;
    this.worldPropMaterial.needsUpdate = true;
  }

  /** Advances animated Enchantment Glint shaders across all equipped items and armor. */
  update(dt: number): void {
    this.elapsed += Math.min(dt, 0.05);
    for (const socketId of SOCKET_ORDER) {
      const u = this.sockets[socketId].material.userData.glintUniforms;
      if (u && u.uGlintStrength.value > 0) {
        u.uGlintTime.value = this.elapsed;
      }
    }
    for (const mat of Object.values(this.armorMaterials)) {
      const u = mat.userData.glintUniforms;
      if (u && u.uGlintStrength.value > 0) {
        u.uGlintTime.value = this.elapsed;
      }
    }
  }

  dispose(): void {
    for (const socketId of SOCKET_ORDER) {
      const slot = this.sockets[socketId];
      if (slot.mesh) {
        slot.offsetGroup.remove(slot.mesh);
        slot.mesh.geometry.dispose();
      }
      slot.texture?.dispose();
      slot.material.dispose();
      slot.anchor.removeFromParent();
    }

    const armorMeshes = [
      this.helmetMesh,
      this.chestTorsoMesh,
      this.chestRightArmMesh,
      this.chestLeftArmMesh,
      this.legsWaistMesh,
      this.legsRightMesh,
      this.legsLeftMesh,
      this.bootsRightMesh,
      this.bootsLeftMesh,
    ];
    for (const m of armorMeshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    for (const mat of Object.values(this.armorMaterials)) {
      mat.dispose();
    }
    for (const tex of Object.values(this.armorTextures)) {
      tex?.dispose();
    }

    this.worldPropMesh.geometry.dispose();
    this.worldPropMaterial.dispose();
    this.worldPropTexture?.dispose();
    this.worldPropGroup.removeFromParent();
  }
}
