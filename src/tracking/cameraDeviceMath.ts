import { getWebcamVideoConstraints, type FpsLimit } from '../engine/performanceMath';

export const STORAGE_KEY_PREFERRED_CAMERA = 'blockrig:preferredCameraId:v1';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
  isFallbackLabel: boolean;
}

export interface RawMediaDeviceLike {
  kind: string;
  deviceId: string;
  label: string;
}

/**
 * Strips hardware USB VID:PID suffixes like " (046d:0825)" that browsers append
 * on Windows/Linux so camera names stay readable in compact studio dropdowns.
 */
export function cleanCameraLabel(rawLabel: string, fallbackIndex: number): {
  label: string;
  isFallbackLabel: boolean;
} {
  const trimmed = rawLabel.trim();
  if (!trimmed) {
    return { label: `Camera ${fallbackIndex}`, isFallbackLabel: true };
  }
  const stripped = trimmed.replace(/\s*\([0-9a-fA-F]{4}:[0-9a-fA-F]{4}\)\s*$/, '').trim();
  return {
    label: stripped || trimmed,
    isFallbackLabel: false,
  };
}

/**
 * Normalizes `navigator.mediaDevices.enumerateDevices()` output into a clean,
 * deduplicated list of selectable `videoinput` cameras.
 *
 * Devices with an empty `deviceId` (returned by browsers before camera permission
 * is granted) are excluded from concrete choices because they cannot be addressed
 * via `{ deviceId: { exact } }`; users can still start with "System Default Camera"
 * which unlocks full device IDs and labels.
 */
export function normalizeCameraDevices(
  devices: ReadonlyArray<RawMediaDeviceLike>,
): CameraDeviceOption[] {
  const seen = new Set<string>();
  const result: CameraDeviceOption[] = [];

  for (const device of devices) {
    if (device.kind !== 'videoinput') continue;
    const id = typeof device.deviceId === 'string' ? device.deviceId.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const { label, isFallbackLabel } = cleanCameraLabel(
      typeof device.label === 'string' ? device.label : '',
      result.length + 1,
    );
    result.push({
      deviceId: id,
      label,
      isFallbackLabel,
    });
  }

  return result;
}

/**
 * Returns true when `enumerateDevices()` reports at least one video input whose
 * `deviceId` is hidden because camera permission hasn't been granted yet.
 */
export function hasUnpermittedVideoInputs(
  devices: ReadonlyArray<RawMediaDeviceLike>,
): boolean {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput');
  return videoInputs.length > 0 && videoInputs.every((d) => !d.deviceId.trim());
}

/**
 * Builds MediaTrackConstraints for `getUserMedia({ video })`.
 * When a specific `deviceId` is chosen, uses `{ exact: deviceId }` and omits
 * `facingMode: 'user'` so external USB, rear, and virtual cameras (OBS, DroidCam,
 * Iriun, Camo) never fail with `OverconstrainedError`.
 */
export function buildCameraVideoConstraints(
  fpsLimit: FpsLimit,
  lowRamMode: boolean,
  selectedDeviceId?: string | null,
): MediaTrackConstraints {
  const base = getWebcamVideoConstraints(fpsLimit, lowRamMode);
  const trimmedId = typeof selectedDeviceId === 'string' ? selectedDeviceId.trim() : '';
  if (!trimmedId) {
    return base;
  }
  const { facingMode: _omitFacingMode, ...withoutFacing } = base;
  return {
    ...withoutFacing,
    deviceId: { exact: trimmedId },
  };
}

/**
 * Reconciles a persisted or selected camera ID against the currently enumerated list.
 * - If `selectedDeviceId` is empty (`''`), stays on System Default (`''`).
 * - If `devices` is empty (pre-permission), preserves `selectedDeviceId` as-is until
 *   permission reveals device IDs.
 * - If `devices` is populated and contains `selectedDeviceId`, keeps it; otherwise
 *   gracefully falls back to System Default (`''`).
 */
export function resolvePreferredCameraId(
  selectedDeviceId: string,
  devices: ReadonlyArray<CameraDeviceOption>,
): string {
  const trimmed = selectedDeviceId.trim();
  if (!trimmed) return '';
  if (devices.length === 0) return trimmed;
  return devices.some((d) => d.deviceId === trimmed) ? trimmed : '';
}

export function loadPreferredCameraId(): string {
  if (typeof window === 'undefined' || !window.localStorage) return '';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_PREFERRED_CAMERA);
    return typeof raw === 'string' ? raw.trim() : '';
  } catch {
    return '';
  }
}

export function savePreferredCameraId(deviceId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const trimmed = deviceId.trim();
    if (!trimmed) {
      window.localStorage.removeItem(STORAGE_KEY_PREFERRED_CAMERA);
    } else {
      window.localStorage.setItem(STORAGE_KEY_PREFERRED_CAMERA, trimmed);
    }
  } catch {
    // Ignore storage quota errors
  }
}
