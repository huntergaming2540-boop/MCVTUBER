import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Crosshair,
  LockOpen,
  Mic,
  MicOff,
  PersonStanding,
  RefreshCw,
  RotateCcw,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { createZeroTorsoEuler } from '../../tracking/calibrationMath';
import {
  studioTrackingController,
  type TrackingTelemetry,
} from '../../tracking/faceTracker';
import {
  createZeroHeadPose,
  type AudioLipSyncMode,
  type TrackingMode,
} from '../../tracking/trackingMath';
import { CalibrationWizard } from './CalibrationWizard';

const LIP_SYNC_MODES: { id: AudioLipSyncMode; label: string }[] = [
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'audio-only', label: 'Audio' },
  { id: 'off', label: 'Visual' },
];

const TRACKING_MODES: {
  id: TrackingMode;
  label: string;
  caption: string;
  ariaLabel: string;
}[] = [
  {
    id: 'head-only',
    label: 'Head Only',
    caption: 'Face & Head',
    ariaLabel: 'Head Only live tracking mode',
  },
  {
    id: 'full-body',
    label: 'Full Body',
    caption: 'Head, Body & Hands',
    ariaLabel: 'Full Body and Hands live tracking mode',
  },
];

const INITIAL_TELEMETRY: TrackingTelemetry = {
  faceDetected: false,
  bodyDetected: false,
  bodyLoading: false,
  fps: 0,
  audioLevel: 0,
  pose: createZeroHeadPose(),
  torso: createZeroTorsoEuler(),
};

