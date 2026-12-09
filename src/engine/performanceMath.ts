/**
 * Pure TypeScript FPS Limiter & Memory-Friendly Quality Helpers.
 *
 * Keeps GPU framebuffer allocation, shadow maps, MediaPipe webcam decode resolution,
 * and render loop pacing lean so the studio stays cool and RAM-friendly alongside OBS.
 */

export type FpsLimit = 24 | 30 | 60 | 0; // 0 = Unlimited (display refresh rate)

export const FPS_LIMIT_OPTIONS: { value: FpsLimit; label: string }[] = [
  { value: 24, label: '24' },
  { value: 30, label: '30' },
  { value: 60, label: '60' },
  { value: 0, label: 'Max' },
];

export const DEFAULT_FPS_LIMIT: FpsLimit = 30;

export function sanitizeFpsLimit(raw: unknown): FpsLimit {
  if (raw === 24 || raw === 30 || raw === 60 || raw === 0) return raw;
  return DEFAULT_FPS_LIMIT;
}

/**
 * Returns the minimum interval in milliseconds between rendered frames for a given FPS cap.
 * Applies a small 1.5ms jitter tolerance so 30/60fps caps lock cleanly to 60Hz VSync ticks
 * without dropping every other frame.
 */
export function getFrameIntervalMs(fpsLimit: FpsLimit): number {
  if (fpsLimit <= 0) return 0;
  return Math.max(0, 1000 / fpsLimit - 1.5);
}

/**
 * Decides whether enough elapsed time has passed since the last drawn frame to render now.
 */
export function shouldRenderFrame(elapsedSinceLastMs: number, fpsLimit: FpsLimit): boolean {
  if (fpsLimit <= 0) return true;
  return elapsedSinceLastMs >= getFrameIntervalMs(fpsLimit);
}

/**
 * Computes a RAM-friendly WebGL pixel ratio:
 * - Software WebGL or Low-RAM Mode: 1.0x (up to 75% less framebuffer & MSAA VRAM)
 * - Standard Mode: capped at 1.5x (crisp edges with ~44% less VRAM than 2.0x)
 */
export function getTargetPixelRatio(
  devicePixelRatio: number,
  lowRamMode: boolean,
  isSoftwareGl: boolean,
): number {
  if (isSoftwareGl || lowRamMode) return 1;
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(safeDpr, 1.5);
}

/**
 * Computes the minimum interval between MediaPipe AI tracking inferences (ms).
 * Never runs AI faster than the viewport FPS cap, and caps at 24fps in Low-RAM Mode.
 */
export function getTrackingIntervalMs(fpsLimit: FpsLimit, lowRamMode: boolean): number {
  const effectiveFps = lowRamMode
    ? fpsLimit > 0
      ? Math.min(fpsLimit, 24)
      : 24
    : fpsLimit > 0
      ? Math.min(fpsLimit, 30)
      : 30;
  return Math.max(0, 1000 / effectiveFps - 1.5);
}

/**
 * Returns lightweight webcam capture constraints.
 * MediaPipe BlazeFace/BlazePose internally downscales frames to <= 256px,
 * so lower capture dimensions preserve tracking quality while slashing video decode RAM.
 */
export function getWebcamVideoConstraints(
  fpsLimit: FpsLimit,
  lowRamMode: boolean,
): MediaTrackConstraints {
  const maxFps = lowRamMode ? 24 : fpsLimit > 0 ? Math.min(fpsLimit, 30) : 30;
  return {
    width: { ideal: lowRamMode ? 320 : 480 },
    height: { ideal: lowRamMode ? 240 : 360 },
    frameRate: { ideal: maxFps, max: maxFps },
    facingMode: 'user',
  };
}
