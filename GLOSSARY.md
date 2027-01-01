# Driftfield

An endless arcade game: the player steers a ship sideways to dodge cubes streaming toward it, at a speed that rises to a top speed, for as long as they can.

## The world

**Ship**:
The player's craft. It moves only sideways and never moves forward or back.
_Avoid_: Player, car, plane

**Tilt**:
How far the ship leans to one side. It follows the ship's sideways velocity. The view tilts the horizon the same way, more gently.
_Avoid_: Roll, bank, lean

**Cube**:
A single obstacle in the field. Touching one ends the run.
_Avoid_: Block, obstacle, box

**Field**:
The endless plane of cubes that streams toward the ship. It has no sides, and its layout is fully determined by the seed.
_Avoid_: Map, level, track, world

**Cell**:
One square of the field's endless grid. A cell holds at most one cube, placed somewhere inside it.
_Avoid_: Tile, slot, chunk

**Density**:
The share of cells that hold a cube. It is set by the stage and has a cap, and it never goes above the fairness ceiling.
_Avoid_: Difficulty, spawn rate

**Fairness ceiling**:
The highest density at which the field still leaves a way through for almost every seed, measured at top speed. No stage is denser.
_Avoid_: Max density, difficulty cap

## A run

**Run**:
One attempt, from the start until the crash.
_Avoid_: Game, round, session, life

**Stage**:
A stretch of a run, beginning at a fixed distance, with its own colours and cube density.
_Avoid_: Level, zone, phase, wave

**Opening**:
The stretch at the start of a run that holds no cubes.
_Avoid_: Grace period, safe zone, warm-up

**Distance**:
How far the field has streamed past the ship since the run began.
_Avoid_: Position, progress

**Speed**:
How fast the field streams toward the ship. It depends only on distance: it rises from 40 to a top speed of 100, reached by 6000 units, and stays there.
_Avoid_: Velocity (reserved for the ship's sideways movement)

**Crash**:
The moment the ship touches a cube. It ends the run.
_Avoid_: Death, game over, collision (the check, not the event)

## Scoring

**Score**:
The distance of a run, rounded down to a whole number.
_Avoid_: Points

**Best**:
The highest score on this device.
_Avoid_: High score, record

**Seed**:
The number that determines a run's whole field. Two runs with the same seed have the same field.
_Avoid_: Map ID, level code

## Development

**Dev mode**:
A developer-only way to play: number keys restart the run at a chosen stage on the same seed, and a readout shows the run's stage, distance, speed and density. Off in normal play.
_Avoid_: Debug mode, cheat mode, level select
