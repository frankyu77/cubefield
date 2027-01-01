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
  /** Sideways deceleration once no direction is held. Steering against the motion brakes with drag and acceleration together. */
  readonly lateralDrag: number
  readonly maxLateralVelocity: number
  /** Tilt of the ship at maximum sideways velocity; tilt scales with sideways velocity. */
  readonly maxTilt: number
  /** Speed the field streams toward the ship at the start of a run. */
  readonly startSpeed: number
  /** Highest speed; reached at the end of the ramp and kept from then on. */
  readonly topSpeed: number
  /** Distance over which speed rises from start to top speed, along a curve level at both ends. */
  readonly speedRampLength: number
  /** Width and depth of one cell. */
  readonly cellSize: number
  /** Width and depth of one cube; smaller than a cell so it can sit at an offset inside it. */
  readonly cubeSize: number
  /** Radius of the ship's circle hitbox, slightly smaller than its model. */
  readonly shipRadius: number
  /** Distance at the start of a run that holds no cubes. */
  readonly openingLength: number
  /**
   * Distance the run starts at: 0 in normal play. Dev mode starts later to jump to a
   * stage (createRun sets it); the opening is measured from here.
   */
  readonly startDistance: number
  /** Length of one stage. */
  readonly stageLength: number
  /** Distance at the start of each stage over which its colours blend in. */
  readonly stageBlendLength: number
  /**
   * The hand-picked stages' densities, in order. After the last one the stages'
   * colours cycle from the first, and density stays at the cap.
   */
  readonly stageDensities: readonly number[]
  /**
   * Highest density any stage may have, and the density of every stage after the last
   * hand-picked one. Chosen for play; it must stay at or under the fairness ceiling.
   */
  readonly densityCap: number
  /**
   * Highest density the field may ever have and still leave a way through: one step below
   * the highest density the fairness search passes at top speed (npm run calibrate).
   */
  readonly fairnessCeiling: number
}

export const defaultConfig: Config = {
  stepSeconds: 1 / 60,
  // Precise steering (tuned with npm run bot): full sideways velocity in 0.033 s, a stop in
  // 0.033 s after 0.05 units of drift, a 100 ms tap moves 1.15 units (0.29 of a cell). A key
  // pressed a little late costs little, so small timing errors don't kill.
  lateralAccel: 360,
  lateralDrag: 540,
  maxLateralVelocity: 12,
  maxTilt: 0.5,
  startSpeed: 40,
  topSpeed: 100,
  // The ramp ends with stage 6, so later stages differ only in colour and run at top speed.
  speedRampLength: 6000,
  cellSize: 4,
  cubeSize: 2.4,
  shipRadius: 0.6,
  openingLength: 150,
  startDistance: 0,
  stageLength: 1000,
  stageBlendLength: 100,
  // 30% sparser than the first tuning (0.08 … 0.18), keeping the same rise from stage to stage.
  stageDensities: [0.056, 0.07, 0.084, 0.098, 0.112, 0.126],
  densityCap: 0.126,
  // From npm run calibrate (200 seeds per density at top speed): 16% is the highest density
  // that passes 99.5% with every lower one passing too, so the ceiling is one step below.
  // Each search starts as a run does, at rest with the 150-unit cube-free opening ahead (so
  // the ship can already be moving when the cubes begin), then must clear 500 units of cubes
  // without leaving the fully visible width around its start (where the side fade begins).
  // Re-run the calibration whenever steering, the ship's hitbox, cube size or the speed
  // curve changes. Known limitation (ADR 0001): the search sees the whole 500 units ahead,
  // but the player sees only about 60 cells, so a path it finds may need foresight no
  // player has; the step below the highest pass and the play densities' margin under this
  // ceiling only partly cover that.
  fairnessCeiling: 0.15,
}
