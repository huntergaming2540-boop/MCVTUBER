import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONTACT_SHADOW_INTENSITY,
  DEFAULT_SHADOW_SOFTNESS,
  clampContactShadowIntensity,
  clampShadowSoftness,
  computeShadowParameters,
} from './shadowMath';

describe('shadowMath', () => {
  it('clamps out-of-range and invalid softness / contact intensity inputs safely', () => {
    assert.equal(clampShadowSoftness(-0.5), 0);
    assert.equal(clampShadowSoftness(1.8), 1);
    assert.equal(clampShadowSoftness(Number.NaN), DEFAULT_SHADOW_SOFTNESS);
    assert.equal(clampShadowSoftness(undefined), DEFAULT_SHADOW_SOFTNESS);

    assert.equal(clampContactShadowIntensity(-1), 0);
    assert.equal(clampContactShadowIntensity(2.4), 1);
    assert.equal(
      clampContactShadowIntensity(null),
      DEFAULT_CONTACT_SHADOW_INTENSITY,
    );
  });

  it('scales shadowRadius, normalBias, and contactScale monotonically with shadow softness', () => {
    const crisp = computeShadowParameters(0, 0.7);
    const medium = computeShadowParameters(0.5, 0.7);
    const soft = computeShadowParameters(1, 0.7);

    assert.ok(crisp.shadowRadius < medium.shadowRadius);
    assert.ok(medium.shadowRadius < soft.shadowRadius);
    assert.equal(crisp.shadowRadius, 0.5);
    assert.equal(soft.shadowRadius, 8.0);

    assert.ok(crisp.shadowNormalBias < soft.shadowNormalBias);
    assert.ok(crisp.contactScale < medium.contactScale);
    assert.ok(medium.contactScale < soft.contactScale);
    assert.ok(crisp.contactCoreTightness > soft.contactCoreTightness);
    assert.ok(crisp.catcherOpacity > soft.catcherOpacity);
  });

  it('zeros out contact shadow opacity when intensity is 0 and deepens it at 1', () => {
    const off = computeShadowParameters(0.5, 0);
    const mid = computeShadowParameters(0.5, 0.5);
    const max = computeShadowParameters(0.5, 1);

    assert.equal(off.contactOpacity, 0);
    assert.ok(mid.contactOpacity > 0 && mid.contactOpacity < max.contactOpacity);
    assert.equal(max.contactOpacity, 0.88);
    assert.ok(off.catcherOpacity < max.catcherOpacity);
  });
});
