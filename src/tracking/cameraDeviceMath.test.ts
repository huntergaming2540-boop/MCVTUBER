import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCameraVideoConstraints,
  cleanCameraLabel,
  hasUnpermittedVideoInputs,
  normalizeCameraDevices,
  resolvePreferredCameraId,
} from './cameraDeviceMath';

test('cameraDeviceMath', async (t) => {
  await t.test('cleanCameraLabel strips USB VID:PID suffix and supplies numbered fallbacks', () => {
    assert.deepEqual(cleanCameraLabel('HD Pro Webcam C920 (046d:082d)', 1), {
      label: 'HD Pro Webcam C920',
      isFallbackLabel: false,
    });
    assert.deepEqual(cleanCameraLabel('OBS Virtual Camera', 2), {
      label: 'OBS Virtual Camera',
      isFallbackLabel: false,
    });
    assert.deepEqual(cleanCameraLabel('   ', 3), {
      label: 'Camera 3',
      isFallbackLabel: true,
    });
  });

  await t.test('normalizeCameraDevices filters videoinput, deduplicates IDs, and skips empty IDs', () => {
    const normalized = normalizeCameraDevices([
      { kind: 'audioinput', deviceId: 'mic-1', label: 'USB Mic' },
      { kind: 'videoinput', deviceId: '', label: '' },
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Integrated Camera (13d3:56a2)' },
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Duplicate Entry' },
      { kind: 'videoinput', deviceId: 'cam-2', label: 'OBS Virtual Camera' },
      { kind: 'videoinput', deviceId: 'cam-3', label: '' },
    ]);

    assert.equal(normalized.length, 3);
    assert.deepEqual(normalized[0], {
      deviceId: 'cam-1',
      label: 'Integrated Camera',
      isFallbackLabel: false,
    });
    assert.deepEqual(normalized[1], {
      deviceId: 'cam-2',
      label: 'OBS Virtual Camera',
      isFallbackLabel: false,
    });
    assert.deepEqual(normalized[2], {
      deviceId: 'cam-3',
      label: 'Camera 3',
      isFallbackLabel: true,
    });
  });

  await t.test('hasUnpermittedVideoInputs detects pre-permission masked camera lists', () => {
    assert.equal(
      hasUnpermittedVideoInputs([
        { kind: 'audioinput', deviceId: '', label: '' },
        { kind: 'videoinput', deviceId: '', label: '' },
      ]),
      true,
    );
    assert.equal(
      hasUnpermittedVideoInputs([
        { kind: 'videoinput', deviceId: 'cam-1', label: 'Webcam' },
      ]),
      false,
    );
    assert.equal(hasUnpermittedVideoInputs([]), false);
  });

  await t.test('buildCameraVideoConstraints omits facingMode when explicit deviceId is chosen', () => {
    const defaultConstraints = buildCameraVideoConstraints(30, false, '');
    assert.equal(defaultConstraints.facingMode, 'user');
    assert.equal(defaultConstraints.deviceId, undefined);

    const specificConstraints = buildCameraVideoConstraints(30, false, 'obs-cam-99');
    assert.deepEqual(specificConstraints.deviceId, { exact: 'obs-cam-99' });
    assert.equal(specificConstraints.facingMode, undefined);
    assert.deepEqual(specificConstraints.width, { ideal: 480 });

    const lowRamSpecific = buildCameraVideoConstraints(24, true, 'droidcam-1');
    assert.deepEqual(lowRamSpecific.deviceId, { exact: 'droidcam-1' });
    assert.deepEqual(lowRamSpecific.width, { ideal: 320 });
    assert.deepEqual(lowRamSpecific.height, { ideal: 240 });
  });

  await t.test('resolvePreferredCameraId falls back to System Default when device is unplugged', () => {
    const devices = [
      { deviceId: 'cam-a', label: 'Webcam A', isFallbackLabel: false },
      { deviceId: 'cam-b', label: 'Webcam B', isFallbackLabel: false },
    ];
    assert.equal(resolvePreferredCameraId('cam-b', devices), 'cam-b');
    assert.equal(resolvePreferredCameraId('unplugged-cam', devices), '');
    assert.equal(resolvePreferredCameraId('', devices), '');
    // Preserve saved ID before permission reveals concrete device list
    assert.equal(resolvePreferredCameraId('cam-b', []), 'cam-b');
  });
});
