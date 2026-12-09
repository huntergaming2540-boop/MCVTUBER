import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Crosshair,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import {
  buildCalibrationSummary,
  formatSignedDegrees,
  type CalibrationSummary,
  type TorsoEuler,
} from '../../tracking/calibrationMath';
import {
  studioTrackingController,
  type TrackingTelemetry,
} from '../../tracking/faceTracker';
import type { HeadPose } from '../../tracking/trackingMath';

type WizardPhase = 'ready' | 'countdown' | 'sampling' | 'done';

interface CalibrationWizardProps {
  telemetry: TrackingTelemetry;
  onClose: () => void;
}

const COUNTDOWN_SECONDS = 3;
const SAMPLE_DURATION_MS = 1100;
const SAMPLE_INTERVAL_MS = 45;

export function CalibrationWizard({ telemetry, onClose }: CalibrationWizardProps) {
  const webcamStatus = useStudioStore((s) => s.webcamStatus);
  const trackingMode = useStudioStore((s) => s.trackingSettings.trackingMode);
  const startWebcamTracking = useStudioStore((s) => s.startWebcamTracking);
  const applyTrackingCalibration = useStudioStore((s) => s.applyTrackingCalibration);
  const calibrateTrackingCenter = useStudioStore((s) => s.calibrateTrackingCenter);
  const resetTrackingCalibration = useStudioStore((s) => s.resetTrackingCalibration);

  const [phase, setPhase] = useState<WizardPhase>('ready');
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [sampleProgress, setSampleProgress] = useState(0);
  const [summary, setSummary] = useState<CalibrationSummary | null>(null);

  const timersRef = useRef<number[]>([]);
  const headSamplesRef = useRef<HeadPose[]>([]);
  const torsoSamplesRef = useRef<TorsoEuler[]>([]);

  const isWebcamActive = webcamStatus === 'active';
  const isWebcamLoading = webcamStatus === 'loading';
  const isFullBody = trackingMode === 'full-body';

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, []);

  // Abort active countdown/sampling cleanly if webcam stops mid-wizard
  useEffect(() => {
    if (!isWebcamActive && (phase === 'countdown' || phase === 'sampling')) {
      clearTimers();
      setPhase('ready');
      setCountdown(COUNTDOWN_SECONDS);
      setSampleProgress(0);
    }
  }, [isWebcamActive, phase]);

  const beginSampling = () => {
    clearTimers();
    headSamplesRef.current = [];
    torsoSamplesRef.current = [];
    setPhase('sampling');
    setSampleProgress(0);

    const startedAt = performance.now();
    const intervalId = window.setInterval(() => {
      const sample = studioTrackingController.getRawCalibrationSample();
      if (sample.faceDetected) {
        headSamplesRef.current.push(sample.head);
      }
      if (isFullBody && sample.bodyDetected) {
        torsoSamplesRef.current.push(sample.torso);
      }

      const elapsed = performance.now() - startedAt;
      const pct = Math.min(100, Math.round((elapsed / SAMPLE_DURATION_MS) * 100));
      setSampleProgress(pct);

      if (elapsed >= SAMPLE_DURATION_MS) {
        clearTimers();
        const fallback = studioTrackingController.getRawCalibrationSample();
        const headList =
          headSamplesRef.current.length > 0 ? headSamplesRef.current : [fallback.head];
        const torsoList =
          torsoSamplesRef.current.length > 0
            ? torsoSamplesRef.current
            : isFullBody && fallback.bodyDetected
              ? [fallback.torso]
              : [];

        const result = buildCalibrationSummary(headList, torsoList);
        applyTrackingCalibration(result.headOffset, result.torsoOffset);
        setSummary(result);
        setPhase('done');
      }
    }, SAMPLE_INTERVAL_MS);

    timersRef.current.push(intervalId);
  };

  const startCountdown = () => {
    clearTimers();
    setSummary(null);
    setPhase('countdown');
    setCountdown(COUNTDOWN_SECONDS);

    let remaining = COUNTDOWN_SECONDS;
    const intervalId = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
      } else {
        window.clearInterval(intervalId);
        beginSampling();
      }
    }, 1000);
    timersRef.current.push(intervalId);
  };

  const handleInstantZero = () => {
    clearTimers();
    const sample = studioTrackingController.getRawCalibrationSample();
    const result = buildCalibrationSummary(
      [sample.head],
      isFullBody && sample.bodyDetected ? [sample.torso] : [],
    );
    calibrateTrackingCenter();
    setSummary(result);
    setPhase('done');
  };

  const handleStartWebcamAndGuide = async () => {
    await startWebcamTracking();
  };

  return (
    <div
      data-testid="calibration-wizard"
      data-wizard-phase={phase}
      className="mt-2.5 rounded-lg border border-amber-400/35 bg-[#10141e] p-3"
    >
      {/* Wizard Header */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
          <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          Neutral Calibration Wizard
        </span>
        <button
          type="button"
          onClick={() => {
            clearTimers();
            onClose();
          }}
          aria-label="Close Calibration Wizard"
          className="rounded p-0.5 text-slate-400 hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Step 1: Ready & Posture Checklist */}
      {phase === 'ready' && (
        <div className="flex flex-col gap-2.5">
          <p className="text-[11px] leading-relaxed text-slate-300">
            {isFullBody
              ? 'Zero out both your head angle and upper-body posture in 3 seconds so your avatar starts level.'
              : 'Zero out your natural head pitch, yaw, and tilt in 3 seconds for centered eye contact.'}
          </p>

          <ol className="flex flex-col gap-1.5 rounded-md border border-white/[0.06] bg-[#161b27] p-2 text-[11px] text-slate-300">
            <li className="flex items-center justify-between gap-2">
              <span>1. Face straight at camera</span>
              <span
                className={`shrink-0 font-medium ${
                  isWebcamActive && telemetry.faceDetected
                    ? 'text-emerald-300'
                    : 'text-slate-400'
                }`}
              >
                {!isWebcamActive
                  ? 'Camera off'
                  : telemetry.faceDetected
                    ? 'Locked'
                    : 'Searching'}
              </span>
            </li>
            {isFullBody && (
              <li className="flex items-center justify-between gap-2">
                <span>2. Relax shoulders &amp; torso</span>
                <span
                  className={`shrink-0 font-medium ${
                    isWebcamActive && telemetry.bodyDetected
                      ? 'text-emerald-300'
                      : 'text-slate-400'
                  }`}
                >
                  {!isWebcamActive
                    ? 'Camera off'
                    : telemetry.bodyLoading
                      ? 'Loading…'
                      : telemetry.bodyDetected
                        ? 'Locked'
                        : 'Show shoulders'}
                </span>
              </li>
            )}
          </ol>

          {!isWebcamActive ? (
            <button
              type="button"
              onClick={() => void handleStartWebcamAndGuide()}
              disabled={isWebcamLoading}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/18 px-2.5 py-1.5 text-xs font-semibold text-amber-100 whitespace-nowrap hover:bg-amber-500/26 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              {isWebcamLoading ? 'Starting Webcam…' : 'Start Webcam to Calibrate'}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={startCountdown}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-amber-400/55 bg-amber-500/20 px-2.5 py-1.5 text-xs font-semibold text-amber-100 whitespace-nowrap hover:bg-amber-500/28 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                Start 3s Calibration
              </button>
              <button
                type="button"
                onClick={handleInstantZero}
                title="Capture neutral immediately without countdown"
                className="rounded-md border border-white/[0.1] bg-[#181c26] px-2.5 py-1.5 text-xs font-medium text-slate-300 whitespace-nowrap hover:border-white/[0.2] hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                Now
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 2: 3-2-1 Countdown */}
      {phase === 'countdown' && (
        <div className="flex flex-col items-center gap-2 py-2 text-center">
          <div className="font-mono text-3xl font-bold tabular-nums text-amber-300">
            {countdown}
          </div>
          <p className="text-xs font-medium text-slate-200">
            {isFullBody
              ? 'Sit upright, look forward & hold still…'
              : 'Look straight at your camera & hold still…'}
          </p>
          <button
            type="button"
            onClick={() => {
              clearTimers();
              setPhase('ready');
            }}
            className="mt-1 text-[11px] text-slate-400 hover:text-slate-200"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Step 3: Multi-Frame Neutral Averaging */}
      {phase === 'sampling' && (
        <div className="flex flex-col gap-2 py-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-amber-200">Capturing neutral pose…</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-300">
              {sampleProgress}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1b2030]">
            <div
              className="h-full rounded-full bg-amber-400 transition-[width] duration-75"
              style={{ width: `${sampleProgress}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-400">
            Averaging {isFullBody ? 'head & torso' : 'head'} frames for steady zero lock.
          </p>
        </div>
      )}

      {/* Step 4: Locked Neutral Verification Summary */}
      {phase === 'done' && summary && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {summary.torsoOffset
                ? 'Head & Body Neutral Zeroed'
                : 'Head Neutral Zeroed'}
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-white/[0.06] bg-[#161b27] p-2 font-mono text-[11px] tabular-nums text-slate-300">
            <div className="flex items-center justify-between">
              <span className="font-sans text-slate-400">Head Offset</span>
              <span>
                P {formatSignedDegrees(summary.headOffset.pitch)} · Y{' '}
                {formatSignedDegrees(summary.headOffset.yaw)} · R{' '}
                {formatSignedDegrees(summary.headOffset.roll)}
              </span>
            </div>
            {summary.torsoOffset && (
              <div className="flex items-center justify-between">
                <span className="font-sans text-slate-400">Torso Offset</span>
                <span>
                  L {formatSignedDegrees(summary.torsoOffset.pitch)} · Tw{' '}
                  {formatSignedDegrees(summary.torsoOffset.yaw)} · Ti{' '}
                  {formatSignedDegrees(summary.torsoOffset.roll)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-white/[0.06] pt-1 font-sans">
              <span className="text-slate-400">Capture Stability</span>
              <span
                className={
                  summary.stabilityScore >= 0.65
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }
              >
                {summary.stabilityScore >= 0.65 ? 'Steady lock' : 'Slight movement'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-md border border-emerald-400/45 bg-emerald-500/18 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 whitespace-nowrap hover:bg-emerald-500/26 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              Done
            </button>
            <button
              type="button"
              onClick={startCountdown}
              className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#181c26] px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap hover:border-amber-400/45 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                resetTrackingCalibration();
                setSummary(null);
                setPhase('ready');
              }}
              className="rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-xs text-slate-400 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
