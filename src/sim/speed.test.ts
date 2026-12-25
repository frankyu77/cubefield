import { describe, expect, it } from 'vitest'
import { createRun, defaultConfig, step, type RunState } from './index.ts'

// Default tuning: speed rises from 40 to a top speed of 100 over the first 6000 units,
// along a smooth curve that is level at both ends. Empty field, so nothing crashes.
const open = { ...defaultConfig, stageDensities: [0], densityCap: 0 }

/** Flies straight until `distance` is reached, recording every state on the way. */
function flyTo(distance: number): RunState[] {
  let run = createRun(1, open)
  const trace = [run]
  while (run.distance < distance) {
    run = step(run, 'none').state
    trace.push(run)
  }
  return trace
}

describe('speed', () => {
  it('starts at the start speed', () => {
    expect(createRun(1, open).speed).toBe(40)
  })

  it('is halfway to top speed halfway through the ramp', () => {
    // The curve is symmetric about its middle: 40 + (100 − 40) / 2 = 70 at 3000.
    // One step past 3000 moves at most ~1.2 units, where speed climbs ~0.015 per unit.
    expect(flyTo(3000).at(-1)!.speed).toBeCloseTo(70, 1)
  })

  it('rises steadily and never passes top speed', () => {
    const speeds = flyTo(9000).map((run) => run.speed)
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThanOrEqual(speeds[i - 1])
      expect(speeds[i]).toBeLessThanOrEqual(100)
    }
  })

  it('reaches exactly top speed at the end of the ramp and stays there', () => {
    const trace = flyTo(9000)
    const pastRamp = trace.filter((run) => run.distance >= 6000)
    expect(pastRamp.length).toBeGreaterThan(0)
    for (const run of pastRamp) expect(run.speed).toBe(100)
  })
})
