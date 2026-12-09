/**
 * Pure scheduling helpers for Background / Fullscreen Keep-Alive execution.
 *
 * When another application (e.g. a fullscreen game, OBS, or TikTok Studio) covers
 * the browser window, Chromium suspends `requestAnimationFrame` via Window Occlusion.
 * These pure helpers govern when the off-thread Web Worker ticker takes over and
 * how fast it ticks so the 3D VTuber avatar and webcam/mic tracking stay live.
 */

import type { FpsLimit } from './performanceMath';

/**
 * If `requestAnimationFrame` has not fired for at least this many milliseconds
 * (e.g. due to Windows borderless-fullscreen occlusion even when `document.hidden`
 * remains false), the Web Worker fallback seamlessly drives the frame loop.
 */
export const RAF_STALL_THRESHOLD_MS = 220;

/**
 * Computes the Web Worker tick interval (ms) matching the user's FPS limiter & Low-RAM setting.
 * Keeps background CPU/RAM usage lean while preserving smooth OBS/TikTok Studio capture.
 */
export function getBackgroundTickIntervalMs(
  fpsLimit: FpsLimit,
  lowRamMode: boolean,
): number {
  const effectiveFps = lowRamMode
    ? fpsLimit > 0
      ? Math.min(fpsLimit, 24)
      : 24
    : fpsLimit > 0
      ? fpsLimit
      : 60;
  return Math.max(16, Math.round(1000 / effectiveFps));
}

/**
 * Decides whether a Web Worker tick should execute a render / tracking step right now.
 * - Returns `false` when background execution is disabled by the user.
 * - Returns `true` immediately when `document.hidden` is true (tab minimized / occluded).
 * - Returns `true` when `requestAnimationFrame` has stalled for >= `RAF_STALL_THRESHOLD_MS`
 *   (covers multi-monitor / borderless-fullscreen occlusion where `document.hidden` stays false).
 * - Returns `false` during healthy foreground `rAF` playback so frames never double-render.
 */
export function shouldRunWorkerFallback(
  isDocumentHidden: boolean,
  msSinceLastRaf: number,
  backgroundRunEnabled: boolean,
): boolean {
  if (!backgroundRunEnabled) return false;
  if (isDocumentHidden) return true;
  return Number.isFinite(msSinceLastRaf) && msSinceLastRaf >= RAF_STALL_THRESHOLD_MS;
}

/**
 * Computes a bounded simulation delta-time in seconds so transitioning between
 * foreground rAF and background Worker ticks never causes physics or particle jumps.
 */
export function computeSafeDeltaSec(
  nowMs: number,
  prevMs: number,
  maxDtSec = 0.1,
): number {
  if (!Number.isFinite(nowMs) || !Number.isFinite(prevMs)) return 1 / 30;
  const raw = (nowMs - prevMs) / 1000;
  if (raw <= 0.001) return 0.001;
  return Math.min(raw, maxDtSec);
}

/**
 * Ensures strictly monotonic timestamps (ms) for MediaPipe `detectForVideo`,
 * preventing errors when switching between `rAF` DOMHighResTimeStamp and `performance.now()`.
 */
export function nextMonotonicTimestampMs(
  candidateMs: number,
  lastUsedMs: number,
): number {
  const safeCandidate = Number.isFinite(candidateMs) ? candidateMs : lastUsedMs + 1;
  if (!Number.isFinite(lastUsedMs) || lastUsedMs < 0) {
    return Math.max(1, safeCandidate);
  }
  return safeCandidate > lastUsedMs ? safeCandidate : lastUsedMs + 1;
}
