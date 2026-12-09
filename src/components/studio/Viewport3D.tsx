import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  StudioClipRecorder,
  sanitizeFileSlug,
  triggerDataUrlDownload,
} from '../../engine/captureTools';
import { StudioSceneController } from '../../engine/studioScene';
import { useStudioStore } from '../../store/useStudioStore';
import { studioTrackingController } from '../../tracking/faceTracker';

export function Viewport3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StudioSceneController | null>(null);
  const recorderRef = useRef<StudioClipRecorder | null>(null);
  const recordIntervalRef = useRef<number | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const activeSkin = useStudioStore((s) => s.activeSkin);
  const modelType = useStudioStore((s) => s.modelType);
  const extrusionDepth = useStudioStore((s) => s.extrusionDepth);
  const outerLayers = useStudioStore((s) => s.outerLayers);
  const faceMap = useStudioStore((s) => s.faceMap);
  const faceBlendshapes = useStudioStore((s) => s.faceBlendshapes);
  const autoBlink = useStudioStore((s) => s.autoBlink);
  const props = useStudioStore((s) => s.props);
  const lighting = useStudioStore((s) => s.lighting);
  const particleEffect = useStudioStore((s) => s.particleEffect);
  const particleIntensity = useStudioStore((s) => s.particleIntensity);
  const particleBurstVersion = useStudioStore((s) => s.particleBurstVersion);
  const backgroundMode = useStudioStore((s) => s.backgroundMode);
  const customBgColor = useStudioStore((s) => s.customBgColor);
  const streamMode = useStudioStore((s) => s.streamMode);
  const fpsLimit = useStudioStore((s) => s.fpsLimit);
  const lowRamMode = useStudioStore((s) => s.lowRamMode);
  const backgroundRunEnabled = useStudioStore((s) => s.backgroundRunEnabled);
  const cameraPreset = useStudioStore((s) => s.cameraPreset);
  const cameraPresetVersion = useStudioStore((s) => s.cameraPresetVersion);
  const idleEnabled = useStudioStore((s) => s.idleEnabled);
  const activeEmote = useStudioStore((s) => s.activeEmote);
  const emoteVersion = useStudioStore((s) => s.emoteVersion);
  const snapshotRequestVersion = useStudioStore((s) => s.snapshotRequestVersion);
  const snapshotForceTransparent = useStudioStore((s) => s.snapshotForceTransparent);
  const recordToggleVersion = useStudioStore((s) => s.recordToggleVersion);
  const poseEditorOpen = useStudioStore((s) => s.poseEditorOpen);
  const selectedBoneId = useStudioStore((s) => s.selectedBoneId);
  const poseData = useStudioStore((s) => s.poseData);
  const activePosePreset = useStudioStore((s) => s.activePosePreset);
  const poseLockEnabled = useStudioStore((s) => s.poseLockEnabled);
  const idleSwayAmount = useStudioStore((s) => s.idleSwayAmount);
  const showGizmos = useStudioStore((s) => s.showGizmos);
  const activeResourcePack = useStudioStore((s) => s.activeResourcePack);
  const equipment = useStudioStore((s) => s.equipment);
  const trackingMode = useStudioStore((s) => s.trackingSettings.trackingMode);

  const setRigMetrics = useStudioStore((s) => s.setRigMetrics);
  const uploadSkinFile = useStudioStore((s) => s.uploadSkinFile);
  const importResourcePackZip = useStudioStore((s) => s.importResourcePackZip);
  const setEquipmentPanelOpen = useStudioStore((s) => s.setEquipmentPanelOpen);
  const toggleStreamMode = useStudioStore((s) => s.toggleStreamMode);
  const setRecordingState = useStudioStore((s) => s.setRecordingState);
  const setCaptureNotice = useStudioStore((s) => s.setCaptureNotice);

  // Mount WebGL renderer and scene exactly once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialState = useStudioStore.getState();
    const controller = new StudioSceneController(
      container,
      initialState.lighting,
      initialState.cameraPreset,
      {
        onMetrics: (m) => setRigMetrics(m),
        onContextLost: (lost) => setContextLost(lost),
        onBoneSelect: (boneId) => useStudioStore.getState().selectBone(boneId),
        onBonePoseChange: (boneId, euler) =>
          useStudioStore.getState().setBoneRotation(boneId, euler),
      },
    );

    controller.setSkin(
      initialState.activeSkin,
      initialState.modelType,
      initialState.extrusionDepth,
      initialState.faceMap,
    );
    controller.setOuterLayerVisibility(initialState.outerLayers);
    controller.setFaceBlendshapes(initialState.faceBlendshapes);
    controller.setAutoBlink(initialState.autoBlink);
    controller.setProps(initialState.props);
    controller.setEquipment(
      initialState.activeResourcePack,
      initialState.equipment,
    );
    controller.setPoseConfig(
      initialState.poseData,
      initialState.poseLockEnabled,
      initialState.idleSwayAmount,
    );
    controller.setGizmoState(
      initialState.poseEditorOpen,
      initialState.showGizmos,
      initialState.selectedBoneId,
    );
    controller.setBackground(
      initialState.backgroundMode,
      initialState.customBgColor,
      initialState.streamMode,
    );
    controller.setParticleEffect(
      initialState.particleEffect,
      initialState.particleIntensity,
    );
    controller.setPerformanceConfig(
      initialState.fpsLimit,
      initialState.lowRamMode,
      initialState.backgroundRunEnabled,
    );
    controller.setIdleEnabled(initialState.idleEnabled);
    controller.start();
    controllerRef.current = controller;
    recorderRef.current = new StudioClipRecorder();

    // Zero-overhead 60fps bridge from MediaPipe / Web Audio tracker directly into 3D rig
    const unsubscribeTracking = studioTrackingController.subscribeFrame((frame) => {
      const state = useStudioStore.getState();
      if (frame.webcamActive) {
        controller.setTrackingPose(
          frame.pose,
          state.trackingSettings.bodyFollowStrength,
          frame.bodyPose,
        );
        controller.setFaceBlendshapes(frame.blendshapes);
        controller.setAutoBlink(!frame.faceDetected && state.autoBlink);
      } else if (frame.micActive) {
        controller.setTrackingPose(null, undefined, null);
        controller.setFaceBlendshapes({
          ...state.faceBlendshapes,
          jawOpen: Math.max(state.faceBlendshapes.jawOpen, frame.blendshapes.jawOpen),
        });
        controller.setAutoBlink(state.autoBlink);
      } else {
        controller.setTrackingPose(null, undefined, null);
        controller.setFaceBlendshapes(state.faceBlendshapes);
        controller.setAutoBlink(state.autoBlink);
      }
    });

    return () => {
      unsubscribeTracking();
      if (recordIntervalRef.current !== null) {
        window.clearInterval(recordIntervalRef.current);
        recordIntervalRef.current = null;
      }
      recorderRef.current?.dispose();
      recorderRef.current = null;
      controller.dispose();
      controllerRef.current = null;
    };
  }, [setRigMetrics]);

  // Sync skin & model type (reads current faceMap from store to compose atomically)
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const currentFaceMap = useStudioStore.getState().faceMap;
    ctrl.setSkin(activeSkin, modelType, extrusionDepth, currentFaceMap);
  }, [activeSkin, modelType]);

  // Live Phase 2 face feature map updates (re-composites base face + rebuilds 3D pupils/eyelids/brows/mouth)
  useEffect(() => {
    controllerRef.current?.setFaceMap(faceMap);
  }, [faceMap]);

  // Live ARKit facial blendshapes (expression presets + manual sliders)
  useEffect(() => {
    controllerRef.current?.setFaceBlendshapes(faceBlendshapes);
  }, [faceBlendshapes]);

  // Natural auto-blink toggle
  useEffect(() => {
    controllerRef.current?.setAutoBlink(autoBlink);
  }, [autoBlink]);

  // Fast outer voxel rebuild on extrusion depth slider change
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    ctrl.setExtrusionDepth(extrusionDepth);
  }, [extrusionDepth]);

  // Outer layer part visibility toggles
  useEffect(() => {
    controllerRef.current?.setOuterLayerVisibility(outerLayers);
  }, [outerLayers]);

  // Live lighting & Fresnel shader updates
  useEffect(() => {
    controllerRef.current?.setLighting(lighting);
  }, [lighting]);

  // Background & OBS Stream Mode updates
  useEffect(() => {
    controllerRef.current?.setBackground(backgroundMode, customBgColor, streamMode);
  }, [backgroundMode, customBgColor, streamMode]);

  // FPS Limiter, Low-RAM Mode & Background Keep-Alive updates
  useEffect(() => {
    controllerRef.current?.setPerformanceConfig(fpsLimit, lowRamMode, backgroundRunEnabled);
  }, [fpsLimit, lowRamMode, backgroundRunEnabled]);

  // Ambient Sparks & Celebratory Confetti Particle Effects
  useEffect(() => {
    controllerRef.current?.setParticleEffect(particleEffect, particleIntensity);
  }, [particleEffect, particleIntensity]);

  useEffect(() => {
    if (particleBurstVersion === 0) return;
    controllerRef.current?.triggerParticleBurst();
  }, [particleBurstVersion]);

  // Smooth Camera Preset transitions
  useEffect(() => {
    if (cameraPresetVersion === 0) return;
    controllerRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset, cameraPresetVersion]);

  // Living idle animation toggle
  useEffect(() => {
    controllerRef.current?.setIdleEnabled(idleEnabled);
  }, [idleEnabled]);

  // Procedural emote triggers
  useEffect(() => {
    if (emoteVersion === 0) return;
    controllerRef.current?.triggerEmote(activeEmote);
  }, [activeEmote, emoteVersion]);

  // Phase 4 3D voxel accessories & spring-physics props
  useEffect(() => {
    controllerRef.current?.setProps(props);
  }, [props]);

  // Milestone A manual pose, VTuber Pose-Lock Hybrid, and Idle Sway sync
  useEffect(() => {
    controllerRef.current?.setPoseConfig(poseData, poseLockEnabled, idleSwayAmount);
  }, [poseData, poseLockEnabled, idleSwayAmount]);

  // Milestone A TransformControls rotation gizmo & joint markers sync
  useEffect(() => {
    controllerRef.current?.setGizmoState(poseEditorOpen, showGizmos, selectedBoneId);
  }, [poseEditorOpen, showGizmos, selectedBoneId]);

  // Milestone B Resource Pack 3D Items, Bendable Armor & World Block Prop sync
  useEffect(() => {
    controllerRef.current?.setEquipment(activeResourcePack, equipment);
  }, [activeResourcePack, equipment]);

  // Phase 4 Transparent or Studio PNG Snapshot export
  useEffect(() => {
    if (snapshotRequestVersion === 0) return;
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    try {
      const dataUrl = ctrl.captureSnapshotPng(snapshotForceTransparent);
      const slug = sanitizeFileSlug(useStudioStore.getState().activeSkin.name);
      const suffix = snapshotForceTransparent ? 'cutout' : 'studio';
      triggerDataUrlDownload(dataUrl, `${slug}-${suffix}.png`);
      setCaptureNotice(
        snapshotForceTransparent ? 'Transparent PNG saved' : 'Snapshot PNG saved',
      );
    } catch {
      setCaptureNotice('Unable to capture PNG snapshot');
    }
  }, [snapshotRequestVersion, snapshotForceTransparent, setCaptureNotice]);

  // Phase 4 60fps WebM Video Clip Recording toggle
  useEffect(() => {
    if (recordToggleVersion === 0) return;
    const ctrl = controllerRef.current;
    const rec = recorderRef.current;
    if (!ctrl || !rec) return;

    if (rec.isRecording()) {
      rec.stop();
      if (recordIntervalRef.current !== null) {
        window.clearInterval(recordIntervalRef.current);
        recordIntervalRef.current = null;
      }
      setRecordingState(false, 0);
      return;
    }

    const startedAt = Date.now();
    rec.start(
      ctrl.getCanvas(),
      (blob) => {
        const slug = sanitizeFileSlug(useStudioStore.getState().activeSkin.name);
        const url = URL.createObjectURL(blob);
        triggerDataUrlDownload(url, `${slug}-clip.webm`);
        URL.revokeObjectURL(url);
        setRecordingState(false, 0);
        setCaptureNotice('WebM clip saved');
      },
      (err) => {
        if (recordIntervalRef.current !== null) {
          window.clearInterval(recordIntervalRef.current);
          recordIntervalRef.current = null;
        }
        setRecordingState(false, 0);
        setCaptureNotice(err);
      },
    );

    if (rec.isRecording()) {
      setRecordingState(true, 0);
      setCaptureNotice(null);
      recordIntervalRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        setRecordingState(true, secs);
      }, 500);
    }
  }, [recordToggleVersion, setRecordingState, setCaptureNotice]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.zip')) {
      setEquipmentPanelOpen(true);
      void importResourcePackZip(file);
    } else {
      void uploadSkinFile(file);
    }
  };

  const showCheckerboard = backgroundMode === 'transparent' && !streamMode;

  return (
    <div
      className={`relative h-full w-full overflow-hidden select-none ${
        showCheckerboard ? 'checkerboard-bg' : ''
      }`}
      data-testid="studio-viewport-root"
      data-skin-id={activeSkin.id}
      data-model-type={modelType}
      data-lighting-preset={lighting.presetId}
      data-background-mode={backgroundMode}
      data-stream-mode={String(streamMode)}
      data-pose-preset={activePosePreset}
      data-selected-bone={selectedBoneId ?? ''}
      data-pose-lock={String(poseLockEnabled)}
      data-resource-pack={activeResourcePack.id}
      data-equipped-hand={equipment.sockets.rightHand.assetId ?? ''}
      data-equipped-armor={equipment.armor.chestplate.armorSetId ?? ''}
      data-world-prop={equipment.worldProp.assetId ?? ''}
      data-tracking-mode={trackingMode}
      data-particle-effect={particleEffect}
      data-fps-limit={String(fpsLimit)}
      data-low-ram={String(lowRamMode)}
      data-background-run={String(backgroundRunEnabled)}
      data-shadow-softness={lighting.shadowSoftness.toFixed(2)}
      data-contact-shadow={lighting.contactShadowIntensity.toFixed(2)}
      data-pupil-scale={(faceMap.pupilScale ?? 1).toFixed(2)}
      data-pupil-auto-adapt={String(faceMap.pupilAutoAdapt !== false)}
      data-face-prop={props.face ?? 'none'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDoubleClick={toggleStreamMode}
    >
      {/* Dedicated empty mount container for WebGL canvas */}
      <div ref={mountRef} className="h-full w-full" />

      {/* Drag & Drop PNG / Resource Pack Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-4 z-40 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-400/80 bg-[#0d0f14]/88">
          <Upload className="mb-3 h-9 w-9 text-amber-400" aria-hidden="true" />
          <p className="text-base font-semibold text-slate-100">
            Drop Minecraft Skin (.png) or Resource Pack (.zip)
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Supports 64×64 / 64×32 skins and standard Minecraft resource packs
          </p>
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0d0f14]/95 p-6 text-center">
          <p className="text-base font-semibold text-slate-100">
            WebGL rendering context paused
          </p>
          <p className="mt-1 max-w-sm text-sm text-slate-400">
            Your browser temporarily released the 3D viewport. Waiting to restore automatically.
          </p>
        </div>
      )}
    </div>
  );
}
