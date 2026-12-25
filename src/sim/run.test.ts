import { describe, expect, it } from 'vitest'
import { createRun, defaultConfig, step, type Config, type Input, type RunState } from './index.ts'

/** An empty field, so steering can be tested without crashes. */
const open: Config = {
  ...defaultConfig,
  stageDensities: [0],
  densityCap: 0,
  lateralAccel: 180,
  lateralDrag: 180,
  maxLateralVelocity: 18,
  maxTilt: 0.5,
  startSpeed: 30, topSpeed: 30,
}

function hold(state: RunState, input: Input, steps: number): RunState {
  for (let i = 0; i < steps; i++) state = step(state, input).state
  return state
}

describe('createRun', () => {
  it('starts at rest at distance 0 with no score', () => {
    const run = createRun(1, open)
    expect(run.distance).toBe(0)
    expect(run.speed).toBe(30)
    expect(run.score).toBe(0)
    expect(run.shipX).toBe(0)
    expect(run.shipVelocityX).toBe(0)
    expect(run.tilt).toBe(0)
    expect(run.crashed).toBe(false)
  })
})

describe('steering', () => {
  it('builds up sideways velocity while a direction is held', () => {
    // 180 u/s² is 3 u/s per 1/60 s step: 3, 6, 9, 12 u/s, below the 18 u/s limit.
    const run = hold(createRun(1, open), 'right', 4)
    expect(run.shipVelocityX).toBeCloseTo(12)
    // Each step moves velocity × 1/60 s: (3 + 6 + 9 + 12) / 60 = 0.5 units.
    expect(run.shipX).toBeCloseTo(0.5)
  })

  it('never passes the maximum sideways velocity', () => {
    const run = hold(createRun(1, open), 'left', 120)
    expect(run.shipVelocityX).toBeCloseTo(-18)
  })

  it('lets drag slow the ship to a stop when released', () => {
    let run = hold(createRun(1, open), 'right', 120)
    const releasedAt = run.shipX
    // 180 u/s² of drag for 3 steps → 18 - 9 = 9 u/s.
    run = hold(run, 'none', 3)
    expect(run.shipVelocityX).toBeCloseTo(9)
    // 3 steps more reach exactly zero, and further drag doesn't push it backwards.
    run = hold(run, 'none', 3)
    expect(run.shipVelocityX).toBe(0)
    run = hold(run, 'none', 30)
    expect(run.shipVelocityX).toBe(0)
    // Drift while stopping: (15 + 12 + 9 + 6 + 3 + 0) / 60 = 0.75 units.
    expect(run.shipX - releasedAt).toBeCloseTo(0.75)
  })

  it('tilts the ship in proportion to its sideways velocity', () => {
    const half = hold(createRun(1, open), 'right', 3) // 9 u/s = half the limit
    expect(half.tilt).toBeCloseTo(0.25)
    const full = hold(createRun(1, open), 'left', 120)
    expect(full.tilt).toBeCloseTo(-0.5)
  })
})

describe('steering against the motion', () => {
  // Value: protects=counter-steer braking with drag plus acceleration; fails_when=reversing only uses acceleration, or drag is dropped while a direction is held; why_new=reversing was untested; seam=none; no_claim=tilt
  it('brakes with drag and acceleration together, then speeds up the other way', () => {
    let run = hold(createRun(1, open), 'right', 120)
    // 180 + 180 = 360 u/s² is 6 u/s per step: 18 → 12.
    run = hold(run, 'left', 1)
    expect(run.shipVelocityX).toBeCloseTo(12)
    // Two steps more: 6, then exactly 0.
    run = hold(run, 'left', 2)
    expect(run.shipVelocityX).toBeCloseTo(0)
    // Then acceleration alone, 3 u/s per step: -3, -6, … -18 after 6 steps.
    run = hold(run, 'left', 6)
    expect(run.shipVelocityX).toBeCloseTo(-18)
  })

  // Value: protects=a stop part-way through a step; fails_when=the step ends at zero, or the whole step uses the braking rate past zero; why_new=the braking test only stops on a step boundary; seam=none; no_claim=position
  it('accelerates the other way for the rest of a step once stopped in it', () => {
    let run = hold(createRun(1, open), 'right', 1) // 3 u/s
    // Braking at 360 u/s² stops 3 u/s in 1/120 s; the other 1/120 s at 180 u/s² gives 1.5 u/s left.
    run = hold(run, 'left', 1)
    expect(run.shipVelocityX).toBeCloseTo(-1.5)
    // Then 3 u/s per step: -4.5.
    run = hold(run, 'left', 1)
    expect(run.shipVelocityX).toBeCloseTo(-4.5)
  })

  // Value: protects=the speed limit after a mid-step reversal; fails_when=the rest-of-step acceleration is not capped at maxLateralVelocity; why_new=the existing reversal tests never reach the limit inside a reversing step; seam=none; no_claim=position or tilt
  it('never passes the speed limit when reversing within one long step', () => {
    const coarse: Config = { ...open, stepSeconds: 0.5 }
    // One half-second step right: 180 × 0.5 = 90 u/s, capped to 18.
    let run = hold(createRun(1, coarse), 'right', 1)
    expect(run.shipVelocityX).toBeCloseTo(18)
    // Braking at 360 u/s² stops 18 u/s in 0.05 s; the other 0.45 s at 180 u/s² would give 81 u/s, capped to 18.
    run = hold(run, 'left', 1)
    expect(run.shipVelocityX).toBeCloseTo(-18)
  })
})

describe('distance and score', () => {
  it('moves the field toward the ship at the run\'s speed', () => {
    // 30 u/s for 45 steps of 1/60 s → 22.5 units.
    const run = hold(createRun(1, open), 'none', 45)
    expect(run.distance).toBeCloseTo(22.5)
    expect(run.speed).toBe(30)
  })

  it('scores the distance rounded down', () => {
    expect(hold(createRun(1, open), 'none', 45).score).toBe(22)
    expect(hold(createRun(1, open), 'right', 120).score).toBe(60)
  })
})

describe('drag to the left', () => {
  // Value: protects=drag slowing a leftward ship toward zero; fails_when=drag drops the sign of a negative velocity or adds instead of subtracts; why_new=the existing drag test only releases from rightward motion; seam=none; no_claim=tilt or position
  it('slows a leftward ship toward zero without flipping it right', () => {
    let run = hold(createRun(1, open), 'left', 120)
    // 180 u/s² of drag for 3 steps → -18 + 9 = -9 u/s.
    run = hold(run, 'none', 3)
    expect(run.shipVelocityX).toBeCloseTo(-9)
    run = hold(run, 'none', 30)
    expect(run.shipVelocityX).toBe(0)
  })
})
