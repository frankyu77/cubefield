import { describe, expect, it } from 'vitest'
import { createRun, cubeAt, defaultConfig, stageAt, step } from './index.ts'

// Starting a run part-way into the field (used by dev mode to jump to a stage).
// Default tuning: 1000-unit stages, a 150-unit opening, 4-unit cells, speed 40 → 100 over 6000.
const START = 2900 // 100 units before stage index 3 (shown as STAGE 4)

describe('createRun with a start distance', () => {
  it('starts at that distance, in the stage it falls in', () => {
    const run = createRun(1, defaultConfig, { distance: START })
    expect(run.distance).toBe(2900)
    expect(run.stage).toBe(2)
    expect(stageAt(run.distance, run.config)).toEqual({ index: 2, palette: 2, progress: 1 })
  })

  it('starts at the speed of that distance on the normal curve', () => {
    // 2900 / 6000 = 0.48333; smoothstep gives 0.48333² × (3 − 2 × 0.48333) = 0.475009;
    // 40 + 60 × 0.475009 = 68.5006.
    expect(createRun(1, defaultConfig, { distance: START }).speed).toBeCloseTo(68.5006, 3)
  })

  it('crosses into the next stage 100 units later, reporting it as in a normal run', () => {
    const open = { ...defaultConfig, stageDensities: [0], densityCap: 0 }
    let run = createRun(1, open, { distance: START })
    const starts: number[] = []
    while (run.distance < 3010) {
      const result = step(run, 'none')
      run = result.state
      for (const event of result.events) if (event.type === 'stageStart') starts.push(event.stage)
    }
    expect(starts).toEqual([3])
  })

  it('starts with no cube at or near the ship: the opening is measured from the start distance', () => {
    const { config } = createRun(1, defaultConfig, { distance: START })
    // Rows 723-762 span 2892-3052; everything before 2900 + 150 = 3050 holds no cube.
    for (let cz = 723; cz * 4 < 3050; cz++) {
      for (let cx = -20; cx <= 20; cx++) expect(cubeAt(1, cx, cz, config)).toBeNull()
    }
  })

  it('uses the stage density past the opening, with the same cubes as a normal run on that seed', () => {
    const { config } = createRun(9, defaultConfig, { distance: START })
    let filled = 0
    let cells = 0
    // Rows 763-774 (3052-3100) are in stage index 3, default density 0.098.
    for (let cz = 763; cz < 775; cz++) {
      for (let cx = -200; cx < 200; cx++) {
        const cube = cubeAt(9, cx, cz, config)
        expect(cube).toEqual(cubeAt(9, cx, cz, defaultConfig))
        cells++
        if (cube) filled++
      }
    }
    expect(filled / cells).toBeGreaterThan(0.078)
    expect(filled / cells).toBeLessThan(0.118)
  })

  it('leaves a normal run unchanged: no start distance means distance 0', () => {
    expect(createRun(1, defaultConfig)).toEqual(createRun(1, defaultConfig, { distance: 0 }))
    expect(createRun(1, defaultConfig).distance).toBe(0)
  })
})
