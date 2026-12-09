import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROP_OFFSET_MAX,
  PROP_OFFSET_MIN,
  PROP_ROT_MAX,
  PROP_ROT_MIN,
  PROP_SCALE_MAX,
  PROP_SCALE_MIN,
  createDefaultPropTransform,
  isDefaultPropTransform,
  sanitizePropTransform,
  sanitizePropsTransforms,
} from './propAdjustMath';
import {
  computeAdaptivePupilScale,
  createNeutralBlendshapes,
  evaluatePupilOffset,
  sanitizePupilScale,
} from './faceRigMath';

describe('propAdjustMath & pupil adaptation', () => {
  it('clamps accessory offset, scale, and rotation values safely', () => {
    const clamped = sanitizePropTransform({
      x: 12,
      y: -9,
      z: Number.NaN,
      scale: 3.5,
      rotX: -90,
      rotY: 120,
      rotZ: 14.6,
    });
    assert.equal(clamped.x, PROP_OFFSET_MAX);
    assert.equal(clamped.y, PROP_OFFSET_MIN);
    assert.equal(clamped.z, 0);
    assert.equal(clamped.scale, PROP_SCALE_MAX);
    assert.equal(clamped.rotX, PROP_ROT_MIN);
    assert.equal(clamped.rotY, PROP_ROT_MAX);
    assert.equal(clamped.rotZ, 15);

    const lowScale = sanitizePropTransform({ scale: 0.1 });
    assert.equal(lowScale.scale, PROP_SCALE_MIN);
  });

  it('detects default transforms and sanitizes partial slot maps', () => {
    const def = createDefaultPropTransform();
    assert.equal(isDefaultPropTransform(def), true);
    assert.equal(isDefaultPropTransform({ ...def, y: 0.5 }), false);

    const all = sanitizePropsTransforms({ face: { y: 1.25, scale: 1.15 } });
    assert.equal(all.face.y, 1.25);
    assert.equal(all.face.scale, 1.15);
    assert.equal(isDefaultPropTransform(all.head), true);
    assert.equal(isDefaultPropTransform(all.back), true);
    assert.equal(isDefaultPropTransform(all.hand), true);
  });

  it('adapts pupil gaze travel room cleanly when pupil scale shrinks or grows', () => {
    const eye = {
      minX: 1,
      maxX: 2,
      minY: 4,
      maxY: 4,
      width: 2,
      height: 1,
      centerX: 2,
      centerY: 4.5,
    };
    const pupil = {
      minX: 2,
      maxX: 2,
      minY: 4,
      maxY: 4,
      width: 1,
      height: 1,
      centerX: 2.5,
      centerY: 4.5,
    };

    const normalRight = evaluatePupilOffset(eye, pupil, 1, 0, 1.0);
    const smallerRight = evaluatePupilOffset(eye, pupil, 1, 0, 0.6);
    const largerLeft = evaluatePupilOffset(eye, pupil, -1, 0, 1.3);
    const normalLeft = evaluatePupilOffset(eye, pupil, -1, 0, 1.0);

    // Smaller pupil gets extra room toward right edge without clipping
    assert.ok(smallerRight.dx > normalRight.dx);
    // Larger pupil reduces travel room toward left edge so it stays inside sclera
    assert.ok(Math.abs(largerLeft.dx) < Math.abs(normalLeft.dx));
  });

  it('computes expression-adaptive pupil dilation/contraction when enabled', () => {
    assert.equal(sanitizePupilScale(0.1), 0.5);
    assert.equal(sanitizePupilScale(2.5), 1.5);
    assert.equal(sanitizePupilScale(undefined), 1.0);

    const neutral = createNeutralBlendshapes();
    const happy = { ...neutral, mouthSmile: 0.95 };
    const surprised = { ...neutral, browInnerUp: 0.95, jawOpen: 0.85 };
    const focused = { ...neutral, browDownLeft: 0.9, browDownRight: 0.9 };

    const sNeutral = computeAdaptivePupilScale(1.0, true, neutral);
    const sHappy = computeAdaptivePupilScale(1.0, true, happy);
    const sSurprised = computeAdaptivePupilScale(1.0, true, surprised);
    const sFocused = computeAdaptivePupilScale(1.0, true, focused);
    const sDisabled = computeAdaptivePupilScale(1.2, false, surprised);

    assert.equal(sNeutral, 1.0);
    assert.ok(sHappy > sNeutral, 'Happy smile should gently dilate pupils');
    assert.ok(sSurprised < sNeutral, 'Surprised expression should contract pupils slightly');
    assert.ok(sFocused < sNeutral, 'Focused brow furrow should slightly tighten pupils');
    assert.equal(sDisabled, 1.2, 'Disabled auto-adapt should preserve exact custom pupil scale');
  });
});
