import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoSkinBlueprints } from './demoSkins';
import { smartAutoDetectFaceMap } from './faceAutoDetect';
import { countOuterLayerPixels, detectSkinModelType } from './minecraftUVs';
import {
  countPresetAccessories,
  deleteSavedSkinPreset,
  matchesGalleryFilter,
  renameSavedSkinPreset,
  sanitizePresetName,
  sanitizeSavedSkinPreset,
  upsertSavedSkinPreset,
  type SavedSkinPreset,
} from './skinPresetLibrary';

const DUMMY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function makeSamplePreset(overrides: Partial<SavedSkinPreset> = {}): SavedSkinPreset {
  return {
    id: 'user-preset-1',
    name: 'My Stream Avatar',
    savedAt: 1700000000000,
    skinPngDataUrl: DUMMY_PNG,
    facePreviewDataUrl: DUMMY_PNG,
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
    faceMap: {
      grid: new Array(64).fill('none'),
      eyelidColor: '#f1c6a7',
      mouthInteriorColor: '#65322f',
      pupilScale: 1.25,
      pupilAutoAdapt: false,
    },
    props: {
      head: 'cat-ears',
      face: 'round-glasses',
      back: 'none',
      hand: 'none',
    },
    outerLayerPixelCount: 920,
    ...overrides,
  };
}

test('skinPresetLibrary & curated gallery', async (t) => {
  await t.test('all 6 curated showcase skins have rich 3D outer voxels and auto-detected facial features', () => {
    const blueprints = getDemoSkinBlueprints();
    assert.equal(blueprints.length, 6);

    const ids = new Set(blueprints.map((b) => b.id));
    assert.equal(ids.size, 6);

    for (const bp of blueprints) {
      const detected = detectSkinModelType(bp.rgba);
      assert.equal(detected, bp.modelType, `${bp.name} modelType mismatch`);
      const outerCount = countOuterLayerPixels(bp.rgba, detected);
      assert.ok(outerCount > 400, `${bp.name} should have rich 3D outer layer pixels, got ${outerCount}`);

      const faceMap = smartAutoDetectFaceMap(bp.rgba);
      const hasPupil = faceMap.grid.includes('leftPupil') || faceMap.grid.includes('rightPupil');
      assert.ok(hasPupil, `${bp.name} should auto-detect eye pupils`);
    }
  });

  await t.test('sanitizeSavedSkinPreset clamps bounds and rejects invalid PNG or face maps', () => {
    const valid = sanitizeSavedSkinPreset(
      makeSamplePreset({
        name: '  Super   VTuber  ',
        extrusionDepth: 4.5,
      }),
    );
    assert.ok(valid);
    assert.equal(valid.name, 'Super VTuber');
    assert.equal(valid.extrusionDepth, 1.0);
    assert.equal(valid.faceMap.pupilScale, 1.25);
    assert.equal(valid.faceMap.pupilAutoAdapt, false);
    assert.equal(valid.props.face, 'round-glasses');
    assert.equal(countPresetAccessories(valid.props), 2);

    // Invalid PNG rejected
    assert.equal(
      sanitizeSavedSkinPreset(makeSamplePreset({ skinPngDataUrl: 'https://evil.example/a.png' })),
      null,
    );
    // Invalid faceMap grid rejected
    assert.equal(
      sanitizeSavedSkinPreset({ ...makeSamplePreset(), faceMap: { grid: [] } }),
      null,
    );
  });

  await t.test('upsert, rename, and delete manage saved presets cleanly', () => {
    const p1 = makeSamplePreset({ id: 'p1', name: 'First', savedAt: 100 });
    const p2 = makeSamplePreset({ id: 'p2', name: 'Second', savedAt: 200 });

    let list = upsertSavedSkinPreset([], p1);
    list = upsertSavedSkinPreset(list, p2);
    assert.deepEqual(list.map((p) => p.id), ['p2', 'p1']);

    // Updating p1 moves it to top with updated fields
    list = upsertSavedSkinPreset(list, { ...p1, name: 'First Updated', savedAt: 300 });
    assert.deepEqual(list.map((p) => p.id), ['p1', 'p2']);
    assert.equal(list[0].name, 'First Updated');

    // Rename
    list = renameSavedSkinPreset(list, 'p2', '  Cozy Night Look  ');
    assert.equal(list[1].name, 'Cozy Night Look');
    assert.equal(sanitizePresetName('   ', 'Fallback'), 'Fallback');

    // Delete
    list = deleteSavedSkinPreset(list, 'p1');
    assert.deepEqual(list.map((p) => p.id), ['p2']);
  });

  await t.test('matchesGalleryFilter filters by source, modelType, and search query', () => {
    const sakura = { source: 'curated' as const, modelType: 'slim' as const, name: 'Sakura Kitsune' };
    const custom = { source: 'saved' as const, modelType: 'classic' as const, name: 'My Knight' };

    assert.equal(matchesGalleryFilter(sakura, 'all'), true);
    assert.equal(matchesGalleryFilter(sakura, 'curated'), true);
    assert.equal(matchesGalleryFilter(sakura, 'saved'), false);
    assert.equal(matchesGalleryFilter(sakura, 'slim'), true);
    assert.equal(matchesGalleryFilter(sakura, 'classic'), false);
    assert.equal(matchesGalleryFilter(sakura, 'all', 'kitsune'), true);
    assert.equal(matchesGalleryFilter(sakura, 'all', 'knight'), false);

    assert.equal(matchesGalleryFilter(custom, 'saved'), true);
    assert.equal(matchesGalleryFilter(custom, 'classic'), true);
    assert.equal(matchesGalleryFilter(custom, 'curated'), false);
  });
});
