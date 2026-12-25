/**
 * Dev tool: measures how playable each stage is by letting a bot play it through the
 * real simulation (createRun / step), many seeds per stage.
 *
 *   npm run bot -- [--seeds 200] [--stages 1-6] [--bots human,perfect] [--config '{"topSpeed":90}']
 *                  [--human '{"delaySteps":0}']   (override the human bot, to find which limit matters)
 *
 * Two bots separate an unfair field from a too-fast one:
 * - human: sees only the visible window (rows ahead, and sideways only up to where the
 *   side fade begins), remembers cells it has seen, and its inputs land 9 steps (150 ms)
 *   after it chooses them.
 * - perfect: knows every cell and reacts instantly. It searches the whole stage up front
 *   through the real step, so it survives whenever any path gets through (up to its beam
 *   width), which separates an unfair field from a too-fast one.
 * A stage starts at dev mode's start distance for it and counts as survived when the run
 * reaches the end of that stage. Seeds are 1..N, so every run is reproducible.
 */
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { devStartDistance } from '../src/game/dev-mode.ts'
import { ROWS_AHEAD, ROWS_BEHIND, fullyVisibleHalfWidth } from '../src/render/visible-window.ts'
import { createRun, cubeAt, defaultConfig, pathHitsCube, step, type Config, type Input, type RunState } from '../src/sim/index.ts'

type BotName = 'human' | 'perfect'

/** The human bot's limits. It re-plans once per move (planStepMultiple steps), so its inputs land delaySteps to delaySteps + planStepMultiple - 1 steps after it sees what it reacts to. */
interface HumanLimits {
  /** Steps between choosing an input and it taking effect. */
  readonly delaySteps: number
  /** How far ahead, in seconds, each plan looks. */
  readonly horizonSeconds: number
  /** Whether it knows every cell, or only those it has seen (for experiments). */
  readonly seesAll: boolean
  /** Clearance it keeps from cubes when planning, on top of the ship's hitbox (units). */
  readonly marginUnits: number
  /** Plans move in steps this many simulation steps long (1 = the game's own steps). */
  readonly planStepMultiple: number
  /** Each plan keeps at most this many distinct states per planning step. */
  readonly planBeamWidth: number
  /**
   * Timing slop: each change of key takes effect a random 0 to slopSteps steps late, and the
   * bot doesn't know by how much; it plans from where it saw itself delaySteps ago plus the
   * keys it meant to press. 0 means perfect control, under which the delay costs nothing.
   */
  readonly slopSteps: number
}

/**
 * The default human model: keys land 0–1 steps (0–17 ms) late, and it keeps 0.3 units of
 * clearance. Not yet calibrated against real play; with no slop (perfect control) the
 * delay costs nothing and stages look far easier than they feel.
 */
let HUMAN: HumanLimits = { delaySteps: 9, horizonSeconds: 1.5, seesAll: false, marginUnits: 0.3, planStepMultiple: 4, planBeamWidth: 40, slopSteps: 1 }

/** A small deterministic random source (mulberry32), so each seed's slop is reproducible. */
function randomSource(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000
  }
}

/** The perfect bot keeps at most this many distinct states per step of its search. */
const BEAM_WIDTH = 400
/** States closer than this sideways (units) and in sideways velocity (units/s) count as one. */
const MERGE_X = 0.25
const MERGE_VELOCITY = 0.5

/** First inputs tried each step, in tie-break order (holding still wins a tie). */
const FIRST_INPUTS: readonly Input[] = ['none', 'left', 'right']

interface Job {
  readonly stage: number
  readonly seed: number
  readonly bot: BotName
}
interface JobResult extends Job {
  readonly survived: boolean
  /** How far into the stage the run got, from the stage's boundary. */
  readonly reached: number
  /** Human: steps on which it steered left or right. Perfect: states its search explored. The work done. */
  readonly steered: number
  /** Human only: how often the pressed key changed, per second of play. */
  readonly keysPerSecond: number
}

const cellKey = (cellX: number, cellZ: number) => cellZ * 65536 + (cellX + 32768)

/** Adds every cell the human bot can see from this state to `known`. */
function observe(run: RunState, known: Set<number>): void {
  const { cellSize } = run.config
  const halfWidth = fullyVisibleHalfWidth(cellSize)
  const firstRow = Math.floor(run.distance / cellSize) - ROWS_BEHIND
  const firstColumn = Math.floor((run.shipX - halfWidth) / cellSize)
  const lastColumn = Math.floor((run.shipX + halfWidth) / cellSize)
  for (let cz = firstRow; cz <= firstRow + ROWS_BEHIND + ROWS_AHEAD; cz++) {
    for (let cx = firstColumn; cx <= lastColumn; cx++) known.add(cellKey(cx, cz))
  }
}

