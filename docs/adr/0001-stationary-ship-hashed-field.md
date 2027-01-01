# Stationary ship, hashed field

The ship stays at depth 0 and moves only sideways, while the field streams toward it. Distance is a separate number, so coordinates stay small however long a run lasts. The field is never spawned. Whether a cell holds a cube, and where in the cell it sits, is a pure function of `hash(seed, cellX, cellZ)` checked against the current stage's density. The same seed therefore gives the same field, whatever the frame rate, timing or order of play. This is what makes seeded tests, shared seeds and future input replays possible.

## Considered Options

- **Ship flies forward through a still field.** Rejected: positions grow without limit over a long run and lose floating-point precision.
- **Random spawning along a spawn line, with side walls.** Rejected: the field would depend on spawn order and timing, and walls conflict with the endless sideways field.

## Consequences

- No cell can depend on its neighbours, so generation can't guarantee a way through. Fairness is measured instead: a test runs a reachability search over many seeds at top speed and maximum density, and a fairness ceiling is calibrated against it. The density stages actually use is chosen for play (with a playability bot) and must stay at or under that ceiling; the two are separate so calibration can't make the game denser than play-testing allows. The search is limited to the fully visible width around the ship's start (where the view's side fade begins, 11 cells either way), because a path through gaps the player can't see isn't fair.
- **Known limitation:** the search knows the whole stretch ahead, but the player sees only about 60 cells ahead. A path the search finds may need foresight no player has. This is covered only partly, by setting the ceiling one step below the highest density that passes, and by keeping play densities well under it.
- Anything that reads the field (rendering, collision, the fairness search) asks for cells by coordinates and never stores a list of cubes.
