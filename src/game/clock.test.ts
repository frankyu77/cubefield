import { describe, expect, it } from 'vitest'
import { createFixedClock } from './clock.ts'

const STEP_MS = 1000 / 60
const MAX_FRAME_MS = 250

/** Feeds `seconds` of frames at `hz` into a fresh clock and returns the total steps. */
function stepsOver(hz: number, seconds: number): number {
  const clock = createFixedClock(STEP_MS, MAX_FRAME_MS)
  let steps = 0
  for (let i = 0; i < hz * seconds; i++) steps += clock.advance(1000 / hz).steps
  return steps
}

describe('fixed clock', () => {
  it('advances 60 steps per second on a 60 Hz screen', () => {
    expect(stepsOver(60, 10)).toBeGreaterThanOrEqual(599)
    expect(stepsOver(60, 10)).toBeLessThanOrEqual(600)
  })

  it('advances at the same rate on 120 and 144 Hz screens', () => {
    for (const hz of [120, 144]) {
      expect(stepsOver(hz, 10)).toBeGreaterThanOrEqual(599)
      expect(stepsOver(hz, 10)).toBeLessThanOrEqual(600)
    }
  })

  it('counts a long gap, like returning to the tab, as only 250 ms', () => {
    const clock = createFixedClock(STEP_MS, MAX_FRAME_MS)
    // 250 ms is 15 steps of 1/60 s; a 5-second gap must not give 300.
    expect(clock.advance(5000).steps).toBe(15)
    // The next ordinary frame carries on normally.
    expect(clock.advance(STEP_MS).steps).toBe(1)
  })

  it('reports how far between steps the frame falls', () => {
    const clock = createFixedClock(STEP_MS, MAX_FRAME_MS)
    const half = clock.advance(STEP_MS / 2)
    expect(half.steps).toBe(0)
    expect(half.alpha).toBeCloseTo(0.5)
    const next = clock.advance(STEP_MS)
    expect(next.steps).toBe(1)
    expect(next.alpha).toBeCloseTo(0.5)
  })

  it('keeps alpha in [0, 1) across uneven frames', () => {
    const clock = createFixedClock(STEP_MS, MAX_FRAME_MS)
    for (const ms of [3, 40, 16.7, 0, 7.1, 33.3, 250, 1, 8.33]) {
      const { alpha } = clock.advance(ms)
      expect(alpha).toBeGreaterThanOrEqual(0)
      expect(alpha).toBeLessThan(1)
    }
  })

  it('ignores time that runs backwards', () => {
    const clock = createFixedClock(STEP_MS, MAX_FRAME_MS)
    expect(clock.advance(-500)).toEqual({ steps: 0, alpha: 0 })
  })
})