/** Whether the ship's move from `from` to `to` touches a cube the bot knows about. */
function hitsKnownCube(run: RunState, from: RunState, to: RunState, knows: (cellX: number, cellZ: number) => boolean, margin: number): boolean {
  const { cellSize } = run.config
  const shipRadius = run.config.shipRadius + margin
  const firstX = Math.floor((Math.min(from.shipX, to.shipX) - shipRadius) / cellSize)
  const lastX = Math.floor((Math.max(from.shipX, to.shipX) + shipRadius) / cellSize)
  const firstZ = Math.floor((Math.min(from.distance, to.distance) - shipRadius) / cellSize)
  const lastZ = Math.floor((Math.max(from.distance, to.distance) + shipRadius) / cellSize)
  for (let cz = firstZ; cz <= lastZ; cz++) {
    for (let cx = firstX; cx <= lastX; cx++) {
      if (!knows(cx, cz)) continue
      const cube = cubeAt(run.seed, cx, cz, run.config)
      if (cube && pathHitsCube({ x: from.shipX, z: from.distance }, { x: to.shipX, z: to.distance }, shipRadius, cube)) return true
    }
  }
  return false
}

/**
 * Merges items whose states are nearly the same sideways position and velocity, then keeps
 * at most `width` of them spread evenly across the width, so every gap stays explored.
 */
function mergeAndSpread<T>(items: readonly T[], stateOf: (item: T) => RunState, width: number, better?: (a: T, b: T) => boolean): T[] {
  const merged = new Map<string, T>()
  for (const item of items) {
    const state = stateOf(item)
    const key = `${Math.round(state.shipX / MERGE_X)},${Math.round(state.shipVelocityX / MERGE_VELOCITY)}`
    const existing = merged.get(key)
    if (!existing || (better && better(item, existing))) merged.set(key, item)
  }
  let kept = [...merged.values()]
  if (kept.length > width) {
    kept.sort((a, b) => stateOf(a).shipX - stateOf(b).shipX)
    kept = Array.from({ length: width }, (_, i) => kept[Math.floor((i * kept.length) / width)])
  }
  return kept
}

/** A planning node: where a sequence of moves leads, the moves that led there, and how many key changes they need. */
interface PlanNode {
  readonly state: RunState
  readonly moves: readonly Input[]
  readonly changes: number
}

/**
 * Chooses the human bot's line: a sequence of moves (each one input held for
 * planStepMultiple real steps, run through the real step so a plan is exact), searched over
 * the plan horizon against known cubes only. The previous line, re-checked against what the
 * bot now knows and extended by one move, is kept unless a fresh search gets further: a
 * player commits to a line instead of re-deciding from scratch, and a pruned search would
 * otherwise lose a line it found a moment ago. Like a player, it prefers lines that change
 * keys least: a tap-heavy line is fragile once timing slop is in play.
 */
