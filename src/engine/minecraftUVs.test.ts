import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoSkinBlueprints } from './demoSkins';
import { smartAutoDetectFaceMap } from './faceAutoDetect';
import {
  SKIN_SIZE,
  countOuterLayerPixels,
  detectSkinModelType,
  getCharacterUVSet,
  getPixelRGBA,
  setPixelRGBA,
  upgradeLegacySkin64x32,
} from './minecraftUVs';

test('auto-detects Slim (3px) vs Classic (4px) arm layouts accurately across demo skins', () => {
  const demos = getDemoSkinBlueprints();
  const runner = demos.find((d) => d.id === 'voxel-runner')!;
  const knight = demos.find((d) => d.id === 'emerald-knight')!;
  const builder = demos.find((d) => d.id === 'cozy-builder')!;

  assert.equal(detectSkinModelType(runner.rgba), 'slim');
  assert.equal(detectSkinModelType(knight.rgba), 'classic');
  assert.equal(detectSkinModelType(builder.rgba), 'classic');
});

test('upgrades legacy 64x32 skin to 64x64 by mirroring right arm and right leg', () => {
  const legacy = new Uint8ClampedArray(64 * 32 * 4);
  // Paint a distinctive red pixel at Right Arm front top-left (44, 20)
  setPixelRGBA(legacy, 44, 20, 220, 40, 60, 255, 64);
  // Paint a distinctive blue pixel at Right Leg front top-left (4, 20)
  setPixelRGBA(legacy, 4, 20, 30, 90, 240, 255, 64);

  const upgraded = upgradeLegacySkin64x32(legacy);
  assert.equal(upgraded.length, SKIN_SIZE * SKIN_SIZE * 4);

  // Right arm front (44,20) mirrored horizontally into Left Arm front (36..39, 52) => (39, 52)
  const [ar, ag, ab, aa] = getPixelRGBA(upgraded, 39, 52);
  assert.deepEqual([ar, ag, ab, aa], [220, 40, 60, 255]);

  // Right leg front (4,20) mirrored horizontally into Left Leg front (20..23, 52) => (23, 52)
  const [lr, lg, lb, la] = getPixelRGBA(upgraded, 23, 52);
  assert.deepEqual([lr, lg, lb, la], [30, 90, 240, 255]);
});

test('Slim and Classic UV sets expose exact arm widths (3px vs 4px)', () => {
  const slimUV = getCharacterUVSet('slim');
  const classicUV = getCharacterUVSet('classic');

  assert.equal(slimUV.inner.rightArm.w, 3);
  assert.equal(slimUV.outer.rightSleeve.w, 3);
  assert.equal(classicUV.inner.rightArm.w, 4);
  assert.equal(classicUV.outer.rightSleeve.w, 4);
});

test('smartAutoDetectFaceMap finds eyes, pupils, eyebrows, mouth, and eyelid tone', () => {
  const demos = getDemoSkinBlueprints();
  for (const demo of demos) {
    const faceMap = smartAutoDetectFaceMap(demo.rgba);
    assert.equal(faceMap.grid.length, 64);
    assert.ok(faceMap.grid.includes('leftEyeSclera'), `${demo.name} missing left sclera`);
    assert.ok(faceMap.grid.includes('rightEyeSclera'), `${demo.name} missing right sclera`);
    assert.ok(faceMap.grid.includes('leftPupil'), `${demo.name} missing left pupil`);
    assert.ok(faceMap.grid.includes('rightPupil'), `${demo.name} missing right pupil`);
    assert.ok(faceMap.grid.includes('mouth'), `${demo.name} missing mouth anchor`);
    assert.match(faceMap.eyelidColor, /^#[0-9a-f]{6}$/);
    assert.ok(countOuterLayerPixels(demo.rgba, demo.modelType) > 100);
  }
});
