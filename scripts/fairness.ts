/**
 * Fairness evidence for the field (ADR 0001, #7), using the search in src/fairness/.
 *
 *   npm run test:fairness   worst case (top speed, densest stage) over 1,000 seeds, then each
 *                           stage at its density and the fastest speed reached in it over 200
 *                           seeds; every case must reach 99.5%. Prints failing seeds; exits 1
 *                           if any case falls short.
 *   npm run calibrate       pass rate at top speed for densities 5% to 40% in 1% steps (200
 *                           seeds each), the highest density that passes with every lower one
 *                           passing too, and the fairness ceiling one step below it.
 *
 * Options: --seeds <n> overrides the seed count of every case.
 */
import { fairnessConfig, pathExists } from '../src/fairness/search.ts'
import { createRun, defaultConfig, stageDensity, type Config } from '../src/sim/index.ts'
import { isMainThread, runInWorkers, serveJobs } from './worker-pool.ts'

const THRESHOLD = 0.995
const WORST_CASE_SEEDS = 1000
const STAGE_SEEDS = 200
const CALIBRATION_SEEDS = 200
/** Calibration densities, in whole percent. */
const CALIBRATION_FROM_PERCENT = 5
const CALIBRATION_TO_PERCENT = 40
const FAILING_SEEDS_SHOWN = 20

interface Case {
  readonly label: string
  readonly density: number
  readonly speed: number
  readonly seeds: number
}

interface Outcome extends Case {
  readonly rate: number
  readonly failing: readonly number[]
}

interface SeedJob {
  readonly caseIndex: number
  readonly seed: number
}

interface Shared {
  readonly cases: readonly Case[]
  readonly config: Config
}

/** Runs every case's seeds 1..n across worker threads and gathers each case's pass rate. */
async function runCases(cases: readonly Case[]): Promise<Outcome[]> {
  const jobs = cases.flatMap((testCase, caseIndex) => Array.from({ length: testCase.seeds }, (_, i): SeedJob => ({ caseIndex, seed: i + 1 })))
  const { results } = await runInWorkers<SeedJob, Shared, boolean>(new URL(import.meta.url), jobs, { cases, config: defaultConfig })
  return cases.map((testCase, caseIndex) => {
    const failing = jobs.filter((job, i) => job.caseIndex === caseIndex && !results[i]).map((job) => job.seed)
    return { ...testCase, rate: 1 - failing.length / testCase.seeds, failing }
  })
}

function report(outcome: Outcome): string {
  const percent = (outcome.rate * 100).toFixed(1).padStart(5)
  const verdict = outcome.rate >= THRESHOLD ? 'pass' : 'FAIL'
  const shown = outcome.failing.slice(0, FAILING_SEEDS_SHOWN).join(' ')
  const more = outcome.failing.length > FAILING_SEEDS_SHOWN ? ` … (${outcome.failing.length} in all)` : ''
  const failing = outcome.failing.length > 0 ? `  failing seeds: ${shown}${more}` : ''
  return `${outcome.label.padEnd(32)} density ${outcome.density.toFixed(3)}  speed ${outcome.speed.toFixed(1).padStart(5)}  ${String(outcome.seeds).padStart(4)} seeds  ${percent}%  ${verdict}${failing}`
}

async function testFairness(seedsOverride?: number) {
  const config = defaultConfig
  const stages = config.stageDensities.map((_, i): Case => ({
    label: `stage ${i + 1}`,
    density: stageDensity(i, config),
    // Speed only rises, so the fastest a stage gets is at its end.
    speed: createRun(0, config, { distance: (i + 1) * config.stageLength }).speed,
    seeds: seedsOverride ?? STAGE_SEEDS,
  }))
  const worst: Case = {
    label: 'worst case (top speed, densest)',
    density: Math.max(config.densityCap, ...stages.map((stage) => stage.density)),
    speed: config.topSpeed,
    seeds: seedsOverride ?? WORST_CASE_SEEDS,
  }
  const outcomes = await runCases([worst, ...stages])
  for (const outcome of outcomes) console.log(report(outcome))
  const short = outcomes.filter((outcome) => outcome.rate < THRESHOLD)
  console.log(short.length === 0 ? `\nAll cases reach ${THRESHOLD * 100}%.` : `\n${short.length} case(s) below ${THRESHOLD * 100}%.`)
  if (short.length > 0) process.exitCode = 1
}

async function calibrate(seedsOverride?: number) {
  const percents = Array.from({ length: CALIBRATION_TO_PERCENT - CALIBRATION_FROM_PERCENT + 1 }, (_, i) => CALIBRATION_FROM_PERCENT + i)
  const outcomes = await runCases(
    percents.map((percent) => ({ label: `density ${percent}%`, density: percent / 100, speed: defaultConfig.topSpeed, seeds: seedsOverride ?? CALIBRATION_SEEDS })),
  )
  for (const outcome of outcomes) console.log(report(outcome))
  const firstFail = outcomes.findIndex((outcome) => outcome.rate < THRESHOLD)
  if (firstFail === 0) {
    console.log(`\nNo density passes; the lowest tried is ${percents[0]}%.`)
    process.exitCode = 1
    return
  }
  const highest = firstFail === -1 ? percents[percents.length - 1] : percents[firstFail - 1]
  console.log(`\nHighest passing density (every lower one passes too): ${highest / 100}`)
  console.log(`Fairness ceiling, one step below: ${(highest - 1) / 100}   (configured: ${defaultConfig.fairnessCeiling})`)
}

serveJobs<SeedJob, Shared, boolean>(({ caseIndex, seed }, { cases, config }) => {
  const testCase = cases[caseIndex]
  return pathExists(seed, fairnessConfig(config, testCase.density, testCase.speed))
})

if (isMainThread) {
  const args = process.argv.slice(2)
  const seedsAt = args.indexOf('--seeds')
  const seeds = seedsAt >= 0 ? Number(args[seedsAt + 1]) : undefined
  if (args[0] === 'calibrate') await calibrate(seeds)
  else await testFairness(seeds)
}
