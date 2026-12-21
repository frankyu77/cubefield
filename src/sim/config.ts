/**
 * Every tuning value for the simulation. The simulation and the tests both read
 * this, so the game is tuned in one place. Distances are in world units,
 * speeds in units per second, and angles in radians.
 */
export interface Config {
  /** Length of one simulation step, in seconds. */
  readonly stepSeconds: number
  /** Sideways acceleration while a direction is held. */
  readonly lateralAccel: number
  /** Sideways deceleration once no direction is held. */
  readonly lateralDrag: number
  readonly maxLateralVelocity: number
  /** Tilt of the ship at maximum sideways velocity; tilt scales with sideways velocity. */
  readonly maxTilt: number
  /** Speed the field streams toward the ship. Fixed for now; a distance-based curve comes with stages. */
  readonly forwardSpeed: number
  /** Share of cells holding a cube. One fixed value for now; it becomes per-stage with stages. */
  readonly density: number
  /** Width and depth of one cell. */
  readonly cellSize: number
  /** Width and depth of one cube; smaller than a cell so it can sit at an offset inside it. */
  readonly cubeSize: number
  /** Radius of the ship's circle hitbox, slightly smaller than its model. */
  readonly shipRadius: number
  /** Distance at the start of a run that holds no cubes. */
  readonly openingLength: number
}

export const defaultConfig: Config = {
  stepSeconds: 1 / 60,
  lateralAccel: 60,
  lateralDrag: 45,
  maxLateralVelocity: 18,
  maxTilt: 0.5,
  forwardSpeed: 40,
  density: 0.12,
  cellSize: 4,
  cubeSize: 2.4,
  shipRadius: 0.6,
  openingLength: 150,
}
