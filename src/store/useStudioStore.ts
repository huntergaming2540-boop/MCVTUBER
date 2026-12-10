import { create } from 'zustand';
import { smartAutoDetectFaceMap } from '../engine/faceAutoDetect';
import {
  DEFAULT_PUPIL_SCALE,
  createNeutralBlendshapes,
  getMirroredRole,
  sanitizePupilScale,
  type FaceBlendshapes,
} from '../engine/faceRigMath';
import { backgroundKeepAlive } from '../engine/backgroundKeepAlive';
import { getLightingPreset } from '../engine/lightingPresets';
import {
  DEFAULT_FPS_LIMIT,
  sanitizeFpsLimit,
  type FpsLimit,
} from '../engine/performanceMath';
import {
  createDefaultPropTransform,
  createDefaultPropsTransforms,
  sanitizePropTransform,
  sanitizePropsTransforms,
  type PropSlotKey,
  type PropTransformAdjustment,
} from '../engine/propAdjustMath';
import {
  ARMOR_SLOT_ORDER,
  clampOffsetTransform,
  createDefaultEquipmentConfig,
  createDefaultSocketOffset,
  createDefaultWorldPropOffset,
} from '../engine/itemVoxelExtruder';
import {
  createStarterResourcePack,
  parseResourcePackZip,
  parseStandaloneTexturePng,
} from '../engine/resourcePackLoader';
import type {
  ArmorSlotId,
  EquipmentConfig,
  EquipmentSocketId,
  LoadedResourcePack,
  OffsetTransform,
} from '../engine/resourcePackTypes';
import {
  loadFaceMapFromStorage,
  loadWorkspacePrefs,
  parseProfileJson,
  sanitizePropsConfig,
  saveFaceMapToStorage,
  saveWorkspacePrefs,
  serializeProfileToJson,
  type BlockRigProfileV1,
} from '../engine/profileSerializer';
import {
  PELVIS_OFFSET_MAX_PX,
  PELVIS_OFFSET_MIN_PX,
  POSE_PRESETS,
  applyBoneBendAngleDeg,
  clamp,
  clampBoneRotation,
  clonePoseData,
  loadPoseFromStorage,
  mirrorPoseLR,
  parsePoseJson,
  round1,
  savePoseToStorage,
  serializePoseToJson,
  type AvatarPoseData,
  type BoneEulerDeg,
  type PoseBoneId,
  type PosePresetId,
} from '../engine/poseMath';
import {
  loadDemoSkins,
  parseSkinFile,
  parseSkinFromDataUrl,
} from '../engine/skinParser';
import {
  deleteSavedSkinPreset,
  loadLastActiveAvatarRef,
  loadSavedSkinPresetsFromStorage,
  renameSavedSkinPreset,
  sanitizePresetName,
  saveLastActiveAvatarRef,
  saveSkinPresetsToStorage,
  upsertSavedSkinPreset,
  type SavedSkinPreset,
} from '../engine/skinPresetLibrary';
import type {
  AvatarPropsConfig,
  BackgroundMode,
  BackPropId,
  CameraPresetId,
  EmoteId,
  FaceFeatureMap,
  FaceFeatureRole,
  FacePropId,
  HandPropId,
  HeadPropId,
  LightingConfig,
  LightingPresetId,
  ModelType,
  OuterLayerPartKey,
  OuterLayerVisibility,
  ParsedSkin,
  ParticleEffectMode,
  RigMetrics,
} from '../engine/types';
import {
  loadPreferredCameraId,
  resolvePreferredCameraId,
  savePreferredCameraId,
  type CameraDeviceOption,
} from '../tracking/cameraDeviceMath';
import {
  studioTrackingController,
  type TrackerStatus,
} from '../tracking/faceTracker';
import type { TorsoEuler } from '../tracking/calibrationMath';
import {
  DEFAULT_TRACKING_SETTINGS,
  type HeadPose,
  type TrackingSettings,
} from '../tracking/trackingMath';

export type RightDockTab = 'tracking' | 'lighting';

export type ExpressionTestId = 'neutral' | 'wink' | 'surprised' | 'happy' | 'focused';

export const EXPRESSION_TEST_PRESETS: Record<ExpressionTestId, FaceBlendshapes> = {
  neutral: createNeutralBlendshapes(),
  wink: {
    ...createNeutralBlendshapes(),
    eyeBlinkRight: 1,
    browOuterUpLeft: 0.55,
    mouthSmile: 0.72,
    eyeLookX: 0.25,
  },
  surprised: {
    ...createNeutralBlendshapes(),
    browInnerUp: 0.95,
    browOuterUpLeft: 0.85,
    browOuterUpRight: 0.85,
    jawOpen: 0.85,
    eyeLookY: 0.25,
  },
  happy: {
    ...createNeutralBlendshapes(),
    browOuterUpLeft: 0.35,
    browOuterUpRight: 0.35,
    mouthSmile: 0.95,
    jawOpen: 0.42,
  },
  focused: {
    ...createNeutralBlendshapes(),
    browDownLeft: 0.85,
    browDownRight: 0.85,
    eyeLookX: -0.35,
    mouthSmile: 0.1,
  },
};

export interface StudioState {
  // Skins, Saved User Presets & Rig
  demoSkins: ParsedSkin[];
  savedSkinPresets: SavedSkinPreset[];
  activeSavedPresetId: string | null;
  skinGalleryOpen: boolean;
  presetNotice: string | null;
  activeSkin: ParsedSkin;
  modelType: ModelType;
  modelTypeOverridden: boolean;
  extrusionDepth: number;
  outerLayers: OuterLayerVisibility;
  rigMetrics: RigMetrics;
  uploadError: string | null;
  isUploading: boolean;

  // Phase 2: Interactive Face Mapping & Live Blendshapes
  faceMap: FaceFeatureMap;
  faceBlendshapes: FaceBlendshapes;
  activeExpressionPreset: ExpressionTestId | 'custom';
  autoBlink: boolean;
  lastSavedAt: number | null;
  profileMessage: string | null;
  profileError: string | null;

  // Lighting, Particles & Shading
  lighting: LightingConfig;
  particleEffect: ParticleEffectMode;
  particleIntensity: number;
  particleBurstVersion: number;

  // Background, Performance & OBS Stream Mode
  backgroundMode: BackgroundMode;
  customBgColor: string;
  streamMode: boolean;
  fpsLimit: FpsLimit;
  lowRamMode: boolean;
  backgroundRunEnabled: boolean;

  // Camera & Animation
  cameraPreset: CameraPresetId;
  cameraPresetVersion: number;
  idleEnabled: boolean;
  activeEmote: EmoteId;
  emoteVersion: number;

  // Workspace Layout
  leftDockOpen: boolean;
  rightDockOpen: boolean;
  rightDockTab: RightDockTab;
  faceMapperOpen: boolean;

  // Phase 3: Real-Time Webcam Face Tracking & Mic Lip-Sync
  webcamStatus: TrackerStatus;
  micStatus: TrackerStatus;
  trackingError: string | null;
  trackingSettings: TrackingSettings;
  calibratedAt: number | null;
  cameraDevices: CameraDeviceOption[];
  selectedCameraId: string;
  cameraPermissionNeeded: boolean;
  isLoadingCameras: boolean;
  isSwitchingCamera: boolean;

  // Phase 4: 3D Voxel Accessories & OBS Snapshot / WebM Capture
  props: AvatarPropsConfig;
  isRecording: boolean;
  recordingSeconds: number;
  captureNotice: string | null;
  snapshotRequestVersion: number;
  snapshotForceTransparent: boolean;
  recordToggleVersion: number;

