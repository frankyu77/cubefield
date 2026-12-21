import { describe, expect, it } from 'vitest'
import { cellAt } from './index.ts'

describe('cellAt', () => {
  it('gives the same answer for the same seed and cell', () => {
    for (let cx = -20; cx < 20; cx++) {
      for (let cz = 0; cz < 20; cz++) {
        expect(cellAt(1234, cx, cz, 0.3)).toEqual(cellAt(1234, cx, cz, 0.3))
      }
    }
  })

  it('fills about the density share of cells with a cube', () => {
    for (const density of [0.05, 0.2, 0.4]) {
      let filled = 0
      const total = 200 * 200
      for (let cx = -100; cx < 100; cx++) {
        for (let cz = 0; cz < 200; cz++) {
          if (cellAt(42, cx, cz, density) !== null) filled++
        }
      }
      expect(filled / total).toBeGreaterThan(density - 0.01)
      expect(filled / total).toBeLessThan(density + 0.01)
    }
  })

  it('never fills a cell at density 0 and always fills it at density 1', () => {
    for (let cx = -10; cx < 10; cx++) {
      for (let cz = 0; cz < 10; cz++) {
        expect(cellAt(7, cx, cz, 0)).toBeNull()
        expect(cellAt(7, cx, cz, 1)).not.toBeNull()
      }
    }
  })

  it('places each cube at an offset inside its cell', () => {
    for (let cx = -50; cx < 50; cx++) {
      for (let cz = 0; cz < 50; cz++) {
        const cube = cellAt(99, cx, cz, 1)!
        for (const o of [cube.offsetX, cube.offsetZ]) {
          expect(o).toBeGreaterThanOrEqual(0)
          expect(o).toBeLessThan(1)
        }
      }
    }
  })

  it('gives a different field for a different seed', () => {
    let differences = 0
    for (let cx = -20; cx < 20; cx++) {
      for (let cz = 0; cz < 20; cz++) {
        if ((cellAt(1, cx, cz, 0.3) === null) !== (cellAt(2, cx, cz, 0.3) === null)) differences++
      }
    }
    expect(differences).toBeGreaterThan(100)
  })
})