function chooseLine(
  seen: RunState,
  intendedSince: readonly Input[],
  previous: readonly Input[],
  kind: HumanLimits,
  knows: (cellX: number, cellZ: number) => boolean,
): Input[] {
  const lastMeant = intendedSince.at(-1) ?? 'none'
  const extend = (node: PlanNode, input: Input, state: RunState): PlanNode => ({
    state,
    moves: [...node.moves, input],
    changes: node.changes + (input !== (node.moves.at(-1) ?? lastMeant) ? 1 : 0),
  })
  const run = seen
  // Ship movement comes from the real step on an empty copy of the field; collisions are checked
  // separately against known cubes only, so the bot can't use cubes it hasn't seen.
  const physics: Config = { ...run.config, stageDensities: [0], densityCap: 0 }
  // Where the bot believes the next move will start: what it last saw of itself, moved on by
  // the keys it meant to press since then and those already queued (it can't see its own slop).
  let origin: RunState = { ...seen, config: physics, crashed: false }
  for (const input of intendedSince) origin = step(origin, input).state
  const horizon = Math.max(1, Math.round(kind.horizonSeconds / (physics.stepSeconds * kind.planStepMultiple)))
  const move = (from: RunState, input: Input): RunState | undefined => {
    let state = from
    for (let i = 0; i < kind.planStepMultiple; i++) {
      const next = step(state, input).state
      if (hitsKnownCube(run, state, next, knows, kind.marginUnits)) return undefined
      state = next
    }
    return state
  }

  // The previous line, re-checked against what the bot knows now, then extended to the horizon.
  let kept: PlanNode = { state: origin, moves: [], changes: 0 }
  for (const input of previous) {
    const next = move(kept.state, input)
    if (!next) break
    kept = extend(kept, input, next)
  }
  while (kept.moves.length === previous.length && kept.moves.length < horizon) {
    // Extend by holding the same key if that survives, else the first key that does.
    const held = kept.moves.at(-1) ?? lastMeant
    const order = [held, ...FIRST_INPUTS.filter((input) => input !== held)]
    const extension = order.map((input) => ({ input, state: move(kept.state, input) })).find((e) => e.state)
    if (!extension) break
    kept = extend(kept, extension.input, extension.state!)
  }
  if (kept.moves.length >= horizon) return [...kept.moves]

  // A fresh search, used only if it gets further than the previous line.
  let layer: PlanNode[] = [{ state: origin, moves: [], changes: 0 }]
  let furthest = layer[0]
  for (let depth = 0; depth < horizon; depth++) {
    const next = layer.flatMap((node) =>
      FIRST_INPUTS.flatMap((input) => {
        const state = move(node.state, input)
        return state ? [extend(node, input, state)] : []
      }),
    )
    if (next.length === 0) break
    layer = mergeAndSpread(next, (node) => node.state, kind.planBeamWidth, (a, b) => a.changes < b.changes)
    furthest = layer.reduce((best, node) => (node.changes < best.changes ? node : best))
  }
  return [...(furthest.moves.length > kept.moves.length ? furthest.moves : kept.moves)]
}

/** The human bot: follows its line, re-planning once per move from what it has seen, its inputs landing after its delay and slop. */
function playAsHuman(seed: number, start: number, end: number, config: Config): { run: RunState; steered: number; keysPerSecond: number } {
  let run = createRun(seed, config, { distance: start })
  const known = new Set<number>()
  const knows = HUMAN.seesAll ? () => true : (cellX: number, cellZ: number) => known.has(cellKey(cellX, cellZ))
  const random = randomSource(seed * 7919 + Math.round(start))
  // queue: keys the bot means to press on the coming steps. intended: keys it meant on past steps.
  const queue: Input[] = Array.from({ length: HUMAN.delaySteps }, () => 'none' as Input)
  const intended: Input[] = []
  const history: RunState[] = [run]
  let line: Input[] = []
  let pressed: Input = 'none'
  let switchAt = 0
  let steered = 0
  let keyChanges = 0
  while (!run.crashed && run.distance < end) {
    if (!HUMAN.seesAll) observe(history[Math.max(0, history.length - 1 - HUMAN.delaySteps)], known)
    // Once the queue is down to the delay, choose the next move: it lands after the delay.
    if (queue.length <= HUMAN.delaySteps) {
      const seenAt = Math.max(0, history.length - 1 - HUMAN.delaySteps)
      line = chooseLine(history[seenAt], [...intended.slice(seenAt), ...queue], line, HUMAN, knows)
      const next = line.shift() ?? 'none'
      for (let i = 0; i < HUMAN.planStepMultiple; i++) queue.push(next)
    }
    const meant = queue.shift()!
    intended.push(meant)
    // Slop: a change of key takes effect a random 0..slopSteps steps late.
    if (meant !== intended.at(-2) && intended.length > 1) switchAt = intended.length - 1 + Math.floor(random() * (HUMAN.slopSteps + 1))
    if (intended.length - 1 >= switchAt && pressed !== meant) {
      pressed = meant
      keyChanges++
    }
    if (pressed !== 'none') steered++
    run = step(run, pressed).state
    history.push(run)
  }
  return { run, steered, keysPerSecond: keyChanges / ((history.length - 1) * config.stepSeconds) }
}

/**
 * The perfect bot: searches every step of the stage through the real step, keeping up to
 * BEAM_WIDTH distinct states spread across the width. All states at one step share the
 * same distance (speed depends only on distance), so a step's states form one layer.
 * Returns the furthest layer reached; the stage is survived if any state reaches its end.
 */
