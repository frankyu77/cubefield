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
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fairnessConfig, passRate } from '../src/fairness/search.ts'
import { createRun, defaultConfig, stageDensity, type Config } from '../src/sim/index.ts'

const THRESHOLD = 0.995
const CALIBRATION_STEP = 0.01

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

/** Runs each case's seeds across worker threads and gathers the pass rates. */
async function runCases(cases: readonly Case[]): Promise<Outcome[]> {
  const jobs = cases.flatMap((c, caseIndex) => Array.from({ length: c.seeds }, (_, i) => ({ caseIndex, seed: i + 1 })))
  const workers = Math.max(1, Math.min(availableParallelism() - 1, jobs.length))
  const chunks = Array.from({ length: workers }, (_, w) => jobs.filter((_, i) => i % workers === w))
  const results = await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise<{ caseIndex: number; seed: number; passed: boolean }[]>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { chunk, cases, config: defaultConfig } })
          worker.once('message', resolve)
          worker.once('error', reject)
        }),
    ),
  )
  return cases.map((c, caseIndex) => {
    const failing = results
      .flat()
      .filter((r) => r.caseIndex === caseIndex && !r.passed)
      .map((r) => r.seed)
      .sort((a, b) => a - b)
    return { ...c, rate: 1 - failing.length / c.seeds, failing }
  })
}

function report(o: Outcome): string {
  const pct = (o.rate * 100).toFixed(1).padStart(5)
  const verdict = o.rate >= THRESHOLD ? 'pass' : 'FAIL'
  const shown = o.failing.slice(0, 20).join(' ')
  const more = o.failing.length > 20 ? ` … (${o.failing.length} in all)` : ''
  const failing = o.failing.length > 0 ? `  failing seeds: ${shown}${more}` : ''
  return `${o.label.padEnd(30)} density ${o.density.toFixed(3)}  speed ${o.speed.toFixed(1).padStart(5)}  ${String(o.seeds).padStart(4)} seeds  ${pct}%  ${verdict}${failing}`
}

async function testFairness(seedsOverride?: number) {
  const config = defaultConfig
  const stages = config.stageDensities.map((_, i): Case => ({
    label: `stage ${i + 1}`,
    density: stageDensity(i, config),
    // Speed only rises, so the fastest a stage gets is at its end.
    speed: createRun(0, config, { distance: (i + 1) * config.stageLength }).speed,
    seeds: seedsOverride ?? 200,
  }))
  const worst: Case = {
    label: 'worst case (top speed, densest)',
    density: Math.max(config.densityCap, ...stages.map((s) => s.density)),
    speed: config.topSpeed,
    seeds: seedsOverride ?? 1000,
  }
  const outcomes = await runCases([worst, ...stages])
  for (const o of outcomes) console.log(report(o))
  const short = outcomes.filter((o) => o.rate < THRESHOLD)
  console.log(short.length === 0 ? `\nAll cases reach ${THRESHOLD * 100}%.` : `\n${short.length} case(s) below ${THRESHOLD * 100}%.`)
  if (short.length > 0) process.exitCode = 1
}

async function calibrate(seedsOverride?: number) {
  const densities = Array.from({ length: 36 }, (_, i) => Math.round((0.05 + i * CALIBRATION_STEP) * 100) / 100)
  const outcomes = await runCases(
    densities.map((density) => ({ label: `density ${(density * 100).toFixed(0)}%`, density, speed: defaultConfig.topSpeed, seeds: seedsOverride ?? 200 })),
  )
  for (const o of outcomes) console.log(report(o))
  const firstFail = outcomes.findIndex((o) => o.rate < THRESHOLD)
  if (firstFail === 0) {
    console.log('\nNo density passes; the lowest tried is', densities[0])
    process.exitCode = 1
    return
  }
  const highest = firstFail === -1 ? densities[densities.length - 1] : densities[firstFail - 1]
  const ceiling = Math.round((highest - CALIBRATION_STEP) * 100) / 100
  console.log(`\nHighest passing density (every lower one passes too): ${highest}`)
  console.log(`Fairness ceiling, one step below: ${ceiling}   (configured: ${defaultConfig.fairnessCeiling})`)
}

if (isMainThread) {
  const args = process.argv.slice(2)
  const seedsAt = args.indexOf('--seeds')
  const seeds = seedsAt >= 0 ? Number(args[seedsAt + 1]) : undefined
  if (args[0] === 'calibrate') await calibrate(seeds)
  else await testFairness(seeds)
} else {
  const { chunk, cases, config } = workerData as { chunk: { caseIndex: number; seed: number }[]; cases: Case[]; config: Config }
  parentPort!.postMessage(
    chunk.map(({ caseIndex, seed }) => {
      const c = cases[caseIndex]
      return { caseIndex, seed, passed: passRate([seed], fairnessConfig(config, c.density, c.speed)).rate === 1 }
    }),
  )
}
