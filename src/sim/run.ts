import type { Config } from './config.ts'
import { cubeAt } from './field.ts'

/** The player's input for one simulation step. */
export type Input = 'left' | 'none' | 'right'

/** Something that happened during a step, for screens and sound to react to. */
export type SimEvent = { readonly type: 'crash' }

export interface RunState {
  readonly config: Config
  readonly seed: number
  readonly distance: number
  readonly score: number
  /** Sideways position of the ship; the ship always sits at depth 0. */
  readonly shipX: number
  /** Sideways speed of the ship; positive is to the right. */
  readonly shipSpeedX: number
  /** Ship tilt; positive when moving right. */
  readonly tilt: number
  readonly crashed: boolean
}

export interface RunStart {
  /** Sideways position the ship starts at. Defaults to 0. */
  readonly shipX?: number
}

export function createRun(seed: number, config: Config, start: RunStart = {}): RunState {
  return {
    config,
    seed: seed >>> 0,
    distance: 0,
    score: 0,
    shipX: start.shipX ?? 0,
    shipSpeedX: 0,
    tilt: 0,
    crashed: false,
  }
}

const DIRECTION: Record<Input, number> = { left: -1, none: 0, right: 1 }

function nextShipSpeedX(speedX: number, input: Input, config: Config): number {
  const dt = config.stepSeconds
  const direction = DIRECTION[input]
  if (direction !== 0) {
    const speeded = speedX + direction * config.lateralAccel * dt
    return Math.max(-config.maxLateralSpeed, Math.min(config.maxLateralSpeed, speeded))
  }
  // Drag slows the ship toward zero but never pushes it the other way.
  const slowed = Math.abs(speedX) - config.lateralDrag * dt
  return slowed > 0 ? Math.sign(speedX) * slowed : 0
}

/** Whether the ship's circle, centred at sideways `x` and distance `z`, touches any cube. */
function touchesCube(seed: number, x: number, z: number, config: Config): boolean {
  const r = config.shipRadius
  const { cellSize } = config
  for (let cz = Math.floor((z - r) / cellSize); cz <= Math.floor((z + r) / cellSize); cz++) {
    for (let cx = Math.floor((x - r) / cellSize); cx <= Math.floor((x + r) / cellSize); cx++) {
      const cube = cubeAt(seed, cx, cz, config)
      if (!cube) continue
      const dx = Math.max(Math.abs(x - cube.x) - cube.halfSize, 0)
      const dz = Math.max(Math.abs(z - cube.z) - cube.halfSize, 0)
      if (dx * dx + dz * dz < r * r) return true
    }
  }
  return false
}

/**
 * Whether the ship touches a cube anywhere along its move this step. The move
 * is checked in pieces no longer than half the ship's radius, so a fast ship
 * can't pass through a cube between steps.
 */
function crashesAlong(seed: number, from: { x: number; z: number }, to: { x: number; z: number }, config: Config): boolean {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const pieces = Math.max(1, Math.ceil(length / (config.shipRadius / 2)))
  for (let i = 1; i <= pieces; i++) {
    const t = i / pieces
    if (touchesCube(seed, from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, config)) return true
  }
  return false
}

/** Advances a run by one fixed step. Never changes the state it is given. A crashed run stays as it is. */
export function step(state: RunState, input: Input): { state: RunState; events: SimEvent[] } {
  if (state.crashed) return { state, events: [] }
  const { config } = state
  const shipSpeedX = nextShipSpeedX(state.shipSpeedX, input, config)
  const shipX = state.shipX + shipSpeedX * config.stepSeconds
  const distance = state.distance + config.forwardSpeed * config.stepSeconds
  const crashed = crashesAlong(state.seed, { x: state.shipX, z: state.distance }, { x: shipX, z: distance }, config)
  return {
    state: {
      ...state,
      distance,
      score: Math.floor(distance),
      shipSpeedX,
      shipX,
      tilt: (shipSpeedX / config.maxLateralSpeed) * config.maxTilt,
      crashed,
    },
    events: crashed ? [{ type: 'crash' }] : [],
  }
}