function searchAsPerfect(seed: number, start: number, end: number, config: Config): { distance: number; survived: boolean; steered: number } {
  let layer: RunState[] = [createRun(seed, config, { distance: start })]
  let steered = 0
  while (layer.length > 0 && layer[0].distance < end) {
    const next: RunState[] = []
    for (const state of layer) {
      for (const input of FIRST_INPUTS) {
        const candidate = step(state, input).state
        if (!candidate.crashed) next.push(candidate)
      }
    }
    const states = mergeAndSpread(next, (state) => state, BEAM_WIDTH)
    if (states.length === 0) return { distance: layer[0].distance, survived: false, steered }
    steered += states.length
    layer = states
  }
  return { distance: layer[0].distance, survived: true, steered }
}

function playStage({ stage, seed, bot }: Job, config: Config): JobResult {
  const boundary = (stage - 1) * config.stageLength
  const start = devStartDistance(stage, config)
  const end = stage * config.stageLength
  if (bot === 'perfect') {
    const { distance, survived, steered } = searchAsPerfect(seed, start, end, config)
    return { stage, seed, bot, survived, reached: Math.max(0, distance - boundary), steered, keysPerSecond: 0 }
  }
  const { run, steered, keysPerSecond } = playAsHuman(seed, start, end, config)
  return { stage, seed, bot, survived: !run.crashed, reached: Math.max(0, run.distance - boundary), steered, keysPerSecond }
}

function parseArgs(argv: readonly string[]) {
  const get = (flag: string) => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const [firstStage, lastStage = firstStage] = (get('--stages') ?? '1-6').split('-').map(Number)
  return {
    seeds: Number(get('--seeds') ?? 200),
    stages: Array.from({ length: lastStage - firstStage + 1 }, (_, i) => firstStage + i),
    bots: (get('--bots') ?? 'human,perfect').split(',') as BotName[],
    overrides: JSON.parse(get('--config') ?? '{}') as Partial<Config>,
    human: JSON.parse(get('--human') ?? '{}') as Partial<HumanLimits>,
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const config: Config = { ...defaultConfig, ...args.overrides }
  const jobs: Job[] = []
  for (const stage of args.stages) for (const bot of args.bots) for (let seed = 1; seed <= args.seeds; seed++) jobs.push({ stage, seed, bot })

  const workers = Math.max(1, Math.min(availableParallelism() - 1, jobs.length))
  const started = Date.now()
  const chunks = Array.from({ length: workers }, (_, w) => jobs.filter((_, i) => i % workers === w))
  const results = (
    await Promise.all(
      chunks.map(
        (chunk) =>
          new Promise<JobResult[]>((resolve, reject) => {
            const worker = new Worker(new URL(import.meta.url), { workerData: { jobs: chunk, config, human: args.human } })
            worker.once('message', resolve)
            worker.once('error', reject)
          }),
      ),
    )
  ).flat()

  const errors = jobs.length - results.length
  console.log(`config overrides: ${JSON.stringify(args.overrides)}  human bot overrides: ${JSON.stringify(args.human)}`)
  console.log(`runs: ${results.length} of ${jobs.length}  errors: ${errors}  workers: ${workers}  time: ${((Date.now() - started) / 1000).toFixed(1)} s`)
  console.log('stage  bot      survived        95% CI        median reached (failures)   work per run   key changes/s')
  for (const stage of args.stages) {
    for (const bot of args.bots) {
      const rows = results.filter((r) => r.stage === stage && r.bot === bot)
      const n = rows.length
      const p = rows.filter((r) => r.survived).length / n
      const half = 1.96 * Math.sqrt((p * (1 - p)) / n)
      const failures = rows.filter((r) => !r.survived).map((r) => r.reached).sort((a, b) => a - b)
      const median = failures.length ? failures[Math.floor(failures.length / 2)].toFixed(0) : '-'
      const steered = (rows.reduce((sum, r) => sum + r.steered, 0) / n).toFixed(1)
      const keys = bot === 'human' ? (rows.reduce((sum, r) => sum + r.keysPerSecond, 0) / n).toFixed(1) : '-'
      console.log(
        `${String(stage).padEnd(6)} ${bot.padEnd(8)} ${(p * 100).toFixed(1).padStart(5)}%  (${n})   ±${(half * 100).toFixed(1).padStart(4)}%       ${median.padStart(5)}                       ${steered.padStart(9)}      ${keys}`,
      )
    }
  }
}

if (isMainThread) {
  await main()
} else {
  const { jobs, config, human } = workerData as { jobs: Job[]; config: Config; human: Partial<HumanLimits> }
  HUMAN = { ...HUMAN, ...human }
  parentPort!.postMessage(jobs.map((job) => playStage(job, config)))
}