  // Milestone A: Articulated Bendable Rig & Manual Pose Studio
  poseEditorOpen: boolean;
  selectedBoneId: PoseBoneId | null;
  poseData: AvatarPoseData;
  activePosePreset: PosePresetId | 'custom';
  poseLockEnabled: boolean;
  idleSwayAmount: number;
  showGizmos: boolean;
  poseMessage: string | null;
  poseError: string | null;

  // Milestone B: Resource Packs, 3D Extruded Items, Bendable Armor & World Props
  equipmentPanelOpen: boolean;
  starterPack: LoadedResourcePack;
  activeResourcePack: LoadedResourcePack;
  equipment: EquipmentConfig;
  isLoadingPack: boolean;
  packLoadProgress: number;
  packMessage: string | null;
  packError: string | null;

  // Actions
  selectPresetSkin: (id: string) => void;
  setSkinGalleryOpen: (open: boolean) => void;
  saveCurrentAsPreset: (customName?: string, overwriteActive?: boolean) => SavedSkinPreset | null;
  loadSavedSkinPreset: (id: string) => Promise<void>;
  renameSavedPreset: (id: string, nextName: string) => void;
  deleteSavedPreset: (id: string) => void;
  restoreLastActivePreset: () => Promise<void>;
  clearPresetNotice: () => void;
  uploadSkinFile: (file: File) => Promise<void>;
  clearUploadError: () => void;
  setModelType: (type: ModelType) => void;
  resetModelTypeAuto: () => void;
  setExtrusionDepth: (depth: number) => void;
  toggleOuterLayer: (key: OuterLayerPartKey) => void;
  setAllOuterLayers: (visible: boolean) => void;
  setRigMetrics: (metrics: RigMetrics) => void;

  // Phase 2 Face Mapper Actions
  paintFaceCell: (x: number, y: number, role: FaceFeatureRole, mirror?: boolean) => void;
  setEyelidColor: (hex: string) => void;
  setMouthInteriorColor: (hex: string) => void;
  setPupilScale: (scale: number) => void;
  setPupilAutoAdapt: (enabled: boolean) => void;
  runSmartAutoMap: () => void;
  clearFaceMap: () => void;
  setFaceBlendshape: <K extends keyof FaceBlendshapes>(key: K, value: FaceBlendshapes[K]) => void;
  applyExpressionPreset: (id: ExpressionTestId) => void;
  setAutoBlink: (enabled: boolean) => void;
  exportProfileJson: () => string;
  importProfileFile: (file: File) => Promise<void>;
  clearProfileNotice: () => void;

  applyLightingPreset: (presetId: LightingPresetId) => void;
  updateLightingField: <K extends keyof LightingConfig>(
    key: K,
    value: LightingConfig[K],
  ) => void;
  setParticleEffect: (mode: ParticleEffectMode) => void;
  setParticleIntensity: (intensity: number) => void;
  triggerParticleBurst: () => void;

  setBackgroundMode: (mode: BackgroundMode) => void;
  setCustomBgColor: (hex: string) => void;
  setStreamMode: (enabled: boolean) => void;
  toggleStreamMode: () => void;
  setFpsLimit: (limit: FpsLimit) => void;
  setLowRamMode: (enabled: boolean) => void;
  setBackgroundRunEnabled: (enabled: boolean) => void;

  setCameraPreset: (preset: CameraPresetId) => void;
  setIdleEnabled: (enabled: boolean) => void;
  triggerEmote: (emote: EmoteId) => void;

  setLeftDockOpen: (open: boolean) => void;
  setRightDockOpen: (open: boolean) => void;
  setRightDockTab: (tab: RightDockTab) => void;
  setFaceMapperOpen: (open: boolean) => void;

  // Phase 3 Live Tracking Actions
  startWebcamTracking: () => Promise<void>;
  stopWebcamTracking: () => void;
  refreshCameraDevices: () => Promise<void>;
  selectCameraDevice: (deviceId: string) => Promise<void>;
  startMicLipSync: () => Promise<void>;
  stopMicLipSync: () => void;
  calibrateTrackingCenter: () => void;
  applyTrackingCalibration: (headOffset: HeadPose, torsoOffset?: TorsoEuler | null) => void;
  resetTrackingCalibration: () => void;
  updateTrackingSetting: <K extends keyof TrackingSettings>(
    key: K,
    value: TrackingSettings[K],
  ) => void;
  resetTrackingSettings: () => void;
  clearTrackingError: () => void;

  // Phase 4 Props & Capture Actions
  setHeadProp: (prop: HeadPropId) => void;
  setFaceProp: (prop: FacePropId) => void;
  setBackProp: (prop: BackPropId) => void;
  setHandProp: (prop: HandPropId) => void;
  updatePropTransform: (
    slot: PropSlotKey,
    partial: Partial<PropTransformAdjustment>,
  ) => void;
  resetPropTransform: (slot: PropSlotKey) => void;
  resetProps: () => void;
  requestSnapshotPng: (forceTransparent?: boolean) => void;
  requestToggleRecording: () => void;
  setRecordingState: (active: boolean, seconds?: number) => void;
  setCaptureNotice: (notice: string | null) => void;

  // Milestone A Pose Studio Actions
  setPoseEditorOpen: (open: boolean) => void;
  selectBone: (boneId: PoseBoneId | null) => void;
  setBoneRotation: (boneId: PoseBoneId, euler: BoneEulerDeg) => void;
  setBoneAxisAngle: (boneId: PoseBoneId, axis: 'x' | 'y' | 'z', deg: number) => void;
  setBoneBendAngle: (boneId: PoseBoneId, bendDeg: number) => void;
  setPelvisOffsetY: (offsetPx: number) => void;
  applyPosePreset: (presetId: PosePresetId) => void;
  mirrorPose: () => void;
  resetSelectedBone: () => void;
  resetFullPose: () => void;
  setPoseLockEnabled: (enabled: boolean) => void;
  setIdleSwayAmount: (amount: number) => void;
  setShowGizmos: (show: boolean) => void;
  exportPoseJson: () => string;
  importPoseFile: (file: File) => Promise<void>;
  clearPoseNotice: () => void;

  // Milestone B Resource Pack & Equipment Actions
  setEquipmentPanelOpen: (open: boolean) => void;
  importResourcePackZip: (file: File) => Promise<void>;
  importStandaloneTexture: (
    file: File,
    kind: 'item' | 'block' | 'armor1' | 'armor2',
    targetSocket?: EquipmentSocketId,
  ) => Promise<void>;
  resetToStarterPack: () => void;
  equipSocketAsset: (socket: EquipmentSocketId, assetId: string | null) => void;
  setSocketEnchanted: (socket: EquipmentSocketId, enchanted: boolean) => void;
  updateSocketOffset: (socket: EquipmentSocketId, partial: Partial<OffsetTransform>) => void;
  resetSocketOffset: (socket: EquipmentSocketId) => void;
  equipArmorSlot: (slot: ArmorSlotId, armorSetId: string | null) => void;
  equipFullArmorSet: (armorSetId: string | null) => void;
  setArmorSlotEnchanted: (slot: ArmorSlotId, enchanted: boolean) => void;
  setAllArmorEnchanted: (enchanted: boolean) => void;
  equipWorldProp: (assetId: string | null) => void;
  setWorldPropEmissive: (emissive: boolean, color?: string) => void;
  updateWorldPropOffset: (partial: Partial<OffsetTransform>) => void;
  resetWorldPropOffset: () => void;
  clearAllEquipment: () => void;
  clearPackNotice: () => void;
}

