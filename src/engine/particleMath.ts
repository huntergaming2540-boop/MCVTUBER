/**
 * Pure TypeScript 3D Particle Simulation Engine for Ambient Sparks & Celebratory Confetti.
 *
 * Zero Three.js or DOM dependencies so orbital spark physics, confetti flutter/tumble,
 * exclusion cylinder safety around the avatar face, and burst launches are deterministically
 * unit-tested via `node:test`.
 */

import type { LightingPresetId, ParticleEffectMode } from './types';

export interface ParticleState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  age: number;
  life: number;
  baseScale: number;
  phase: number;
  colorIndex: number;
}

export interface ParticlePool {
  particles: ParticleState[];
  seedState: number;
}

export const SPARK_PALETTES: Record<LightingPresetId, readonly string[]> = {
  'studio-soft': ['#fbbf24', '#fde68a', '#f59e0b', '#93c5fd', '#fffbeb'],
  'cyber-neon': ['#22d3ee', '#f472b6', '#a78bfa', '#38bdf8', '#fde047'],
  'warm-cozy': ['#f97316', '#fbbf24', '#fdba74', '#fef08a', '#fb923c'],
  'anime-cel': ['#fde047', '#67e8f9', '#f9a8d4', '#ffffff', '#fbbf24'],
};

export const CONFETTI_PALETTE: readonly string[] = [
  '#f59e0b', // amber gold
  '#38bdf8', // sky cyan
  '#f43f5e', // coral rose
  '#34d399', // emerald mint
  '#a855f7', // vibrant violet
  '#fde047', // sunny yellow
  '#fb7185', // warm pink
];

