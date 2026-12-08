import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import {
  createNeutralBlendshapes,
  type FaceBlendshapes,
} from '../engine/faceRigMath';
import { AudioLipSyncEngine } from './audioLipSync';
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
  blendshapes: FaceBlendshapes;
  faceDetected: boolean;
  audioLevel: number;
  webcamActive: boolean;
  micActive: boolean;
}

export interface TrackingTelemetry {
  faceDetected: boolean;
  fps: number;
  audioLevel: number;
  pose: HeadPose;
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
  | 'mouthSmile';

type FrameListener = (frame: LiveTrackingFrame) => void;
type TelemetryListener = (telemetry: TrackingTelemetry) => void;

/**
 * Real-time MediaPipe FaceLandmarker + Web Audio Lip-Sync Controller.
 *
 * Streams filtered 60fps head pose + ARKit blendshapes directly to the 3D rig
 * via `subscribeFrame` (zero React re-renders per frame) while publishing
 * throttled (~12Hz) UI telemetry for the Live Tracking studio panel.
 */
export class LiveTrackingController {
  private landmarker: FaceLandmarker | null = null;
  private webcamStream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private audioEngine = new AudioLipSyncEngine();
  private filterBank = new OneEuroFilterBank<FilterChannel>();

  private settings: TrackingSettings = { ...DEFAULT_TRACKING_SETTINGS };
  private neutralOffset: HeadPose = createZeroHeadPose();
  private lastRawPose: HeadPose = createZeroHeadPose();
  private currentPose: HeadPose = createZeroHeadPose();
  private currentBlendshapes: FaceBlendshapes = createNeutralBlendshapes();

  private webcamActive = false;
  private faceDetected = false;
  private rafId = 0;
  private lastVideoTime = -1;
  private lastLoopMs = 0;
  private lastTelemetryMs = 0;
  private fpsSamples = 0;
  private fpsWindowStart = 0;
  private measuredFps = 0;

  private frameListeners = new Set<FrameListener>();
  private telemetryListeners = new Set<TelemetryListener>();
  private previewVideoEl: HTMLVideoElement | null = null;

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

  updateSettings(next: TrackingSettings): void {
    const smoothingChanged = next.smoothing !== this.settings.smoothing;
    this.settings = { ...next };
    if (smoothingChanged) {
      this.filterBank.setSmoothing(next.smoothing);
    }
  }

  /** Captures the user's current neutral head angle as the zero center pose. */
  calibrateNeutral(): void {
    this.neutralOffset = { ...this.lastRawPose };
    this.filterBank.reset();
  }

  resetCalibration(): void {
    this.neutralOffset = createZeroHeadPose();
    this.filterBank.reset();
  }

  isWebcamActive(): boolean {
    return this.webcamActive;
  }

  isMicActive(): boolean {
    return this.audioEngine.isActive();
  }

  async startWebcam(): Promise<void> {
    if (this.webcamActive) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Webcam access is not supported in this browser.');
    }

    // 1. Request webcam stream first so permission prompt is immediate on user click
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30, max: 60 },
          facingMode: 'user',
        },
        audio: false,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        throw new Error('Camera permission was denied. Allow webcam access to enable face tracking.');
      }
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        throw new Error('No webcam was detected on this device.');
      }
      throw new Error('Unable to open webcam stream.');
    }

    try {
      // 2. Lazily initialize MediaPipe FaceLandmarker with GPU->CPU delegate fallback
      if (!this.landmarker) {
        const releaseFilter = acquireMediaPipeStderrFilter();
        try {
          const vision = await import('@mediapipe/tasks-vision');
          const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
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

      // 3. Create offscreen driving video element
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.srcObject = stream;
      await video.play();

      this.webcamStream = stream;
      this.videoEl = video;
      this.webcamActive = true;
      this.lastVideoTime = -1;
      this.filterBank.reset();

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
    this.measuredFps = 0;

    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.srcObject = null;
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

    this.currentPose = createZeroHeadPose();
    if (!this.audioEngine.isActive()) {
      this.stopLoop();
      this.currentBlendshapes = createNeutralBlendshapes();
    }
    this.emitFrame(0);
    this.emitTelemetry(0);
  }

  async startMic(): Promise<void> {
    await this.audioEngine.start();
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
    if (this.rafId !== 0) return;
    this.lastLoopMs = performance.now();
    this.fpsWindowStart = this.lastLoopMs;
    this.fpsSamples = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private stopLoop(): void {
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private loop = (nowMs: number): void => {
    if (!this.webcamActive && !this.audioEngine.isActive()) {
      this.rafId = 0;
      return;
    }

    const dtSec = Math.max(0.001, Math.min((nowMs - this.lastLoopMs) / 1000, 0.08));
    this.lastLoopMs = nowMs;
    const tsSec = nowMs / 1000;

    const audioLevel = this.audioEngine.sampleLevel(dtSec);

    if (
      this.webcamActive &&
      this.landmarker &&
      this.videoEl &&
      this.videoEl.readyState >= 2 &&
      this.videoEl.currentTime !== this.lastVideoTime
    ) {
      this.lastVideoTime = this.videoEl.currentTime;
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
          result = this.landmarker.detectForVideo(this.videoEl, nowMs);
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

    this.rafId = requestAnimationFrame(this.loop);
  };

  private emitFrame(audioLevel: number): void {
    const frame: LiveTrackingFrame = {
      pose: this.webcamActive && this.faceDetected ? this.currentPose : null,
      blendshapes: this.currentBlendshapes,
      faceDetected: this.faceDetected,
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
      fps: this.measuredFps,
      audioLevel,
      pose: this.currentPose,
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
    this.frameListeners.clear();
    this.telemetryListeners.clear();
  }
}

/** Shared studio singleton connecting webcam/mic tracking directly to WebGL & UI. */
export const studioTrackingController = new LiveTrackingController();
