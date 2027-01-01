import { describe, expect, it } from 'vitest'
import { createRun, cubeAt, defaultConfig, stageAt, step } from './index.ts'

// Default tuning: stages are 1000 units long, colours blend over the first 100, six palettes.

describe('stageAt', () => {
  it('numbers stages from 0, changing exactly at each 1000-unit boundary', () => {
    expect(stageAt(0).index).toBe(0)
    expect(stageAt(999.9).index).toBe(0)
    expect(stageAt(1000).index).toBe(1)
    expect(stageAt(2999.9).index).toBe(2)
    expect(stageAt(3000).index).toBe(3)
  })

  it('reports blend progress 0 at a boundary, rising steadily to 1 over the first 100 units', () => {
    expect(stageAt(1000).progress).toBe(0)
    expect(stageAt(1025).progress).toBeCloseTo(0.25)
    expect(stageAt(1050).progress).toBeCloseTo(0.5)
    expect(stageAt(1100).progress).toBe(1)
    expect(stageAt(1500).progress).toBe(1)
    expect(stageAt(1999.9).progress).toBe(1)
  })

  it('cycles the palette back to the first after the sixth stage', () => {
    expect([0, 1000, 2000, 3000, 4000, 5000].map((d) => stageAt(d).palette)).toEqual([0, 1, 2, 3, 4, 5])
    expect(stageAt(6000).palette).toBe(0)
    expect(stageAt(7500).palette).toBe(1)
    expect(stageAt(6000).index).toBe(6)
  })

  it('takes stage length and blend length from the config', () => {
    const short = { ...defaultConfig, stageLength: 200, stageBlendLength: 40 }
    expect(stageAt(450, short).index).toBe(2)
    expect(stageAt(410, short).progress).toBeCloseTo(0.25)
  })
})

describe('density by stage', () => {
  const rowFilled = (config: Parameters<typeof cubeAt>[3], cellZ: number) =>
    Array.from({ length: 40 }, (_, i) => cubeAt(7, i - 20, cellZ, config)).filter(Boolean).length

  it('changes density exactly at the stage boundary', () => {
    // Stage 0 empty, stage 1 full. Cells are 4 units, so row 249 starts at 996 and row 250 at 1000.
    const config = { ...defaultConfig, openingLength: 0, stageDensities: [0, 1], densityCap: 1 }
    expect(rowFilled(config, 249)).toBe(0)
    expect(rowFilled(config, 250)).toBe(40)
  })

  it('holds density at the cap after the last hand-picked stage', () => {
    // The hand-picked stages are empty, the cap is full: stage 10 (row 2500 starts at 10000) is full.
    const config = { ...defaultConfig, openingLength: 0, stageDensities: [0, 0], densityCap: 1 }
    expect(rowFilled(config, 2500)).toBe(40)
    // Within the hand-picked stages, each keeps its own density.
    expect(rowFilled(config, 300)).toBe(0)
  })

  it('never goes above the density cap', () => {
    const config = { ...defaultConfig, openingLength: 0, stageDensities: [1, 1], densityCap: 0 }
    expect(rowFilled(config, 10)).toBe(0)
    expect(rowFilled(config, 2500)).toBe(0)
  })

  it('keeps every stage of the game at or under the calibrated fairness ceiling', () => {
    // Stages 1 to 6 use their own densities; the stages after them use the cap.
    for (const density of [...defaultConfig.stageDensities, defaultConfig.densityCap]) {
      expect(density).toBeLessThanOrEqual(defaultConfig.fairnessCeiling)
    }
  })
})

describe('stage start event', () => {
  it('fires once at each stage boundary, on the step that crosses it', () => {
    const open = { ...defaultConfig, stageDensities: [0], densityCap: 0 }
    let run = createRun(1, open)
    const seen: { stage: number; before: number; after: number }[] = []
    while (run.distance < 3500) {
      const before = run.distance
      const result = step(run, 'none')
      run = result.state
      for (const event of result.events) {
        expect(event.type).toBe('stageStart')
        if (event.type === 'stageStart') seen.push({ stage: event.stage, before, after: run.distance })
      }
    }
    expect(seen.map((s) => s.stage)).toEqual([1, 2, 3])
    // Each event comes on the step that moves from below a 1000-unit boundary to at or past it.
    for (const { stage, before, after } of seen) {
      expect(before).toBeLessThan(stage * 1000)
      expect(after).toBeGreaterThanOrEqual(stage * 1000)
    }
  })

  it('does not fire at the start of a run', () => {
    const open = { ...defaultConfig, stageDensities: [0], densityCap: 0 }
    expect(step(createRun(1, open), 'none').events).toEqual([])
  })
})

describe('stage boundaries and crashes', () => {
  it('reports no stage start on a step that ends in a crash', () => {
    // One-second steps at 30 u/s: 0, 30, … 990, then 1020 crosses the 1000 boundary.
    // Stage 0 is empty and stage 1 full, so some seeds crash on that very step.
    const config = {
      ...defaultConfig,
      stepSeconds: 1,
      startSpeed: 30,
      topSpeed: 30,
      openingLength: 0,
      stageDensities: [0, 1],
      densityCap: 1,
    }
    let checked = 0
    for (let seed = 1; seed <= 40; seed++) {
      let run = createRun(seed, config)
      let last: ReturnType<typeof step> | undefined
      while (!run.crashed && run.distance < 1100) {
        last = step(run, 'none')
        run = last.state
      }
      if (!run.crashed || run.distance !== 1020) continue
      checked++
      expect(last!.events).toEqual([{ type: 'crash' }])
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('current stage in the run state', () => {
  it('starts at stage 0 and follows the distance', () => {
    const open = { ...defaultConfig, stageDensities: [0], densityCap: 0 }
    let run = createRun(1, open)
    expect(run.stage).toBe(0)
    while (run.distance < 1000) run = step(run, 'none').state
    expect(run.stage).toBe(1)
  })
})
