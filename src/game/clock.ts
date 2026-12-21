/** How many fixed steps to run this frame, and how far to blend toward the newest state. */
export interface ClockTick {
  readonly steps: number
  /** Fraction in [0, 1) of a step left over: 0 shows the previous state, near 1 the newest. */
  readonly alpha: number
}

export interface FixedClock {
  /** Accounts for `elapsedMs` of real time since the last frame. */
  advance(elapsedMs: number): ClockTick
}

/**
 * A fixed-timestep accumulator: real time goes in, whole simulation steps of
 * `stepMs` come out. A frame longer than `maxFrameMs` (a hitch, or a return to
 * the tab) counts as only `maxFrameMs`, so the game never races to catch up.
 */
export function createFixedClock(stepMs: number, maxFrameMs: number): FixedClock {
  // Time is kept in units of whole steps. The tolerance stops floating-point
  // drift from losing a step: 15 × (1000 / 60) ms is a hair over 250.
  const TOLERANCE = 1e-9
  let pendingSteps = 0
  return {
    advance(elapsedMs) {
      pendingSteps += Math.min(Math.max(elapsedMs, 0), maxFrameMs) / stepMs
      const steps = Math.floor(pendingSteps + TOLERANCE)
      pendingSteps = Math.max(pendingSteps - steps, 0)
      return { steps, alpha: Math.min(pendingSteps, 1 - TOLERANCE) }
    },
  }
}
