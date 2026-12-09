import * as THREE from 'three';
import { EquipmentRigManager } from './equipmentRig';
import { FaceRig3D } from './faceRig3D';
import {
  compositeBaseFaceRgba,
  type FaceBlendshapes,
} from './faceRigMath';
import type { BodyTrackPose } from '../tracking/bodyTrackingMath';
import type { HeadPose } from '../tracking/trackingMath';
import {
  createCinematicVoxelMaterial,
  updateCinematicMaterial,
  type CinematicAvatarMaterial,
} from './materials';
import { getCharacterUVSet } from './minecraftUVs';
import {
  DEG_TO_RAD,
  POSE_BONE_ORDER,
  POSE_PRESETS,
  RAD_TO_DEG,
  clampBoneRotation,
  clonePoseData,
  type AvatarPoseData,
  type BoneEulerDeg,
  type PoseBoneId,
} from './poseMath';
import type { EquipmentConfig, LoadedResourcePack } from './resourcePackTypes';
import { createCrispSkinTexture } from './skinParser';
import type {
  AvatarPropsConfig,
  EmoteId,
  FaceFeatureMap,
  LightingConfig,
  ModelType,
  OuterLayerPartKey,
  OuterLayerVisibility,
  ParsedSkin,
  RigMetrics,
} from './types';
import {
  BENDABLE_LIMB_SPLIT_Y_INDICES,
  PIXEL_SIZE,
  buildBendableInnerPartGeometry,
  buildInnerPartBoxGeometry,
  buildSkinnedVoxelBufferGeometry,
  buildVoxelBufferGeometry,
  generateVoxelOuterMeshData,
} from './voxelExtruder';
import { VoxelPropsManager } from './voxelProps';

interface RigidPartMeshes {
  inner: THREE.Mesh;
  outer: THREE.Mesh;
}

interface SkinnedLimbPair {
  inner: THREE.SkinnedMesh;
  outer: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  upperBone: THREE.Bone;
  lowerBone: THREE.Bone;
  invertBoneOrder: boolean;
}

type LimbKey = 'torso' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';

const IDENTITY_MATRIX = new THREE.Matrix4();

/**
 * Articulated 13-Bone Bendable `THREE.SkinnedMesh` Minecraft VTuber Rig (Milestone A).
 *
 * Hierarchy (bottom-center grounded at y = 0, total height = 32px = 2.0m):
 *   root (0, 0, 0)
 *    ├─ pelvis [Bone] (0, 12px, 0)
 *    │   ├─ lowerTorso [Bone] (0, 0, 0)
 *    │   │   └─ upperTorso [Bone] (0, +6px, 0)         <-- waist bend pivot
 *    │   │       ├─ neck [Bone] (0, +6px, 0)          <-- live webcam tracking layer
 *    │   │       │   └─ head [Bone] (0, 0, 0)         <-- manual head pose + FaceRig3D + Head Props
 *    │   │       ├─ rightUpperArm [Bone] (-sx, +4px, 0)
 *    │   │       │   └─ rightForearm [Bone] (0, -4px, 0)  <-- elbow bend pivot + Hand Props
 *    │   │       ├─ leftUpperArm [Bone] (+sx, +4px, 0)
 *    │   │       │   └─ leftForearm [Bone] (0, -4px, 0)   <-- elbow bend pivot
 *    │   │       └─ propsManager.backGroup (0, +5.4px, -2.75px)
 *    │   ├─ rightThigh [Bone] (-2px, 0, 0)
 *    │   │   └─ rightShin [Bone] (0, -6px, 0)         <-- knee bend pivot
 *    │   └─ leftThigh [Bone] (+2px, 0, 0)
 *    │       └─ leftShin [Bone] (0, -6px, 0)          <-- knee bend pivot
 *    └─ 5 SkinnedMesh pairs (torso, rightArm, leftArm, rightLeg, leftLeg) at origin
 *       using DetachedBindMode + exact analytical rest-pose boneInverses so both
 *       subdivided inner limbs and 3D voxel-extruded outer layers deform in lockstep.
 */
export class MinecraftAvatarRig {
  readonly root = new THREE.Group();

  // 13-Bone Articulated Skeleton
  readonly pelvis = new THREE.Bone();
  readonly lowerTorso = new THREE.Bone();
  readonly upperTorso = new THREE.Bone();
  readonly neck = new THREE.Bone();
  readonly head = new THREE.Bone();
  readonly rightUpperArm = new THREE.Bone();
  readonly rightForearm = new THREE.Bone();
  readonly leftUpperArm = new THREE.Bone();
  readonly leftForearm = new THREE.Bone();
  readonly rightThigh = new THREE.Bone();
  readonly rightShin = new THREE.Bone();
  readonly leftThigh = new THREE.Bone();
  readonly leftShin = new THREE.Bone();

  private readonly boneMap: Record<PoseBoneId, THREE.Bone>;

  // Interactive 3D joint markers (shown only when Pose Editor + Gizmos active and NOT in Stream Mode)
  readonly jointMarkersGroup = new THREE.Group();
  private readonly jointMarkers = new Map<PoseBoneId, THREE.Mesh>();
  private readonly jointDefaultMat: THREE.MeshBasicMaterial;
  private readonly jointSelectedMat: THREE.MeshBasicMaterial;
  private readonly jointMarkerGeo: THREE.SphereGeometry;

  private innerMaterial: CinematicAvatarMaterial;
  private outerMaterial: CinematicAvatarMaterial;
  private skinTexture: THREE.CanvasTexture | null = null;
  private faceRig: FaceRig3D;
  private propsManager: VoxelPropsManager;
  private equipmentManager: EquipmentRigManager;

  private headPart: RigidPartMeshes;
  private limbs: Record<LimbKey, SkinnedLimbPair>;

  private currentSkin: ParsedSkin | null = null;
  private currentFaceMap: FaceFeatureMap | null = null;
  private currentModelType: ModelType = 'classic';
  private currentExtrusionDepth = 0.6;
  private metrics: RigMetrics = {
    outerVoxelCount: 0,
    outerQuadCount: 0,
    outerTriangleCount: 0,
  };

  // Manual Pose Studio & Hybrid VTuber Pose-Lock state
  private manualPose: AvatarPoseData = clonePoseData(POSE_PRESETS['idle-standing']);
  private poseLockEnabled = false;
  private idleSwayAmount = 0.45;
  private selectedBoneId: PoseBoneId | null = null;
  private draggingBoneId: PoseBoneId | null = null;

