import { describe, expect, it } from 'vitest'
import { createRun, defaultConfig, step, type Config, type Input, type RunState } from './index.ts'

/** An empty field, so steering can be tested without crashes. */
const open: Config = {
  ...defaultConfig,
  density: 0,
  lateralAccel: 60,
  lateralDrag: 45,
  maxLateralVelocity: 18,
  maxTilt: 0.5,
  forwardSpeed: 30,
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
    // 60 u/s² for 0.2 s (12 steps) → 12 u/s, below the 18 u/s limit.
    const run = hold(createRun(1, open), 'right', 12)
    expect(run.shipVelocityX).toBeCloseTo(12)
    expect(run.shipX).toBeGreaterThan(0)
  })

  it('never passes the maximum sideways velocity', () => {
    const run = hold(createRun(1, open), 'left', 120)
    expect(run.shipVelocityX).toBeCloseTo(-18)
  })

  it('lets drag slow the ship to a stop when released', () => {
    let run = hold(createRun(1, open), 'right', 120)
    // 45 u/s² of drag for 0.2 s → 18 - 9 = 9 u/s.
    run = hold(run, 'none', 12)
    expect(run.shipVelocityX).toBeCloseTo(9)
    // After 0.4 s more it has stopped, and drag doesn't push it backwards.
    run = hold(run, 'none', 24)
    expect(run.shipVelocityX).toBe(0)
  })

  it('tilts the ship in proportion to its sideways velocity', () => {
    const half = hold(createRun(1, open), 'right', 9) // 9 u/s = half the limit
    expect(half.tilt).toBeCloseTo(0.25)
    const full = hold(createRun(1, open), 'left', 120)
    expect(full.tilt).toBeCloseTo(-0.5)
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
    // 45 u/s² of drag for 0.2 s → -18 + 9 = -9 u/s.
    run = hold(run, 'none', 12)
    expect(run.shipVelocityX).toBeCloseTo(-9)
    run = hold(run, 'none', 24)
    expect(run.shipVelocityX).toBe(0)
  })
})
