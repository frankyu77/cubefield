/**
 * The part of the field the player can see, shared by the view (which draws it) and the
 * dev bot (which plays with only what a player could see). No Three.js here, so Node can
 * import it.
 */

/** How many cell rows ahead of the ship are drawn, and how many behind (still on screen past the ship). */
export const ROWS_AHEAD = 60
export const ROWS_BEHIND = 2
/** How many cell columns are drawn to each side of the ship. */
export const COLUMNS_EACH_SIDE = 20

/**
 * Sideways fade: the field is only drawn COLUMNS_EACH_SIDE cells to each side, but the
 * camera sees much wider. Cubes and ground fade into the sky colour from this fraction of
 * that half-width, and are fully faded at its edge, so the visible field is exactly the
 * drawn one (ADR 0001's visible width) and cubes never pop in at the sides.
 */
export const SIDE_FADE_START_FRACTION = 0.55

/** Half-width around the ship, in world units, that is fully visible (before the side fade begins). */
export const fullyVisibleHalfWidth = (cellSize: number) => SIDE_FADE_START_FRACTION * COLUMNS_EACH_SIDE * cellSize
