import { describe, expect, it } from 'vitest'
import { createRun, cubeAt, defaultConfig, step, type Config, type CubeFootprint, type RunState } from './index.ts'

const config: Config = { ...defaultConfig, openingLength: 0, density: 0.12, forwardSpeed: 30 }
const r = config.shipRadius

/** Every cube whose footprint comes within `margin` of the line x = `lineX`, in rows 0..lastRow. */
function cubesTouchingLine(seed: number, lineX: number, margin: number, lastRow: number): CubeFootprint[] {
  const found: CubeFootprint[] = []
  const reach = margin + config.cellSize
  for (let cz = 0; cz <= lastRow; cz++) {
    for (let cx = Math.floor((lineX - reach) / config.cellSize); cx <= Math.floor((lineX + reach) / config.cellSize); cx++) {
      const cube = cubeAt(seed, cx, cz, config)
      if (cube && Math.abs(cube.x - lineX) - cube.halfSize < margin) found.push(cube)
    }
  }
  return found
}

/**
 * Finds a cube whose right side is clear: a ship flying straight with its
 * circle edge `gap` to the right of the cube comes near no other cube up to
 * a row beyond it.
 */
function isolatedCube(gap: number): { seed: number; cube: CubeFootprint; lineX: number } {
  for (let seed = 1; seed < 500; seed++) {
    for (let cz = 2; cz < 30; cz++) {
      const cube = cubeAt(seed, 0, cz, config)
      if (!cube) continue
      const lineX = cube.x + cube.halfSize + r + gap
      const others = cubesTouchingLine(seed, lineX, r + 0.2, cz + 1).filter((c) => c.x !== cube.x || c.z !== cube.z)
      if (others.length === 0) return { seed, cube, lineX }
    }
  }
  throw new Error('no isolated cube found')
}

function flyStraight(run: RunState, untilDistance: number) {
  const events = []
  while (!run.crashed && run.distance < untilDistance) {
    const result = step(run, 'none')
    run = result.state
    events.push(...result.events)
  }
  return { run, events }
}

describe('crash', () => {
  it('ends the run with a crash event when the ship touches a cube', () => {
    const { seed, cube, lineX } = isolatedCube(0.2)
    // Move the ship so its circle overlaps the cube's right edge by 0.2.
    const { run, events } = flyStraight(createRun(seed, config, { shipX: lineX - 0.4 }), cube.z + cube.halfSize + r)
    expect(run.crashed).toBe(true)
    expect(events).toEqual([{ type: 'crash' }])
    // The crash happens as the circle reaches the cube's near face, not before.
    expect(run.distance).toBeGreaterThan(cube.z - cube.halfSize - r)
    expect(run.distance).toBeLessThan(cube.z - cube.halfSize + 1)
  })

  it('does not crash when the circle only just misses', () => {
    const { seed, cube, lineX } = isolatedCube(0.05)
    const { run, events } = flyStraight(createRun(seed, config, { shipX: lineX - 0.04 }), cube.z + cube.halfSize + r + 1)
    expect(run.crashed).toBe(false)
    expect(events).toEqual([])
  })

  it('stays crashed: later steps change nothing and report nothing', () => {
    const { seed, cube, lineX } = isolatedCube(0.2)
    const { run } = flyStraight(createRun(seed, config, { shipX: lineX - 0.4 }), cube.z + cube.halfSize + r)
    const after = step(run, 'right')
    expect(after.state).toEqual(run)
    expect(after.events).toEqual([])
  })
})

describe('cube-free opening', () => {
  it('holds no cubes before the opening length', () => {
    const withOpening: Config = { ...defaultConfig, density: 1, openingLength: 150 }
    for (let cz = 0; cz * withOpening.cellSize < 200; cz++) {
      for (let cx = -20; cx < 20; cx++) {
        const cube = cubeAt(1, cx, cz, withOpening)
        if (cube) expect(cube.z - cube.halfSize).toBeGreaterThanOrEqual(150)
      }
    }
  })

  it('lets a ship fly straight through it, and crash in a full field right after', () => {
    const full: Config = { ...defaultConfig, density: 1, openingLength: 150 }
    let run = createRun(5, full)
    while (!run.crashed && run.distance < 400) run = step(run, 'none').state
    expect(run.crashed).toBe(true)
    expect(run.distance).toBeGreaterThanOrEqual(150 - full.shipRadius)
  })
})
