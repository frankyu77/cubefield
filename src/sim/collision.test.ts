import { describe, expect, it } from 'vitest'
import { pathHitsCube, type CubeFootprint } from './index.ts'

// A hand-placed cube, independent of the field: it spans x 8.8–11.2 and z 18.8–21.2.
const cube: CubeFootprint = { x: 10, z: 20, halfSize: 1.2 }
const radius = 0.6

/** A path crossing the cube's near-right corner (11.2, 18.8) at right angles to its diagonal, `clearance` from the corner. */
function pathPastCorner(clearance: number, halfLength: number) {
  const d = clearance / Math.SQRT2
  const mid = { x: 11.2 + d, z: 18.8 - d }
  const along = halfLength / Math.SQRT2
  return { from: { x: mid.x - along, z: mid.z - along }, to: { x: mid.x + along, z: mid.z + along } }
}

describe('pathHitsCube', () => {
  it('hits a cube in the middle of the path', () => {
    expect(pathHitsCube({ x: 10, z: 0 }, { x: 10, z: 30 }, radius, cube)).toBe(true)
  })

  it('hits when the circle overlaps a side face, and misses when it clears it', () => {
    // The right face is at x = 11.2, so the circle's centre must pass left of 11.8 to touch it.
    expect(pathHitsCube({ x: 11.75, z: 0 }, { x: 11.75, z: 30 }, radius, cube)).toBe(true)
    expect(pathHitsCube({ x: 11.85, z: 0 }, { x: 11.85, z: 30 }, radius, cube)).toBe(false)
  })

  it('misses a path that stops short of the near face', () => {
    // The near face is at z = 18.8, so the circle reaches it when the centre is at 18.2.
    expect(pathHitsCube({ x: 10, z: 0 }, { x: 10, z: 18.1 }, radius, cube)).toBe(false)
    expect(pathHitsCube({ x: 10, z: 0 }, { x: 10, z: 18.3 }, radius, cube)).toBe(true)
  })

  it('treats corners as rounded: passing 0.55 from a corner hits, 0.65 misses', () => {
    const near = pathPastCorner(0.55, 3)
    const far = pathPastCorner(0.65, 3)
    expect(pathHitsCube(near.from, near.to, radius, cube)).toBe(true)
    expect(pathHitsCube(far.from, far.to, radius, cube)).toBe(false)
  })

  it('catches a long, fast move that only clips a corner by 0.02', () => {
    const clip = pathPastCorner(radius - 0.02, 20)
    expect(pathHitsCube(clip.from, clip.to, radius, cube)).toBe(true)
  })

  it('catches a move that starts before the cube and ends past it', () => {
    expect(pathHitsCube({ x: 10, z: 15 }, { x: 10, z: 25 }, radius, cube)).toBe(true)
  })
})
