/**
 * Pure second-order spring-damper physics solver for secondary VTuber motion
 * (Minecraft cape pendulum swing, articulated wing flutter, floating halo bob).
 * Zero Three.js/DOM dependencies so it is deterministic and unit-testable.
 */

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringParams {
  stiffness: number; // spring constant k
  damping: number; // damping coefficient c
  min: number;
  max: number;
}

export function createSpringState(initial = 0): SpringState {
  return { value: initial, velocity: 0 };
}

/**
 * Semi-implicit Euler step for a clamped damped harmonic oscillator.
 * Stable across variable frame deltas (clamps internal substep to <= 1/60s).
 */
export function stepSpringDamper(
  state: SpringState,
  target: number,
  dtSec: number,
  params: SpringParams,
): SpringState {
  const safeDt = Math.max(0, Math.min(dtSec, 0.05));
  if (safeDt === 0) return state;

  // Substep if dt > 1/60 for unconditional spring stability
  const steps = safeDt > 0.02 ? 2 : 1;
  const h = safeDt / steps;

  let v = state.value;
  let vel = state.velocity;

  for (let i = 0; i < steps; i++) {
    const accel = (target - v) * params.stiffness - vel * params.damping;
    vel += accel * h;
    v += vel * h;

    if (v < params.min) {
      v = params.min;
      if (vel < 0) vel = -vel * 0.25;
    } else if (v > params.max) {
      v = params.max;
      if (vel > 0) vel = -vel * 0.25;
    }
  }

  return { value: v, velocity: vel };
}

/**
 * Computes desired cape pitch/roll target angles from torso motion & vertical jump velocity.
 */
export function computeCapeTargetAngles(
  torsoRotX: number,
  torsoRotYVel: number,
  pelvisVelY: number,
  elapsedSec: number,
): { pitch: number; roll: number } {
  // Base natural drape slightly behind the back (+0.14 rad) + subtle studio air breeze
  const breeze = Math.sin(elapsedSec * 1.9) * 0.035 + Math.sin(elapsedSec * 3.1) * 0.015;
  // Jumping upward lifts the cape upward; turning fast billows it backward
  const liftFromJump = Math.max(0, -pelvisVelY * 0.42) + Math.max(0, pelvisVelY * 0.25);
  const billowFromTurn = Math.min(0.45, Math.abs(torsoRotYVel) * 0.16);
  const pitch = Math.max(
    0.08,
    Math.min(0.95, 0.14 + breeze + liftFromJump + billowFromTurn - torsoRotX * 0.55),
  );
  // Rotational inertia swings cape opposite to yaw velocity
  const roll = Math.max(-0.42, Math.min(0.42, -torsoRotYVel * 0.22));
  return { pitch, roll };
}
