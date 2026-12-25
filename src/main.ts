import './style.css'
import { createFixedClock } from './game/clock.ts'
import { createDevMode, isDevModeEnabled } from './game/dev-mode.ts'
import { createKeyboard } from './game/keyboard.ts'
import { cssColor, STAGE_PALETTES } from './render/palettes.ts'
import { createStageTitle } from './render/stage-title.ts'
import { createView } from './render/view.ts'
import { createRun, defaultConfig, step } from './sim/index.ts'

// The page background is the first stage's sky; palettes.ts is its only source.
document.documentElement.style.setProperty('--sky', cssColor(STAGE_PALETTES[0].sky))

/** Longest frame the clock will count; see createFixedClock. */
const MAX_FRAME_MS = 250

let config = defaultConfig
// Choosing a seed is the one place randomness is allowed; the simulation itself is pure.
let seed = Math.floor(Math.random() * 0x1_0000_0000)

let previous = createRun(seed, config)
let current = previous

/** Starts the run again on the same seed at `distance` (dev mode only; normal play starts at 0). */
function restartAt(distance: number) {
  previous = current = createRun(seed, config, { distance })
}

/** Explains a browser that can't start WebGL, instead of leaving a blank page. */
function showWebGLUnavailable() {
  const notice = document.createElement('p')
  notice.className = 'notice'
  notice.setAttribute('role', 'alert')
  notice.textContent =
    "Driftfield needs WebGL, and this browser couldn't start it. " +
    'Turn on hardware acceleration in your browser settings, or try another browser.'
  document.body.append(notice)
}

let view: ReturnType<typeof createView>
try {
  view = createView(document.body)
} catch (error) {
  showWebGLUnavailable()
  throw error // keep the original error in the console for anyone debugging
}

const clock = createFixedClock(config.stepSeconds * 1000, MAX_FRAME_MS)
const keyboard = createKeyboard(window)
const stageTitle = createStageTitle(document.body)
const devMode = isDevModeEnabled()
  ? createDevMode(document.body, config, {
      restartAt,
      newSeed() {
        seed = Math.floor(Math.random() * 0x1_0000_0000)
      },
      setSteering(steering) {
        // Dev mode only: change steering on the run in progress and on later runs.
        config = { ...config, ...steering }
        previous = { ...previous, config: { ...previous.config, ...steering } }
        current = { ...current, config: { ...current.config, ...steering } }
      },
    })
  : undefined

let lastFrameAt: number | undefined
// While the tab is hidden no frames run; start timing afresh on return so the
// first frame back doesn't count the time away (even capped, that is a visible jump).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') lastFrameAt = undefined
})
function frame(now: number) {
  const { steps, alpha } = clock.advance(lastFrameAt === undefined ? 0 : now - lastFrameAt)
  lastFrameAt = now
  for (let i = 0; i < steps && !current.crashed; i++) {
    previous = current
    const result = step(current, keyboard.input())
    current = result.state
    for (const event of result.events) if (event.type === 'stageStart') stageTitle.show(event.stage)
  }
  // A crash freezes the run where it happened; reloading the page starts a new one.
  view.draw(previous, current, current.crashed ? 1 : alpha)
  devMode?.update(current)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
