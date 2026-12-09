import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDemoSkinBlueprints } from './demoSkins';
import { smartAutoDetectFaceMap } from './faceAutoDetect';
import {
  compositeBaseFaceRgba,
  evaluatePupilOffset,
  extractFaceRigRegions,
  getMirroredRole,
  parseHexRgb,
} from './faceRigMath';
import { getLightingPreset } from './lightingPresets';
import { getPixelRGBA } from './minecraftUVs';
import {
  parseProfileJson,
  serializeProfileToJson,
  type BlockRigProfileV1,
} from './profileSerializer';

const DEMOS = getDemoSkinBlueprints();

describe('Phase 2 Face Rigging Math, Auto-Detect & Profile Serialization', () => {
  it('smartAutoDetectFaceMap detects 2px-tall eyes + brows on Voxel Runner (Slim)', () => {
    const runner = DEMOS.find((s) => s.id === 'voxel-runner')!;
    const rgba = runner.rgba;
    const map = smartAutoDetectFaceMap(rgba);
    const regions = extractFaceRigRegions(rgba, map);

    assert.ok(regions.rightEyeBounds, 'right eye bounds should exist');
    assert.ok(regions.leftEyeBounds, 'left eye bounds should exist');
    assert.equal(regions.rightEyeBounds.minY, 4, 'Voxel Runner eyes start on row 4');
    assert.equal(regions.rightEyeBounds.maxY, 5, 'Voxel Runner 2px-tall eyes extend to row 5');
    assert.equal(regions.rightPupilPixels.length, 2, '2px-tall right pupil detected');
    assert.equal(regions.leftPupilPixels.length, 2, '2px-tall left pupil detected');
    assert.ok(regions.rightBrowPixels.length >= 2, 'right brow detected above eyes');
    assert.ok(regions.leftBrowPixels.length >= 2, 'left brow detected above eyes');
    assert.equal(regions.mouthBounds?.minY, 6, 'mouth placed on row 6');
  });

  it('smartAutoDetectFaceMap separates row 4 eyes from dark row 3 brows on Emerald Knight and Cozy Builder', () => {
    for (const id of ['emerald-knight', 'cozy-builder']) {
      const spec = DEMOS.find((s) => s.id === id)!;
      const rgba = spec.rgba;
      const map = smartAutoDetectFaceMap(rgba);
      const regions = extractFaceRigRegions(rgba, map);

      assert.ok(regions.rightEyeBounds, `${id}: right eye detected`);
      assert.ok(regions.leftEyeBounds, `${id}: left eye detected`);
      assert.equal(regions.rightEyeBounds.minY, 4, `${id}: right eye on row 4 (not row 3 brow)`);
      assert.equal(regions.leftEyeBounds.minY, 4, `${id}: left eye on row 4`);
      assert.equal(regions.rightBrowBounds?.minY, 3, `${id}: right brow on row 3`);
      assert.equal(regions.leftBrowBounds?.minY, 3, `${id}: left brow on row 3`);
      assert.equal(regions.mouthBounds?.minY, 6, `${id}: mouth on row 6`);
    }
  });

  it('compositeBaseFaceRgba backfills pupils with sclera and brows/mouth with eyelid skin tone', () => {
    const knight = DEMOS.find((s) => s.id === 'emerald-knight')!;
    const rgba = knight.rgba;
    const map = smartAutoDetectFaceMap(rgba);
    const composited = compositeBaseFaceRgba(rgba, map);

    // Pupil at (2,4) on face -> UV (10,12) should be replaced with sclera RGB from (1,4) -> UV (9,12)
    const scleraBefore = getPixelRGBA(rgba, 9, 12);
    const pupilAfter = getPixelRGBA(composited, 10, 12);
    assert.deepEqual(
      pupilAfter.slice(0, 3),
      scleraBefore.slice(0, 3),
      'pupil pixel masked and backfilled with sclera color',
    );

    // Brow at (1,3) -> UV (9,11) should be replaced with eyelid skin tone
    const [er, eg, eb] = parseHexRgb(map.eyelidColor);
    const browAfter = getPixelRGBA(composited, 9, 11);
    assert.deepEqual(browAfter.slice(0, 3), [er, eg, eb]);

    // Mouth at (3,6) -> UV (11,14) should be replaced with eyelid skin tone
    const mouthAfter = getPixelRGBA(composited, 11, 14);
    assert.deepEqual(mouthAfter.slice(0, 3), [er, eg, eb]);

    // Unrelated pixel outside face (torso UV 20,20) remains completely unchanged
    assert.deepEqual(
      getPixelRGBA(composited, 20, 20),
      getPixelRGBA(rgba, 20, 20),
      'non-face UV pixels remain untouched',
    );
  });

  it('evaluatePupilOffset strictly clamps pupil travel inside sclera bounds', () => {
    const eyeBounds = {
      minX: 1,
      maxX: 2,
      minY: 4,
      maxY: 5,
      width: 2,
      height: 2,
      centerX: 2,
      centerY: 5,
    };
    const pupilBounds = {
      minX: 2,
      maxX: 2,
      minY: 4,
      maxY: 5,
      width: 1,
      height: 2,
      centerX: 2.5,
      centerY: 5,
    };

    // Looking left (-X toward minX=1) has 1px room; looking right (+X toward maxX=2) has only micro-shift room (0.18px)
    const lookNeg = evaluatePupilOffset(eyeBounds, pupilBounds, -1, 0);
    const lookPos = evaluatePupilOffset(eyeBounds, pupilBounds, 1, 0);
    assert.equal(lookNeg.dx, -1);
    assert.ok(lookPos.dx > 0 && lookPos.dx <= 0.25, 'positive horizontal travel is tightly clamped');

    // Out-of-range gaze inputs are clamped to [-1, 1]
    const extreme = evaluatePupilOffset(eyeBounds, pupilBounds, -5, 5);
    assert.equal(extreme.dx, -1);
    assert.ok(extreme.dy <= 0.25);

    assert.equal(getMirroredRole('rightPupil'), 'leftPupil');
    assert.equal(getMirroredRole('leftBrow'), 'rightBrow');
    assert.equal(getMirroredRole('mouth'), 'mouth');
  });

  it('serializeProfileToJson & parseProfileJson roundtrip cleanly and reject invalid JSON', () => {
    const runner = DEMOS.find((s) => s.id === 'voxel-runner')!;
    const map = smartAutoDetectFaceMap(runner.rgba);

    const profile: BlockRigProfileV1 = {
      version: 1,
      exportedAt: '2026-12-07T00:00:00.000Z',
      skinName: 'Voxel Runner Custom',
      skinPngDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      modelType: 'slim',
      extrusionDepth: 0.75,
      outerLayers: {
        hat: true,
        jacket: true,
        leftSleeve: false,
        rightSleeve: true,
        leftPants: true,
        rightPants: true,
      },
      faceMap: map,
      lighting: getLightingPreset('cyber-neon'),
    };

    const json = serializeProfileToJson(profile);
    const parsed = parseProfileJson(json);

    assert.equal(parsed.skinName, 'Voxel Runner Custom');
    assert.equal(parsed.modelType, 'slim');
    assert.equal(parsed.extrusionDepth, 0.75);
    assert.equal(parsed.outerLayers.leftSleeve, false);
    assert.deepEqual(parsed.faceMap, {
      ...map,
      pupilScale: 1,
      pupilAutoAdapt: true,
    });
    assert.equal(parsed.lighting.presetId, 'cyber-neon');

    assert.throws(() => parseProfileJson('{not json'), /Invalid JSON/);
    assert.throws(() => parseProfileJson(JSON.stringify({ version: 2 })), /Unsupported profile version/);
    assert.throws(
      () =>
        parseProfileJson(
          JSON.stringify({
            ...profile,
            faceMap: { ...map, grid: ['none'] },
          }),
        ),
      /invalid 8×8 facial feature map/,
    );
  });
});
