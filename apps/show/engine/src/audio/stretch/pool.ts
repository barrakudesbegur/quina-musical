// Rubber Band jobs on worker threads. The host gives the workers (Node's worker_threads in the show process, D348);
// the pool only queues jobs and hands each idle worker the next one, so one Blend's 20-odd jobs, or two Blends',
// share the threads.
import type { Samples, StretchJob } from './rbcore.ts';

/** Main thread → worker: one job. */
export interface StretchRequest {
  id: number;
  job: StretchJob;
}

/** Worker → main thread: the job's output channels, or why it failed. */
export type StretchReply = { id: number; ok: true; chans: Samples[] } | { id: number; ok: false; error: string };

/** The main thread's side of one worker, as the host builds it. */
export interface StretchWorker {
  post(request: StretchRequest): void;
  onReply(listener: (reply: StretchReply) => void): void;
  /** The worker died (an uncaught error, or it exited). */
  onFailure(listener: (error: Error) => void): void;
  terminate(): void;
}

export type StretchWorkerFactory = () => StretchWorker;

interface Queued {
  id: number;
  job: StretchJob;
  resolve(chans: Samples[]): void;
  reject(error: Error): void;
}

export class StretchPool {
  private readonly idle: StretchWorker[] = [];
  private readonly all: StretchWorker[] = [];
  private readonly queue: Queued[] = [];
  private readonly running = new Map<StretchWorker, Queued>();
  private nextId = 0;
  private closed = false;

  constructor(factory: StretchWorkerFactory, size: number) {
    for (let i = 0; i < size; i++) {
      const worker = factory();
      worker.onReply((reply) => this.replied(worker, reply));
      worker.onFailure((error) => this.failed(worker, error));
      this.all.push(worker);
      this.idle.push(worker);
    }
  }

  get size(): number {
    return this.all.length;
  }

  /** Run jobs; resolves with each job's output channels, in the jobs' order. Rejects with the first failure. */
  run(jobs: readonly StretchJob[]): Promise<Samples[][]> {
    return Promise.all(jobs.map((job) => new Promise<Samples[]>((resolve, reject) => {
      if (this.closed) return reject(new Error('stretch pool closed'));
      this.queue.push({ id: this.nextId++, job, resolve, reject });
      this.pump();
    })));
  }

  /** Stop every worker; queued and running jobs reject. */
  close(): void {
    this.closed = true;
    const error = new Error('stretch pool closed');
    for (const q of this.queue.splice(0)) q.reject(error);
    for (const q of this.running.values()) q.reject(error);
    this.running.clear();
    for (const worker of this.all) worker.terminate();
    this.idle.length = 0;
  }

  private pump(): void {
    while (this.idle.length && this.queue.length) {
      const worker = this.idle.shift();
      const next = this.queue.shift();
      if (!worker || !next) return;
      this.running.set(worker, next);
      worker.post({ id: next.id, job: next.job });
    }
  }

  private replied(worker: StretchWorker, reply: StretchReply): void {
    const job = this.running.get(worker);
    if (!job || job.id !== reply.id) return;
    this.running.delete(worker);
    this.idle.push(worker);
    if (reply.ok) job.resolve(reply.chans);
    else job.reject(new Error(`stretch: ${reply.error}`));
    this.pump();
  }

  /** A dead worker leaves the pool; its job fails, and the rest go on with the others (none left: they all fail). */
  private failed(worker: StretchWorker, error: Error): void {
    const job = this.running.get(worker);
    this.running.delete(worker);
    job?.reject(error);
    const at = this.all.indexOf(worker);
    if (at >= 0) this.all.splice(at, 1);
    const idleAt = this.idle.indexOf(worker);
    if (idleAt >= 0) this.idle.splice(idleAt, 1);
    if (!this.all.length) for (const q of this.queue.splice(0)) q.reject(new Error(`stretch pool: no workers left (${error.message})`));
    this.pump();
  }
}
