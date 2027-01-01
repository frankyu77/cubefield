import { fullyVisibleHalfWidth } from '../render/visible-window.ts'
import { createRun, step, type Config, type Input, type RunState } from '../sim/index.ts'

/** How far past the cube-free opening a search has to get: the stretch of cubes each seed is tested on. */
export const FAIRNESS_STRETCH = 500

export interface SearchOptions {
  /** Distance the search starts at. Defaults to one chosen by the seed, past the game's cube-free opening. */
  readonly startDistance?: number
  /** Sideways position the ship starts at, at rest. Defaults to one chosen by the seed. */
  readonly shipX?: number
  /**
   * How far from its start the ship has to get. Defaults to the config's cube-free opening
   * (measured from the start, as in a run) plus FAIRNESS_STRETCH of cubes after it.
   */
  readonly length?: number
}

export interface SearchResult {
  /** Whether any way through covers the whole length. */
  readonly passed: boolean
  /** The furthest distance any surviving state reached. */
  readonly reached: number
  /** How many states the search kept, over all its steps: the work it did. */
  readonly explored: number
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
 * Searches for a way through: breadth first, one simulation step at a time, through the
 * game's own `step` (so its steering and collision), trying left, none and right at every
 * step and merging states with nearly the same sideways position and velocity. The ship
 * starts at rest and must cover the length without crashing or leaving the fully visible
 * width around its start (where the view's side fade begins, ADR 0001). The config
 * applies as given, including its cube-free opening, measured from the start.
 */
export function searchWayThrough(seed: number, config: Config, options: SearchOptions = {}): SearchResult {
  const start = options.startDistance ?? SEEDED_START_MIN + (mix(seed, 1) % SEEDED_START_RANGE)
  const shipX = options.shipX ?? ((mix(seed, 2) % (2 * SEEDED_X_RANGE_CELLS + 1)) - SEEDED_X_RANGE_CELLS) * config.cellSize
  const goal = start + (options.length ?? config.openingLength + FAIRNESS_STRETCH)
  const bound = fullyVisibleHalfWidth(config.cellSize)

  let states: RunState[] = [createRun(seed, config, { distance: start, shipX })]
  let explored = 0
  while (true) {
    const next = new Map<string, RunState>()
    for (const state of states) {
      for (const input of INPUTS) {
        const moved = step(state, input).state
        if (moved.crashed || Math.abs(moved.shipX - shipX) > bound) continue
        if (moved.distance >= goal) return { passed: true, reached: moved.distance, explored }
        const key = `${Math.round(moved.shipX / MERGE_X)},${Math.round(moved.shipVelocityX / MERGE_VELOCITY)}`
        if (!next.has(key)) next.set(key, moved)
      }
    }
    if (next.size === 0) return { passed: false, reached: states[0].distance, explored }
    explored += next.size
    states = [...next.values()]
  }
}

/** Whether any way through exists (see searchWayThrough). */
export function pathExists(seed: number, config: Config, options: SearchOptions = {}): boolean {
  return searchWayThrough(seed, config, options).passed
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

/** How many seeds leave a way through, each searched with pathExists's defaults. */
export function passRate(seeds: readonly number[], config: Config): PassRate {
  const failing = seeds.filter((seed) => !pathExists(seed, config))
  return { rate: seeds.length === 0 ? 1 : 1 - failing.length / seeds.length, failing }
}
