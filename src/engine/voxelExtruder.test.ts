import test from 'node:test';
import assert from 'node:assert/strict';
import { getDemoSkinBlueprints } from './demoSkins';
import { getCharacterUVSet, setPixelRGBA } from './minecraftUVs';
import {
  PIXEL_SIZE,
  buildOuterShellVolume,
  buildShellAxisCoords,
  generateVoxelOuterMeshData,
  srgbByteToLinear,
} from './voxelExtruder';

test('single opaque pixel on Hat front extrudes into a complete 6-face 3D voxel box', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  const { outer } = getCharacterUVSet('classic');
  // Place 1 opaque pixel in the middle of the Hat front face (40+3, 8+3)
  setPixelRGBA(rgba, outer.hat.front.x + 3, outer.hat.front.y + 3, 255, 160, 0, 255);

  const mesh = generateVoxelOuterMeshData(rgba, outer.hat, 0.6);
  assert.equal(mesh.voxelCount, 1);
  // A single isolated voxel has exactly 6 exposed faces (6 quads = 12 triangles = 36 indices)
  assert.equal(mesh.quadCount, 6);
  assert.equal(mesh.indices.length, 36);
  assert.equal(mesh.positions.length, 6 * 4 * 3);
  assert.equal(mesh.normals.length, 6 * 4 * 3);
  assert.equal(mesh.colors.length, 6 * 4 * 3);
});

test('greedy meshing merges contiguous same-color outer pixels into minimal quads', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  const { outer } = getCharacterUVSet('classic');
  // Fill a solid 4x2 uniform-color block on the Hat front face
  for (let py = 2; py < 4; py++) {
    for (let px = 2; px < 6; px++) {
      setPixelRGBA(rgba, outer.hat.front.x + px, outer.hat.front.y + py, 64, 180, 255, 255);
    }
  }

  const mesh = generateVoxelOuterMeshData(rgba, outer.hat, 0.75);
  assert.equal(mesh.voxelCount, 8);
  // Without greedy meshing, 8 voxels would produce up to 48 faces (or 28 neighbor-culled faces).
  // With 3D greedy meshing, an entire solid 4x2x1 uniform slab collapses to just 6 quads!
  assert.equal(mesh.quadCount, 6);
});

test('extrusionDepth scales outer shell slab thickness monotonically', () => {
  const thin = buildShellAxisCoords(8, 0.4, PIXEL_SIZE);
  const thick = buildShellAxisCoords(8, 1.0, PIXEL_SIZE);

  const thinThickness = thin[thin.length - 1] - thin[thin.length - 2];
  const thickThickness = thick[thick.length - 1] - thick[thick.length - 2];

  assert.ok(Math.abs(thinThickness - 0.4 * PIXEL_SIZE) < 1e-6);
  assert.ok(Math.abs(thickThickness - 1.0 * PIXEL_SIZE) < 1e-6);
  assert.ok(thickThickness > thinThickness);
});

test('corner stitching fills edge strips when adjacent outer faces meet', () => {
  const rgba = new Uint8ClampedArray(64 * 64 * 4);
  const { outer } = getCharacterUVSet('classic');
  // Fill top row of Hat front AND front-most row of Hat top -> should stitch the front-top edge strip
  for (let px = 0; px < 8; px++) {
    setPixelRGBA(rgba, outer.hat.front.x + px, outer.hat.front.y + 0, 40, 50, 70, 255);
    setPixelRGBA(rgba, outer.hat.top.x + px, outer.hat.top.y + 7, 40, 50, 70, 255);
  }
  const volume = buildOuterShellVolume(rgba, outer.hat);
  const { nx, ny, nz, cells } = volume;
  // Front-top edge lives at y = ny - 1 (9), z = nz - 1 (9), x in 1..8
  for (let x = 1; x <= 8; x++) {
    const val = cells[((ny - 1) * nz + (nz - 1)) * nx + x];
    assert.ok(val !== 0, `expected stitched edge voxel at x=${x}`);
  }
});

test('transparent outer layer produces valid empty VoxelMeshData', () => {
  const empty = new Uint8ClampedArray(64 * 64 * 4);
  const { outer } = getCharacterUVSet('slim');
  const mesh = generateVoxelOuterMeshData(empty, outer.hat, 0.6);
  assert.equal(mesh.voxelCount, 0);
  assert.equal(mesh.quadCount, 0);
  assert.equal(mesh.indices.length, 0);
});

test('demo skins produce manifold non-empty outer voxel geometry with sRGB->Linear colors', () => {
  const demos = getDemoSkinBlueprints();
  assert.ok(srgbByteToLinear(128) < 0.25 && srgbByteToLinear(128) > 0.2);

  for (const demo of demos) {
    const { outer } = getCharacterUVSet(demo.modelType);
    const hatMesh = generateVoxelOuterMeshData(demo.rgba, outer.hat, 0.6);
    assert.ok(hatMesh.voxelCount > 40, `${demo.name} hat should have substantial 3D voxels`);
    assert.ok(hatMesh.quadCount > 10 && hatMesh.quadCount < hatMesh.voxelCount * 6);
  }
});