function resolveInitialFaceMap(skin: ParsedSkin): FaceFeatureMap {
  const saved = loadFaceMapFromStorage(skin.id);
  if (saved) return saved;
  return {
    grid: [...skin.autoFaceMap.grid],
    eyelidColor: skin.autoFaceMap.eyelidColor,
    mouthInteriorColor: skin.autoFaceMap.mouthInteriorColor,
    pupilScale: DEFAULT_PUPIL_SCALE,
    pupilAutoAdapt: true,
  };
}

const initialDemos = loadDemoSkins();
const initialSavedPresets = loadSavedSkinPresetsFromStorage();
const initialLastRef = loadLastActiveAvatarRef();
const initialSkin =
  (initialLastRef?.kind === 'curated'
    ? initialDemos.find((d) => d.id === initialLastRef.id)
    : undefined) ?? initialDemos[0];
const initialFaceMap = resolveInitialFaceMap(initialSkin);
const initialWorkspace = loadWorkspacePrefs();
const initialFpsLimit: FpsLimit = initialWorkspace?.fpsLimit ?? DEFAULT_FPS_LIMIT;
const initialLowRamMode: boolean = initialWorkspace?.lowRamMode ?? false;
const initialBackgroundRun: boolean = initialWorkspace?.backgroundRunEnabled ?? true;
const initialCameraId: string = loadPreferredCameraId();
studioTrackingController.setSelectedCameraId(initialCameraId);
studioTrackingController.setPerformanceConfig(
  initialFpsLimit,
  initialLowRamMode,
  initialBackgroundRun,
);
const initialSavedPose = loadPoseFromStorage();
const initialPoseData = initialSavedPose ?? clonePoseData(POSE_PRESETS['idle-standing']);
const initialStarterPack = createStarterResourcePack();

function buildPresetSnapshotFromState(
  state: Pick<
    StudioState,
    'activeSkin' | 'modelType' | 'extrusionDepth' | 'outerLayers' | 'faceMap' | 'props'
  >,
  id: string,
  name: string,
): SavedSkinPreset {
  return {
    id,
    name: sanitizePresetName(name, state.activeSkin.name),
    savedAt: Date.now(),
    skinPngDataUrl: state.activeSkin.previewDataUrl,
    facePreviewDataUrl: state.activeSkin.facePreviewDataUrl,
    modelType: state.modelType,
    extrusionDepth: state.extrusionDepth,
    outerLayers: { ...state.outerLayers },
    faceMap: {
      grid: [...state.faceMap.grid],
      eyelidColor: state.faceMap.eyelidColor,
      mouthInteriorColor: state.faceMap.mouthInteriorColor,
      pupilScale: sanitizePupilScale(state.faceMap.pupilScale),
      pupilAutoAdapt: state.faceMap.pupilAutoAdapt !== false,
    },
    props: sanitizePropsConfig(state.props),
    outerLayerPixelCount: state.activeSkin.outerLayerPixelCount,
  };
}

function autoSyncSavedPresetList(
  state: StudioState,
  overrides: Partial<
    Pick<
      StudioState,
      'modelType' | 'extrusionDepth' | 'outerLayers' | 'faceMap' | 'props'
    >
  >,
): SavedSkinPreset[] | null {
  if (!state.activeSavedPresetId) return null;
  const existing = state.savedSkinPresets.find((p) => p.id === state.activeSavedPresetId);
  if (!existing) return null;
  const merged = {
    activeSkin: state.activeSkin,
    modelType: overrides.modelType ?? state.modelType,
    extrusionDepth: overrides.extrusionDepth ?? state.extrusionDepth,
    outerLayers: overrides.outerLayers ?? state.outerLayers,
    faceMap: overrides.faceMap ?? state.faceMap,
    props: overrides.props ?? state.props,
  };
  const updated = buildPresetSnapshotFromState(merged, existing.id, existing.name);
  const nextList = state.savedSkinPresets.map((item) =>
    item.id === existing.id ? updated : item,
  );
  saveSkinPresetsToStorage(nextList);
  return nextList;
}

function inferEmissiveColor(nameOrId: string): string {
  const lower = nameOrId.toLowerCase();
  if (lower.includes('amethyst') || lower.includes('crying_obsidian')) return '#b874ff';
  if (lower.includes('soul') || lower.includes('sea_lantern')) return '#4de1ff';
  if (lower.includes('emerald')) return '#3ce88a';
  if (lower.includes('redstone')) return '#ff5252';
  return '#ffbe55';
}

