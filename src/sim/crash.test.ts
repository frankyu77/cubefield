import { describe, expect, it } from 'vitest'
import { createRun, cubeAt, defaultConfig, pathHitsCube, step, type Config, type CubeFootprint, type RunState } from './index.ts'

const config: Config = { ...defaultConfig, openingLength: 0, stageDensities: [0.12], densityCap: 0.12, startSpeed: 30, topSpeed: 30 }
const r = config.shipRadius

/** Whether any cube other than `target`, in rows 0..lastRow, reaches into the sideways band minX..maxX. */
function othersInBand(seed: number, target: CubeFootprint, minX: number, maxX: number, lastRow: number): boolean {
  for (let cz = 0; cz <= lastRow; cz++) {
    for (let cx = Math.floor(minX / config.cellSize) - 1; cx <= Math.floor(maxX / config.cellSize); cx++) {
      const cube = cubeAt(seed, cx, cz, config)
      if (!cube || (cube.x === target.x && cube.z === target.z)) continue
      if (cube.x + cube.halfSize > minX && cube.x - cube.halfSize < maxX) return true
    }
  }
  return false
}

/**
 * Finds a cube with nothing else near the lane `gap` to its right: a ship
 * whose circle edge flies `gap` right of the cube, or anywhere from the cube's
 * right edge to `margin` beyond the circle, meets no other cube up to a row past it.
 */
function isolatedCube(gap: number, margin = 1): { seed: number; cube: CubeFootprint; shipX: number } {
  for (let seed = 1; seed < 500; seed++) {
    for (let cz = 2; cz < 30; cz++) {
      const cube = cubeAt(seed, 0, cz, config)
      if (!cube) continue
      const rightEdge = cube.x + cube.halfSize
      const shipX = rightEdge + gap + r
      if (!othersInBand(seed, cube, rightEdge - margin - 2 * r, shipX + r + margin, cz + 1)) return { seed, cube, shipX }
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
    // The circle overlaps the cube's right face by 0.2.
    const { seed, cube, shipX } = isolatedCube(-0.2)
    const { run, events } = flyStraight(createRun(seed, config, { shipX }), cube.z + cube.halfSize + r)
    expect(run.crashed).toBe(true)
    expect(events).toEqual([{ type: 'crash' }])
    // The centre is 0.4 right of the face, so the circle first touches when the
    // centre is sqrt(0.6² − 0.4²) ≈ 0.447 short of the near face. One step moves 0.5.
    const nearFace = cube.z - cube.halfSize
    expect(run.distance).toBeGreaterThan(nearFace - 0.448)
    expect(run.distance).toBeLessThan(nearFace - 0.447 + 0.5)
  })

  it('does not crash when the circle only just misses', () => {
    const { seed, cube, shipX } = isolatedCube(0.01)
    const { run, events } = flyStraight(createRun(seed, config, { shipX }), cube.z + cube.halfSize + r + 1)
    expect(run.crashed).toBe(false)
    expect(events).toEqual([])
  })

  it('ends the run when the ship is steered into a cube', () => {
    // Fly straight with the circle 0.5 clear of the cube, then steer left 6 units before its near face.
    const { seed, cube, shipX } = isolatedCube(0.5)
    let run = flyStraight(createRun(seed, config, { shipX }), cube.z - cube.halfSize - 6).run
    expect(run.crashed).toBe(false)
    let previous = run
    const events = []
    while (!run.crashed && run.distance < cube.z + cube.halfSize + r) {
      previous = run
      const result = step(run, 'left')
      run = result.state
      events.push(...result.events)
    }
    expect(run.crashed).toBe(true)
    expect(events).toEqual([{ type: 'crash' }])
    expect(run.shipX).toBeLessThan(shipX)
    // It was this cube the ship hit on its last move.
    const from = { x: previous.shipX, z: previous.distance }
    expect(pathHitsCube(from, { x: run.shipX, z: run.distance }, r, cube)).toBe(true)
  })

  it('stays crashed: later steps change nothing and report nothing', () => {
    const { seed, cube, shipX } = isolatedCube(-0.2)
    const { run } = flyStraight(createRun(seed, config, { shipX }), cube.z + cube.halfSize + r)
    const after = step(run, 'right')
    expect(after.state).toEqual(run)
    expect(after.events).toEqual([])
  })
})

describe('cube-free opening', () => {
  it('holds no cubes before the opening length', () => {
    const withOpening: Config = { ...defaultConfig, stageDensities: [1], densityCap: 1, openingLength: 150 }
    for (let cz = 0; cz * withOpening.cellSize < 200; cz++) {
      for (let cx = -20; cx < 20; cx++) {
        const cube = cubeAt(1, cx, cz, withOpening)
        if (cube) expect(cube.z - cube.halfSize).toBeGreaterThanOrEqual(150)
      }
    }
  })

  it('lets a ship fly straight through it, and crash in a full field right after', () => {
    const full: Config = { ...defaultConfig, stageDensities: [1], densityCap: 1, openingLength: 150 }
    let run = createRun(5, full)
    while (!run.crashed && run.distance < 400) run = step(run, 'none').state
    expect(run.crashed).toBe(true)
    expect(run.distance).toBeGreaterThanOrEqual(150 - full.shipRadius)
  })
})

describe('field edges', () => {
  // Value: protects=crash detection left of x = 0 (negative cell indices); fails_when=cell lookup rounds toward zero (trunc) or skips negative cells; why_new=every crash test uses cubes in cell column 0 with the ship on the right; seam=none; no_claim=exact crash distance
  it('crashes into a cube in a negative cell column', () => {
    // Density 1: cell column -1 spans x -4..0 and its 2.4-wide cube always covers x = -2; row 1 always holds one by z 8.
    const full: Config = { ...defaultConfig, stageDensities: [1], densityCap: 1, openingLength: 0 }
    let run = createRun(3, full, { shipX: -2 })
    while (!run.crashed && run.distance < 8) run = step(run, 'none').state
    expect(run.crashed).toBe(true)
  })

  // Value: protects=the first row at the opening length holding cubes; fails_when=the opening check becomes <= (or the opening is extended a row); why_new=the opening tests only assert no cube before 150 and a crash somewhere after; seam=none; no_claim=cube offsets
  it('lets the row that starts exactly at the opening length hold cubes', () => {
    const full: Config = { ...defaultConfig, stageDensities: [1], densityCap: 1, openingLength: 148 }
    // Row 37 starts at z = 37 × 4 = 148: the first row allowed. Row 36 starts at 144.
    expect(cubeAt(1, 0, 37, full)).not.toBeNull()
    expect(cubeAt(1, 0, 36, full)).toBeNull()
  })
})
