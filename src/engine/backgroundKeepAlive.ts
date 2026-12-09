/**
 * Background / Fullscreen Keep-Alive Engine.
 *
 * Prevents Chromium/Edge/Firefox from freezing the 3D VTuber viewport and webcam/mic
 * tracking when another application (such as a fullscreen game, OBS, or TikTok Studio)
 * covers or occludes the browser window:
 *
 * 1. Inline Web Worker Ticker: Off-thread timer immune to `requestAnimationFrame`
 *    suspension during window occlusion.
 * 2. Inaudible Web Audio Anchor: Keeps a silent (-100 dB) Web Audio node running once
 *    unlocked by user interaction so Chromium exempts this tab from 1Hz/frozen
 *    background timer throttling.
 * 3. Screen Wake Lock (best-effort): Requests screen wake lock when supported so
 *    streaming sessions stay active without display/GPU sleep.
 */

import type { FpsLimit } from './performanceMath';
import { getBackgroundTickIntervalMs as computeWorkerIntervalMs } from './backgroundSchedulerMath';

type TickListener = (nowMs: number) => void;

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

const WORKER_SCRIPT = `
let timerId = null;
let intervalMs = 33;

function restart() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
  timerId = setInterval(function () {
    self.postMessage(0);
  }, intervalMs);
}

self.onmessage = function (e) {
  const data = e.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'start') {
    if (typeof data.intervalMs === 'number' && data.intervalMs >= 10) {
      intervalMs = data.intervalMs;
    }
    restart();
  } else if (data.type === 'interval') {
    if (typeof data.intervalMs === 'number' && data.intervalMs >= 10) {
      intervalMs = data.intervalMs;
      if (timerId !== null) restart();
    }
  } else if (data.type === 'stop') {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }
};
`;

export class BackgroundKeepAliveController {
  private enabled = true;
  private intervalMs = 33;
  private listeners = new Set<TickListener>();

  // Off-thread worker (or fallback interval if Worker is unavailable)
  private worker: Worker | null = null;
  private workerUrl: string | null = null;
  private fallbackTimerId: number | null = null;

  // Inaudible Web Audio keep-alive anchor (exempts tab from Chromium background freezing)
  private keepAliveAudioCtx: AudioContext | null = null;
  private keepAliveOsc: OscillatorNode | null = null;
  private keepAliveGain: GainNode | null = null;
  private gestureListenersBound = false;
  private visibilityListenerBound = false;

  // Best-effort Screen Wake Lock
  private wakeLock: WakeLockSentinelLike | null = null;

  private onUserGestureBound = () => {
    if (!this.enabled) return;
    this.ensureSilentAudioRunning();
    void this.requestWakeLock();
  };

  private onVisibilityChangeBound = () => {
    if (!this.enabled) return;
    if (this.keepAliveAudioCtx && this.keepAliveAudioCtx.state === 'suspended') {
      void this.keepAliveAudioCtx.resume().catch(() => {});
    }
    if (typeof document !== 'undefined' && !document.hidden) {
      void this.requestWakeLock();
    }
    // Emit an immediate catch-up tick when visibility flips so occlusion transitions are instant
    if (this.listeners.size > 0) {
      const now = performance.now();
      for (const listener of this.listeners) {
        listener(now);
      }
    }
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  setConfig(enabled: boolean, fpsLimit: FpsLimit, lowRamMode: boolean): void {
    const nextInterval = computeWorkerIntervalMs(fpsLimit, lowRamMode);
    const enabledChanged = this.enabled !== enabled;
    const intervalChanged = this.intervalMs !== nextInterval;

    this.enabled = enabled;
    this.intervalMs = nextInterval;

    if (enabledChanged) {
      if (enabled) {
        this.bindGlobalListeners();
        this.ensureTickerRunning();
      } else {
        this.stopTicker();
        this.stopSilentAudio();
        this.releaseWakeLock();
        this.unbindGlobalListeners();
      }
      return;
    }

    if (enabled && intervalChanged) {
      if (this.worker) {
        this.worker.postMessage({ type: 'interval', intervalMs: this.intervalMs });
      } else if (this.fallbackTimerId !== null) {
        this.stopTicker();
        this.ensureTickerRunning();
      }
    }
  }

  /**
   * Subscribes a render or tracking loop to off-thread background ticks.
   * Safe to call multiple times; the shared Worker runs only while active subscribers exist.
   */
  subscribeTick(listener: TickListener): () => void {
    this.listeners.add(listener);
    if (this.enabled) {
      this.bindGlobalListeners();
      this.ensureTickerRunning();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stopTicker();
      }
    };
  }

