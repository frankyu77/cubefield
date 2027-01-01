import { describe, expect, it } from 'vitest'
import { defaultConfig, type Config } from '../sim/index.ts'
import { fairnessConfig, passRate, pathExists } from './search.ts'

/** A field with no cubes at all, at a steady speed of 100. */
const empty: Config = { ...defaultConfig, stageDensities: [0], densityCap: 0, startSpeed: 100, topSpeed: 100 }

/** Cubes as large as their cells, in every cell, from the start: no gap anywhere. */
const solid: Config = { ...empty, stageDensities: [1], densityCap: 1, cubeSize: 4, openingLength: 0 }

describe('pathExists', () => {
  it('finds a way through a field with no cubes', () => {
    expect(pathExists(1, empty)).toBe(true)
  })

  it('finds no way through a field with no gaps', () => {
    expect(pathExists(1, solid)).toBe(false)
  })

  it('counts a way through only once the ship has covered the whole length', () => {
    // A 500-unit search from 1000; the opening is measured from the start, and the wall of cubes begins after it.
    expect(pathExists(1, { ...solid, openingLength: 600 }, { startDistance: 1000, length: 500 })).toBe(true)
    expect(pathExists(1, { ...solid, openingLength: 300 }, { startDistance: 1000, length: 500 })).toBe(false)
  })
})

describe('fairness smoke run', () => {
  it('leaves a way through in at least 99.5% of 50 seeds at top speed and the densest stage', () => {
    // The full run (npm run test:fairness) covers 1,000 seeds and each stage.
    const seeds = Array.from({ length: 50 }, (_, i) => i + 1)
    const { failing } = passRate(seeds, fairnessConfig(defaultConfig, defaultConfig.densityCap, defaultConfig.topSpeed))
    // 99.5% of 50 seeds leaves no room for a failure.
    expect(failing).toEqual([])
  }, 120_000)
})
