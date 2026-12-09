import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RAF_STALL_THRESHOLD_MS,
  computeSafeDeltaSec,
  getBackgroundTickIntervalMs,
  nextMonotonicTimestampMs,
  shouldRunWorkerFallback,
} from './backgroundSchedulerMath';

test('backgroundSchedulerMath', async (t) => {
  await t.test('getBackgroundTickIntervalMs respects FPS caps and Low-RAM 24fps ceiling', () => {
    assert.equal(getBackgroundTickIntervalMs(24, false), 42);
    assert.equal(getBackgroundTickIntervalMs(30, false), 33);
    assert.equal(getBackgroundTickIntervalMs(60, false), 17);
    assert.equal(getBackgroundTickIntervalMs(0, false), 17);

    // Low-RAM mode caps background worker ticks to <= 24fps (42ms)
    assert.equal(getBackgroundTickIntervalMs(60, true), 42);
    assert.equal(getBackgroundTickIntervalMs(30, true), 42);
    assert.equal(getBackgroundTickIntervalMs(0, true), 42);
  });

  await t.test('shouldRunWorkerFallback activates on hidden tabs or rAF stall and yields in foreground', () => {
    // Foreground healthy rAF -> worker stays idle (no double render)
    assert.equal(shouldRunWorkerFallback(false, 16, true), false);
    assert.equal(shouldRunWorkerFallback(false, RAF_STALL_THRESHOLD_MS - 1, true), false);

    // Hidden / occluded by fullscreen app -> worker immediately takes over
    assert.equal(shouldRunWorkerFallback(true, 0, true), true);
    assert.equal(shouldRunWorkerFallback(true, 16, true), true);

    // Borderless fullscreen occlusion where document.hidden stays false but rAF stalls
    assert.equal(shouldRunWorkerFallback(false, RAF_STALL_THRESHOLD_MS, true), true);
    assert.equal(shouldRunWorkerFallback(false, 500, true), true);

    // Disabled by user -> never runs fallback
    assert.equal(shouldRunWorkerFallback(true, 500, false), false);
  });

  await t.test('computeSafeDeltaSec clamps jumps and tiny intervals safely', () => {
    assert.equal(computeSafeDeltaSec(1033, 1000), 0.033);
    assert.equal(computeSafeDeltaSec(5000, 1000, 0.1), 0.1);
    assert.equal(computeSafeDeltaSec(1000, 1000), 0.001);
    assert.equal(computeSafeDeltaSec(900, 1000), 0.001);
  });

  await t.test('nextMonotonicTimestampMs prevents duplicate or backwards MediaPipe timestamps', () => {
    assert.equal(nextMonotonicTimestampMs(120, -1), 120);
    assert.equal(nextMonotonicTimestampMs(150, 120), 150);
    // Switching from rAF clock to performance.now() cannot go backwards or equal
    assert.equal(nextMonotonicTimestampMs(150, 150), 151);
    assert.equal(nextMonotonicTimestampMs(140, 150), 151);
  });
});
