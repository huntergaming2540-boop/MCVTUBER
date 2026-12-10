import type { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision';
import { backgroundKeepAlive } from '../engine/backgroundKeepAlive';
import {
  computeSafeDeltaSec,
  nextMonotonicTimestampMs,
  shouldRunWorkerFallback,
} from '../engine/backgroundSchedulerMath';
import {
  createNeutralBlendshapes,
  type FaceBlendshapes,
} from '../engine/faceRigMath';
import {
  DEFAULT_FPS_LIMIT,
  getTrackingIntervalMs,
  type FpsLimit,
} from '../engine/performanceMath';
import { AudioLipSyncEngine } from './audioLipSync';
import {
  buildCameraVideoConstraints,
  hasUnpermittedVideoInputs,
  normalizeCameraDevices,
  type CameraDeviceOption,
} from './cameraDeviceMath';
import {
  createNeutralBodyPose,
  extractBodyPoseFromWorldLandmarks,
  type BodyTrackPose,
} from './bodyTrackingMath';
import {
  createZeroTorsoEuler,
  type TorsoEuler,
} from './calibrationMath';
import { OneEuroFilterBank } from './oneEuroFilter';
import {
  DEFAULT_TRACKING_SETTINGS,
  applyCalibrationAndSensitivity,
  blendAudioLipSync,
  createZeroHeadPose,
  extractHeadEulerFromMatrix4,
  mapMediaPipeBlendshapes,
  type HeadPose,
  type TrackingSettings,
} from './trackingMath';

const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

const BENIGN_MEDIAPIPE_STDERR_PATTERNS = [
  /^\s*INFO:\s/i,
  /Created TensorFlow Lite XNNPACK delegate/i,
  /^\s*[IW]0000\s/,
  /gl_context(?:_webgl)?\.cc/i,
  /GL version:/i,
];

/**
 * MediaPipe's Emscripten WASM runtime writes C++ TFLite/Abseil `INFO:` diagnostics
 * (such as "INFO: Created TensorFlow Lite XNNPACK delegate for CPU.") to stderr,
 * which Emscripten routes directly to `console.error`. Identify those benign
 * informational lines so they can be downgraded to `console.info` without hiding real errors.
 */
export function isBenignMediaPipeInfoLog(args: unknown[]): boolean {
  if (args.length === 0) return false;
  const first = typeof args[0] === 'string' ? args[0] : '';
  if (!first) return false;
  return BENIGN_MEDIAPIPE_STDERR_PATTERNS.some((pattern) => pattern.test(first));
}

let activeStderrFilterCount = 0;
let originalConsoleError: typeof console.error | null = null;

function acquireMediaPipeStderrFilter(): () => void {
  if (activeStderrFilterCount === 0) {
    const prevError = console.error;
    originalConsoleError = prevError;
    console.error = (...args: unknown[]) => {
      if (isBenignMediaPipeInfoLog(args)) {
        console.info(...args);
        return;
      }
      prevError.apply(console, args);
    };
  }
  activeStderrFilterCount++;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeStderrFilterCount = Math.max(0, activeStderrFilterCount - 1);
    if (activeStderrFilterCount === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  };
}

export type TrackerStatus = 'idle' | 'loading' | 'active' | 'error';

export interface LiveTrackingFrame {
  pose: HeadPose | null;
  bodyPose: BodyTrackPose | null;
  blendshapes: FaceBlendshapes;
  faceDetected: boolean;
  bodyDetected: boolean;
  audioLevel: number;
  webcamActive: boolean;
  micActive: boolean;
}

export interface TrackingTelemetry {
  faceDetected: boolean;
  bodyDetected: boolean;
  bodyLoading: boolean;
  fps: number;
  audioLevel: number;
  pose: HeadPose;
  torso: TorsoEuler;
}

export interface RawCalibrationSample {
  faceDetected: boolean;
  bodyDetected: boolean;
  head: HeadPose;
  torso: TorsoEuler;
}

type FilterChannel =
  | 'pitch'
  | 'yaw'
  | 'roll'
  | 'eyeBlinkLeft'
  | 'eyeBlinkRight'
  | 'eyeLookX'
  | 'eyeLookY'
  | 'browInnerUp'
  | 'browDownLeft'
  | 'browDownRight'
  | 'browOuterUpLeft'
  | 'browOuterUpRight'
  | 'jawOpen'
  | 'mouthSmile'
  | 'torsoPitch'
  | 'torsoYaw'
  | 'torsoRoll'
  | 'rArmX'
  | 'rArmY'
  | 'rArmZ'
  | 'rElbow'
  | 'lArmX'
  | 'lArmY'
  | 'lArmZ'
  | 'lElbow';

type FrameListener = (frame: LiveTrackingFrame) => void;
type TelemetryListener = (telemetry: TrackingTelemetry) => void;

/**
 * Real-time MediaPipe FaceLandmarker + PoseLandmarker (Upper Body & Arms) + Web Audio Lip-Sync Controller.
 *
 * Supports two live modes:
 * - `head-only`: Lightweight ARKit 52 facial expressions + 3-axis head pose
 * - `full-body`: Adds MediaPipe PoseLandmarker for real-time torso lean/twist & 2-bone arm/elbow tracking
 *
 * Streams filtered 60fps poses directly to the 3D rig via `subscribeFrame` (zero React re-renders per frame).
 */
export class LiveTrackingController {
  private landmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private poseInitPromise: Promise<void> | null = null;
  private visionFileset: unknown = null;
  private webcamStream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private audioEngine = new AudioLipSyncEngine();
  private filterBank = new OneEuroFilterBank<FilterChannel>();

  private settings: TrackingSettings = { ...DEFAULT_TRACKING_SETTINGS };
  private neutralOffset: HeadPose = createZeroHeadPose();
  private neutralTorso = { pitch: 0, yaw: 0, roll: 0 };
  private lastRawPose: HeadPose = createZeroHeadPose();
  private lastRawTorso = { pitch: 0, yaw: 0, roll: 0 };
  private currentPose: HeadPose = createZeroHeadPose();
  private currentBodyPose: BodyTrackPose = createNeutralBodyPose();
  private currentBlendshapes: FaceBlendshapes = createNeutralBlendshapes();

  private webcamActive = false;
  private faceDetected = false;
  private bodyDetected = false;
  private bodyLoading = false;
  private rafId = 0;
  private lastVideoTime = -1;
  private lastAiDetectMs = 0;
  private lastDetectTimestampMs = -1;
  private lastLoopMs = 0;
  private lastRafMs = 0;
  private lastTelemetryMs = 0;
  private fpsSamples = 0;
  private fpsWindowStart = 0;
  private measuredFps = 0;
  private fpsLimit: FpsLimit = DEFAULT_FPS_LIMIT;
  private lowRamMode = false;
  private backgroundRunEnabled = true;
  private selectedCameraId = '';
  private unsubscribeBgTick: (() => void) | null = null;
  private visibilityListenerBound = false;

  private frameListeners = new Set<FrameListener>();
  private telemetryListeners = new Set<TelemetryListener>();
  private previewVideoEl: HTMLVideoElement | null = null;

  private onVisibilityChangeBound = () => {
    if (!this.backgroundRunEnabled) return;
    if (this.videoEl && this.webcamActive && this.videoEl.paused) {
      void this.videoEl.play().catch(() => {});
    }
    if (this.audioEngine.isActive()) {
      this.audioEngine.ensureRunning();
    }
  };

  constructor() {
    this.filterBank.setSmoothing(this.settings.smoothing);
  }

  subscribeFrame(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => {
      this.frameListeners.delete(listener);
    };
  }

  subscribeTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  /** Attaches or detaches a UI `<video>` element to mirror the live webcam feed. */
  attachPreviewVideo(video: HTMLVideoElement | null): void {
    this.previewVideoEl = video;
    if (video && this.webcamStream) {
      video.srcObject = this.webcamStream;
      void video.play().catch(() => {
        // Ignore autoplay promise rejection during panel unmount
      });
    } else if (video) {
      video.srcObject = null;
    }
  }

  setPerformanceConfig(
    fpsLimit: FpsLimit,
    lowRamMode: boolean,
    backgroundRunEnabled: boolean = this.backgroundRunEnabled,
  ): void {
    this.fpsLimit = fpsLimit;
    this.lowRamMode = lowRamMode;
    this.backgroundRunEnabled = backgroundRunEnabled;
    backgroundKeepAlive.setConfig(
      this.backgroundRunEnabled,
      this.fpsLimit,
      this.lowRamMode,
    );
  }

  private releasePoseLandmarker(): void {
    if (this.poseLandmarker) {
      this.poseLandmarker.close();
      this.poseLandmarker = null;
    }
    this.bodyLoading = false;
  }

  updateSettings(next: TrackingSettings): void {
    const smoothingChanged = next.smoothing !== this.settings.smoothing;
    const modeChanged = next.trackingMode !== this.settings.trackingMode;
    this.settings = { ...next };
    if (smoothingChanged) {
      this.filterBank.setSmoothing(next.smoothing);
    }
    if (modeChanged) {
      if (next.trackingMode === 'head-only') {
        this.bodyDetected = false;
        this.currentBodyPose = createNeutralBodyPose();
        // Free PoseLandmarker WASM/GPU memory immediately when switching back to Head Only
        this.releasePoseLandmarker();
        this.emitFrame(0);
        this.emitTelemetry(0);
      } else if (this.webcamActive) {
        void this.ensurePoseLandmarkerLoaded();
      }
    }
  }

  /** Returns the latest raw uncalibrated head & torso angles for multi-frame calibration averaging. */
  getRawCalibrationSample(): RawCalibrationSample {
    return {
      faceDetected: this.faceDetected,
      bodyDetected: this.bodyDetected,
      head: { ...this.lastRawPose },
      torso: { ...this.lastRawTorso },
    };
  }

  /** Applies averaged neutral offsets from the Calibration Wizard and smoothly re-zeros filters. */
  applyNeutralCalibration(headOffset: HeadPose, torsoOffset?: TorsoEuler | null): void {
    this.neutralOffset = { ...headOffset };
    if (torsoOffset) {
      this.neutralTorso = { ...torsoOffset };
    }
    this.filterBank.reset();
    this.currentPose = createZeroHeadPose();
    this.currentBodyPose = {
      ...this.currentBodyPose,
      torsoPitch: 0,
      torsoYaw: 0,
      torsoRoll: 0,
    };
    this.emitFrame(0);
    this.emitTelemetry(0);
  }

  /** Captures the user's current neutral head & upper-body posture as zero center immediately. */
  calibrateNeutral(): void {
    this.applyNeutralCalibration(
      this.lastRawPose,
      this.settings.trackingMode === 'full-body' && this.bodyDetected
        ? this.lastRawTorso
        : null,
    );
  }

  resetCalibration(): void {
    this.neutralOffset = createZeroHeadPose();
    this.neutralTorso = createZeroTorsoEuler();
    this.filterBank.reset();
    this.emitFrame(0);
    this.emitTelemetry(0);
  }

  private async ensurePoseLandmarkerLoaded(): Promise<void> {
    if (this.poseLandmarker) return;
    if (this.poseInitPromise) {
      await this.poseInitPromise;
      return;
    }

    this.bodyLoading = true;
    this.emitTelemetry(0);

    this.poseInitPromise = (async () => {
      const releaseFilter = acquireMediaPipeStderrFilter();
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset =
          (this.visionFileset as Awaited<
            ReturnType<typeof vision.FilesetResolver.forVisionTasks>
          > | null) ??
          (await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT));
        this.visionFileset = fileset;

        try {
          this.poseLandmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: POSE_LANDMARKER_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          this.poseLandmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: POSE_LANDMARKER_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }
      } finally {
        releaseFilter();
        this.bodyLoading = false;
        this.poseInitPromise = null;
        this.emitTelemetry(0);
      }
    })();

    await this.poseInitPromise;
  }

  isWebcamActive(): boolean {
    return this.webcamActive;
  }

  isMicActive(): boolean {
    return this.audioEngine.isActive();
  }

  getSelectedCameraId(): string {
    return this.selectedCameraId;
  }

  setSelectedCameraId(deviceId: string): void {
    this.selectedCameraId = deviceId.trim();
  }

  async listCameraDevices(): Promise<{
    devices: CameraDeviceOption[];
    permissionNeeded: boolean;
  }> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.enumerateDevices
    ) {
      return { devices: [], permissionNeeded: false };
    }
    try {
      const raw = await navigator.mediaDevices.enumerateDevices();
      return {
        devices: normalizeCameraDevices(raw),
        permissionNeeded: hasUnpermittedVideoInputs(raw),
      };
    } catch {
      return { devices: [], permissionNeeded: false };
    }
  }

  private async requestCameraStream(deviceId: string): Promise<MediaStream> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Webcam access is not supported in this browser.');
    }

    const trimmedId = deviceId.trim();
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: buildCameraVideoConstraints(this.fpsLimit, this.lowRamMode, trimmedId),
        audio: false,
      });
    } catch (err) {
      // If a previously saved USB/virtual camera was unplugged, fall back cleanly to System Default
      if (
        trimmedId &&
        err instanceof DOMException &&
        (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')
      ) {
        this.selectedCameraId = '';
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: buildCameraVideoConstraints(this.fpsLimit, this.lowRamMode, ''),
            audio: false,
          });
        } catch (fallbackErr) {
          err = fallbackErr;
        }
      }

      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        throw new Error(
          'Camera permission was denied. Allow webcam access to enable face tracking.',
        );
      }
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        throw new Error('No webcam was detected on this device.');
      }
      if (err instanceof DOMException && err.name === 'NotReadableError') {
        throw new Error('Selected camera is busy or in use by another app.');
      }
      if (err instanceof DOMException && err.name === 'OverconstrainedError') {
        throw new Error('Selected camera is unavailable. Try another camera source.');
      }
      throw new Error('Unable to open webcam stream.');
    }
  }

  /**
   * Switches the active camera source without reloading MediaPipe WASM models.
   * If tracking is not currently active, stores the chosen camera for the next start.
   */
  async switchCamera(deviceId: string): Promise<void> {
    const nextId = deviceId.trim();
    this.selectedCameraId = nextId;
    if (!this.webcamActive || !this.videoEl) {
      return;
    }

    const oldStream = this.webcamStream;
    let newStream: MediaStream;
    try {
      newStream = await this.requestCameraStream(nextId);
    } catch (err) {
      // If switching back to System Default collides with our own open track on single-cam drivers, release & retry once
      if (
        !nextId &&
        oldStream &&
        err instanceof Error &&
        err.message.toLowerCase().includes('busy')
      ) {
        for (const track of oldStream.getTracks()) {
          track.stop();
        }
        this.webcamStream = null;
        newStream = await this.requestCameraStream('');
      } else {
        throw err;
      }
    }

    try {
      this.videoEl.srcObject = newStream;
      await this.videoEl.play();
      if (this.previewVideoEl) {
        this.previewVideoEl.srcObject = newStream;
        void this.previewVideoEl.play().catch(() => {});
      }
      if (oldStream && oldStream !== newStream) {
        for (const track of oldStream.getTracks()) {
          track.stop();
        }
      }
      this.webcamStream = newStream;
      this.lastVideoTime = -1;
      this.filterBank.reset();
    } catch (err) {
      for (const track of newStream.getTracks()) {
        track.stop();
      }
      if (oldStream && this.videoEl) {
        this.videoEl.srcObject = oldStream;
        void this.videoEl.play().catch(() => {});
      }
      throw new Error(
        err instanceof Error ? err.message : 'Unable to switch to selected camera.',
      );
    }
  }

  async startWebcam(deviceIdOverride?: string): Promise<void> {
    if (this.webcamActive) return;

    if (typeof deviceIdOverride === 'string') {
      this.selectedCameraId = deviceIdOverride.trim();
    }

    // 1. Request webcam stream first so permission prompt is immediate on user click
    const stream = await this.requestCameraStream(this.selectedCameraId);

    try {
      // 2. Lazily initialize MediaPipe FaceLandmarker with GPU->CPU delegate fallback
      if (!this.landmarker) {
        const releaseFilter = acquireMediaPipeStderrFilter();
        try {
          const vision = await import('@mediapipe/tasks-vision');
          const fileset =
            (this.visionFileset as Awaited<
              ReturnType<typeof vision.FilesetResolver.forVisionTasks>
            > | null) ??
            (await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT));
          this.visionFileset = fileset;
          try {
            this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numFaces: 1,
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true,
            });
          } catch {
            this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
              baseOptions: {
                modelAssetPath: FACE_LANDMARKER_MODEL_URL,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numFaces: 1,
              outputFaceBlendshapes: true,
              outputFacialTransformationMatrixes: true,
            });
          }
        } finally {
          releaseFilter();
        }
      }

      // 2b. If Full Body & Arms mode is selected, also initialize PoseLandmarker now
      if (this.settings.trackingMode === 'full-body') {
        await this.ensurePoseLandmarkerLoaded();
      }

      // 3. Create DOM-anchored 1x1 offscreen driving video element
      // Keeping it in the DOM prevents Chromium from suspending webcam video decoding
      // when another app (game, OBS, TikTok Studio) goes fullscreen over the browser.
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.setAttribute('aria-hidden', 'true');
      video.style.position = 'fixed';
      video.style.left = '-4px';
      video.style.top = '-4px';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.opacity = '0.001';
      video.style.pointerEvents = 'none';
      video.style.zIndex = '-1';
      document.body.appendChild(video);
      video.srcObject = stream;
      await video.play();

      this.webcamStream = stream;
      this.videoEl = video;
      this.webcamActive = true;
      this.lastVideoTime = -1;
      this.filterBank.reset();

      backgroundKeepAlive.primeFromUserGesture();

      if (this.previewVideoEl) {
        this.previewVideoEl.srcObject = stream;
        void this.previewVideoEl.play().catch(() => {});
      }

      this.ensureLoopRunning();
    } catch (err) {
      // Clean up acquired stream on MediaPipe init failure
      for (const track of stream.getTracks()) {
        track.stop();
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to initialize MediaPipe FaceLandmarker.';
      throw new Error(message);
    }
  }

  stopWebcam(): void {
    this.webcamActive = false;
    this.faceDetected = false;
    this.bodyDetected = false;
    this.measuredFps = 0;

    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
      this.videoEl.remove();
      this.videoEl = null;
    }
    if (this.previewVideoEl) {
      this.previewVideoEl.srcObject = null;
    }
    if (this.webcamStream) {
      for (const track of this.webcamStream.getTracks()) {
        track.stop();
      }
      this.webcamStream = null;
    }

    // Free heavy Pose AI memory whenever webcam stops; in Low-RAM Mode also release Face AI
    this.releasePoseLandmarker();
    if (this.lowRamMode && this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }

    this.currentPose = createZeroHeadPose();
    this.currentBodyPose = createNeutralBodyPose();
    if (!this.audioEngine.isActive()) {
      this.stopLoop();
      this.currentBlendshapes = createNeutralBlendshapes();
    }
    this.emitFrame(0);
    this.emitTelemetry(0);
  }

  async startMic(): Promise<void> {
    await this.audioEngine.start();
    backgroundKeepAlive.primeFromUserGesture();
    this.ensureLoopRunning();
  }

  stopMic(): void {
    this.audioEngine.stop();
    if (!this.webcamActive) {
      this.stopLoop();
      this.currentBlendshapes = createNeutralBlendshapes();
    }
    this.emitFrame(0);
    this.emitTelemetry(0);
  }

  private ensureLoopRunning(): void {
    if (!this.unsubscribeBgTick) {
      backgroundKeepAlive.setConfig(
        this.backgroundRunEnabled,
        this.fpsLimit,
        this.lowRamMode,
      );
      this.unsubscribeBgTick = backgroundKeepAlive.subscribeTick(this.handleWorkerTick);
    }
    if (!this.visibilityListenerBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerBound = true;
    }
    if (this.rafId !== 0) return;
    this.lastLoopMs = performance.now();
    this.lastRafMs = this.lastLoopMs;
    this.fpsWindowStart = this.lastLoopMs;
    this.fpsSamples = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private stopLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.unsubscribeBgTick) {
      this.unsubscribeBgTick();
      this.unsubscribeBgTick = null;
    }
    if (this.visibilityListenerBound && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerBound = false;
    }
  }

  private handleWorkerTick = (nowMs: number): void => {
    if (!this.backgroundRunEnabled) return;
    if (!this.webcamActive && !this.audioEngine.isActive()) return;
    const isHidden = typeof document !== 'undefined' && document.hidden;
    if (!shouldRunWorkerFallback(isHidden, nowMs - this.lastRafMs, this.backgroundRunEnabled)) {
      return;
    }
    if (this.videoEl && this.webcamActive && this.videoEl.paused) {
      void this.videoEl.play().catch(() => {});
    }
    this.stepTracking(nowMs);
  };

  private loop = (): void => {
    if (!this.webcamActive && !this.audioEngine.isActive()) {
      this.rafId = 0;
      return;
    }
    const nowMs = performance.now();
    this.lastRafMs = nowMs;
    this.stepTracking(nowMs);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepTracking(nowMs: number): void {
    const dtSec = computeSafeDeltaSec(nowMs, this.lastLoopMs, 0.08);
    this.lastLoopMs = nowMs;
    const tsSec = nowMs / 1000;

    const audioLevel = this.audioEngine.sampleLevel(dtSec);

    const aiIntervalMs = getTrackingIntervalMs(this.fpsLimit, this.lowRamMode);
    if (
      this.webcamActive &&
      this.landmarker &&
      this.videoEl &&
      this.videoEl.readyState >= 2 &&
      this.videoEl.currentTime !== this.lastVideoTime &&
      nowMs - this.lastAiDetectMs >= aiIntervalMs
    ) {
      this.lastVideoTime = this.videoEl.currentTime;
      this.lastAiDetectMs = nowMs;
      const safeDetectTs = nextMonotonicTimestampMs(nowMs, this.lastDetectTimestampMs);
      this.lastDetectTimestampMs = safeDetectTs;
      this.fpsSamples++;
      if (nowMs - this.fpsWindowStart >= 600) {
        this.measuredFps = Math.round(
          (this.fpsSamples * 1000) / Math.max(1, nowMs - this.fpsWindowStart),
        );
        this.fpsSamples = 0;
        this.fpsWindowStart = nowMs;
      }

      try {
        const releaseFilter = acquireMediaPipeStderrFilter();
        let result;
        try {
          result = this.landmarker.detectForVideo(this.videoEl, safeDetectTs);
        } finally {
          releaseFilter();
        }
        const hasMatrix =
          result.facialTransformationMatrixes &&
          result.facialTransformationMatrixes.length > 0;
        const hasShapes =
          result.faceBlendshapes && result.faceBlendshapes.length > 0;

        this.faceDetected = Boolean(hasMatrix || hasShapes);

        if (hasMatrix) {
          const rawPose = extractHeadEulerFromMatrix4(
            result.facialTransformationMatrixes[0].data,
          );
          this.lastRawPose = rawPose;
          const calibrated = applyCalibrationAndSensitivity(
            rawPose,
            this.neutralOffset,
            this.settings,
          );
          this.currentPose = {
            pitch: this.filterBank.filter('pitch', calibrated.pitch, tsSec),
            yaw: this.filterBank.filter('yaw', calibrated.yaw, tsSec),
            roll: this.filterBank.filter('roll', calibrated.roll, tsSec),
          };
        }

        if (hasShapes) {
          const mapped = mapMediaPipeBlendshapes(
            result.faceBlendshapes[0].categories,
            this.settings,
          );
          const visualJaw = this.filterBank.filter('jawOpen', mapped.jawOpen, tsSec);
          this.currentBlendshapes = {
            eyeBlinkLeft: this.filterBank.filter('eyeBlinkLeft', mapped.eyeBlinkLeft, tsSec),
            eyeBlinkRight: this.filterBank.filter('eyeBlinkRight', mapped.eyeBlinkRight, tsSec),
            eyeLookX: this.filterBank.filter('eyeLookX', mapped.eyeLookX, tsSec),
            eyeLookY: this.filterBank.filter('eyeLookY', mapped.eyeLookY, tsSec),
            browInnerUp: this.filterBank.filter('browInnerUp', mapped.browInnerUp, tsSec),
            browDownLeft: this.filterBank.filter('browDownLeft', mapped.browDownLeft, tsSec),
            browDownRight: this.filterBank.filter('browDownRight', mapped.browDownRight, tsSec),
            browOuterUpLeft: this.filterBank.filter(
              'browOuterUpLeft',
              mapped.browOuterUpLeft,
              tsSec,
            ),
            browOuterUpRight: this.filterBank.filter(
              'browOuterUpRight',
              mapped.browOuterUpRight,
              tsSec,
            ),
            jawOpen: blendAudioLipSync(
              visualJaw,
              audioLevel,
              this.settings.mouthGain,
              this.settings.audioLipSyncMode,
            ),
            mouthSmile: this.filterBank.filter('mouthSmile', mapped.mouthSmile, tsSec),
          };
        }

        // Full-Body & Arms Live Tracking via MediaPipe PoseLandmarker (only when mode === 'full-body')
        if (this.settings.trackingMode === 'full-body' && this.poseLandmarker) {
          const releasePoseFilter = acquireMediaPipeStderrFilter();
          let poseResult;
          try {
            poseResult = this.poseLandmarker.detectForVideo(this.videoEl, safeDetectTs);
          } finally {
            releasePoseFilter();
          }

          const worldLms = poseResult?.worldLandmarks?.[0];
          const rawBody = worldLms
            ? extractBodyPoseFromWorldLandmarks(worldLms, {
                mirrorCamera: this.settings.mirrorCamera,
                bodySensitivity: 0.65 + this.settings.bodyFollowStrength * 0.7,
                neutralTorso: this.neutralTorso,
              })
            : null;

          if (rawBody) {
            this.bodyDetected = true;
            // Track uncalibrated torso posture so "Calibrate Center" zeroes torso lean cleanly too
            const uncal = extractBodyPoseFromWorldLandmarks(worldLms!, {
              mirrorCamera: this.settings.mirrorCamera,
              bodySensitivity: 1.0,
            });
            if (uncal) {
              this.lastRawTorso = {
                pitch: uncal.torsoPitch,
                yaw: uncal.torsoYaw,
                roll: uncal.torsoRoll,
              };
            }

            this.currentBodyPose = {
              torsoPitch: this.filterBank.filter('torsoPitch', rawBody.torsoPitch, tsSec),
              torsoYaw: this.filterBank.filter('torsoYaw', rawBody.torsoYaw, tsSec),
              torsoRoll: this.filterBank.filter('torsoRoll', rawBody.torsoRoll, tsSec),
              torsoConfidence: rawBody.torsoConfidence,
              rightArm: {
                upperX: this.filterBank.filter('rArmX', rawBody.rightArm.upperX, tsSec),
                upperY: this.filterBank.filter('rArmY', rawBody.rightArm.upperY, tsSec),
                upperZ: this.filterBank.filter('rArmZ', rawBody.rightArm.upperZ, tsSec),
                forearmX: this.filterBank.filter('rElbow', rawBody.rightArm.forearmX, tsSec),
                confidence: rawBody.rightArm.confidence,
              },
              leftArm: {
                upperX: this.filterBank.filter('lArmX', rawBody.leftArm.upperX, tsSec),
                upperY: this.filterBank.filter('lArmY', rawBody.leftArm.upperY, tsSec),
                upperZ: this.filterBank.filter('lArmZ', rawBody.leftArm.upperZ, tsSec),
                forearmX: this.filterBank.filter('lElbow', rawBody.leftArm.forearmX, tsSec),
                confidence: rawBody.leftArm.confidence,
              },
            };
          } else {
            this.bodyDetected = false;
          }
        } else {
          this.bodyDetected = false;
        }
      } catch {
        // Ignore single-frame video decode hiccups while keeping loop alive
      }
    } else if (!this.webcamActive && this.audioEngine.isActive()) {
      // Audio-only lip-sync mode when webcam is off
      this.currentBlendshapes = {
        ...createNeutralBlendshapes(),
        jawOpen: blendAudioLipSync(
          0,
          audioLevel,
          this.settings.mouthGain,
          this.settings.audioLipSyncMode === 'off' ? 'audio-only' : this.settings.audioLipSyncMode,
        ),
      };
    }

    this.emitFrame(audioLevel);

    if (nowMs - this.lastTelemetryMs >= 80) {
      this.lastTelemetryMs = nowMs;
      this.emitTelemetry(audioLevel);
    }
  }

  private emitFrame(audioLevel: number): void {
    const bodyActive =
      this.webcamActive &&
      this.settings.trackingMode === 'full-body' &&
      this.bodyDetected;
    const frame: LiveTrackingFrame = {
      pose: this.webcamActive && this.faceDetected ? this.currentPose : null,
      bodyPose: bodyActive ? this.currentBodyPose : null,
      blendshapes: this.currentBlendshapes,
      faceDetected: this.faceDetected,
      bodyDetected: this.bodyDetected,
      audioLevel,
      webcamActive: this.webcamActive,
      micActive: this.audioEngine.isActive(),
    };
    for (const listener of this.frameListeners) {
      listener(frame);
    }
  }

  private emitTelemetry(audioLevel: number): void {
    const telemetry: TrackingTelemetry = {
      faceDetected: this.faceDetected,
      bodyDetected: this.bodyDetected,
      bodyLoading: this.bodyLoading,
      fps: this.measuredFps,
      audioLevel,
      pose: this.currentPose,
      torso: {
        pitch: this.currentBodyPose.torsoPitch,
        yaw: this.currentBodyPose.torsoYaw,
        roll: this.currentBodyPose.torsoRoll,
      },
    };
    for (const listener of this.telemetryListeners) {
      listener(telemetry);
    }
  }

  dispose(): void {
    this.stopWebcam();
    this.stopMic();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    if (this.poseLandmarker) {
      this.poseLandmarker.close();
      this.poseLandmarker = null;
    }
    this.frameListeners.clear();
    this.telemetryListeners.clear();
  }
}

/** Shared studio singleton connecting webcam/mic tracking directly to WebGL & UI. */
export const studioTrackingController = new LiveTrackingController();
