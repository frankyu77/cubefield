/**
 * Runs a dev script's jobs across worker threads, shared by the bot and the fairness
 * script. The script runs itself as the worker: on the main thread it calls
 * runInWorkers(new URL(import.meta.url), ...); at the top level it also calls
 * serveJobs(handler), which does the work when the script is loaded in a worker.
 */
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'

interface WorkerInput<Job, Shared> {
  readonly jobs: readonly { readonly index: number; readonly job: Job }[]
  readonly shared: Shared
}

export interface PoolRun<Result> {
  /** One result per job, in the jobs' order. */
  readonly results: Result[]
  readonly workers: number
}

/** Splits `jobs` across one worker per spare core, each running `script`, and gathers the results in order. */
export async function runInWorkers<Job, Shared, Result>(script: URL, jobs: readonly Job[], shared: Shared): Promise<PoolRun<Result>> {
  const workers = Math.max(1, Math.min(availableParallelism() - 1, jobs.length))
  const indexed = jobs.map((job, index) => ({ index, job }))
  const chunks = Array.from({ length: workers }, (_, w) => indexed.filter(({ index }) => index % workers === w))
  const answers = await Promise.all(
    chunks.map(
      (chunk) =>
        new Promise<{ index: number; result: Result }[]>((resolve, reject) => {
          const input: WorkerInput<Job, Shared> = { jobs: chunk, shared }
          const worker = new Worker(script, { workerData: input })
          worker.once('message', resolve)
          worker.once('error', reject)
        }),
    ),
  )
  const results = new Array<Result>(jobs.length)
  for (const { index, result } of answers.flat()) results[index] = result
  return { results, workers }
}

/** In a worker, runs `handle` on each job it was given and sends the results back; on the main thread, does nothing. */
export function serveJobs<Job, Shared, Result>(handle: (job: Job, shared: Shared) => Result): void {
  if (isMainThread) return
  const { jobs, shared } = workerData as WorkerInput<Job, Shared>
  parentPort!.postMessage(jobs.map(({ index, job }) => ({ index, result: handle(job, shared) })))
}

export { isMainThread }