  /**
   * Explicitly attempts to unlock the inaudible Web Audio keep-alive & Wake Lock
   * during a user gesture (e.g. clicking Stream Mode or Start Webcam).
   */
  primeFromUserGesture(): void {
    if (!this.enabled) return;
    this.ensureSilentAudioRunning();
    void this.requestWakeLock();
  }

  private bindGlobalListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!this.gestureListenersBound) {
      window.addEventListener('pointerdown', this.onUserGestureBound, { passive: true });
      window.addEventListener('keydown', this.onUserGestureBound, { passive: true });
      this.gestureListenersBound = true;
    }
    if (!this.visibilityListenerBound) {
      document.addEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerBound = true;
    }
  }

  private unbindGlobalListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.gestureListenersBound) {
      window.removeEventListener('pointerdown', this.onUserGestureBound);
      window.removeEventListener('keydown', this.onUserGestureBound);
      this.gestureListenersBound = false;
    }
    if (this.visibilityListenerBound) {
      document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);
      this.visibilityListenerBound = false;
    }
  }

  private emitTick = (): void => {
    if (!this.enabled || this.listeners.size === 0) return;
    const now = performance.now();
    for (const listener of this.listeners) {
      listener(now);
    }
  };

  private ensureTickerRunning(): void {
    if (!this.enabled || this.listeners.size === 0) return;
    if (this.worker || this.fallbackTimerId !== null) return;
    if (typeof window === 'undefined') return;

    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
      try {
        const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        worker.onmessage = this.emitTick;
        worker.postMessage({ type: 'start', intervalMs: this.intervalMs });
        this.worker = worker;
        this.workerUrl = url;
        return;
      } catch {
        // Fall through to window.setInterval if Blob Workers are restricted
      }
    }

    this.fallbackTimerId = window.setInterval(this.emitTick, this.intervalMs);
  }

  private stopTicker(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'stop' });
        this.worker.terminate();
      } catch {
        // Ignore worker teardown errors
      }
      this.worker = null;
    }
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    if (this.fallbackTimerId !== null) {
      window.clearInterval(this.fallbackTimerId);
      this.fallbackTimerId = null;
    }
  }

  /**
   * Starts an ultra-quiet (-100 dB) Web Audio oscillator so Chromium recognizes
   * the streaming studio as an active real-time media tab and will not suspend
   * WebGL/MediaPipe behind fullscreen games or OBS.
   */
  private ensureSilentAudioRunning(): void {
    if (!this.enabled || typeof window === 'undefined') return;
    try {
      if (this.keepAliveAudioCtx) {
        if (this.keepAliveAudioCtx.state === 'suspended') {
          void this.keepAliveAudioCtx.resume().catch(() => {});
        }
        return;
      }

      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtxCtor) return;

      const ctx = new AudioCtxCtor();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      // Sub-audible ultra-low level (-100 dB): completely silent to listeners & OBS meters
      osc.frequency.value = 1;
      gain.gain.value = 0.00001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      this.keepAliveAudioCtx = ctx;
      this.keepAliveOsc = osc;
      this.keepAliveGain = gain;
    } catch {
      // Ignore audio hardware restrictions (e.g. headless containers without audio devices)
    }
  }

  private stopSilentAudio(): void {
    try {
      this.keepAliveOsc?.stop();
      this.keepAliveOsc?.disconnect();
      this.keepAliveGain?.disconnect();
      if (this.keepAliveAudioCtx) {
        void this.keepAliveAudioCtx.close().catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }
    this.keepAliveOsc = null;
    this.keepAliveGain = null;
    this.keepAliveAudioCtx = null;
  }

  private async requestWakeLock(): Promise<void> {
    if (!this.enabled || typeof navigator === 'undefined' || typeof document === 'undefined') {
      return;
    }
    if (document.hidden) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock || (this.wakeLock && !this.wakeLock.released)) return;
    try {
      this.wakeLock = await nav.wakeLock.request('screen');
    } catch {
      // Wake Lock is best-effort and may be disallowed inside iframes
    }
  }

  private releaseWakeLock(): void {
    if (this.wakeLock) {
      void this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }

  dispose(): void {
    this.listeners.clear();
    this.stopTicker();
    this.stopSilentAudio();
    this.releaseWakeLock();
    this.unbindGlobalListeners();
  }
}

export const backgroundKeepAlive = new BackgroundKeepAliveController();
