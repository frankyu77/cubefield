import { defaultConfig, type Config } from './config.ts'

/** Where a distance falls among the stages. */
export interface StagePosition {
  /** Stage number counting from 0; it keeps rising after the last hand-picked stage. */
  readonly index: number
  /** Which hand-picked stage's colours apply: cycles back to 0 after the last. */
  readonly palette: number
  /** How far the colours have blended in, from 0 at the stage's start to 1 after its blend length. */
  readonly progress: number
}

export function stageAt(
  distance: number,
  config: Pick<Config, 'stageLength' | 'stageBlendLength' | 'stageDensities'> = defaultConfig,
): StagePosition {
  const index = Math.max(0, Math.floor(distance / config.stageLength))
  const intoStage = distance - index * config.stageLength
  return {
    index,
    palette: index % config.stageDensities.length,
    progress: Math.min(1, Math.max(0, intoStage / config.stageBlendLength)),
  }
}

/** The share of cells holding a cube in a stage: its hand-picked density, never above the cap, and the cap itself after the last hand-picked stage. */
export function stageDensity(index: number, config: Pick<Config, 'stageDensities' | 'densityCap'>): number {
  const { stageDensities, densityCap } = config
  return index < stageDensities.length ? Math.min(stageDensities[index], densityCap) : densityCap
}