  // Animation & live tracking state
  private elapsed = 0;
  private activeEmote: EmoteId = 'none';
  private emoteTimer = 0;
  private idleEnabled = true;
  private trackedHeadPose: HeadPose | null = null;
  private trackedBodyPose: BodyTrackPose | null = null;
  private bodyFollowStrength = 0.65;

  // Reusable scratch vectors (zero per-frame heap allocations)
  private readonly _tmpPosA = new THREE.Vector3();
  private readonly _tmpPosB = new THREE.Vector3();
  private readonly _tmpAxis = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();

  constructor(initialLighting: LightingConfig) {
    this.root.name = 'MinecraftAvatarRoot';

    // 1. Assemble 13-bone hierarchy at exact Minecraft rest coordinates
    this.pelvis.name = 'Bone_Pelvis';
    this.pelvis.position.set(0, 12 * PIXEL_SIZE, 0);
    this.root.add(this.pelvis);

    this.lowerTorso.name = 'Bone_LowerTorso';
    this.lowerTorso.position.set(0, 0, 0);
    this.pelvis.add(this.lowerTorso);

    this.upperTorso.name = 'Bone_UpperTorso';
    this.upperTorso.position.set(0, 6 * PIXEL_SIZE, 0);
    this.lowerTorso.add(this.upperTorso);

    this.neck.name = 'Bone_Neck';
    this.neck.position.set(0, 6 * PIXEL_SIZE, 0);
    this.upperTorso.add(this.neck);

    this.head.name = 'Bone_Head';
    this.head.position.set(0, 0, 0);
    this.neck.add(this.head);

    const initShoulderX = (4 + 2) * PIXEL_SIZE; // Classic 4px default
    this.rightUpperArm.name = 'Bone_RightUpperArm';
    this.rightUpperArm.position.set(-initShoulderX, 4 * PIXEL_SIZE, 0);
    this.upperTorso.add(this.rightUpperArm);

    this.rightForearm.name = 'Bone_RightForearm';
    this.rightForearm.position.set(0, -4 * PIXEL_SIZE, 0);
    this.rightUpperArm.add(this.rightForearm);

    this.leftUpperArm.name = 'Bone_LeftUpperArm';
    this.leftUpperArm.position.set(initShoulderX, 4 * PIXEL_SIZE, 0);
    this.upperTorso.add(this.leftUpperArm);

    this.leftForearm.name = 'Bone_LeftForearm';
    this.leftForearm.position.set(0, -4 * PIXEL_SIZE, 0);
    this.leftUpperArm.add(this.leftForearm);

    this.rightThigh.name = 'Bone_RightThigh';
    this.rightThigh.position.set(-2 * PIXEL_SIZE, 0, 0);
    this.pelvis.add(this.rightThigh);

    this.rightShin.name = 'Bone_RightShin';
    this.rightShin.position.set(0, -6 * PIXEL_SIZE, 0);
    this.rightThigh.add(this.rightShin);

    this.leftThigh.name = 'Bone_LeftThigh';
    this.leftThigh.position.set(2 * PIXEL_SIZE, 0, 0);
    this.pelvis.add(this.leftThigh);

    this.leftShin.name = 'Bone_LeftShin';
    this.leftShin.position.set(0, -6 * PIXEL_SIZE, 0);
    this.leftThigh.add(this.leftShin);

    this.boneMap = {
      pelvis: this.pelvis,
      lowerTorso: this.lowerTorso,
      upperTorso: this.upperTorso,
      head: this.head,
      rightUpperArm: this.rightUpperArm,
      rightForearm: this.rightForearm,
      leftUpperArm: this.leftUpperArm,
      leftForearm: this.leftForearm,
      rightThigh: this.rightThigh,
      rightShin: this.rightShin,
      leftThigh: this.leftThigh,
      leftShin: this.leftShin,
    };

    // 2. Materials (Three.js compiles USE_SKINNING variant automatically for SkinnedMesh)
    this.innerMaterial = createCinematicVoxelMaterial({
      vertexColors: false,
      lighting: initialLighting,
      cacheKey: 'inner-textured',
    });

    this.outerMaterial = createCinematicVoxelMaterial({
      vertexColors: true,
      lighting: initialLighting,
      cacheKey: 'outer-voxel',
    });

    // 3. Rigid Head + 3D Voxel Hat mounted directly on `head` bone
    const headInner = new THREE.Mesh(new THREE.BufferGeometry(), this.innerMaterial);
    headInner.name = 'head_inner';
    headInner.position.set(0, 4 * PIXEL_SIZE, 0);
    headInner.castShadow = true;
    headInner.receiveShadow = true;
    headInner.userData.pickPart = 'head';
    this.head.add(headInner);

    const headOuter = new THREE.Mesh(new THREE.BufferGeometry(), this.outerMaterial);
    headOuter.name = 'head_outer';
    headOuter.position.set(0, 4 * PIXEL_SIZE, 0);
    headOuter.castShadow = true;
    headOuter.receiveShadow = true;
    headOuter.userData.pickPart = 'head';
    this.head.add(headOuter);

    this.headPart = { inner: headInner, outer: headOuter };

    // 4. Five Bendable SkinnedMesh Pairs (detached at origin with explicit analytical rest inverses)
    const createSkinnedLimb = (
      key: LimbKey,
      bone0: THREE.Bone,
      bone1: THREE.Bone,
      rest0: [number, number, number],
      rest1: [number, number, number],
      invertBoneOrder: boolean,
    ): SkinnedLimbPair => {
      const inv0 = new THREE.Matrix4().makeTranslation(-rest0[0], -rest0[1], -rest0[2]);
      const inv1 = new THREE.Matrix4().makeTranslation(-rest1[0], -rest1[1], -rest1[2]);
      const skeleton = new THREE.Skeleton([bone0, bone1], [inv0, inv1]);

      const inner = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.innerMaterial);
      inner.name = `${key}_inner`;
      inner.castShadow = true;
      inner.receiveShadow = true;
      inner.frustumCulled = false;
      inner.bindMode = THREE.DetachedBindMode;
      inner.bind(skeleton, IDENTITY_MATRIX);
      inner.userData.pickPart = key;
      this.root.add(inner);

      const outer = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.outerMaterial);
      outer.name = `${key}_outer`;
      outer.castShadow = true;
      outer.receiveShadow = true;
      outer.frustumCulled = false;
      outer.bindMode = THREE.DetachedBindMode;
      outer.bind(skeleton, IDENTITY_MATRIX);
      outer.userData.pickPart = key;
      this.root.add(outer);