export function TrackingPanel() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [telemetry, setTelemetry] = useState<TrackingTelemetry>(INITIAL_TELEMETRY);
  const [showPreview, setShowPreview] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);

  const webcamStatus = useStudioStore((s) => s.webcamStatus);
  const micStatus = useStudioStore((s) => s.micStatus);
  const trackingError = useStudioStore((s) => s.trackingError);
  const trackingSettings = useStudioStore((s) => s.trackingSettings);
  const calibratedAt = useStudioStore((s) => s.calibratedAt);
  const poseLockEnabled = useStudioStore((s) => s.poseLockEnabled);
  const cameraDevices = useStudioStore((s) => s.cameraDevices);
  const selectedCameraId = useStudioStore((s) => s.selectedCameraId);
  const cameraPermissionNeeded = useStudioStore((s) => s.cameraPermissionNeeded);
  const isLoadingCameras = useStudioStore((s) => s.isLoadingCameras);
  const isSwitchingCamera = useStudioStore((s) => s.isSwitchingCamera);

  const startWebcamTracking = useStudioStore((s) => s.startWebcamTracking);
  const stopWebcamTracking = useStudioStore((s) => s.stopWebcamTracking);
  const refreshCameraDevices = useStudioStore((s) => s.refreshCameraDevices);
  const selectCameraDevice = useStudioStore((s) => s.selectCameraDevice);
  const startMicLipSync = useStudioStore((s) => s.startMicLipSync);
  const stopMicLipSync = useStudioStore((s) => s.stopMicLipSync);
  const calibrateTrackingCenter = useStudioStore((s) => s.calibrateTrackingCenter);
  const resetTrackingCalibration = useStudioStore((s) => s.resetTrackingCalibration);
  const updateTrackingSetting = useStudioStore((s) => s.updateTrackingSetting);
  const resetTrackingSettings = useStudioStore((s) => s.resetTrackingSettings);
  const clearTrackingError = useStudioStore((s) => s.clearTrackingError);
  const setPoseLockEnabled = useStudioStore((s) => s.setPoseLockEnabled);

  useEffect(() => {
    const unsub = studioTrackingController.subscribeTelemetry((t) => {
      setTelemetry(t);
    });
    return unsub;
  }, []);

  // Populate available cameras on mount and auto-refresh whenever USB/virtual cameras connect or disconnect
  useEffect(() => {
    void refreshCameraDevices();
    const mediaDevices =
      typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices || typeof mediaDevices.addEventListener !== 'function') {
      return;
    }
    const handleDeviceChange = () => {
      void refreshCameraDevices();
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [refreshCameraDevices]);

  useEffect(() => {
    if (webcamStatus === 'active' && showPreview) {
      studioTrackingController.attachPreviewVideo(videoRef.current);
    } else {
      studioTrackingController.attachPreviewVideo(null);
    }
    return () => {
      studioTrackingController.attachPreviewVideo(null);
    };
  }, [webcamStatus, showPreview]);

  const isWebcamActive = webcamStatus === 'active';
  const isWebcamLoading = webcamStatus === 'loading';
  const isMicActive = micStatus === 'active';
  const isMicLoading = micStatus === 'loading';
  const isFullBodyMode = trackingSettings.trackingMode === 'full-body';

  const toDeg = (rad: number) => Math.round((rad * 180) / Math.PI);

  const webcamStatusLabel = isWebcamActive
    ? isFullBodyMode
      ? telemetry.bodyLoading
        ? 'Loading Body AI…'
        : telemetry.bodyDetected
          ? `Full · ${telemetry.fps} fps`
          : telemetry.faceDetected
            ? `Head · ${telemetry.fps} fps`
            : 'Searching…'
      : telemetry.faceDetected
        ? `Locked · ${telemetry.fps} fps`
        : 'Searching face…'
    : isFullBodyMode
      ? 'Face + Body AI'
      : 'ARKit 52';

  return (
    <div
      data-testid="live-tracking-panel"
      className="studio-scroll flex flex-col gap-4 overflow-y-auto p-3.5"
    >
      {/* Error Alert Banner */}
      {trackingError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/50 p-2.5 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
          <span className="flex-1 leading-snug">{trackingError}</span>
          <button
            type="button"
            onClick={clearTrackingError}
            aria-label="Dismiss tracking error"
            className="text-rose-300 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Tracking Mode Switcher: Head Only vs Full Body & Hands */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Tracking Mode
          </span>
          <span className="text-[11px] text-slate-400">
            {isFullBodyMode ? 'Head + Body + Hands' : 'Face & Head'}
          </span>
        </div>

        <div
          role="group"
          aria-label="Live tracking mode"
          className="grid grid-cols-2 gap-1.5"
        >
          {TRACKING_MODES.map((mode) => {
            const active = trackingSettings.trackingMode === mode.id;
            const Icon = mode.id === 'head-only' ? User : PersonStanding;
            return (
              <button
                key={mode.id}
                type="button"
                data-testid={`tracking-mode-${mode.id}`}
                onClick={() => updateTrackingSetting('trackingMode', mode.id)}
                aria-pressed={active}
                aria-label={mode.ariaLabel}
                className={`flex flex-col items-start gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  active
                    ? 'border-amber-400/55 bg-amber-500/14 text-amber-100'
                    : 'border-white/[0.08] bg-[#141822] text-slate-300 hover:border-white/[0.16] hover:bg-[#1a1f2c]'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active ? 'text-amber-300' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  {mode.label}
                </span>
                <span
                  className={`text-[10px] leading-tight ${
                    active ? 'text-amber-200/80' : 'text-slate-400'
                  }`}
                >
                  {mode.caption}
                </span>
              </button>
            );
          })}
        </div>

        {/* Pose-Lock Compatibility Notice when Full Body mode is selected */}
        {isFullBodyMode && poseLockEnabled && (
          <div
            data-testid="full-body-poselock-notice"
            className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100"
          >
            <span className="leading-snug text-amber-200/90">
              Pose-Lock is holding your arms &amp; torso.
            </span>
            <button
              type="button"
              onClick={() => setPoseLockEnabled(false)}
              className="flex shrink-0 items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-100 whitespace-nowrap hover:bg-amber-500/30 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <LockOpen className="h-3 w-3" aria-hidden="true" />
              Unlock Pose
            </button>
          </div>
        )}
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* Webcam MediaPipe Tracking */}
      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-medium whitespace-nowrap text-slate-300">
            Webcam Tracking
          </span>
          <span
            className={`text-[11px] whitespace-nowrap text-slate-400 ${
              isWebcamActive ? 'font-mono tabular-nums' : ''
            }`}
          >
            {isSwitchingCamera ? 'Switching cam…' : webcamStatusLabel}
          </span>
        </div>

        {/* Camera Source Selector */}
        <div className="mb-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="tracking-camera-select"
              className="text-[11px] font-medium text-slate-400"
            >
              Camera Source
            </label>
            <button
              type="button"
              data-testid="refresh-cameras-btn"
              onClick={() => void refreshCameraDevices()}
              disabled={isLoadingCameras || isSwitchingCamera}
              aria-label="Refresh camera list"
              title="Refresh connected cameras"
              className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-amber-400 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${isLoadingCameras ? 'animate-spin text-amber-400' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
          <select
            id="tracking-camera-select"
            data-testid="camera-select"
            aria-label="Camera source for tracking"
            value={
              cameraDevices.some((cam) => cam.deviceId === selectedCameraId)
                ? selectedCameraId
                : ''
            }
            disabled={isWebcamLoading || isSwitchingCamera}
            onChange={(e) => void selectCameraDevice(e.target.value)}
            className="w-full rounded-lg border border-white/[0.1] bg-[#141822] px-2.5 py-1.5 text-xs text-slate-200 transition-colors hover:border-white/[0.2] focus:border-amber-400/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          >
            <option value="" className="bg-[#141822] text-slate-200">
              System Default Camera
            </option>
            {cameraDevices.map((cam) => (
              <option
                key={cam.deviceId}
                value={cam.deviceId}
                className="bg-[#141822] text-slate-200"
              >
                {cam.label}
              </option>
            ))}
          </select>
          {cameraPermissionNeeded && cameraDevices.length === 0 && (
            <p className="mt-1 text-[10px] leading-snug text-slate-400">
              Start tracking once to unlock camera names, then switch anytime.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (isWebcamActive) {
              stopWebcamTracking();
            } else {
              void startWebcamTracking();
            }
          }}
          disabled={isWebcamLoading || isSwitchingCamera}
          className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
            isWebcamActive
              ? 'border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/22'
              : 'border-amber-400/50 bg-amber-500/16 text-amber-200 hover:bg-amber-500/24'
          }`}
        >
          {isWebcamActive ? (
            <>
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              Stop Webcam
            </>
          ) : (
            <>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              {isWebcamLoading
                ? 'Loading MediaPipe…'
                : isFullBodyMode
                  ? 'Start Full-Body Tracking'
                  : 'Start Webcam Tracking'}
            </>
          )}
        </button>

        {/* Live Mirrored Camera Preview */}
        {isWebcamActive && (
          <div className="mt-2.5">
            {showPreview && (
              <div className="relative overflow-hidden rounded-lg border border-white/[0.1] bg-[#0e1017]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`aspect-video w-full object-cover ${
                    trackingSettings.mirrorCamera ? '-scale-x-100' : ''
                  }`}
                />
              </div>
            )}
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-mono tabular-nums">
                P {toDeg(telemetry.pose.pitch)}° · Y {toDeg(telemetry.pose.yaw)}° · R{' '}
                {toDeg(telemetry.pose.roll)}°
              </span>
              <button
                type="button"
                onClick={() => setShowPreview((v) => !v)}
                className="text-slate-400 hover:text-slate-200"
              >
                {showPreview ? 'Hide preview' : 'Show preview'}
              </button>
            </div>
            {isFullBodyMode && (
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>Upper Body &amp; Arms</span>
                <span
                  className={
                    telemetry.bodyDetected
                      ? 'font-medium text-emerald-300'
                      : 'text-slate-400'
                  }
                >
                  {telemetry.bodyLoading
                    ? 'Loading Pose AI…'
                    : telemetry.bodyDetected
                      ? 'Tracking'
                      : 'Show shoulders & arms'}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Neutral Head & Torso Pose Calibration + Wizard */}
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            data-testid="open-calibration-wizard"
            aria-expanded={wizardOpen}
            onClick={() => setWizardOpen((open) => !open)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              wizardOpen
                ? 'border-white/[0.18] bg-[#202636] text-amber-200'
                : 'border-white/[0.08] bg-[#181c26] text-slate-200 hover:border-amber-400/45 hover:bg-[#1e2330]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            Calibration Wizard
          </button>
          {isWebcamActive && (
            <button
              type="button"
              onClick={calibrateTrackingCenter}
              title="Instant neutral zero without countdown"
              className="flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-xs font-medium text-slate-300 whitespace-nowrap hover:border-amber-400/45 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Crosshair className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Zero
            </button>
          )}
          {calibratedAt !== null && (
            <button
              type="button"
              onClick={resetTrackingCalibration}
              title="Reset neutral head and body calibration"
              className="rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              Reset
            </button>
          )}
        </div>

        {wizardOpen && (
          <CalibrationWizard
            telemetry={telemetry}
            onClose={() => setWizardOpen(false)}
          />
        )}
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* Microphone Audio Lip-Sync Hybrid */}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Microphone Lip-Sync
          </span>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            {isMicActive ? `${Math.round(telemetry.audioLevel * 100)}%` : 'Off'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (isMicActive) {
              stopMicLipSync();
            } else {
              void startMicLipSync();
            }
          }}
          disabled={isMicLoading}
          className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
            isMicActive
              ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/22'
              : 'border-white/[0.1] bg-[#181c26] text-slate-200 hover:border-amber-400/45 hover:bg-[#1e2330]'
          }`}
        >
          {isMicActive ? (
            <>
              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
              Stop Mic Lip-Sync
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              {isMicLoading ? 'Connecting Mic…' : 'Enable Mic Lip-Sync'}
            </>
          )}
        </button>

        {/* Live Voice Level Bar */}
        <div
          aria-label="Microphone speech energy meter"
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#0e1017]"
        >
          <div
            className="h-full rounded-full bg-amber-400 transition-[width] duration-75"
            style={{ width: `${Math.round(telemetry.audioLevel * 100)}%` }}
          />
        </div>

        {/* Hybrid Lip-Sync Blend Mode */}
        <div
          role="group"
          aria-label="Lip-sync blend mode"
          className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-[#0e1017] p-1"
        >
          {LIP_SYNC_MODES.map((m) => {
            const active = trackingSettings.audioLipSyncMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => updateTrackingSetting('audioLipSyncMode', m.id)}
                aria-pressed={active}
                className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  active
                    ? 'bg-[#252b3b] text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-white/[0.07]" />

      {/* One-Euro Smoothing & Rig Physics Tuning */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Motion &amp; Smoothing
          </span>
          <button
            type="button"
            onClick={resetTrackingSettings}
            className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
          <span>Mirror Camera Pose</span>
          <input
            type="checkbox"
            checked={trackingSettings.mirrorCamera}
            onChange={(e) =>
              updateTrackingSetting('mirrorCamera', e.target.checked)
            }
            className="h-3.5 w-3.5 rounded accent-amber-400"
          />
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="track-smoothing" className="text-xs text-slate-300">
              One-Euro Smoothing
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {Math.round(trackingSettings.smoothing * 100)}%
            </span>
          </div>
          <input
            id="track-smoothing"
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={trackingSettings.smoothing}
            onChange={(e) =>
              updateTrackingSetting('smoothing', parseFloat(e.target.value))
            }
            className="studio-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="track-head-sens" className="text-xs text-slate-300">
              Head Motion Scale
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {trackingSettings.headSensitivity.toFixed(2)}×
            </span>
          </div>
          <input
            id="track-head-sens"
            type="range"
            min={0.4}
            max={1.8}
            step={0.05}
            value={trackingSettings.headSensitivity}
            onChange={(e) =>
              updateTrackingSetting('headSensitivity', parseFloat(e.target.value))
            }
            className="studio-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="track-body-follow" className="text-xs text-slate-300">
              {isFullBodyMode ? 'Torso Lean Scale' : 'Upper-Body Follow'}
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {Math.round(trackingSettings.bodyFollowStrength * 100)}%
            </span>
          </div>
          <input
            id="track-body-follow"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={trackingSettings.bodyFollowStrength}
            onChange={(e) =>
              updateTrackingSetting(
                'bodyFollowStrength',
                parseFloat(e.target.value),
              )
            }
            className="studio-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="track-blink-sens" className="text-xs text-slate-300">
              Blink Sensitivity
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {trackingSettings.blinkSensitivity.toFixed(2)}×
            </span>
          </div>
          <input
            id="track-blink-sens"
            type="range"
            min={0.6}
            max={2.0}
            step={0.05}
            value={trackingSettings.blinkSensitivity}
            onChange={(e) =>
              updateTrackingSetting(
                'blinkSensitivity',
                parseFloat(e.target.value),
              )
            }
            className="studio-slider"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label htmlFor="track-mouth-gain" className="text-xs text-slate-300">
              Mouth &amp; Lip-Sync Gain
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {trackingSettings.mouthGain.toFixed(2)}×
            </span>
          </div>
          <input
            id="track-mouth-gain"
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={trackingSettings.mouthGain}
            onChange={(e) =>
              updateTrackingSetting('mouthGain', parseFloat(e.target.value))
            }
            className="studio-slider"
          />
        </div>
      </section>
    </div>
  );
}
