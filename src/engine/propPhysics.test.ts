import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDemoSkinBlueprints } from './demoSkins';
import { smartAutoDetectFaceMap } from './faceAutoDetect';
import { getLightingPreset } from './lightingPresets';
import {
  parseProfileJson,
  sanitizePropsConfig,
  serializeProfileToJson,
} from './profileSerializer';
import {
  computeCapeTargetAngles,
  createSpringState,
  stepSpringDamper,
} from './propPhysics';

describe('Phase 4 Cape Spring Physics & 3D Prop Profile Serialization', () => {
  it('stepSpringDamper converges smoothly toward target without instability and obeys joint clamps', () => {
    let s = createSpringState(0.1);
    const params = { stiffness: 36, damping: 6.2, min: 0.06, max: 1.05 };

    for (let i = 0; i < 180; i++) {
      s = stepSpringDamper(s, 0.55, 1 / 60, params);
      assert.ok(s.value >= params.min && s.value <= params.max);
      assert.ok(Number.isFinite(s.value) && Number.isFinite(s.velocity));
    }
    assert.ok(Math.abs(s.value - 0.55) < 0.01, `expected convergence near 0.55, got ${s.value}`);

    // Extreme target strictly clamps inside [min, max]
    let extreme = createSpringState(0.5);
    for (let i = 0; i < 60; i++) {
      extreme = stepSpringDamper(extreme, 5.0, 1 / 30, params);
    }
    assert.ok(extreme.value <= params.max);
  });

  it('computeCapeTargetAngles billows backward during jumps/turns and swings opposite to yaw velocity', () => {
    const rest = computeCapeTargetAngles(0, 0, 0, 0);
    const turning = computeCapeTargetAngles(0, 2.0, 0, 0);
    const jumping = computeCapeTargetAngles(0, 0, -1.2, 0);

    assert.ok(turning.pitch > rest.pitch, 'cape billows outward during torso yaw turn');
    assert.ok(turning.roll < 0, 'cape lags opposite to positive yaw velocity');
    assert.ok(jumping.pitch > rest.pitch, 'cape lifts when jumping/falling');
  });

  it('sanitizePropsConfig & parseProfileJson preserve valid props and fallback safely for legacy v1 profiles', () => {
    const valid = sanitizePropsConfig({
      head: 'crown',
      face: 'classic-glasses',
      back: 'cape',
      hand: 'diamond-sword',
    });
    assert.equal(valid.head, 'crown');
    assert.equal(valid.face, 'classic-glasses');
    assert.equal(valid.back, 'cape');
    assert.equal(valid.hand, 'diamond-sword');
    assert.equal(valid.transforms?.face.scale, 1);

    const fallback = sanitizePropsConfig({ head: 'unknown', face: 'bad', back: null, hand: 42 });
    assert.equal(fallback.head, 'none');
    assert.equal(fallback.face, 'none');
    assert.equal(fallback.back, 'none');
    assert.equal(fallback.hand, 'none');

    const runner = getDemoSkinBlueprints()[0];
    const map = smartAutoDetectFaceMap(runner.rgba);
    const json = serializeProfileToJson({
      version: 1,
      exportedAt: '2026-12-07T00:00:00.000Z',
      skinName: 'Royal Runner',
      skinPngDataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      modelType: 'slim',
      extrusionDepth: 0.65,
      outerLayers: {
        hat: true,
        jacket: true,
        leftSleeve: true,
        rightSleeve: true,
        leftPants: true,
        rightPants: true,
      },
      faceMap: map,
      lighting: getLightingPreset('warm-cozy'),
      props: { head: 'crown', face: 'round-glasses', back: 'wings', hand: 'studio-mic' },
    });

    const parsed = parseProfileJson(json);
    assert.equal(parsed.props?.head, 'crown');
    assert.equal(parsed.props?.face, 'round-glasses');
    assert.equal(parsed.props?.back, 'wings');
    assert.equal(parsed.props?.hand, 'studio-mic');
    assert.equal(parsed.props?.transforms?.head.scale, 1);
  });
});