/** Fast deterministic PRNG (Mulberry32) so particle distribution is reproducible in tests. */
export function nextRand(pool: ParticlePool): number {
  let t = (pool.seedState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randRange(pool: ParticlePool, min: number, max: number): number {
  return min + nextRand(pool) * (max - min);
}

/**
 * Resets a single particle into a fresh spark or confetti trajectory framing the avatar
 * (avatar stands roughly at x=0, z=0, y=0..2.05).
 */
export function respawnParticle(
  p: ParticleState,
  pool: ParticlePool,
  mode: Exclude<ParticleEffectMode, 'off'>,
  prewarm: boolean,
): void {
  const angle = randRange(pool, 0, Math.PI * 2);

  if (mode === 'sparks') {
    // Keep sparks in an atmospheric ring around the avatar (r = 0.56..1.72) so they frame cleanly
    const radius = randRange(pool, 0.56, 1.72);
    p.x = Math.cos(angle) * radius;
    p.z = Math.sin(angle) * radius * 0.85;
    p.y = prewarm ? randRange(pool, 0.08, 2.35) : randRange(pool, 0.05, 0.55);

    p.vx = randRange(pool, -0.06, 0.06);
    p.vy = randRange(pool, 0.24, 0.58);
    p.vz = randRange(pool, -0.06, 0.06);

    p.rx = randRange(pool, 0, Math.PI * 2);
    p.ry = randRange(pool, 0, Math.PI * 2);
    p.rz = randRange(pool, 0, Math.PI * 2);
    p.vrx = randRange(pool, -2.2, 2.2);
    p.vry = randRange(pool, -2.6, 2.6);
    p.vrz = randRange(pool, -2.2, 2.2);

    p.life = randRange(pool, 2.6, 5.2);
    p.age = prewarm ? randRange(pool, 0, p.life) : 0;
    p.baseScale = randRange(pool, 0.45, 1.15);
    p.phase = randRange(pool, 0, Math.PI * 2);
    p.colorIndex = Math.floor(nextRand(pool) * 5);
  } else {
    // Confetti drifts down from above in a celebratory halo around the avatar
    const radius = randRange(pool, 0.38, 1.85);
    p.x = Math.cos(angle) * radius;
    p.z = Math.sin(angle) * radius * 0.88;
    p.y = prewarm ? randRange(pool, 0.15, 2.9) : randRange(pool, 2.45, 3.15);

    p.vx = randRange(pool, -0.14, 0.14);
    p.vy = -randRange(pool, 0.42, 0.88);
    p.vz = randRange(pool, -0.14, 0.14);

    p.rx = randRange(pool, 0, Math.PI * 2);
    p.ry = randRange(pool, 0, Math.PI * 2);
    p.rz = randRange(pool, 0, Math.PI * 2);
    p.vrx = randRange(pool, -6.5, 6.5);
    p.vry = randRange(pool, -5.0, 5.0);
    p.vrz = randRange(pool, -6.5, 6.5);

    p.life = randRange(pool, 3.2, 5.8);
    p.age = prewarm ? randRange(pool, 0, p.life) : 0;
    p.baseScale = randRange(pool, 0.72, 1.28);
    p.phase = randRange(pool, 0, Math.PI * 2);
    p.colorIndex = Math.floor(nextRand(pool) * CONFETTI_PALETTE.length);
  }
}

export function createParticlePool(
  count: number,
  mode: Exclude<ParticleEffectMode, 'off'>,
  seed = 1337,
): ParticlePool {
  const pool: ParticlePool = {
    particles: [],
    seedState: seed >>> 0,
  };
  for (let i = 0; i < count; i++) {
    const p: ParticleState = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      age: 0,
      life: 1,
      baseScale: 1,
      phase: 0,
      colorIndex: 0,
    };
    respawnParticle(p, pool, mode, true);
    pool.particles.push(p);
  }
  return pool;
}

/**
 * Launches a celebratory upward & outward burst of confetti from behind/around the VTuber!
 */
export function triggerConfettiBurst(pool: ParticlePool): void {
  for (const p of pool.particles) {
    const angle = randRange(pool, 0, Math.PI * 2);
    const speed = randRange(pool, 0.75, 2.05);
    const startR = randRange(pool, 0.25, 0.55);
    p.x = Math.cos(angle) * startR;
    p.z = Math.sin(angle) * startR;
    p.y = randRange(pool, 0.9, 1.55);

    p.vx = Math.cos(angle) * speed;
    p.vy = randRange(pool, 1.5, 3.1);
    p.vz = Math.sin(angle) * speed * 0.85;

    p.vrx = randRange(pool, -10, 10);
    p.vry = randRange(pool, -8, 8);
    p.vrz = randRange(pool, -10, 10);
    p.age = 0;
    p.life = randRange(pool, 3.4, 5.2);
  }
}

/**
 * Computes smooth lifecycle visibility scale (0 at birth & death, pulsing shimmer for sparks).
 */
export function computeParticleScale(
  p: ParticleState,
  mode: Exclude<ParticleEffectMode, 'off'>,
  elapsed: number,
): number {
  const t = Math.max(0, Math.min(1, p.age / Math.max(0.01, p.life)));
  const fadeIn = Math.min(1, t / 0.14);
  const fadeOut = Math.min(1, (1 - t) / 0.22);
  const env = fadeIn * fadeOut;
  if (mode === 'sparks') {
    const twinkle = 0.78 + 0.28 * Math.sin(elapsed * 5.2 + p.phase);
    return p.baseScale * env * twinkle;
  }
  return p.baseScale * env;
}

/**
 * Advances all particles in-place with zero allocations.
 */
export function stepParticlePool(
  pool: ParticlePool,
  mode: Exclude<ParticleEffectMode, 'off'>,
  dtRaw: number,
  elapsed: number,
): void {
  const dt = Math.min(Math.max(dtRaw, 0), 0.08);
  if (dt <= 0) return;

  for (const p of pool.particles) {
    p.age += dt;

    if (mode === 'sparks') {
      // Gentle helical swirl around vertical Y axis + warm buoyancy updraft
      const swirlAngle = 0.32 * dt;
      const cosA = Math.cos(swirlAngle);
      const sinA = Math.sin(swirlAngle);
      const nx = p.x * cosA - p.z * sinA;
      const nz = p.x * sinA + p.z * cosA;
      p.x = nx + (p.vx + Math.sin(elapsed * 1.9 + p.phase) * 0.1) * dt;
      p.z = nz + (p.vz + Math.cos(elapsed * 1.6 + p.phase) * 0.1) * dt;
      p.y += p.vy * dt;

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      if (p.age >= p.life || p.y > 2.75) {
        respawnParticle(p, pool, 'sparks', false);
      }
    } else {
      // Confetti air resistance + gravity + horizontal paper flutter
      const drag = Math.exp(-2.4 * dt);
      p.vx *= drag;
      p.vz *= drag;
      // Terminal gentle fall velocity around -0.68 m/s
      p.vy += (-1.9 - p.vy * 2.2) * dt;

      const flutterX = Math.sin(elapsed * 4.4 + p.phase) * 0.34;
      const flutterZ = Math.cos(elapsed * 3.8 + p.phase * 1.3) * 0.28;
      p.x += (p.vx + flutterX) * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + flutterZ) * dt;

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      if (p.age >= p.life || p.y < 0.03) {
        respawnParticle(p, pool, 'confetti', false);
      }
    }
  }
}
