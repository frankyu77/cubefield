import { pathHitsCube, type Point } from './collision.ts'
import type { Config } from './config.ts'
import { cubeAt } from './field.ts'
import { stageAt } from './stage.ts'

/** The player's input for one simulation step. */
export type Input = 'left' | 'none' | 'right'

/** Something that happened during a step, for screens and sound to react to. */
export type SimEvent =
  | { readonly type: 'crash' }
  /** The ship has reached a new stage; `stage` counts from 0, so the first one reported is 1. */
  | { readonly type: 'stageStart'; readonly stage: number }

export interface RunState {
  readonly config: Config
  readonly seed: number
  readonly distance: number
  /** How fast the field streams toward the ship. */
  readonly speed: number
  /** The stage the ship is in, counting from 0 (see stageAt). */
  readonly stage: number
  readonly score: number
  /** Sideways position of the ship; the ship always sits at depth 0. */
  readonly shipX: number
  /** Sideways velocity of the ship; positive is to the right. */
  readonly shipVelocityX: number
  /** Ship tilt; positive when moving right. */
  readonly tilt: number
  readonly crashed: boolean
}

export interface RunStart {
  /** Sideways position the ship starts at. Defaults to 0. */
  readonly shipX?: number
  /**
   * Distance the run starts at, for dev mode to jump to a stage. Defaults to 0. Speed,
   * stage and density follow from it as in any run, and the opening starts there.
   */
  readonly distance?: number
}

/** Speed at a distance: start speed rising smoothly (level at both ends) to top speed over the ramp. */
function speedAt(distance: number, config: Config): number {
  const t = Math.min(1, Math.max(0, distance / config.speedRampLength))
  const eased = t * t * (3 - 2 * t)
  return config.startSpeed + (config.topSpeed - config.startSpeed) * eased
}

export function createRun(seed: number, config: Config, start: RunStart = {}): RunState {
  const distance = start.distance ?? config.startDistance
  const runConfig = distance === config.startDistance ? config : { ...config, startDistance: distance }
  return {
    config: runConfig,
    seed: seed >>> 0,
    distance,
    speed: speedAt(distance, runConfig),
    stage: stageAt(distance, runConfig).index,
    score: Math.floor(distance),
    shipX: start.shipX ?? 0,
    shipVelocityX: 0,
    tilt: 0,
    crashed: false,
  }
}

const DIRECTION: Record<Input, number> = { left: -1, none: 0, right: 1 }

function nextShipVelocityX(velocityX: number, input: Input, config: Config): number {
  const dt = config.stepSeconds
  const { lateralAccel: accel, lateralDrag: drag, maxLateralVelocity: max } = config
  const direction = DIRECTION[input]
  const speed = Math.abs(velocityX)
  if (direction === 0 || direction === -Math.sign(velocityX)) {
    // Drag slows the ship toward zero. Steering against the motion adds to it, so reversing is quick.
    const braking = direction === 0 ? drag : drag + accel
    const slowed = speed - braking * dt
    if (slowed >= 0) return Math.sign(velocityX) * slowed
    if (direction === 0) return 0 // drag never pushes the ship the other way
    // Stopped part-way through the step: the rest of it accelerates the ship the new way.
    const restOfStep = dt - speed / braking
    return direction * Math.min(max, accel * restOfStep)
  }
  return direction * Math.min(max, speed + accel * dt)
}

/**
 * Whether the ship touches any cube on its straight move from `from` to `to`.
 * Exact for any move length: every cube in a cell the move could reach is
 * checked against the whole path (see `pathHitsCube`).
 */
function collidesAlong(seed: number, from: Point, to: Point, config: Config): boolean {
  const r = config.shipRadius
  const { cellSize } = config
  // A cube never leaves its cell, so only cells overlapping the move's bounds, grown by r, can hold one it touches.
  const firstX = Math.floor((Math.min(from.x, to.x) - r) / cellSize)
  const lastX = Math.floor((Math.max(from.x, to.x) + r) / cellSize)
  const firstZ = Math.floor((Math.min(from.z, to.z) - r) / cellSize)
  const lastZ = Math.floor((Math.max(from.z, to.z) + r) / cellSize)
  for (let cz = firstZ; cz <= lastZ; cz++) {
    for (let cx = firstX; cx <= lastX; cx++) {
      const cube = cubeAt(seed, cx, cz, config)
      if (cube && pathHitsCube(from, to, r, cube)) return true
    }
  }
  return false
}

function stepEvents(fromStage: number, toStage: number, crashed: boolean): SimEvent[] {
  // A crash ends the run wherever it happened in the step; a boundary the move would
  // have crossed is not reached, so no stage start is announced over the crash.
  if (crashed) return [{ type: 'crash' }]
  return toStage > fromStage ? [{ type: 'stageStart', stage: toStage }] : []
}

/** Advances a run by one fixed step. Never changes the state it is given. A crashed run stays as it is. */
export function step(state: RunState, input: Input): { state: RunState; events: SimEvent[] } {
  if (state.crashed) return { state, events: [] }
  const { config } = state
  const shipVelocityX = nextShipVelocityX(state.shipVelocityX, input, config)
  const shipX = state.shipX + shipVelocityX * config.stepSeconds
  const distance = state.distance + state.speed * config.stepSeconds
  const crashed = collidesAlong(state.seed, { x: state.shipX, z: state.distance }, { x: shipX, z: distance }, config)
  return {
    state: {
      ...state,
      distance,
      speed: speedAt(distance, config),
      stage: stageAt(distance, config).index,
      score: Math.floor(distance),
      shipVelocityX,
      shipX,
      tilt: (shipVelocityX / config.maxLateralVelocity) * config.maxTilt,
      crashed,
    },
    events: stepEvents(state.stage, stageAt(distance, config).index, crashed),
  }
}
