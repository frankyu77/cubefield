import { stageAt, stageDensity, type Config, type RunState } from '../sim/index.ts'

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

export interface DevMode {
  /** Refreshes the readout from the run being shown. */
  update(run: RunState): void
}

/**
 * Shows a "DEV" label with a readout of the run, and restarts the run at a stage when 1–6
 * is pressed (`restartAt` gets the start distance; the caller keeps the seed). N switches
 * to a new random seed for later jumps (`newSeed`), so a tally isn't inflated by learning
 * one field. A tally counts, per stage, the jumps to it and how many reached its end.
 */
export function createDevMode(
  container: HTMLElement,
  config: Config,
  restartAt: (distance: number) => void,
  newSeed: () => void,
): DevMode {
  const readout = document.createElement('p')
  readout.className = 'dev-readout'
  container.append(readout)

  const attempts = STAGE_KEYS.map(() => 0)
  const survived = STAGE_KEYS.map(() => 0)
  /** The stage (from 1) the current attempt is for, until it reaches that stage's end or a new jump starts. */
  let attempt: number | undefined

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (event.code === 'KeyN') {
      newSeed()
      return
    }
    const stageNumber = STAGE_KEYS.indexOf(event.code) + 1
    if (stageNumber === 0) return
    attempts[stageNumber - 1]++
    attempt = stageNumber
    restartAt(devStartDistance(stageNumber, config))
  })

  let shown = ''
  return {
    update(run) {
      if (attempt !== undefined && !run.crashed && run.distance >= attempt * run.config.stageLength) {
        survived[attempt - 1]++
        attempt = undefined
      }
      const stage = stageAt(run.distance, run.config)
      const tally = attempts.map((n, i) => `${i + 1}: ${survived[i]}/${n}`).join('  ')
      const text =
        `DEV  ·  Stage ${stage.index + 1}  ·  distance ${run.distance.toFixed(0)}` +
        `  ·  speed ${run.speed.toFixed(1)}  ·  density ${stageDensity(stage.index, run.config).toFixed(2)}` +
        `  ·  seed ${run.seed}\nreached the end / jumps  ·  ${tally}`
      if (text !== shown) readout.textContent = shown = text // skip redundant DOM writes
    },
  }
}
