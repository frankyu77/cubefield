import type { Config } from './config.ts'
import { stageAt, stageDensity } from './stage.ts'

/**
 * Where a cell's cube sits, as fractions in [0, 1) of the room the cube has
 * to move within its cell, along the sideways (X) and depth (Z) axes.
 */
export interface CellCube {
  readonly offsetX: number
  readonly offsetZ: number
}

const UINT32_RANGE = 0x1_0000_0000

/** One splitmix32-style mixing round: a well-spread 32-bit hash of a 32-bit input. */
function mix32(x: number): number {
  x = (x + 0x9e3779b9) | 0
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad)
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
  return (x ^ (x >>> 15)) >>> 0
}

/** The k-th independent value in [0, 1) for a cell, from seed and cell coordinates alone. */
function cellValue(seed: number, cellX: number, cellZ: number, k: number): number {
  let h = mix32(seed)
  h = mix32(h ^ Math.imul(cellX, 0x27d4eb2f))
  h = mix32(h ^ Math.imul(cellZ, 0x165667b1))
  return mix32(h ^ k) / UINT32_RANGE
}

/**
 * Whether the cell holds a cube, and where in the cell it sits.
 * A pure function of its arguments (ADR 0001): nothing is spawned or stored.
 */
export function cellAt(seed: number, cellX: number, cellZ: number, density: number): CellCube | null {
  if (cellValue(seed, cellX, cellZ, 0) >= density) return null
  return {
    offsetX: cellValue(seed, cellX, cellZ, 1),
    offsetZ: cellValue(seed, cellX, cellZ, 2),
  }
}

/**
 * A cube's square footprint on the ground plane, in world units. `x` is the
 * sideways centre; `z` is the distance at which the ship is level with the centre.
 */
export interface CubeFootprint {
  readonly x: number
  readonly z: number
  readonly halfSize: number
}

/**
 * The cube in a cell, if any, placed in world units. Cells in rows that begin before
 * the end of the run's cube-free opening (measured from its start distance) never
 * hold a cube; other rows use the density of the stage they begin in.
 */
export function cubeAt(
  seed: number,
  cellX: number,
  cellZ: number,
  config: Pick<
    Config,
    'cellSize' | 'cubeSize' | 'openingLength' | 'startDistance' | 'stageLength' | 'stageBlendLength' | 'stageDensities' | 'densityCap'
  >,
): CubeFootprint | null {
  const { cellSize, cubeSize } = config
  const rowStart = cellZ * cellSize
  if (rowStart < config.startDistance + config.openingLength) return null
  const cell = cellAt(seed, cellX, cellZ, stageDensity(stageAt(rowStart, config).index, config))
  if (!cell) return null
  const halfSize = cubeSize / 2
  const room = cellSize - cubeSize
  return {
    x: cellX * cellSize + halfSize + cell.offsetX * room,
    z: cellZ * cellSize + halfSize + cell.offsetZ * room,
    halfSize,
  }
}
