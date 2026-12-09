import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FPS_LIMIT,
  getTargetPixelRatio,
  getTrackingIntervalMs,
  getWebcamVideoConstraints,
  sanitizeFpsLimit,
  shouldRenderFrame,
} from './performanceMath';

describe('performanceMath', () => {
  it('enforces 24, 30, 60, and unlimited FPS caps accurately', () => {
    assert.equal(shouldRenderFrame(5, 0), true);
    assert.equal(shouldRenderFrame(16, 30), false);
    assert.equal(shouldRenderFrame(33, 30), true);
    assert.equal(shouldRenderFrame(25, 24), false);
    assert.equal(shouldRenderFrame(42, 24), true);
    assert.equal(shouldRenderFrame(16, 60), true);
  });

  it('sanitizes stored FPS limits safely to known presets', () => {
    assert.equal(sanitizeFpsLimit(24), 24);
    assert.equal(sanitizeFpsLimit(30), 30);
    assert.equal(sanitizeFpsLimit(60), 60);
    assert.equal(sanitizeFpsLimit(0), 0);
    assert.equal(sanitizeFpsLimit(144), DEFAULT_FPS_LIMIT);
    assert.equal(sanitizeFpsLimit('bad'), DEFAULT_FPS_LIMIT);
  });

  it('caps WebGL pixel ratio aggressively in Low-RAM and Software WebGL modes', () => {
    assert.equal(getTargetPixelRatio(2, true, false), 1);
    assert.equal(getTargetPixelRatio(3, false, true), 1);
    assert.equal(getTargetPixelRatio(2, false, false), 1.5);
    assert.equal(getTargetPixelRatio(1, false, false), 1);
  });

  it('throttles AI tracking interval and downscales webcam resolution in Low-RAM mode', () => {
    const lowRamInterval = getTrackingIntervalMs(60, true);
    assert.ok(lowRamInterval >= 38, `expected Low-RAM AI interval >= 38ms, got ${lowRamInterval}`);

    const standardInterval = getTrackingIntervalMs(60, false);
    assert.ok(standardInterval >= 30, `expected Standard AI interval >= 30ms, got ${standardInterval}`);

    const lowRamCam = getWebcamVideoConstraints(30, true);
    assert.deepEqual(lowRamCam.width, { ideal: 320 });
    assert.deepEqual(lowRamCam.height, { ideal: 240 });

    const stdCam = getWebcamVideoConstraints(30, false);
    assert.deepEqual(stdCam.width, { ideal: 480 });
    assert.deepEqual(stdCam.height, { ideal: 360 });
  });
});
