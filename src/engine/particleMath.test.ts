import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeParticleScale,
  createParticlePool,
  stepParticlePool,
  triggerConfettiBurst,
} from './particleMath';

describe('particleMath', () => {
  it('spawns sparks in an orbiting halo outside the avatar center and lifts them upward', () => {
    const pool = createParticlePool(40, 'sparks', 42);
    assert.equal(pool.particles.length, 40);

    for (const p of pool.particles) {
      const radial = Math.hypot(p.x, p.z);
      assert.ok(radial >= 0.45, `expected spark radial distance >= 0.45, got ${radial}`);
    }

    const sample = pool.particles[0];
    sample.y = 0.5;
    sample.age = 0.5;
    sample.life = 4.0;
    const prevY = sample.y;

    stepParticlePool(pool, 'sparks', 0.05, 1.0);
    assert.ok(sample.y > prevY, `expected spark to rise upward, prev=${prevY}, next=${sample.y}`);
  });

  it('drops confetti downward with 3D spin and respawns at top after touching floor', () => {
    const pool = createParticlePool(30, 'confetti', 99);
    const p = pool.particles[0];
    p.y = 1.6;
    p.vy = -0.5;
    p.age = 0.4;
    p.life = 5.0;
    const prevY = p.y;
    const prevRx = p.rx;

    stepParticlePool(pool, 'confetti', 0.05, 0.5);
    assert.ok(p.y < prevY, 'expected confetti to drift downward');
    assert.notEqual(p.rx, prevRx, 'expected confetti to tumble in 3D');

    // Dropping below floor triggers automatic top respawn
    p.y = 0.01;
    stepParticlePool(pool, 'confetti', 0.05, 0.6);
    assert.ok(p.y > 2.2, `expected floor confetti to respawn near top, got y=${p.y}`);
  });

  it('launches confetti burst upward and outward with positive vy', () => {
    const pool = createParticlePool(24, 'confetti', 7);
    triggerConfettiBurst(pool);

    for (const p of pool.particles) {
      assert.ok(p.vy >= 1.4, `expected upward burst vy >= 1.4, got ${p.vy}`);
      assert.equal(p.age, 0);
    }
  });

  it('smoothly envelopes particle scale to zero at birth and death', () => {
    const pool = createParticlePool(1, 'sparks', 1);
    const p = pool.particles[0];
    p.baseScale = 1.0;
    p.life = 4.0;

    p.age = 0;
    assert.equal(computeParticleScale(p, 'sparks', 0), 0);

    p.age = 2.0;
    assert.ok(computeParticleScale(p, 'sparks', 0) > 0.5);

    p.age = 4.0;
    assert.equal(computeParticleScale(p, 'sparks', 0), 0);
  });
});
