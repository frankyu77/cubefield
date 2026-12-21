import type { CubeFootprint } from './field.ts'

/** A position on the ground plane: `x` sideways, `z` along the distance travelled. */
export interface Point {
  readonly x: number
  readonly z: number
}

/** Whether the segment from `a` to `b` passes through the inside of the box (touching its edge doesn't count). */
function segmentEntersBox(a: Point, b: Point, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  let enter = 0
  let exit = 1
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, minX, maxX],
    [a.z, b.z - a.z, minZ, maxZ],
  ] as const) {
    if (delta === 0) {
      if (start <= min || start >= max) return false
      continue
    }
    const t1 = (min - start) / delta
    const t2 = (max - start) / delta
    enter = Math.max(enter, Math.min(t1, t2))
    exit = Math.min(exit, Math.max(t1, t2))
    if (enter >= exit) return false
  }
  return true
}

/** Whether the segment from `a` to `b` comes closer than `radius` to point `q`. */
function segmentNearPoint(a: Point, b: Point, q: Point, radius: number): boolean {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / lengthSq))
  const nx = a.x + t * dx - q.x
  const nz = a.z + t * dz - q.z
  return nx * nx + nz * nz < radius * radius
}

/**
 * Whether a circle of `radius` moving in a straight line from `from` to `to`
 * touches the cube at any point along the way. Exact, however long the move:
 * the circle touches the cube exactly when its centre enters the cube's
 * footprint grown by the radius, a square with rounded corners. That shape is
 * two crossed rectangles plus a circle at each corner, each tested exactly.
 */
export function pathHitsCube(from: Point, to: Point, radius: number, cube: CubeFootprint): boolean {
  const minX = cube.x - cube.halfSize
  const maxX = cube.x + cube.halfSize
  const minZ = cube.z - cube.halfSize
  const maxZ = cube.z + cube.halfSize
  return (
    segmentEntersBox(from, to, minX - radius, maxX + radius, minZ, maxZ) ||
    segmentEntersBox(from, to, minX, maxX, minZ - radius, maxZ + radius) ||
    [
      { x: minX, z: minZ },
      { x: maxX, z: minZ },
      { x: minX, z: maxZ },
      { x: maxX, z: maxZ },
    ].some((corner) => segmentNearPoint(from, to, corner, radius))
  )
}
