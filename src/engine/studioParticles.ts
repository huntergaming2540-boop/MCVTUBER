import * as THREE from 'three';
import {
  CONFETTI_PALETTE,
  SPARK_PALETTES,
  computeParticleScale,
  createParticlePool,
  stepParticlePool,
  triggerConfettiBurst,
  type ParticlePool,
} from './particleMath';
import type { LightingPresetId, ParticleEffectMode } from './types';

const MAX_PARTICLES = 96;

// Module-scoped scratch helpers for zero GC inside the 60fps render loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * GPU-friendly InstancedMesh 3D voxel particle system for BlockRig Studio.
 *
 * - `sparks`: Glowing diamond/voxel embers rising in a soft vortex around the VTuber
 *   (palette harmonizes with the active studio lighting preset + catches UnrealBloomPass)
 * - `confetti`: Vibrant tumbling 3D voxel ribbons fluttering down around the avatar
 *   with an on-demand celebratory Burst launch
 */
export class StudioParticleSystem {
  readonly group = new THREE.Group();

  private sparkGeo: THREE.BoxGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private sparkMesh: THREE.InstancedMesh;

  private confettiGeo: THREE.BoxGeometry;
  private confettiMat: THREE.MeshStandardMaterial;
  private confettiMesh: THREE.InstancedMesh;

  private sparkPool: ParticlePool;
  private confettiPool: ParticlePool;

  private mode: ParticleEffectMode = 'off';
  private intensity = 0.75;
  private lightingPreset: LightingPresetId = 'studio-soft';
  private elapsed = 0;

  constructor(initialLightingPreset: LightingPresetId = 'studio-soft') {
    this.lightingPreset = initialLightingPreset;
    this.group.name = 'studio-particles';

    this.sparkPool = createParticlePool(MAX_PARTICLES, 'sparks', 2026);
    this.confettiPool = createParticlePool(MAX_PARTICLES, 'confetti', 4099);

    // 1. Ambient Sparks InstancedMesh (crisp delicate glowing voxel embers, toneMapped: false for bloom pop)
    this.sparkGeo = new THREE.BoxGeometry(0.028, 0.028, 0.028);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, MAX_PARTICLES);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.visible = false;
    this.sparkMesh.renderOrder = 2;

    // 2. Celebratory Confetti InstancedMesh (lit 3D voxel tiles catching 3-point studio lighting)
    this.confettiGeo = new THREE.BoxGeometry(0.068, 0.012, 0.044);
    this.confettiMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.14,
    });
    this.confettiMesh = new THREE.InstancedMesh(
      this.confettiGeo,
      this.confettiMat,
      MAX_PARTICLES,
    );
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.visible = false;
    this.confettiMesh.renderOrder = 2;

    this.applySparkPalette(initialLightingPreset);
    this.applyConfettiPalette();

    this.group.add(this.sparkMesh);
    this.group.add(this.confettiMesh);
  }

  private applySparkPalette(presetId: LightingPresetId): void {
    const palette = SPARK_PALETTES[presetId] ?? SPARK_PALETTES['studio-soft'];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const hex = palette[this.sparkPool.particles[i].colorIndex % palette.length];
      _color.set(hex);
      // Slight HDR luminance lift so sparks shimmer warmly in bloom without blowing out
      _color.multiplyScalar(1.2);
      this.sparkMesh.setColorAt(i, _color);
    }
    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  private applyConfettiPalette(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const hex = CONFETTI_PALETTE[this.confettiPool.particles[i].colorIndex % CONFETTI_PALETTE.length];
      _color.set(hex);
      this.confettiMesh.setColorAt(i, _color);
    }
    if (this.confettiMesh.instanceColor) {
      this.confettiMesh.instanceColor.needsUpdate = true;
    }
  }

  setLightingPreset(presetId: LightingPresetId): void {
    if (this.lightingPreset === presetId) return;
    this.lightingPreset = presetId;
    this.applySparkPalette(presetId);
  }

  setEffect(mode: ParticleEffectMode, intensity: number): void {
    const modeChanged = this.mode !== mode;
    this.mode = mode;
    this.intensity = Math.max(0.25, Math.min(1.0, intensity));

    this.sparkMesh.visible = mode === 'sparks';
    this.confettiMesh.visible = mode === 'confetti';

    const activeCount = Math.max(16, Math.round(MAX_PARTICLES * this.intensity));
    this.sparkMesh.count = activeCount;
    this.confettiMesh.count = activeCount;

    if (modeChanged && mode !== 'off') {
      this.syncTransforms();
    }
  }

  triggerBurst(): void {
    if (this.mode !== 'confetti') return;
    triggerConfettiBurst(this.confettiPool);
    this.syncTransforms();
  }

  update(dt: number): void {
    if (this.mode === 'off') return;
    this.elapsed += dt;
    if (this.mode === 'sparks') {
      stepParticlePool(this.sparkPool, 'sparks', dt, this.elapsed);
    } else {
      stepParticlePool(this.confettiPool, 'confetti', dt, this.elapsed);
    }
    this.syncTransforms();
  }

  private syncTransforms(): void {
    if (this.mode === 'sparks') {
      const count = this.sparkMesh.count;
      const list = this.sparkPool.particles;
      for (let i = 0; i < count; i++) {
        const p = list[i];
        const s = computeParticleScale(p, 'sparks', this.elapsed);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(p.rx, p.ry, p.rz);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    } else if (this.mode === 'confetti') {
      const count = this.confettiMesh.count;
      const list = this.confettiPool.particles;
      for (let i = 0; i < count; i++) {
        const p = list[i];
        const s = computeParticleScale(p, 'confetti', this.elapsed);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(p.rx, p.ry, p.rz);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sparkMesh.dispose();
    this.confettiGeo.dispose();
    this.confettiMat.dispose();
    this.confettiMesh.dispose();
  }
}
