import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARMOR_SLOT_ORDER,
  buildStarterPackPixels,
  clampOffsetTransform,
  classifyResourcePackPath,
  createDefaultEquipmentConfig,
  generateItemVoxelMeshData,
  normalizeSpriteRgba,
} from './itemVoxelExtruder';

test('classifyResourcePackPath recognizes items, blocks, classic armor, and 1.21.2+ armor', () => {
  const sword = classifyResourcePackPath('assets/minecraft/textures/item/diamond_sword.png');
  assert.ok(sword);
  assert.equal(sword.kind, 'item');
  assert.equal(sword.key, 'diamond_sword');
  assert.equal(sword.displayName, 'Diamond Sword');

  const wrappedBlock = classifyResourcePackPath(
    'MyPack-v2/assets/minecraft/textures/block/glowstone.png',
  );
  assert.ok(wrappedBlock);
  assert.equal(wrappedBlock.kind, 'block');
  assert.equal(wrappedBlock.emissiveHint, true);

  const armorL1 = classifyResourcePackPath(
    'assets/minecraft/textures/models/armor/netherite_layer_1.png',
  );
  assert.ok(armorL1);
  assert.equal(armorL1.kind, 'armor');
  assert.equal(armorL1.key, 'netherite');
  assert.equal(armorL1.armorLayer, 1);

  const armorL2Modern = classifyResourcePackPath(
    'assets/minecraft/textures/entity/equipment/humanoid_leggings/diamond.png',
  );
  assert.ok(armorL2Modern);
  assert.equal(armorL2Modern.kind, 'armor');
  assert.equal(armorL2Modern.key, 'diamond');
  assert.equal(armorL2Modern.armorLayer, 2);

  // Ignores macOS metadata and leather overlay masks
  assert.equal(
    classifyResourcePackPath('__MACOSX/assets/minecraft/textures/item/._diamond_sword.png'),
    null,
  );
  assert.equal(
    classifyResourcePackPath('assets/minecraft/textures/models/armor/leather_layer_1_overlay.png'),
    null,
  );
});

test('normalizeSpriteRgba crops animated vertical strips to frame 0 and caps oversized sprites', () => {
  // 16x64 animated strip (4 frames of 16x16)
  const strip = new Uint8ClampedArray(16 * 64 * 4);
  strip[0] = 255;
  strip[1] = 128;
  strip[2] = 64;
  strip[3] = 255;
  const cropped = normalizeSpriteRgba(strip, 16, 64, 64);
  assert.equal(cropped.width, 16);
  assert.equal(cropped.height, 16);
  assert.equal(cropped.rgba[0], 255);
  assert.equal(cropped.rgba[1], 128);

  // Oversized 128x128 sprite downsampled via nearest-neighbor to 64x64
  const big = new Uint8ClampedArray(128 * 128 * 4);
  big.fill(255);
  const down = normalizeSpriteRgba(big, 128, 128, 64);
  assert.equal(down.width, 64);
  assert.equal(down.height, 64);
});

test('generateItemVoxelMeshData extrudes single pixel into 6 quads and greedy-merges solid blocks', () => {
  // Single opaque pixel in 4x4 sprite -> 6 faces (front, back, top, bottom, left, right)
  const single = new Uint8ClampedArray(4 * 4 * 4);
  const idx = (1 * 4 + 2) * 4;
  single[idx] = 60;
  single[idx + 1] = 220;
  single[idx + 2] = 210;
  single[idx + 3] = 255;

  const singleMesh = generateItemVoxelMeshData(single, 4, 4);
  assert.equal(singleMesh.voxelCount, 1);
  assert.equal(singleMesh.quadCount, 6);
  assert.equal(singleMesh.uvs.length, singleMesh.quadCount * 4 * 2);
  assert.equal(singleMesh.positions.length, singleMesh.quadCount * 4 * 3);

  // Solid 4x4 square of identical color should greedy-merge front+back+4 outer sides = 6 quads!
  const solid = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < solid.length; i += 4) {
    solid[i] = 200;
    solid[i + 1] = 160;
    solid[i + 2] = 40;
    solid[i + 3] = 255;
  }
  const solidMesh = generateItemVoxelMeshData(solid, 4, 4);
  assert.equal(solidMesh.voxelCount, 16);
  assert.equal(solidMesh.quadCount, 6);

  // Empty transparent sprite -> 0 quads
  const empty = new Uint8ClampedArray(4 * 4 * 4);
  const emptyMesh = generateItemVoxelMeshData(empty, 4, 4);
  assert.equal(emptyMesh.voxelCount, 0);
  assert.equal(emptyMesh.quadCount, 0);
});

test('buildStarterPackPixels produces 6 items, 4 blocks, and 3 complete armor sets', () => {
  const starter = buildStarterPackPixels();
  assert.equal(starter.items.length, 6);
  assert.equal(starter.blocks.length, 4);
  assert.equal(starter.armorSets.length, 3);

  for (const item of starter.items) {
    assert.equal(item.rgba.length, 16 * 16 * 4);
    const mesh = generateItemVoxelMeshData(item.rgba, 16, 16);
    assert.ok(mesh.voxelCount > 20, `${item.name} should have visible voxels`);
    assert.ok(mesh.quadCount > 0);
  }

  for (const set of starter.armorSets) {
    assert.equal(set.layer1.length, 64 * 32 * 4);
    assert.equal(set.layer2.length, 64 * 32 * 4);
    let opaque1 = 0;
    let opaque2 = 0;
    for (let i = 3; i < set.layer1.length; i += 4) {
      if (set.layer1[i] > 128) opaque1++;
      if (set.layer2[i] > 128) opaque2++;
    }
    assert.ok(opaque1 > 100, `${set.name} layer1 should have painted armor regions`);
    assert.ok(opaque2 > 50, `${set.name} layer2 should have painted leggings regions`);
  }
});

test('clampOffsetTransform and createDefaultEquipmentConfig maintain safe bounds', () => {
  const clamped = clampOffsetTransform({
    posX: 99,
    posY: -99,
    posZ: Number.NaN,
    rotX: 360,
    rotY: -220,
    rotZ: 45,
    scale: 10,
  });
  assert.equal(clamped.posX, 24);
  assert.equal(clamped.posY, -24);
  assert.equal(clamped.posZ, 0);
  assert.equal(clamped.rotX, 180);
  assert.equal(clamped.rotY, -180);
  assert.equal(clamped.rotZ, 45);
  assert.equal(clamped.scale, 2.5);

  const cfg = createDefaultEquipmentConfig();
  assert.equal(ARMOR_SLOT_ORDER.length, 4);
  assert.equal(cfg.sockets.rightHand.assetId, null);
  assert.equal(cfg.armor.chestplate.armorSetId, null);
  assert.equal(cfg.worldProp.assetId, null);
});
