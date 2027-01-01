import { createRun, step, type Config, type Input, type RunState } from '../sim/index.ts'

export interface SearchOptions {
  /** Distance the search starts at. Defaults to one chosen by the seed, past the cube-free opening. */
  readonly startDistance?: number
  /** Sideways position the ship starts at, at rest. Defaults to one chosen by the seed. */
  readonly shipX?: number
  /** How far the ship has to get. Defaults to 500. */
  readonly length?: number
  /** How far to either side of its start the ship may go, in cells: the visible width (ADR 0001). Defaults to 20. */
  readonly halfWidthCells?: number
}

const INPUTS: readonly Input[] = ['left', 'none', 'right']
/**
 * States closer than this in sideways position and sideways velocity count as the same.
 * Merging can only drop paths, never invent one, so coarser bins make the search more
 * cautious. These are 4x faster than 0.25 / 0.5 and agreed with them on 89 of 90 seeds
 * (densities 0.07 to 0.2, top speed); 1 / 2 failed seeds that have a way through.
 */
const MERGE_X = 0.5
const MERGE_VELOCITY = 1
/** Seed-chosen starts lie past the 150-unit cube-free opening, somewhere in the next 10000 units. */
const SEEDED_START_MIN = 200
const SEEDED_START_RANGE = 10000
/** Seed-chosen sideways starts lie within this many cells of 0, either way. */
const SEEDED_X_RANGE_CELLS = 1000

/** A well-mixed 32-bit value from a seed and a salt (splitmix32 finaliser). */
function mix(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt, 0x9e3779b9)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad)
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97)
  return (h ^ (h >>> 15)) >>> 0
}

/**
 * Whether any way through exists: a breadth-first search, one simulation step at a time,
 * through the game's own `step` (so its steering and collision), trying left, none and
 * right at every step and merging states with nearly the same sideways position and
 * velocity. The ship starts at rest and must cover `length` without crashing or leaving
 * the visible width around its start. The run's config applies as given, including its
 * cube-free opening, measured from the start.
 */
export function pathExists(seed: number, config: Config, options: SearchOptions = {}): boolean {
  const start = options.startDistance ?? SEEDED_START_MIN + (mix(seed, 1) % SEEDED_START_RANGE)
  const shipX = options.shipX ?? ((mix(seed, 2) % (2 * SEEDED_X_RANGE_CELLS + 1)) - SEEDED_X_RANGE_CELLS) * config.cellSize
  const goal = start + (options.length ?? 500)
  const bound = (options.halfWidthCells ?? 20) * config.cellSize

  let states: RunState[] = [createRun(seed, config, { distance: start, shipX })]
  while (states.length > 0) {
    const next = new Map<string, RunState>()
    for (const state of states) {
      for (const input of INPUTS) {
        const moved = step(state, input).state
        if (moved.crashed || Math.abs(moved.shipX - shipX) > bound) continue
        if (moved.distance >= goal) return true
        const key = `${Math.round(moved.shipX / MERGE_X)},${Math.round(moved.shipVelocityX / MERGE_VELOCITY)}`
        if (!next.has(key)) next.set(key, moved)
      }
    }
    states = [...next.values()]
  }
  return false
}

/**
 * A field to test at one density and one steady speed: every distance uses `density`
 * and the speed never changes. Everything else (steering, sizes, the opening) is `base`'s.
 */
export function fairnessConfig(base: Config, density: number, speed: number): Config {
  return { ...base, stageDensities: [density], densityCap: density, startSpeed: speed, topSpeed: speed }
}

export interface PassRate {
  /** Share of seeds with a way through, from 0 to 1. */
  readonly rate: number
  /** The seeds with no way through. */
  readonly failing: readonly number[]
}

/**
 * How many seeds leave a way through. Each search starts as a run does, at rest with the
 * config's cube-free opening ahead, then must get through 500 units of cubes after it.
 */
export function passRate(seeds: readonly number[], config: Config): PassRate {
  const failing = seeds.filter((seed) => !pathExists(seed, config, { length: config.openingLength + 500 }))
  return { rate: seeds.length === 0 ? 1 : 1 - failing.length / seeds.length, failing }
}
