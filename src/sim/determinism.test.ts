import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRun, cubeAt, defaultConfig, step, type Input, type RunState } from './index.ts'

/** A fixed, varied input sequence: weaves left and right with pauses. */
function inputAt(i: number): Input {
  const phase = Math.floor(i / 20) % 4
  return phase === 0 ? 'left' : phase === 2 ? 'right' : 'none'
}

function play(seed: number, steps: number): RunState {
  let run = createRun(seed, defaultConfig)
  for (let i = 0; i < steps; i++) run = step(run, inputAt(i)).state
  return run
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze)
    Object.freeze(value)
  }
  return value
}

afterEach(() => vi.restoreAllMocks())

describe('determinism', () => {
  it('gives identical runs for the same seed and inputs', () => {
    expect(play(2024, 900)).toEqual(play(2024, 900))
  })

  it('gives different fields for different seeds', () => {
    let differences = 0
    for (let cz = 40; cz < 60; cz++) {
      for (let cx = -10; cx < 10; cx++) {
        if ((cubeAt(1, cx, cz, defaultConfig) === null) !== (cubeAt(2, cx, cz, defaultConfig) === null)) differences++
      }
    }
    expect(differences).toBeGreaterThan(20)
  })

  it('never calls Math.random', () => {
    vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random called')
    })
    expect(() => play(7, 900)).not.toThrow()
  })
})

describe('step', () => {
  it('does not change the state it is given', () => {
    const before = deepFreeze(play(3, 200))
    const snapshot = structuredClone(before)
    for (const input of ['left', 'none', 'right'] as const) step(before, input)
    expect(before).toEqual(snapshot)
  })
})

describe('simulation module', () => {
  it('imports neither Three.js nor the DOM', () => {
    const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(sources).length).toBeGreaterThan(0)
    for (const [file, source] of Object.entries(sources)) {
      expect(source, file).not.toMatch(/from ['"]three/)
      expect(source, file).not.toMatch(/\b(document|window)\./)
    }
  })
})
