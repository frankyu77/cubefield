/** One stage's colours. The sky colour is also the fog and the side-fade colour. */
export interface Palette {
  readonly sky: number
  readonly ground: number
  readonly cube: number
}

/**
 * The six hand-picked stage palettes, in stage order; later stages cycle from the
 * first (see stageAt). Skies stay dark so the teal ship always stands out, and no
 * cube colour is close to the ship's. This is the single source of the sky colour:
 * the page background takes the first stage's sky from here at startup.
 */
export const STAGE_PALETTES: readonly Palette[] = [
  { sky: 0x0b1026, ground: 0x1a2350, cube: 0xff7a59 }, // dusk indigo, coral cubes
  { sky: 0x071c1b, ground: 0x0f3532, cube: 0xffd166 }, // deep sea, amber cubes
  { sky: 0x1d0a12, ground: 0x3a1422, cube: 0xf4f1de }, // ember, bone-white cubes
  { sky: 0x150b26, ground: 0x2a1747, cube: 0x8be9fd }, // violet, ice-blue cubes
  { sky: 0x0a170d, ground: 0x15301c, cube: 0xff4f79 }, // forest, rose cubes
  { sky: 0x181b22, ground: 0x313744, cube: 0xffb703 }, // steel, gold cubes
]

/** CSS form of a colour, for the page background. */
export const cssColor = (color: number) => `#${color.toString(16).padStart(6, '0')}`
