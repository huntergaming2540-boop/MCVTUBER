import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getCharacterUVSet, setPixelRGBA } from './minecraftUVs';
import {
  POSE_BONE_ORDER,
  POSE_PRESETS,
  applyBoneBendAngleDeg,
  clampBoneRotation,
  computeLimbSkinWeights,
  getBoneBendAngleDeg,
  mirrorPoseLR,
  parsePoseJson,
  serializePoseToJson,
} from './poseMath';
import {
  BENDABLE_LIMB_SPLIT_Y_INDICES,
  PIXEL_SIZE,
  generateVoxelOuterMeshData,
} from './voxelExtruder';

describe('poseMath & bendable limb skinning', () => {
  it('computes C1-continuous limb skin weights summing strictly to 1.0', () => {
    const hw = 1.65 * PIXEL_SIZE;

    // Far above joint -> 100% upper bone
    const top = computeLimbSkinWeights(5 * PIXEL_SIZE, 0, hw);
    assert.equal(top.upperWeight, 1);
    assert.equal(top.lowerWeight, 0);

    // Far below joint -> 100% lower bone
    const bot = computeLimbSkinWeights(-5 * PIXEL_SIZE, 0, hw);
    assert.equal(bot.upperWeight, 0);
    assert.equal(bot.lowerWeight, 1);

    // Exact joint crease -> 50% / 50%
    const mid = computeLimbSkinWeights(0, 0, hw);
    assert.ok(Math.abs(mid.upperWeight - 0.5) < 1e-9);
    assert.ok(Math.abs(mid.lowerWeight - 0.5) < 1e-9);

    // Symmetric sampling across blend band
    for (let px = -6; px <= 6; px += 0.25) {
      const y = px * PIXEL_SIZE;
      const w = computeLimbSkinWeights(y, 0, hw);
      assert.ok(Math.abs(w.upperWeight + w.lowerWeight - 1) < 1e-9);
      assert.ok(w.upperWeight >= 0 && w.upperWeight <= 1);
      assert.ok(w.lowerWeight >= 0 && w.lowerWeight <= 1);
    }
  });

  it('prevents 3D outer voxel greedy quads from spanning across the elbow/knee joint plane', () => {
    // Fill an entire rightSleeve (4x12x4) front face with uniform solid color
    const rgba = new Uint8ClampedArray(64 * 64 * 4);
    const { outer } = getCharacterUVSet('classic');
    const sleeve = outer.rightSleeve;
    for (let py = 0; py < sleeve.front.h; py++) {
      for (let px = 0; px < sleeve.front.w; px++) {
        setPixelRGBA(rgba, sleeve.front.x + px, sleeve.front.y + py, 60, 140, 220, 255);
      }
    }

    const unsplit = generateVoxelOuterMeshData(rgba, sleeve, 0.6, PIXEL_SIZE);
    const split = generateVoxelOuterMeshData(rgba, sleeve, 0.6, PIXEL_SIZE, {
      splitYIndices: BENDABLE_LIMB_SPLIT_Y_INDICES,
    });

    // Exact same number of voxels, more quads due to joint-zone horizontal edge loops
    assert.equal(split.voxelCount, unsplit.voxelCount);
    assert.ok(split.quadCount > unsplit.quadCount);

    // Verify zero quads in the split mesh span across the joint midpoint y = 0
    for (let q = 0; q < split.quadCount; q++) {
      let minY = Infinity;
      let maxY = -Infinity;
      for (let c = 0; c < 4; c++) {
        const y = split.positions[(q * 4 + c) * 3 + 1];
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      assert.ok(
        !(minY < -1e-5 && maxY > 1e-5),
        `Quad ${q} crossed joint plane y=0 (${minY} .. ${maxY})`,
      );
    }
  });

  it('enforces anatomical elbow & knee bend limits (0..135 deg) with intuitive bend angle helpers', () => {
    const elbowOver = clampBoneRotation('rightForearm', { x: -180, y: 0, z: 0 });
    assert.equal(elbowOver.x, -135);

    const elbowBend = applyBoneBendAngleDeg('rightForearm', { x: 0, y: 12, z: -5 }, 95);
    assert.equal(elbowBend.x, -95);
    assert.equal(elbowBend.y, 12);
    assert.equal(getBoneBendAngleDeg('rightForearm', elbowBend), 95);

    const kneeOver = clampBoneRotation('leftShin', { x: 200, y: 0, z: 0 });
    assert.equal(kneeOver.x, 135);

    const kneeBend = applyBoneBendAngleDeg('leftShin', { x: 0, y: 0, z: 0 }, 110);
    assert.equal(kneeBend.x, 110);
    assert.equal(getBoneBendAngleDeg('leftShin', kneeBend), 110);
  });

  it('mirrors poses L <-> R cleanly and restores original pose on double mirror', () => {
    const hero = POSE_PRESETS['hero-weapon'];
    const mirrored = mirrorPoseLR(hero);

    // Right arm moves to Left arm with negated Y/Z
    assert.equal(mirrored.bones.leftUpperArm.x, hero.bones.rightUpperArm.x);
    assert.equal(mirrored.bones.leftUpperArm.y, -hero.bones.rightUpperArm.y);
    assert.equal(mirrored.bones.leftUpperArm.z, -hero.bones.rightUpperArm.z);

    // Pelvis yaw flips sign
    assert.equal(mirrored.bones.pelvis.y, -hero.bones.pelvis.y);

    // Double mirror equals original pose
    const restored = mirrorPoseLR(mirrored);
    for (const id of POSE_BONE_ORDER) {
      assert.deepEqual(restored.bones[id], hero.bones[id]);
    }
  });

  it('round-trips Custom Pose .json serialization and rejects invalid payloads', () => {
    const sitting = POSE_PRESETS['sitting-block'];
    const json = serializePoseToJson(sitting);
    const parsed = parsePoseJson(json);

    assert.equal(parsed.name, sitting.name);
    assert.equal(parsed.pelvisOffsetY, sitting.pelvisOffsetY);
    for (const id of POSE_BONE_ORDER) {
      assert.deepEqual(parsed.bones[id], sitting.bones[id]);
    }

    assert.throws(() => parsePoseJson('{not valid json'), /not valid JSON/i);
    assert.throws(() => parsePoseJson('{"version": 2, "bones": {}}'), /version/i);
    assert.throws(() => parsePoseJson('{"version": 1}'), /missing bone/i);
  });
});