      return {
        inner,
        outer,
        skeleton,
        upperBone: invertBoneOrder ? bone1 : bone0,
        lowerBone: invertBoneOrder ? bone0 : bone1,
        invertBoneOrder,
      };
    };

    this.limbs = {
      torso: createSkinnedLimb(
        'torso',
        this.lowerTorso,
        this.upperTorso,
        [0, 12 * PIXEL_SIZE, 0],
        [0, 18 * PIXEL_SIZE, 0],
        true,
      ),
      rightArm: createSkinnedLimb(
        'rightArm',
        this.rightUpperArm,
        this.rightForearm,
        [-initShoulderX, 22 * PIXEL_SIZE, 0],
        [-initShoulderX, 18 * PIXEL_SIZE, 0],
        false,
      ),
      leftArm: createSkinnedLimb(
        'leftArm',
        this.leftUpperArm,
        this.leftForearm,
        [initShoulderX, 22 * PIXEL_SIZE, 0],
        [initShoulderX, 18 * PIXEL_SIZE, 0],
        false,
      ),
      rightLeg: createSkinnedLimb(
        'rightLeg',
        this.rightThigh,
        this.rightShin,
        [-2 * PIXEL_SIZE, 12 * PIXEL_SIZE, 0],
        [-2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
        false,
      ),
      leftLeg: createSkinnedLimb(
        'leftLeg',
        this.leftThigh,
        this.leftShin,
        [2 * PIXEL_SIZE, 12 * PIXEL_SIZE, 0],
        [2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
        false,
      ),
    };

    // 5. Animated 3D facial sub-rig aligned with head center inside `head` bone
    this.faceRig = new FaceRig3D(this.outerMaterial);
    this.faceRig.group.position.set(0, 4 * PIXEL_SIZE, 0);
    this.head.add(this.faceRig.group);

    // 6. 3D Voxel Accessories parented to exact articulated bones (Hand prop follows elbow!)
    this.propsManager = new VoxelPropsManager(this.outerMaterial);
    this.head.add(this.propsManager.headGroup);
    this.head.add(this.propsManager.faceGroup);
    this.upperTorso.add(this.propsManager.backGroup);
    this.rightForearm.add(this.propsManager.handGroup);

    // 6b. Milestone B Resource Pack Equipment Manager (Skinned Armor, 3D Items, World Prop)
    this.equipmentManager = new EquipmentRigManager({
      root: this.root,
      headBone: this.head,
      upperTorsoBone: this.upperTorso,
      rightForearmBone: this.rightForearm,
      leftForearmBone: this.leftForearm,
      torsoSkeleton: this.limbs.torso.skeleton,
      rightArmSkeleton: this.limbs.rightArm.skeleton,
      leftArmSkeleton: this.limbs.leftArm.skeleton,
      rightLegSkeleton: this.limbs.rightLeg.skeleton,
      leftLegSkeleton: this.limbs.leftLeg.skeleton,
    });

    // 7. Subtle stream-safe 3D Joint Selection Markers (hidden by default; shown in Pose Editor)
    this.jointMarkersGroup.name = 'JointSelectionMarkers';
    this.jointMarkersGroup.visible = false;
    this.jointMarkerGeo = new THREE.SphereGeometry(0.024, 14, 10);
    this.jointDefaultMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
      depthTest: false,
    });
    this.jointSelectedMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
    });

    for (const boneId of POSE_BONE_ORDER) {
      const marker = new THREE.Mesh(this.jointMarkerGeo, this.jointDefaultMat);
      marker.name = `JointMarker_${boneId}`;
      marker.visible = false;
      marker.renderOrder = 999;
      marker.userData.poseBoneId = boneId;
      // Place head marker at chin/neck base so the avatar's eyes & face stay 100% unobstructed
      if (boneId === 'head') {
        marker.position.set(0, 0.2 * PIXEL_SIZE, 2.2 * PIXEL_SIZE);
      } else if (boneId === 'lowerTorso') {
        marker.position.set(0, 2.6 * PIXEL_SIZE, 2.2 * PIXEL_SIZE);
      } else if (boneId === 'pelvis') {
        marker.position.set(0, 0, 2.4 * PIXEL_SIZE);
      }
      this.boneMap[boneId].add(marker);
      this.jointMarkers.set(boneId, marker);
    }

    // Apply initial pose immediately so first rendered frame has zero jump
    this.applyBonePoseImmediate();
  }

  private getShoulderX(modelType = this.currentModelType): number {
    const armW = modelType === 'slim' ? 3 : 4;
    return (4 + armW * 0.5) * PIXEL_SIZE;
  }

  /** Rebuilds inner subdivided meshes, composited face texture, 3D outer voxel layers, and 3D face rig. */
  setSkin(
    skin: ParsedSkin,
    modelType: ModelType,
    extrusionDepth: number,
    faceMap?: FaceFeatureMap,
  ): RigMetrics {
    const skinChanged = !this.currentSkin || this.currentSkin.id !== skin.id;
    const modelChanged = this.currentModelType !== modelType;

    this.currentSkin = skin;
    this.currentModelType = modelType;
    this.currentExtrusionDepth = extrusionDepth;
    if (faceMap) {
      this.currentFaceMap = faceMap;
    } else if (skinChanged || !this.currentFaceMap) {
      this.currentFaceMap = skin.autoFaceMap;
    }

    if (skinChanged || !this.skinTexture || faceMap) {
      this.refreshCompositedFaceAndTexture();
    }

    const uvs = getCharacterUVSet(modelType);
    const shoulderX = this.getShoulderX(modelType);

    // Update shoulder pivots & analytical arm rest-pose boneInverses when arm width changes
    this.rightUpperArm.position.set(-shoulderX, 4 * PIXEL_SIZE, 0);
    this.leftUpperArm.position.set(shoulderX, 4 * PIXEL_SIZE, 0);

    this.limbs.rightArm.skeleton.boneInverses[0].makeTranslation(
      shoulderX,
      -22 * PIXEL_SIZE,
      0,
    );
    this.limbs.rightArm.skeleton.boneInverses[1].makeTranslation(
      shoulderX,
      -18 * PIXEL_SIZE,
      0,
    );
    this.limbs.leftArm.skeleton.boneInverses[0].makeTranslation(
      -shoulderX,
      -22 * PIXEL_SIZE,
      0,
    );
    this.limbs.leftArm.skeleton.boneInverses[1].makeTranslation(
      -shoulderX,
      -18 * PIXEL_SIZE,
      0,
    );

    this.equipmentManager.setModelType(modelType);

    // Rebuild inner geometries when first initialized or when Classic/Slim changes
    if (skinChanged || modelChanged || !this.headPart.inner.geometry.attributes.position) {
      this.swapGeometry(this.headPart.inner, buildInnerPartBoxGeometry(uvs.inner.head));
      this.swapGeometry(
        this.limbs.torso.inner,
        buildBendableInnerPartGeometry(uvs.inner.torso, {
          invertBoneOrder: true,
          restOffset: [0, 18 * PIXEL_SIZE, 0],
        }),
      );
      this.swapGeometry(
        this.limbs.rightArm.inner,
        buildBendableInnerPartGeometry(uvs.inner.rightArm, {
          restOffset: [-shoulderX, 18 * PIXEL_SIZE, 0],
        }),
      );
      this.swapGeometry(
        this.limbs.leftArm.inner,
        buildBendableInnerPartGeometry(uvs.inner.leftArm, {
          restOffset: [shoulderX, 18 * PIXEL_SIZE, 0],
        }),
      );
      this.swapGeometry(
        this.limbs.rightLeg.inner,
        buildBendableInnerPartGeometry(uvs.inner.rightLeg, {
          restOffset: [-2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
        }),
      );
      this.swapGeometry(
        this.limbs.leftLeg.inner,
        buildBendableInnerPartGeometry(uvs.inner.leftLeg, {
          restOffset: [2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
        }),
      );
    }

    return this.rebuildOuterLayers(extrusionDepth);
  }

  /**
   * Rebuilds the 3D voxel-extruded outer layer meshes (fast <2ms on depth slider drag).
   * Safe to call at ANY bent pose because SkinnedMeshes use constant rest-pose boneInverses!
   */
  rebuildOuterLayers(extrusionDepth: number): RigMetrics {
    this.currentExtrusionDepth = extrusionDepth;
    if (!this.currentSkin) return this.metrics;

    const uvs = getCharacterUVSet(this.currentModelType);
    const shoulderX = this.getShoulderX(this.currentModelType);

    let totalVoxels = 0;
    let totalQuads = 0;

    // 1. Rigid Head Hat (no joint splitting needed -> maximum greedy-mesh compression)
    const hatData = generateVoxelOuterMeshData(
      this.currentSkin.rgba,
      uvs.outer.hat,
      extrusionDepth,
    );
    totalVoxels += hatData.voxelCount;
    totalQuads += hatData.quadCount;
    this.swapGeometry(this.headPart.outer, buildVoxelBufferGeometry(hatData));

    // 2. Five Bendable Skinned Outer Layers (split across joint band + identical analytical weights)
    const skinnedOuterSpecs: {
      key: Exclude<OuterLayerPartKey, 'hat'>;
      mesh: THREE.SkinnedMesh;
      restOffset: [number, number, number];
      invertBoneOrder?: boolean;
    }[] = [
      {
        key: 'jacket',
        mesh: this.limbs.torso.outer,
        restOffset: [0, 18 * PIXEL_SIZE, 0],
        invertBoneOrder: true,
      },
      {
        key: 'rightSleeve',
        mesh: this.limbs.rightArm.outer,
        restOffset: [-shoulderX, 18 * PIXEL_SIZE, 0],
      },
      {
        key: 'leftSleeve',
        mesh: this.limbs.leftArm.outer,
        restOffset: [shoulderX, 18 * PIXEL_SIZE, 0],
      },
      {
        key: 'rightPants',
        mesh: this.limbs.rightLeg.outer,
        restOffset: [-2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
      },
      {
        key: 'leftPants',
        mesh: this.limbs.leftLeg.outer,
        restOffset: [2 * PIXEL_SIZE, 6 * PIXEL_SIZE, 0],
      },
    ];

    for (const spec of skinnedOuterSpecs) {
      const data = generateVoxelOuterMeshData(
        this.currentSkin.rgba,
        uvs.outer[spec.key],
        extrusionDepth,
        PIXEL_SIZE,
        { splitYIndices: BENDABLE_LIMB_SPLIT_Y_INDICES },
      );
      totalVoxels += data.voxelCount;
      totalQuads += data.quadCount;
      const geo = buildSkinnedVoxelBufferGeometry(data, {
        invertBoneOrder: spec.invertBoneOrder,
        restOffset: spec.restOffset,
      });
      this.swapGeometry(spec.mesh, geo);
    }

    this.metrics = {
      outerVoxelCount: totalVoxels,
      outerQuadCount: totalQuads,
      outerTriangleCount: totalQuads * 2,
    };
    return this.metrics;
  }

  setOuterLayerVisibility(visibility: OuterLayerVisibility): void {
    this.headPart.outer.visible = visibility.hat;
    this.limbs.torso.outer.visible = visibility.jacket;
    this.limbs.rightArm.outer.visible = visibility.rightSleeve;
    this.limbs.leftArm.outer.visible = visibility.leftSleeve;
    this.limbs.rightLeg.outer.visible = visibility.rightPants;
    this.limbs.leftLeg.outer.visible = visibility.leftPants;
  }

  updateLighting(lighting: LightingConfig): void {
    updateCinematicMaterial(this.innerMaterial, lighting);
    updateCinematicMaterial(this.outerMaterial, lighting);
  }

  setIdleEnabled(enabled: boolean): void {
    this.idleEnabled = enabled;
    this.faceRig.setIdleEnabled(enabled);
  }

  setFaceMap(faceMap: FaceFeatureMap): void {
    this.currentFaceMap = faceMap;
    this.refreshCompositedFaceAndTexture();
  }

  setFaceBlendshapes(shapes: FaceBlendshapes): void {
    this.faceRig.setBlendshapes(shapes);
  }

  setAutoBlink(enabled: boolean): void {
    this.faceRig.setAutoBlink(enabled);
  }

  setTrackingPose(
    pose: HeadPose | null,
    bodyFollowStrength?: number,
    bodyPose?: BodyTrackPose | null,
  ): void {
    this.trackedHeadPose = pose ? { ...pose } : null;
    this.trackedBodyPose = bodyPose
      ? {
          ...bodyPose,
          rightArm: { ...bodyPose.rightArm },
          leftArm: { ...bodyPose.leftArm },
        }
      : null;
    if (typeof bodyFollowStrength === 'number') {
      this.bodyFollowStrength = Math.max(0, Math.min(1, bodyFollowStrength));
    }
  }

  setProps(props: AvatarPropsConfig): void {
    this.propsManager.setProps(props);
  }

  setEquipment(pack: LoadedResourcePack, config: EquipmentConfig): void {
    this.equipmentManager.setEquipment(pack, config);
  }

  /** Updates manual pose target, VTuber Pose-Lock Hybrid toggle, and idle sway intensity. */
  setPoseConfig(
    pose: AvatarPoseData,
    poseLockEnabled: boolean,
    idleSwayAmount: number,
  ): void {
    this.manualPose = clonePoseData(pose);
    this.poseLockEnabled = poseLockEnabled;
    this.idleSwayAmount = Math.max(0, Math.min(1, idleSwayAmount));
  }

  /** Controls visibility and highlight styling of stream-safe 3D joint selection markers. */
  setJointMarkersState(visible: boolean, selectedBoneId: PoseBoneId | null): void {
    this.selectedBoneId = selectedBoneId;
    this.jointMarkersGroup.visible = visible;
    for (const [boneId, marker] of this.jointMarkers.entries()) {
      marker.visible = visible;
      const isSelected = boneId === selectedBoneId;
      marker.material = isSelected ? this.jointSelectedMat : this.jointDefaultMat;
      marker.scale.setScalar(isSelected ? 1.38 : 1.0);
    }
  }

  getBoneObject(boneId: PoseBoneId): THREE.Bone {
    return this.boneMap[boneId];
  }

  setDraggingBone(boneId: PoseBoneId | null): void {
    this.draggingBoneId = boneId;
    if (boneId) {
      // Snap dragged bone to exact manual pose before gizmo manipulation begins
      const b = this.boneMap[boneId];
      const deg = this.manualPose.bones[boneId];
      b.rotation.set(deg.x * DEG_TO_RAD, deg.y * DEG_TO_RAD, deg.z * DEG_TO_RAD);
    }
  }

  /**
   * Reads the dragged bone's current local Euler rotation, clamps to anatomical limits,
   * updates internal manualPose, and returns clean degrees for Zustand store sync.
   */
  syncDraggedBoneRotation(boneId: PoseBoneId): BoneEulerDeg {
    const bone = this.boneMap[boneId];
    const clamped = clampBoneRotation(boneId, {
      x: bone.rotation.x * RAD_TO_DEG,
      y: bone.rotation.y * RAD_TO_DEG,
      z: bone.rotation.z * RAD_TO_DEG,
    });
    bone.rotation.set(
      clamped.x * DEG_TO_RAD,
      clamped.y * DEG_TO_RAD,
      clamped.z * DEG_TO_RAD,
    );
    this.manualPose.bones[boneId] = clamped;
    return clamped;
  }

  /** Returns all pickable objects (joint markers first, then inner body meshes) for raycasting. */
  getPickableObjects(includeJointMarkers: boolean): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    if (includeJointMarkers) {
      for (const marker of this.jointMarkers.values()) {
        if (marker.visible) list.push(marker);
      }
    }
    list.push(
      this.headPart.inner,
      this.limbs.torso.inner,
      this.limbs.rightArm.inner,
      this.limbs.leftArm.inner,
      this.limbs.rightLeg.inner,
      this.limbs.leftLeg.inner,
    );
    return list;
  }

  /** Refresh SkinnedMesh bounding spheres before interactive click raycasting. */
  refreshSkinnedRaycastBounds(): void {
    this.root.updateMatrixWorld(true);
    for (const limb of Object.values(this.limbs)) {
      limb.inner.computeBoundingSphere();
      limb.inner.computeBoundingBox();
    }
  }

  /**
   * Resolves a raycast intersection on any avatar mesh or joint sphere into the exact
   * `PoseBoneId` (splitting upper vs lower arm, thigh vs shin, and lower vs upper torso
   * geometrically along each limb's live bone axis!).
   */
  resolvePickedBone(hit: THREE.Intersection): PoseBoneId | null {
    const directId = hit.object.userData.poseBoneId as PoseBoneId | undefined;
    if (directId) return directId;

    const part = hit.object.userData.pickPart as ('head' | LimbKey) | undefined;
    if (!part) return null;
    if (part === 'head') return 'head';

    const chooseSplitBone = (
      upperBone: THREE.Bone,
      jointBone: THREE.Bone,
      upperId: PoseBoneId,
      lowerId: PoseBoneId,
    ): PoseBoneId => {
      jointBone.getWorldPosition(this._tmpPosA);
      upperBone.getWorldQuaternion(this._tmpQuat);
      this._tmpAxis.set(0, 1, 0).applyQuaternion(this._tmpQuat);
      this._tmpPosB.copy(hit.point).sub(this._tmpPosA);
      return this._tmpPosB.dot(this._tmpAxis) >= 0 ? upperId : lowerId;
    };

    if (part === 'rightArm') {
      return chooseSplitBone(
        this.rightUpperArm,
        this.rightForearm,
        'rightUpperArm',
        'rightForearm',
      );
    }
    if (part === 'leftArm') {
      return chooseSplitBone(
        this.leftUpperArm,
        this.leftForearm,
        'leftUpperArm',
        'leftForearm',
      );
    }
    if (part === 'rightLeg') {
      return chooseSplitBone(
        this.rightThigh,
        this.rightShin,
        'rightThigh',
        'rightShin',
      );
    }
    if (part === 'leftLeg') {
      return chooseSplitBone(
        this.leftThigh,
        this.leftShin,
        'leftThigh',
        'leftShin',
      );
    }
    // Torso splits at waist (`upperTorso` pivot)
    return chooseSplitBone(
      this.lowerTorso,
      this.upperTorso,
      'upperTorso',
      'lowerTorso',
    );
  }

  private refreshCompositedFaceAndTexture(): void {
    if (!this.currentSkin) return;
    const activeMap = this.currentFaceMap ?? this.currentSkin.autoFaceMap;
    const compositedRgba = compositeBaseFaceRgba(this.currentSkin.rgba, activeMap);

    if (this.skinTexture) {
      this.skinTexture.dispose();
    }
    this.skinTexture = createCrispSkinTexture(compositedRgba);
    this.innerMaterial.map = this.skinTexture;
    this.innerMaterial.needsUpdate = true;

    this.faceRig.rebuild(this.currentSkin.rgba, activeMap);
  }

  triggerEmote(emote: EmoteId): void {
    this.activeEmote = emote;
    this.emoteTimer = 0;
  }

  getMetrics(): RigMetrics {
    return this.metrics;
  }

  private applyBonePoseImmediate(): void {
    this.pelvis.position.y = (12 + this.manualPose.pelvisOffsetY) * PIXEL_SIZE;
    for (const id of POSE_BONE_ORDER) {
      const b = this.boneMap[id];
      const deg = this.manualPose.bones[id];
      b.rotation.set(deg.x * DEG_TO_RAD, deg.y * DEG_TO_RAD, deg.z * DEG_TO_RAD);
    }
    this.neck.rotation.set(0, 0, 0);
  }

  /**
   * Advances manual FK pose damping, VTuber Pose-Lock Hybrid blending, live webcam
   * head tracking, living idle sway, procedural emotes, 3D face rig, and spring props.
   */
  update(delta: number): void {
    const dt = Math.min(delta, 0.05);
    this.elapsed += dt;

    const pb = this.manualPose.bones;
    const hasLiveHead = this.trackedHeadPose !== null;
    const swayScale = this.idleEnabled ? this.idleSwayAmount : 0;

    // 1. Start from Manual Pose targets (in radians)
    let pelvisY = (12 + this.manualPose.pelvisOffsetY) * PIXEL_SIZE;

    let pelvisX = pb.pelvis.x * DEG_TO_RAD;
    let pelvisRotY = pb.pelvis.y * DEG_TO_RAD;
    let pelvisZ = pb.pelvis.z * DEG_TO_RAD;

    let lowerTorsoX = pb.lowerTorso.x * DEG_TO_RAD;
    let lowerTorsoY = pb.lowerTorso.y * DEG_TO_RAD;
    let lowerTorsoZ = pb.lowerTorso.z * DEG_TO_RAD;

    let upperTorsoX = pb.upperTorso.x * DEG_TO_RAD;
    let upperTorsoY = pb.upperTorso.y * DEG_TO_RAD;
    let upperTorsoZ = pb.upperTorso.z * DEG_TO_RAD;

    // Live head tracking & micro-motion sit on `neck`, while manual head pose sits on `head`
    let neckX = 0;
    let neckY = 0;
    let neckZ = 0;

    const headX = pb.head.x * DEG_TO_RAD;
    const headY = pb.head.y * DEG_TO_RAD;
    const headZ = pb.head.z * DEG_TO_RAD;

    let rUpperArmX = pb.rightUpperArm.x * DEG_TO_RAD;
    let rUpperArmY = pb.rightUpperArm.y * DEG_TO_RAD;
    let rUpperArmZ = pb.rightUpperArm.z * DEG_TO_RAD;
    let rForearmX = pb.rightForearm.x * DEG_TO_RAD;
    let rForearmY = pb.rightForearm.y * DEG_TO_RAD;
    let rForearmZ = pb.rightForearm.z * DEG_TO_RAD;

    let lUpperArmX = pb.leftUpperArm.x * DEG_TO_RAD;
    let lUpperArmY = pb.leftUpperArm.y * DEG_TO_RAD;
    let lUpperArmZ = pb.leftUpperArm.z * DEG_TO_RAD;
    let lForearmX = pb.leftForearm.x * DEG_TO_RAD;
    let lForearmY = pb.leftForearm.y * DEG_TO_RAD;
    let lForearmZ = pb.leftForearm.z * DEG_TO_RAD;

    let rThighX = pb.rightThigh.x * DEG_TO_RAD;
    const rThighY = pb.rightThigh.y * DEG_TO_RAD;
    const rThighZ = pb.rightThigh.z * DEG_TO_RAD;
    let rShinX = pb.rightShin.x * DEG_TO_RAD;
    const rShinY = pb.rightShin.y * DEG_TO_RAD;
    const rShinZ = pb.rightShin.z * DEG_TO_RAD;

    let lThighX = pb.leftThigh.x * DEG_TO_RAD;
    const lThighY = pb.leftThigh.y * DEG_TO_RAD;
    const lThighZ = pb.leftThigh.z * DEG_TO_RAD;
    let lShinX = pb.leftShin.x * DEG_TO_RAD;
    const lShinY = pb.leftShin.y * DEG_TO_RAD;
    const lShinZ = pb.leftShin.z * DEG_TO_RAD;

    // 2. Living Idle Breathing & Secondary Sway (scaled smoothly by `idleSwayAmount`)
    if (swayScale > 0.001) {
      const breathe = Math.sin(this.elapsed * 2.1);
      const sway = Math.sin(this.elapsed * 0.95);
      const headIdleScale = hasLiveHead ? 0.14 : 1.0;
      const bodyIdleScale = this.poseLockEnabled ? 0.45 : hasLiveHead ? 0.4 : 1.0;

      // Subtle vertical breathing only when not locked in a seated/anchored pose
      if (!this.poseLockEnabled) {
        pelvisY += breathe * 0.007 * swayScale;
      }
      // Subtle chest breathing & micro-sway keep even Pose-Locked stances alive!
      upperTorsoX += breathe * 0.018 * swayScale;
      upperTorsoY += sway * 0.026 * swayScale * bodyIdleScale;

      neckY += Math.sin(this.elapsed * 0.95 - 0.4) * 0.062 * swayScale * headIdleScale;
      neckX += Math.sin(this.elapsed * 1.45) * 0.024 * swayScale * headIdleScale;
      neckZ += Math.sin(this.elapsed * 0.7) * 0.018 * swayScale * headIdleScale;

      // Gentle secondary arm & held-weapon breathing sway
      rUpperArmZ += breathe * 0.022 * swayScale;
      lUpperArmZ -= breathe * 0.022 * swayScale;
      rUpperArmX += Math.sin(this.elapsed * 1.15) * 0.026 * swayScale;
      lUpperArmX -= Math.sin(this.elapsed * 1.15) * 0.026 * swayScale;
      rForearmX += Math.sin(this.elapsed * 1.65 - 0.5) * 0.022 * swayScale;
      lForearmX += Math.sin(this.elapsed * 1.65 + 0.5) * 0.018 * swayScale;
    }

    // 3. Live Webcam Head & Optional Full-Body/Arms Tracking + Pose-Lock Hybrid Blending
    const hasFullBody = this.trackedBodyPose !== null && !this.poseLockEnabled;

    if (hasFullBody && this.trackedBodyPose) {
      const bp = this.trackedBodyPose;
      const torsoGain = Math.min(1.25, this.bodyFollowStrength * 1.25);
      const torsoBlend =
        Math.min(1, Math.max(0, (bp.torsoConfidence - 0.3) / 0.4)) * torsoGain;

      // Distribute torso lean/twist smoothly across lower waist (35%) and upper chest (65%)
      const lowerPitch = bp.torsoPitch * 0.35 * torsoBlend;
      const upperPitch = bp.torsoPitch * 0.65 * torsoBlend;
      const lowerYaw = bp.torsoYaw * 0.35 * torsoBlend;
      const upperYaw = bp.torsoYaw * 0.65 * torsoBlend;
      const lowerRoll = bp.torsoRoll * 0.35 * torsoBlend;
      const upperRoll = bp.torsoRoll * 0.65 * torsoBlend;

      lowerTorsoX += lowerPitch;
      lowerTorsoY += lowerYaw;
      lowerTorsoZ += lowerRoll;
      upperTorsoX += upperPitch;
      upperTorsoY += upperYaw;
      upperTorsoZ += upperRoll;

      // Drive head cleanly on top of live torso posture (compensating partial torso turn)
      if (this.trackedHeadPose) {
        const { pitch, yaw, roll } = this.trackedHeadPose;
        neckX += pitch - (lowerPitch + upperPitch) * 0.45;
        neckY += yaw - (lowerYaw + upperYaw) * 0.45;
        neckZ += roll - (lowerRoll + upperRoll) * 0.45;
      }

      // Blend right arm & elbow toward live tracked 3D arm pose weighted by confidence
      const rBlend = Math.min(1, Math.max(0, (bp.rightArm.confidence - 0.35) / 0.4));
      if (rBlend > 0.001) {
        rUpperArmX = THREE.MathUtils.lerp(rUpperArmX, bp.rightArm.upperX, rBlend);
        rUpperArmY = THREE.MathUtils.lerp(rUpperArmY, bp.rightArm.upperY, rBlend);
        rUpperArmZ = THREE.MathUtils.lerp(rUpperArmZ, bp.rightArm.upperZ, rBlend);
        rForearmX = THREE.MathUtils.lerp(rForearmX, bp.rightArm.forearmX, rBlend);
      }

      // Blend left arm & elbow toward live tracked 3D arm pose weighted by confidence
      const lBlend = Math.min(1, Math.max(0, (bp.leftArm.confidence - 0.35) / 0.4));
      if (lBlend > 0.001) {
        lUpperArmX = THREE.MathUtils.lerp(lUpperArmX, bp.leftArm.upperX, lBlend);
        lUpperArmY = THREE.MathUtils.lerp(lUpperArmY, bp.leftArm.upperY, lBlend);
        lUpperArmZ = THREE.MathUtils.lerp(lUpperArmZ, bp.leftArm.upperZ, lBlend);
        lForearmX = THREE.MathUtils.lerp(lForearmX, bp.leftArm.forearmX, lBlend);
      }
    } else if (this.trackedHeadPose) {
      const { pitch, yaw, roll } = this.trackedHeadPose;

      if (this.poseLockEnabled) {
        // POSE-LOCK HYBRID MODE:
        // Body, legs, and arms stay faithfully in the user's custom pose while live
        // webcam tracking drives full Head rotation + tiny organic chest & weapon follow-through!
        const chestFollow = 0.09 * Math.max(0.15, swayScale);
        upperTorsoX += pitch * chestFollow;
        upperTorsoY += yaw * chestFollow;
        upperTorsoZ += roll * chestFollow;

        neckX += pitch * (1 - chestFollow * 0.5);
        neckY += yaw * (1 - chestFollow * 0.5);
        neckZ += roll * (1 - chestFollow * 0.5);

        // Gentle secondary sway on held right arm/weapon proportional to Idle Sway
        rUpperArmX += yaw * 0.06 * swayScale;
        rForearmX += pitch * 0.05 * swayScale;
      } else {
        // HEAD-ONLY MODE WITH PROCEDURAL UPPER-BODY FOLLOW:
        const follow = this.bodyFollowStrength;
        const torsoYaw = yaw * 0.3 * follow;
        const torsoPitch = pitch * 0.2 * follow;
        const torsoRoll = roll * 0.24 * follow;

        upperTorsoX += torsoPitch;
        upperTorsoY += torsoYaw;
        upperTorsoZ += torsoRoll;

        neckX += pitch - torsoPitch * 0.55;
        neckY += yaw - torsoYaw * 0.55;
        neckZ += roll - torsoRoll * 0.55;

        rUpperArmZ += Math.max(-0.14, Math.min(0.18, -torsoRoll * 0.45));
        lUpperArmZ += Math.max(-0.18, Math.min(0.14, -torsoRoll * 0.45));
        rUpperArmX += torsoYaw * 0.14;
        lUpperArmX -= torsoYaw * 0.14;
      }
    }

    // 4. Procedural Emotes (now using smooth bent elbows & knees!)
    if (this.activeEmote !== 'none') {
      this.emoteTimer += dt;
      const t = this.emoteTimer;

      if (this.activeEmote === 'wave') {
        const dur = 2.4;
        if (t < dur) {
          const env =
            Math.sin(Math.min(1, t / 0.25) * (Math.PI / 2)) *
            Math.sin(Math.min(1, (dur - t) / 0.35) * (Math.PI / 2));
          rUpperArmX = THREE.MathUtils.lerp(rUpperArmX, -2.35, env);
          rUpperArmZ = THREE.MathUtils.lerp(rUpperArmZ, 0.42, env);
          rForearmX = THREE.MathUtils.lerp(rForearmX, -0.85, env);
          rForearmZ = THREE.MathUtils.lerp(rForearmZ, Math.sin(t * 12.0) * 0.36, env);
          neckZ += -0.11 * env;
          neckY += 0.12 * env;
          upperTorsoZ += -0.06 * env;
        } else {
          this.activeEmote = 'none';
        }
      } else if (this.activeEmote === 'jump') {
        const dur = 1.15;
        if (t < dur) {
          const p = t / dur;
          const arc = Math.sin(p * Math.PI);
          pelvisY += arc * 0.38;
          rUpperArmX = THREE.MathUtils.lerp(rUpperArmX, -2.15, arc);
          lUpperArmX = THREE.MathUtils.lerp(lUpperArmX, -2.15, arc);
          rForearmX = THREE.MathUtils.lerp(rForearmX, -0.55, arc);
          lForearmX = THREE.MathUtils.lerp(lForearmX, -0.55, arc);
          rUpperArmZ = THREE.MathUtils.lerp(rUpperArmZ, 0.45, arc);
          lUpperArmZ = THREE.MathUtils.lerp(lUpperArmZ, -0.45, arc);
          rThighX += -0.42 * arc;
          rShinX += 0.78 * arc;
          lThighX += -0.22 * arc;
          lShinX += 0.56 * arc;
          neckX += -0.14 * arc;
        } else {
          this.activeEmote = 'none';
        }
      } else if (this.activeEmote === 'nod') {
        const dur = 1.6;
        if (t < dur) {
          const env = Math.sin((t / dur) * Math.PI);
          neckX += Math.sin(t * 9.5) * 0.28 * env;
          upperTorsoX += Math.sin(t * 9.5 - 0.35) * 0.06 * env;
        } else {
          this.activeEmote = 'none';
        }
      } else if (this.activeEmote === 'cheer') {
        const dur = 2.2;
        if (t < dur) {
          const env =
            Math.sin(Math.min(1, t / 0.22) * (Math.PI / 2)) *
            Math.sin(Math.min(1, (dur - t) / 0.35) * (Math.PI / 2));
          const bounce = Math.abs(Math.sin(t * 7.5));
          pelvisY += bounce * 0.1 * env;
          rUpperArmX = THREE.MathUtils.lerp(rUpperArmX, -2.45 + Math.sin(t * 10) * 0.14, env);
          lUpperArmX = THREE.MathUtils.lerp(lUpperArmX, -2.45 - Math.sin(t * 10) * 0.14, env);
          rForearmX = THREE.MathUtils.lerp(rForearmX, -0.65, env);
          lForearmX = THREE.MathUtils.lerp(lForearmX, -0.65, env);
          rUpperArmZ = THREE.MathUtils.lerp(rUpperArmZ, 0.32, env);
          lUpperArmZ = THREE.MathUtils.lerp(lUpperArmZ, -0.32, env);
          neckX += -0.1 * env;
        } else {
          this.activeEmote = 'none';
        }
      }
    }

    // 5. Frame-rate-independent damping onto all bones (skipping active TransformControls drag bone!)
    const k = 14;
    const headK = hasLiveHead ? 22 : 14;
    const dampBone = (
      id: PoseBoneId,
      tx: number,
      ty: number,
      tz: number,
      lambda = k,
    ) => {
      if (this.draggingBoneId === id) return;
      const b = this.boneMap[id];
      b.rotation.x = THREE.MathUtils.damp(b.rotation.x, tx, lambda, dt);
      b.rotation.y = THREE.MathUtils.damp(b.rotation.y, ty, lambda, dt);
      b.rotation.z = THREE.MathUtils.damp(b.rotation.z, tz, lambda, dt);
    };

    this.pelvis.position.y = THREE.MathUtils.damp(this.pelvis.position.y, pelvisY, k, dt);
    dampBone('pelvis', pelvisX, pelvisRotY, pelvisZ);
    dampBone('lowerTorso', lowerTorsoX, lowerTorsoY, lowerTorsoZ);
    dampBone('upperTorso', upperTorsoX, upperTorsoY, upperTorsoZ);
    dampBone('head', headX, headY, headZ, headK);

    this.neck.rotation.x = THREE.MathUtils.damp(this.neck.rotation.x, neckX, headK, dt);
    this.neck.rotation.y = THREE.MathUtils.damp(this.neck.rotation.y, neckY, headK, dt);
    this.neck.rotation.z = THREE.MathUtils.damp(this.neck.rotation.z, neckZ, headK, dt);

    dampBone('rightUpperArm', rUpperArmX, rUpperArmY, rUpperArmZ);
    dampBone('rightForearm', rForearmX, rForearmY, rForearmZ);
    dampBone('leftUpperArm', lUpperArmX, lUpperArmY, lUpperArmZ);
    dampBone('leftForearm', lForearmX, lForearmY, lForearmZ);
    dampBone('rightThigh', rThighX, rThighY, rThighZ);
    dampBone('rightShin', rShinX, rShinY, rShinZ);
    dampBone('leftThigh', lThighX, lThighY, lThighZ);
    dampBone('leftShin', lShinX, lShinY, lShinZ);

    // Advance live 3D facial sub-rig (pupils, eyelids, 3D eyebrows, mouth)
    this.faceRig.update(dt);

    // Advance secondary spring physics for 3D cape, wings, and floating halo
    this.propsManager.update(
      dt,
      this.lowerTorso.rotation.x + this.upperTorso.rotation.x,
      this.pelvis.rotation.y + this.lowerTorso.rotation.y + this.upperTorso.rotation.y,
      this.pelvis.position.y,
      this.activeEmote === 'jump' || this.activeEmote === 'cheer',
    );

    // Advance animated Enchantment Glint shaders on equipped items & armor
    this.equipmentManager.update(dt);
  }

  private swapGeometry(mesh: THREE.Mesh, next: THREE.BufferGeometry): void {
    const prev = mesh.geometry;
    mesh.geometry = next;
    prev.dispose();
  }

  dispose(): void {
    this.faceRig.dispose();
    this.propsManager.dispose();
    this.equipmentManager.dispose();
    this.headPart.inner.geometry.dispose();
    this.headPart.outer.geometry.dispose();
    Object.values(this.limbs).forEach((pair) => {
      pair.inner.geometry.dispose();
      pair.outer.geometry.dispose();
      pair.skeleton.dispose();
    });
    this.jointMarkerGeo.dispose();
    this.jointDefaultMat.dispose();
    this.jointSelectedMat.dispose();
    this.innerMaterial.dispose();
    this.outerMaterial.dispose();
    if (this.skinTexture) {
      this.skinTexture.dispose();
    }
  }
}