export const useStudioStore = create<StudioState>((set, get) => ({
  demoSkins: initialDemos,
  savedSkinPresets: initialSavedPresets,
  activeSavedPresetId: null,
  skinGalleryOpen: false,
  presetNotice: null,
  activeSkin: initialSkin,
  modelType: initialSkin.detectedModelType,
  modelTypeOverridden: false,
  extrusionDepth: initialWorkspace?.extrusionDepth ?? 0.6,
  outerLayers: {
    hat: true,
    jacket: true,
    leftSleeve: true,
    rightSleeve: true,
    leftPants: true,
    rightPants: true,
  },
  rigMetrics: {
    outerVoxelCount: initialSkin.outerLayerPixelCount,
    outerQuadCount: 0,
    outerTriangleCount: 0,
  },
  uploadError: null,
  isUploading: false,

  faceMap: initialFaceMap,
  faceBlendshapes: createNeutralBlendshapes(),
  activeExpressionPreset: 'neutral',
  autoBlink: true,
  lastSavedAt: null,
  profileMessage: null,
  profileError: null,

  lighting: getLightingPreset('studio-soft'),
  particleEffect: 'off',
  particleIntensity: 0.75,
  particleBurstVersion: 0,

  backgroundMode: 'studio',
  customBgColor: '#1b2234',
  streamMode: false,
  fpsLimit: initialFpsLimit,
  lowRamMode: initialLowRamMode,
  backgroundRunEnabled: initialBackgroundRun,

  cameraPreset: 'full-body',
  cameraPresetVersion: 0,
  idleEnabled: true,
  activeEmote: 'none',
  emoteVersion: 0,

  leftDockOpen: true,
  rightDockOpen: true,
  rightDockTab: 'lighting',
  faceMapperOpen: false,

  webcamStatus: 'idle',
  micStatus: 'idle',
  trackingError: null,
  trackingSettings: { ...DEFAULT_TRACKING_SETTINGS },
  calibratedAt: null,
  cameraDevices: [],
  selectedCameraId: initialCameraId,
  cameraPermissionNeeded: false,
  isLoadingCameras: false,
  isSwitchingCamera: false,

  props: sanitizePropsConfig(initialWorkspace?.props),
  isRecording: false,
  recordingSeconds: 0,
  captureNotice: null,
  snapshotRequestVersion: 0,
  snapshotForceTransparent: false,
  recordToggleVersion: 0,

  poseEditorOpen: false,
  selectedBoneId: null,
  poseData: initialPoseData,
  activePosePreset: initialSavedPose ? 'custom' : 'idle-standing',
  poseLockEnabled: false,
  idleSwayAmount: 0.45,
  showGizmos: true,
  poseMessage: null,
  poseError: null,

  equipmentPanelOpen: false,
  starterPack: initialStarterPack,
  activeResourcePack: initialStarterPack,
  equipment: createDefaultEquipmentConfig(),
  isLoadingPack: false,
  packLoadProgress: 0,
  packMessage: null,
  packError: null,

  selectPresetSkin: (id) => {
    const found = get().demoSkins.find((s) => s.id === id);
    if (!found) return;
    saveLastActiveAvatarRef({ kind: 'curated', id: found.id });
    set({
      activeSkin: found,
      activeSavedPresetId: null,
      modelType: found.detectedModelType,
      modelTypeOverridden: false,
      faceMap: resolveInitialFaceMap(found),
      uploadError: null,
      profileError: null,
      presetNotice: null,
    });
  },

  setSkinGalleryOpen: (open) => set({ skinGalleryOpen: open }),

  saveCurrentAsPreset: (customName, overwriteActive = false) => {
    const state = get();
    const existingActive =
      overwriteActive && state.activeSavedPresetId
        ? state.savedSkinPresets.find((p) => p.id === state.activeSavedPresetId)
        : undefined;
    const presetId =
      existingActive?.id ??
      `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const resolvedName = sanitizePresetName(
      customName ?? existingActive?.name ?? state.activeSkin.name,
      state.activeSkin.name,
    );
    const snapshot = buildPresetSnapshotFromState(state, presetId, resolvedName);
    const nextList = upsertSavedSkinPreset(state.savedSkinPresets, snapshot);
    const persisted = saveSkinPresetsToStorage(nextList);
    saveLastActiveAvatarRef({ kind: 'saved', id: snapshot.id });
    saveFaceMapToStorage(snapshot.id, snapshot.faceMap);
    set({
      savedSkinPresets: nextList,
      activeSavedPresetId: snapshot.id,
      activeSkin: {
        ...state.activeSkin,
        id: snapshot.id,
        name: snapshot.name,
      },
      lastSavedAt: Date.now(),
      presetNotice: persisted
        ? existingActive
          ? `Updated "${snapshot.name}"`
          : `Saved "${snapshot.name}" to My Presets`
        : 'Saved for this session (browser storage full)',
    });
    return snapshot;
  },

  loadSavedSkinPreset: async (id) => {
    const state = get();
    const preset = state.savedSkinPresets.find((p) => p.id === id);
    if (!preset) return;
    set({ isUploading: true, uploadError: null });
    try {
      const parsed = await parseSkinFromDataUrl(
        preset.skinPngDataUrl,
        preset.name,
        preset.id,
      );
      const nextFaceMap: FaceFeatureMap = {
        grid: [...preset.faceMap.grid],
        eyelidColor: preset.faceMap.eyelidColor,
        mouthInteriorColor: preset.faceMap.mouthInteriorColor,
        pupilScale: sanitizePupilScale(preset.faceMap.pupilScale),
        pupilAutoAdapt: preset.faceMap.pupilAutoAdapt !== false,
      };
      const nextProps = sanitizePropsConfig(preset.props);
      saveLastActiveAvatarRef({ kind: 'saved', id: preset.id });
      saveWorkspacePrefs({
        props: nextProps,
        extrusionDepth: preset.extrusionDepth,
        fpsLimit: state.fpsLimit,
        lowRamMode: state.lowRamMode,
        backgroundRunEnabled: state.backgroundRunEnabled,
      });
      set({
        activeSkin: parsed,
        activeSavedPresetId: preset.id,
        modelType: preset.modelType,
        modelTypeOverridden: preset.modelType !== parsed.detectedModelType,
        extrusionDepth: preset.extrusionDepth,
        outerLayers: { ...preset.outerLayers },
        faceMap: nextFaceMap,
        props: nextProps,
        isUploading: false,
        uploadError: null,
        profileError: null,
        presetNotice: `Loaded "${preset.name}"`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load saved preset.';
      set({ isUploading: false, uploadError: message });
    }
  },

  renameSavedPreset: (id, nextName) => {
    const state = get();
    const nextList = renameSavedSkinPreset(state.savedSkinPresets, id, nextName);
    const updated = nextList.find((p) => p.id === id);
    if (!updated) return;
    saveSkinPresetsToStorage(nextList);
    set({
      savedSkinPresets: nextList,
      activeSkin:
        state.activeSavedPresetId === id
          ? { ...state.activeSkin, name: updated.name }
          : state.activeSkin,
      presetNotice: `Renamed to "${updated.name}"`,
    });
  },

  deleteSavedPreset: (id) => {
    const state = get();
    const target = state.savedSkinPresets.find((p) => p.id === id);
    if (!target) return;
    const nextList = deleteSavedSkinPreset(state.savedSkinPresets, id);
    saveSkinPresetsToStorage(nextList);
    const wasActive = state.activeSavedPresetId === id;
    if (wasActive) {
      saveLastActiveAvatarRef({ kind: 'curated', id: state.demoSkins[0].id });
    }
    set({
      savedSkinPresets: nextList,
      activeSavedPresetId: wasActive ? null : state.activeSavedPresetId,
      presetNotice: `Removed "${target.name}"`,
    });
  },

  restoreLastActivePreset: async () => {
    if (initialLastRef?.kind !== 'saved') return;
    const exists = get().savedSkinPresets.some((p) => p.id === initialLastRef.id);
    if (!exists) return;
    await get().loadSavedSkinPreset(initialLastRef.id);
    set({ presetNotice: null });
  },

  clearPresetNotice: () => set({ presetNotice: null }),

  uploadSkinFile: async (file) => {
    set({ isUploading: true, uploadError: null });
    try {
      const parsed = await parseSkinFile(file);
      const nextFaceMap: FaceFeatureMap = {
        grid: [...parsed.autoFaceMap.grid],
        eyelidColor: parsed.autoFaceMap.eyelidColor,
        mouthInteriorColor: parsed.autoFaceMap.mouthInteriorColor,
        pupilScale: DEFAULT_PUPIL_SCALE,
        pupilAutoAdapt: true,
      };
      const state = get();
      const presetId = `saved-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const skinWithPresetId: ParsedSkin = { ...parsed, id: presetId };
      const snapshot = buildPresetSnapshotFromState(
        {
          activeSkin: skinWithPresetId,
          modelType: parsed.detectedModelType,
          extrusionDepth: state.extrusionDepth,
          outerLayers: state.outerLayers,
          faceMap: nextFaceMap,
          props: state.props,
        },
        presetId,
        parsed.name,
      );
      const nextList = upsertSavedSkinPreset(state.savedSkinPresets, snapshot);
      saveSkinPresetsToStorage(nextList);
      saveLastActiveAvatarRef({ kind: 'saved', id: presetId });
      saveFaceMapToStorage(presetId, nextFaceMap);
      set({
        activeSkin: skinWithPresetId,
        activeSavedPresetId: presetId,
        savedSkinPresets: nextList,
        modelType: parsed.detectedModelType,
        modelTypeOverridden: false,
        faceMap: nextFaceMap,
        isUploading: false,
        uploadError: null,
        presetNotice: `Auto-saved "${snapshot.name}" to My Presets`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load skin PNG.';
      set({ isUploading: false, uploadError: message });
    }
  },

  clearUploadError: () => set({ uploadError: null }),

  setModelType: (type) =>
    set((state) => {
      const synced = autoSyncSavedPresetList(state, { modelType: type });
      return {
        modelType: type,
        modelTypeOverridden: type !== state.activeSkin.detectedModelType,
        ...(synced ? { savedSkinPresets: synced } : {}),
      };
    }),

  resetModelTypeAuto: () =>
    set((state) => {
      const nextType = state.activeSkin.detectedModelType;
      const synced = autoSyncSavedPresetList(state, { modelType: nextType });
      return {
        modelType: nextType,
        modelTypeOverridden: false,
        ...(synced ? { savedSkinPresets: synced } : {}),
      };
    }),

  setExtrusionDepth: (depth) => {
    const clamped = Math.max(0.4, Math.min(1.0, depth));
    const s = get();
    saveWorkspacePrefs({
      props: s.props,
      extrusionDepth: clamped,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
      backgroundRunEnabled: s.backgroundRunEnabled,
    });
    const synced = autoSyncSavedPresetList(s, { extrusionDepth: clamped });
    set({
      extrusionDepth: clamped,
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  toggleOuterLayer: (key) =>
    set((state) => {
      const nextOuterLayers = {
        ...state.outerLayers,
        [key]: !state.outerLayers[key],
      };
      const synced = autoSyncSavedPresetList(state, { outerLayers: nextOuterLayers });
      return {
        outerLayers: nextOuterLayers,
        ...(synced ? { savedSkinPresets: synced } : {}),
      };
    }),

  setAllOuterLayers: (visible) =>
    set((state) => {
      const nextOuterLayers = {
        hat: visible,
        jacket: visible,
        leftSleeve: visible,
        rightSleeve: visible,
        leftPants: visible,
        rightPants: visible,
      };
      const synced = autoSyncSavedPresetList(state, { outerLayers: nextOuterLayers });
      return {
        outerLayers: nextOuterLayers,
        ...(synced ? { savedSkinPresets: synced } : {}),
      };
    }),

  setRigMetrics: (metrics) => set({ rigMetrics: metrics }),

  paintFaceCell: (x, y, role, mirror = false) => {
    if (x < 0 || x > 7 || y < 0 || y > 7) return;
    const state = get();
    const nextGrid = [...state.faceMap.grid];
    let changed = false;

    const idx = y * 8 + x;
    if (nextGrid[idx] !== role) {
      nextGrid[idx] = role;
      changed = true;
    }

    if (mirror) {
      const mx = 7 - x;
      const mIdx = y * 8 + mx;
      const mRole = getMirroredRole(role);
      if (mx !== x && nextGrid[mIdx] !== mRole) {
        nextGrid[mIdx] = mRole;
        changed = true;
      }
    }

    if (!changed) return;
    const nextMap: FaceFeatureMap = {
      ...state.faceMap,
      grid: nextGrid,
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  setEyelidColor: (hex) => {
    const state = get();
    const nextMap: FaceFeatureMap = {
      ...state.faceMap,
      eyelidColor: hex,
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  setMouthInteriorColor: (hex) => {
    const state = get();
    const nextMap: FaceFeatureMap = {
      ...state.faceMap,
      mouthInteriorColor: hex,
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  setPupilScale: (scale) => {
    const state = get();
    const nextMap: FaceFeatureMap = {
      ...state.faceMap,
      pupilScale: sanitizePupilScale(scale),
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  setPupilAutoAdapt: (enabled) => {
    const state = get();
    const nextMap: FaceFeatureMap = {
      ...state.faceMap,
      pupilAutoAdapt: enabled,
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  runSmartAutoMap: () => {
    const state = get();
    const detected = smartAutoDetectFaceMap(state.activeSkin.rgba);
    const nextMap: FaceFeatureMap = {
      ...detected,
      pupilScale: sanitizePupilScale(state.faceMap.pupilScale),
      pupilAutoAdapt: state.faceMap.pupilAutoAdapt !== false,
    };
    saveFaceMapToStorage(state.activeSkin.id, nextMap);
    const synced = autoSyncSavedPresetList(state, { faceMap: nextMap });
    set({
      faceMap: nextMap,
      lastSavedAt: Date.now(),
      profileMessage: 'Smart Auto-Map applied',
      profileError: null,
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  clearFaceMap: () => {
    const state = get();
    const cleared: FaceFeatureMap = {
      grid: new Array(64).fill('none'),
      eyelidColor: state.faceMap.eyelidColor,
      mouthInteriorColor: state.faceMap.mouthInteriorColor,
      pupilScale: sanitizePupilScale(state.faceMap.pupilScale),
      pupilAutoAdapt: state.faceMap.pupilAutoAdapt !== false,
    };
    saveFaceMapToStorage(state.activeSkin.id, cleared);
    const synced = autoSyncSavedPresetList(state, { faceMap: cleared });
    set({
      faceMap: cleared,
      lastSavedAt: Date.now(),
      ...(synced ? { savedSkinPresets: synced } : {}),
    });
  },

  setFaceBlendshape: (key, value) =>
    set((state) => ({
      faceBlendshapes: {
        ...state.faceBlendshapes,
        [key]: value,
      },
      activeExpressionPreset: 'custom',
    })),

  applyExpressionPreset: (id) =>
    set({
      faceBlendshapes: { ...EXPRESSION_TEST_PRESETS[id] },
      activeExpressionPreset: id,
    }),

  setAutoBlink: (enabled) => set({ autoBlink: enabled }),

  exportProfileJson: () => {
    const s = get();
    const profile: BlockRigProfileV1 = {
      version: 1,
      exportedAt: new Date().toISOString(),
      skinName: s.activeSkin.name,
      skinPngDataUrl: s.activeSkin.previewDataUrl,
      modelType: s.modelType,
      extrusionDepth: s.extrusionDepth,
      outerLayers: { ...s.outerLayers },
      faceMap: {
        grid: [...s.faceMap.grid],
        eyelidColor: s.faceMap.eyelidColor,
        mouthInteriorColor: s.faceMap.mouthInteriorColor,
        pupilScale: sanitizePupilScale(s.faceMap.pupilScale),
        pupilAutoAdapt: s.faceMap.pupilAutoAdapt !== false,
      },
      lighting: { ...s.lighting },
      props: sanitizePropsConfig(s.props),
    };
    set({ profileMessage: 'Profile JSON exported', profileError: null });
    return serializeProfileToJson(profile);
  },

  importProfileFile: async (file) => {
    set({ profileError: null, profileMessage: null });
    try {
      const text = await file.text();
      const profile = parseProfileJson(text);
      const skin = await parseSkinFromDataUrl(profile.skinPngDataUrl, profile.skinName);
      saveFaceMapToStorage(skin.id, profile.faceMap);
      const nextProps = sanitizePropsConfig(profile.props);
      const current = get();
      saveWorkspacePrefs({
        props: nextProps,
        extrusionDepth: profile.extrusionDepth,
        fpsLimit: current.fpsLimit,
        lowRamMode: current.lowRamMode,
      });
      set({
        activeSkin: skin,
        modelType: profile.modelType,
        modelTypeOverridden: profile.modelType !== skin.detectedModelType,
        extrusionDepth: profile.extrusionDepth,
        outerLayers: profile.outerLayers,
        faceMap: profile.faceMap,
        lighting: profile.lighting,
        props: nextProps,
        lastSavedAt: Date.now(),
        profileMessage: `Loaded profile "${profile.skinName}"`,
        profileError: null,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to import profile JSON.';
      set({ profileError: message, profileMessage: null });
    }
  },

  clearProfileNotice: () => set({ profileMessage: null, profileError: null }),

  applyLightingPreset: (presetId) => set({ lighting: getLightingPreset(presetId) }),

  updateLightingField: (key, value) =>
    set((state) => ({
      lighting: {
        ...state.lighting,
        [key]: value,
      },
    })),

  setParticleEffect: (mode) => set({ particleEffect: mode }),

  setParticleIntensity: (intensity) =>
    set({ particleIntensity: Math.max(0.25, Math.min(1, intensity)) }),

  triggerParticleBurst: () =>
    set((state) => ({
      particleEffect: 'confetti',
      particleBurstVersion: state.particleBurstVersion + 1,
    })),

  setBackgroundMode: (mode) => set({ backgroundMode: mode }),
  setCustomBgColor: (hex) => set({ customBgColor: hex, backgroundMode: 'custom' }),
  setStreamMode: (enabled) => {
    if (enabled && get().backgroundRunEnabled) {
      backgroundKeepAlive.primeFromUserGesture();
    }
    set({ streamMode: enabled });
  },
  toggleStreamMode: () =>
    set((state) => {
      const next = !state.streamMode;
      if (next && state.backgroundRunEnabled) {
        backgroundKeepAlive.primeFromUserGesture();
      }
      return { streamMode: next };
    }),

  setFpsLimit: (limit) => {
    const nextFps = sanitizeFpsLimit(limit);
    const s = get();
    studioTrackingController.setPerformanceConfig(
      nextFps,
      s.lowRamMode,
      s.backgroundRunEnabled,
    );
    saveWorkspacePrefs({
      props: s.props,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: nextFps,
      lowRamMode: s.lowRamMode,
      backgroundRunEnabled: s.backgroundRunEnabled,
    });
    set({ fpsLimit: nextFps });
  },

  setLowRamMode: (enabled) => {
    const s = get();
    studioTrackingController.setPerformanceConfig(
      s.fpsLimit,
      enabled,
      s.backgroundRunEnabled,
    );
    saveWorkspacePrefs({
      props: s.props,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: enabled,
      backgroundRunEnabled: s.backgroundRunEnabled,
    });
    set({ lowRamMode: enabled });
  },

  setBackgroundRunEnabled: (enabled) => {
    const s = get();
    studioTrackingController.setPerformanceConfig(s.fpsLimit, s.lowRamMode, enabled);
    if (enabled) {
      backgroundKeepAlive.primeFromUserGesture();
    }
    saveWorkspacePrefs({
      props: s.props,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
      backgroundRunEnabled: enabled,
    });
    set({ backgroundRunEnabled: enabled });
  },

  setCameraPreset: (preset) =>
    set((state) => ({
      cameraPreset: preset,
      cameraPresetVersion: state.cameraPresetVersion + 1,
    })),

  setIdleEnabled: (enabled) => set({ idleEnabled: enabled }),

  triggerEmote: (emote) =>
    set((state) => ({
      activeEmote: emote,
      emoteVersion: state.emoteVersion + 1,
    })),

  setLeftDockOpen: (open) => set({ leftDockOpen: open }),
  setRightDockOpen: (open) => set({ rightDockOpen: open }),
  setRightDockTab: (tab) => set({ rightDockTab: tab, rightDockOpen: true }),

  setFaceMapperOpen: (open) =>
    set((state) => ({
      faceMapperOpen: open,
      ...(open
        ? {
            poseEditorOpen: false,
            equipmentPanelOpen: false,
            selectedBoneId: null,
            cameraPreset: 'bust' as CameraPresetId,
            cameraPresetVersion: state.cameraPresetVersion + 1,
          }
        : {}),
    })),

  startWebcamTracking: async () => {
    set({ webcamStatus: 'loading', trackingError: null });
    try {
      const state = get();
      studioTrackingController.updateSettings(state.trackingSettings);
      await studioTrackingController.startWebcam(state.selectedCameraId);
      const effectiveId = studioTrackingController.getSelectedCameraId();
      if (effectiveId !== state.selectedCameraId) {
        savePreferredCameraId(effectiveId);
      }
      set({
        webcamStatus: 'active',
        selectedCameraId: effectiveId,
        trackingError: null,
      });
      // Permission is now granted — refresh list immediately so real camera names appear
      void get().refreshCameraDevices();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to start webcam face tracking.';
      set({ webcamStatus: 'error', trackingError: message });
    }
  },

  stopWebcamTracking: () => {
    studioTrackingController.stopWebcam();
    set({ webcamStatus: 'idle' });
  },

  refreshCameraDevices: async () => {
    set({ isLoadingCameras: true });
    try {
      const { devices, permissionNeeded } =
        await studioTrackingController.listCameraDevices();
      const currentSelected = get().selectedCameraId;
      const resolvedId = resolvePreferredCameraId(currentSelected, devices);
      if (resolvedId !== currentSelected) {
        studioTrackingController.setSelectedCameraId(resolvedId);
        savePreferredCameraId(resolvedId);
      }
      set({
        cameraDevices: devices,
        selectedCameraId: resolvedId,
        cameraPermissionNeeded: permissionNeeded,
        isLoadingCameras: false,
      });
    } catch {
      set({ isLoadingCameras: false });
    }
  },

  selectCameraDevice: async (deviceId) => {
    const trimmed = deviceId.trim();
    const prevId = get().selectedCameraId;
    savePreferredCameraId(trimmed);
    studioTrackingController.setSelectedCameraId(trimmed);
    set({ selectedCameraId: trimmed, trackingError: null });

    if (get().webcamStatus !== 'active') {
      return;
    }

    set({ isSwitchingCamera: true, trackingError: null });
    try {
      await studioTrackingController.switchCamera(trimmed);
      const effectiveId = studioTrackingController.getSelectedCameraId();
      if (effectiveId !== trimmed) {
        savePreferredCameraId(effectiveId);
      }
      set({
        selectedCameraId: effectiveId,
        isSwitchingCamera: false,
        trackingError: null,
      });
    } catch (err) {
      // Restore previous camera selection in UI if live switch failed while old stream kept running
      savePreferredCameraId(prevId);
      studioTrackingController.setSelectedCameraId(prevId);
      const message =
        err instanceof Error ? err.message : 'Unable to switch to selected camera.';
      set({
        selectedCameraId: prevId,
        isSwitchingCamera: false,
        trackingError: message,
      });
    }
  },

  startMicLipSync: async () => {
    set({ micStatus: 'loading', trackingError: null });
    try {
      studioTrackingController.updateSettings(get().trackingSettings);
      await studioTrackingController.startMic();
      set({ micStatus: 'active', trackingError: null });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to start microphone lip-sync.';
      set({ micStatus: 'error', trackingError: message });
    }
  },

  stopMicLipSync: () => {
    studioTrackingController.stopMic();
    set({ micStatus: 'idle' });
  },

  calibrateTrackingCenter: () => {
    studioTrackingController.calibrateNeutral();
    set({ calibratedAt: Date.now() });
  },

  applyTrackingCalibration: (headOffset, torsoOffset) => {
    studioTrackingController.applyNeutralCalibration(headOffset, torsoOffset);
    set({ calibratedAt: Date.now() });
  },

  resetTrackingCalibration: () => {
    studioTrackingController.resetCalibration();
    set({ calibratedAt: null });
  },

  updateTrackingSetting: (key, value) => {
    const next: TrackingSettings = {
      ...get().trackingSettings,
      [key]: value,
    };
    studioTrackingController.updateSettings(next);
    set({ trackingSettings: next });
  },

  resetTrackingSettings: () => {
    const next: TrackingSettings = {
      ...DEFAULT_TRACKING_SETTINGS,
      trackingMode: get().trackingSettings.trackingMode,
    };
    studioTrackingController.updateSettings(next);
    set({ trackingSettings: next });
  },

  clearTrackingError: () => set({ trackingError: null }),

  setHeadProp: (head) => {
    const s = get();
    const nextProps: AvatarPropsConfig = { ...s.props, head };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  setFaceProp: (face) => {
    const s = get();
    const nextProps: AvatarPropsConfig = { ...s.props, face };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  setBackProp: (back) => {
    const s = get();
    const nextProps: AvatarPropsConfig = { ...s.props, back };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  setHandProp: (hand) => {
    const s = get();
    const nextProps: AvatarPropsConfig = { ...s.props, hand };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  updatePropTransform: (slot, partial) => {
    const s = get();
    const currentTransforms = sanitizePropsTransforms(s.props.transforms);
    const nextSlotTransform = sanitizePropTransform({
      ...currentTransforms[slot],
      ...partial,
    });
    const nextProps: AvatarPropsConfig = {
      ...s.props,
      transforms: {
        ...currentTransforms,
        [slot]: nextSlotTransform,
      },
    };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  resetPropTransform: (slot) => {
    const s = get();
    const currentTransforms = sanitizePropsTransforms(s.props.transforms);
    const nextProps: AvatarPropsConfig = {
      ...s.props,
      transforms: {
        ...currentTransforms,
        [slot]: createDefaultPropTransform(),
      },
    };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  resetProps: () => {
    const s = get();
    const nextProps: AvatarPropsConfig = {
      head: 'none',
      face: 'none',
      back: 'none',
      hand: 'none',
      transforms: createDefaultPropsTransforms(),
    };
    saveWorkspacePrefs({
      props: nextProps,
      extrusionDepth: s.extrusionDepth,
      fpsLimit: s.fpsLimit,
      lowRamMode: s.lowRamMode,
    });
    const synced = autoSyncSavedPresetList(s, { props: nextProps });
    set({ props: nextProps, ...(synced ? { savedSkinPresets: synced } : {}) });
  },

  requestSnapshotPng: (forceTransparent = false) =>
    set((state) => ({
      snapshotRequestVersion: state.snapshotRequestVersion + 1,
      snapshotForceTransparent: forceTransparent,
    })),

  requestToggleRecording: () =>
    set((state) => ({
      recordToggleVersion: state.recordToggleVersion + 1,
    })),

  setRecordingState: (active, seconds = 0) =>
    set({ isRecording: active, recordingSeconds: seconds }),

  setCaptureNotice: (notice) => set({ captureNotice: notice }),

  setPoseEditorOpen: (open) =>
    set((state) => ({
      poseEditorOpen: open,
      ...(open
        ? {
            faceMapperOpen: false,
            equipmentPanelOpen: false,
            cameraPreset: 'full-body' as CameraPresetId,
            cameraPresetVersion: state.cameraPresetVersion + 1,
          }
        : {
            selectedBoneId: null,
          }),
    })),

  selectBone: (boneId) => set({ selectedBoneId: boneId }),

  setBoneRotation: (boneId, euler) => {
    const state = get();
    const clamped = clampBoneRotation(boneId, euler);
    const nextPose: AvatarPoseData = {
      ...state.poseData,
      name: 'Custom Pose',
      bones: {
        ...state.poseData.bones,
        [boneId]: clamped,
      },
    };
    savePoseToStorage(nextPose);
    set({ poseData: nextPose, activePosePreset: 'custom' });
  },

  setBoneAxisAngle: (boneId, axis, deg) => {
    const current = get().poseData.bones[boneId];
    get().setBoneRotation(boneId, { ...current, [axis]: deg });
  },

  setBoneBendAngle: (boneId, bendDeg) => {
    const current = get().poseData.bones[boneId];
    const nextEuler = applyBoneBendAngleDeg(boneId, current, bendDeg);
    get().setBoneRotation(boneId, nextEuler);
  },

  setPelvisOffsetY: (offsetPx) => {
    const state = get();
    const clamped = round1(clamp(offsetPx, PELVIS_OFFSET_MIN_PX, PELVIS_OFFSET_MAX_PX));
    const nextPose: AvatarPoseData = {
      ...state.poseData,
      name: 'Custom Pose',
      pelvisOffsetY: clamped,
    };
    savePoseToStorage(nextPose);
    set({ poseData: nextPose, activePosePreset: 'custom' });
  },

  applyPosePreset: (presetId) => {
    const preset = clonePoseData(POSE_PRESETS[presetId]);
    savePoseToStorage(preset);
    set({
      poseData: preset,
      activePosePreset: presetId,
      // Auto-enable Pose-Lock Hybrid on expressive stances so sitting/weapon poses hold cleanly!
      poseLockEnabled: presetId !== 'idle-standing' ? true : get().poseLockEnabled,
      poseMessage: `Applied "${preset.name}"`,
      poseError: null,
    });
  },

  mirrorPose: () => {
    const mirrored = mirrorPoseLR(get().poseData);
    savePoseToStorage(mirrored);
    set({
      poseData: mirrored,
      activePosePreset: 'custom',
      poseMessage: 'Mirrored pose (L ↔ R)',
      poseError: null,
    });
  },

  resetSelectedBone: () => {
    const state = get();
    if (!state.selectedBoneId) return;
    const boneId = state.selectedBoneId;
    const nextPose: AvatarPoseData = {
      ...state.poseData,
      name: 'Custom Pose',
      bones: {
        ...state.poseData.bones,
        [boneId]: { x: 0, y: 0, z: 0 },
      },
    };
    savePoseToStorage(nextPose);
    set({
      poseData: nextPose,
      activePosePreset: 'custom',
      poseMessage: 'Reset selected bone',
      poseError: null,
    });
  },

  resetFullPose: () => {
    const neutral = clonePoseData(POSE_PRESETS['idle-standing']);
    savePoseToStorage(neutral);
    set({
      poseData: neutral,
      activePosePreset: 'idle-standing',
      poseLockEnabled: false,
      poseMessage: 'Reset full pose',
      poseError: null,
    });
  },

  setPoseLockEnabled: (enabled) => set({ poseLockEnabled: enabled }),

  setIdleSwayAmount: (amount) =>
    set({ idleSwayAmount: Math.max(0, Math.min(1, amount)) }),

  setShowGizmos: (show) => set({ showGizmos: show }),

  exportPoseJson: () => {
    const json = serializePoseToJson(get().poseData);
    set({ poseMessage: 'Pose JSON exported', poseError: null });
    return json;
  },

  importPoseFile: async (file) => {
    set({ poseError: null, poseMessage: null });
    try {
      const text = await file.text();
      const parsed = parsePoseJson(text);
      savePoseToStorage(parsed);
      set({
        poseData: parsed,
        activePosePreset: 'custom',
        poseLockEnabled: true,
        poseMessage: `Loaded pose "${parsed.name}"`,
        poseError: null,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load pose JSON.';
      set({ poseError: message, poseMessage: null });
    }
  },

  clearPoseNotice: () => set({ poseMessage: null, poseError: null }),

  setEquipmentPanelOpen: (open) =>
    set((state) => ({
      equipmentPanelOpen: open,
      ...(open
        ? {
            faceMapperOpen: false,
            poseEditorOpen: false,
            selectedBoneId: null,
            cameraPreset: 'full-body' as CameraPresetId,
            cameraPresetVersion: state.cameraPresetVersion + 1,
          }
        : {}),
    })),

  importResourcePackZip: async (file) => {
    set({
      isLoadingPack: true,
      packLoadProgress: 5,
      packError: null,
      packMessage: null,
    });
    try {
      const pack = await parseResourcePackZip(file, (pct) => {
        set({ packLoadProgress: pct });
      });
      set({
        activeResourcePack: pack,
        equipment: createDefaultEquipmentConfig(),
        isLoadingPack: false,
        packLoadProgress: 100,
        packMessage: `Loaded "${pack.name}" (${pack.items.length} items, ${pack.armorSets.length} armor, ${pack.blocks.length} blocks)`,
        packError: null,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load resource pack .zip.';
      set({
        isLoadingPack: false,
        packLoadProgress: 0,
        packError: message,
        packMessage: null,
      });
    }
  },

  importStandaloneTexture: async (file, kind, targetSocket = 'rightHand') => {
    set({ packError: null, packMessage: null });
    try {
      const parsed = await parseStandaloneTexturePng(file, kind);
      const state = get();
      const pack = state.activeResourcePack;

      if (parsed.kind === 'armor') {
        const nextPack: LoadedResourcePack = {
          ...pack,
          armorSets: [parsed.armorSet, ...pack.armorSets],
        };
        const nextArmor = { ...state.equipment.armor };
        if (parsed.armorSet.layer1Rgba) {
          nextArmor.helmet = { ...nextArmor.helmet, armorSetId: parsed.armorSet.id };
          nextArmor.chestplate = { ...nextArmor.chestplate, armorSetId: parsed.armorSet.id };
          nextArmor.boots = { ...nextArmor.boots, armorSetId: parsed.armorSet.id };
        }
        if (parsed.armorSet.layer2Rgba) {
          nextArmor.leggings = { ...nextArmor.leggings, armorSetId: parsed.armorSet.id };
        }
        set({
          activeResourcePack: nextPack,
          equipment: { ...state.equipment, armor: nextArmor },
          packMessage: `Imported armor "${parsed.armorSet.name}"`,
          packError: null,
        });
      } else if (parsed.kind === 'block') {
        const nextPack: LoadedResourcePack = {
          ...pack,
          blocks: [parsed.asset, ...pack.blocks],
        };
        set({
          activeResourcePack: nextPack,
          equipment: {
            ...state.equipment,
            worldProp: {
              ...state.equipment.worldProp,
              assetId: parsed.asset.id,
              emissive: Boolean(parsed.asset.emissiveHint),
              emissiveColor: inferEmissiveColor(parsed.asset.name),
            },
          },
          packMessage: `Imported block "${parsed.asset.name}"`,
          packError: null,
        });
      } else {
        const nextPack: LoadedResourcePack = {
          ...pack,
          items: [parsed.asset, ...pack.items],
        };
        const clearLegacyHand = targetSocket === 'rightHand' && state.props.hand !== 'none';
        const nextProps = clearLegacyHand ? { ...state.props, hand: 'none' as const } : state.props;
        set({
          activeResourcePack: nextPack,
          props: nextProps,
          equipment: {
            ...state.equipment,
            sockets: {
              ...state.equipment.sockets,
              [targetSocket]: {
                ...state.equipment.sockets[targetSocket],
                assetId: parsed.asset.id,
              },
            },
          },
          packMessage: `Imported 3D item "${parsed.asset.name}"`,
          packError: null,
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to import PNG texture.';
      set({ packError: message, packMessage: null });
    }
  },

  resetToStarterPack: () => {
    const starter = get().starterPack;
    set({
      activeResourcePack: starter,
      equipment: createDefaultEquipmentConfig(),
      packMessage: 'Restored BlockRig Starter Pack',
      packError: null,
    });
  },

  equipSocketAsset: (socket, assetId) =>
    set((state) => {
      const clearLegacyHand =
        socket === 'rightHand' && assetId !== null && state.props.hand !== 'none';
      return {
        ...(clearLegacyHand
          ? { props: { ...state.props, hand: 'none' as const } }
          : {}),
        equipment: {
          ...state.equipment,
          sockets: {
            ...state.equipment.sockets,
            [socket]: {
              ...state.equipment.sockets[socket],
              assetId,
            },
          },
        },
      };
    }),

  setSocketEnchanted: (socket, enchanted) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        sockets: {
          ...state.equipment.sockets,
          [socket]: {
            ...state.equipment.sockets[socket],
            enchanted,
          },
        },
      },
    })),

  updateSocketOffset: (socket, partial) =>
    set((state) => {
      const current = state.equipment.sockets[socket];
      const nextOffset = clampOffsetTransform({ ...current.offset, ...partial });
      return {
        equipment: {
          ...state.equipment,
          sockets: {
            ...state.equipment.sockets,
            [socket]: {
              ...current,
              offset: nextOffset,
            },
          },
        },
      };
    }),

  resetSocketOffset: (socket) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        sockets: {
          ...state.equipment.sockets,
          [socket]: {
            ...state.equipment.sockets[socket],
            offset: createDefaultSocketOffset(socket),
          },
        },
      },
    })),

  equipArmorSlot: (slot, armorSetId) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        armor: {
          ...state.equipment.armor,
          [slot]: {
            ...state.equipment.armor[slot],
            armorSetId,
          },
        },
      },
    })),

  equipFullArmorSet: (armorSetId) =>
    set((state) => {
      const nextArmor = { ...state.equipment.armor };
      for (const slot of ARMOR_SLOT_ORDER) {
        nextArmor[slot] = {
          ...nextArmor[slot],
          armorSetId,
        };
      }
      return {
        equipment: {
          ...state.equipment,
          armor: nextArmor,
        },
      };
    }),

  setArmorSlotEnchanted: (slot, enchanted) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        armor: {
          ...state.equipment.armor,
          [slot]: {
            ...state.equipment.armor[slot],
            enchanted,
          },
        },
      },
    })),

  setAllArmorEnchanted: (enchanted) =>
    set((state) => {
      const nextArmor = { ...state.equipment.armor };
      for (const slot of ARMOR_SLOT_ORDER) {
        nextArmor[slot] = {
          ...nextArmor[slot],
          enchanted,
        };
      }
      return {
        equipment: {
          ...state.equipment,
          armor: nextArmor,
        },
      };
    }),

  equipWorldProp: (assetId) =>
    set((state) => {
      const pack = state.activeResourcePack;
      const found =
        assetId === null
          ? null
          : pack.blocks.find((b) => b.id === assetId) ??
            pack.items.find((i) => i.id === assetId) ??
            null;
      return {
        equipment: {
          ...state.equipment,
          worldProp: {
            ...state.equipment.worldProp,
            assetId,
            emissive: found ? Boolean(found.emissiveHint) : false,
            emissiveColor: found
              ? inferEmissiveColor(found.name)
              : state.equipment.worldProp.emissiveColor,
          },
        },
      };
    }),

  setWorldPropEmissive: (emissive, color) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        worldProp: {
          ...state.equipment.worldProp,
          emissive,
          ...(color ? { emissiveColor: color } : {}),
        },
      },
    })),

  updateWorldPropOffset: (partial) =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        worldProp: {
          ...state.equipment.worldProp,
          offset: clampOffsetTransform({ ...state.equipment.worldProp.offset, ...partial }),
        },
      },
    })),

  resetWorldPropOffset: () =>
    set((state) => ({
      equipment: {
        ...state.equipment,
        worldProp: {
          ...state.equipment.worldProp,
          offset: createDefaultWorldPropOffset(),
        },
      },
    })),

  clearAllEquipment: () =>
    set({
      equipment: createDefaultEquipmentConfig(),
      packMessage: 'Cleared all equipped gear',
      packError: null,
    }),

  clearPackNotice: () => set({ packMessage: null, packError: null }),
}));
