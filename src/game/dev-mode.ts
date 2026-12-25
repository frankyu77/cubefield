import { defaultConfig, stageAt, stageDensity, type Config, type RunState } from '../sim/index.ts'

/** How far before a stage's boundary a dev-mode jump starts, so its colour blend and title can be checked. */
const DEV_LEAD_IN = 100
/** Number keys that jump to a stage: 1 for the first stage up to 6 for the sixth. */
const STAGE_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']

/** Dev mode is on under `npm run dev`, or anywhere with ?dev=1 in the URL; otherwise it does nothing. */
export function isDevModeEnabled(): boolean {
  return import.meta.env.DEV || new URLSearchParams(location.search).get('dev') === '1'
}

/** Start distance for a dev-mode jump to stage `stageNumber` (counting from 1, as shown on screen). */
export function devStartDistance(stageNumber: number, config: Config): number {
  return Math.max(0, (stageNumber - 1) * config.stageLength - DEV_LEAD_IN)
}

/** The steering values a preset sets. */
export type Steering = Pick<Config, 'lateralAccel' | 'lateralDrag' | 'maxLateralVelocity'>

/**
 * Steering presets to compare by feel. h16 is the default config; b4 is the faster
 * alternative from the steering hillclimb (stage 2 about 14 points lower with the bot).
 */
export const STEERING_PRESETS = {
  h16: { lateralAccel: defaultConfig.lateralAccel, lateralDrag: defaultConfig.lateralDrag, maxLateralVelocity: defaultConfig.maxLateralVelocity },
  b4: { lateralAccel: 300, lateralDrag: 420, maxLateralVelocity: 14 },
} as const satisfies Record<string, Steering>
type PresetName = keyof typeof STEERING_PRESETS
const PRESET_NAMES = Object.keys(STEERING_PRESETS) as PresetName[]

export interface DevModeActions {
  /** Restarts the run at a distance, keeping the seed. */
  restartAt(distance: number): void
  /** Picks a new random seed for later jumps. */
  newSeed(): void
  /** Switches the steering of the current run and of later runs. */
  setSteering(steering: Steering): void
}

export interface DevMode {
  /** Refreshes the readout from the run being shown. */
  update(run: RunState): void
}

/**
 * Shows a "DEV" label with a readout of the run. Keys: 1–6 restart the run at a stage on the
 * same seed; N switches to a new random seed for later jumps, so a tally isn't inflated by
 * learning one field; T toggles the steering preset (h16 / b4) on the current run. Each
 * preset keeps its own tally of jumps per stage and how many reached the stage's end.
 */
export function createDevMode(container: HTMLElement, config: Config, actions: DevModeActions): DevMode {
  const readout = document.createElement('p')
  readout.className = 'dev-readout'
  container.append(readout)

  let preset: PresetName = 'h16'
  const tallies = Object.fromEntries(
    PRESET_NAMES.map((name) => [name, { attempts: STAGE_KEYS.map(() => 0), survived: STAGE_KEYS.map(() => 0) }]),
  ) as Record<PresetName, { attempts: number[]; survived: number[] }>
  /** The current attempt: which stage (from 1) under which preset, until it reaches that stage's end or a new jump starts. */
  let attempt: { stage: number; preset: PresetName } | undefined

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (event.code === 'KeyN') {
      actions.newSeed()
      return
    }
    if (event.code === 'KeyT') {
      preset = PRESET_NAMES[(PRESET_NAMES.indexOf(preset) + 1) % PRESET_NAMES.length]
      actions.setSteering(STEERING_PRESETS[preset])
      attempt = undefined // an attempt that switched steering part-way counts for neither preset
      return
    }
    const stageNumber = STAGE_KEYS.indexOf(event.code) + 1
    if (stageNumber === 0) return
    tallies[preset].attempts[stageNumber - 1]++
    attempt = { stage: stageNumber, preset }
    actions.restartAt(devStartDistance(stageNumber, config))
  })

  let shown = ''
  return {
    update(run) {
      if (attempt && !run.crashed && run.distance >= attempt.stage * run.config.stageLength) {
        tallies[attempt.preset].survived[attempt.stage - 1]++
        attempt = undefined
      }
      const stage = stageAt(run.distance, run.config)
      const { attempts, survived } = tallies[preset]
      const tally = attempts.map((n, i) => `${i + 1}: ${survived[i]}/${n}`).join('  ')
      const text =
        `DEV  ·  Stage ${stage.index + 1}  ·  distance ${run.distance.toFixed(0)}` +
        `  ·  speed ${run.speed.toFixed(1)}  ·  density ${stageDensity(stage.index, run.config).toFixed(2)}` +
        `  ·  seed ${run.seed}\nsteering ${preset} (T to switch)  ·  reached the end / jumps  ·  ${tally}`
      if (text !== shown) readout.textContent = shown = text // skip redundant DOM writes
    },
  }
}
