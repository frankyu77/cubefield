import { describe, expect, it } from 'vitest'
import { defaultConfig, stageAt } from '../sim/index.ts'
import { STAGE_PALETTES } from './palettes.ts'

describe('stage palettes', () => {
  // Value: protects=every hand-picked stage having exactly one palette; fails_when=a stage or palette is added without the other, so colours drift out of step; why_new=nothing ties the two lists; seam=none; no_claim=how the colours look
  it('has one palette per hand-picked stage', () => {
    expect(STAGE_PALETTES.length).toBe(defaultConfig.stageDensities.length)
  })

  it('gives every stage a palette that exists, including after the cycle', () => {
    for (let d = 0; d < 20000; d += 1000) expect(STAGE_PALETTES[stageAt(d).palette]).toBeDefined()
  })
})
