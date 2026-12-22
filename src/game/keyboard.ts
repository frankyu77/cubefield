import type { Input } from '../sim/index.ts'

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA'])
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD'])

export interface Keyboard {
  /** The steering input right now: read once per simulation step. */
  input(): Input
  dispose(): void
}

/** Tracks the steering keys held on `target`. Holding both directions steers neither way. */
export function createKeyboard(target: Window): Keyboard {
  const held = new Set<string>()

  const onKeyDown = (event: KeyboardEvent) => {
    if (!LEFT_KEYS.has(event.code) && !RIGHT_KEYS.has(event.code)) return
    // A modified press is a browser shortcut (Cmd+D, Ctrl+A…), not steering. On macOS no
    // keyup arrives for keys released while Cmd is held, so tracking it would stick the key.
    if (event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault() // arrow keys would otherwise scroll the page
    held.add(event.code)
  }
  const onKeyUp = (event: KeyboardEvent) => held.delete(event.code)
  // A key released while the window is unfocused never sends keyup; forget everything instead.
  const onBlur = () => held.clear()

  target.addEventListener('keydown', onKeyDown)
  target.addEventListener('keyup', onKeyUp)
  target.addEventListener('blur', onBlur)

  return {
    input() {
      const left = [...held].some((code) => LEFT_KEYS.has(code))
      const right = [...held].some((code) => RIGHT_KEYS.has(code))
      return left === right ? 'none' : left ? 'left' : 'right'
    },
    dispose() {
      target.removeEventListener('keydown', onKeyDown)
      target.removeEventListener('keyup', onKeyUp)
      target.removeEventListener('blur', onBlur)
    },
  }
}
