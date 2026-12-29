// Reads scripts on several processor cores at once, with a time limit for each script.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { studyScript } from '../engine/snapshot.js';
import { analyseAsText } from '../engine/script.js';

const TIME_LIMIT = 90_000;
if (!isMainThread && parentPort) parentPort.on('message', ({ id, source }) => parentPort.postMessage({ id, result: studyScript(source) }));

export class Pool {
  constructor(size = Math.max(1, Math.min(4, availableParallelism() - 1))) { this.size = size; this.idle = []; this.all = new Set(); this.queue = []; this.next = 1; this.saved = new Map(); }

  /** `hash` lets an identical script in the other version be read only once. */
  study = (source, hash) => {
    if (hash && this.saved.has(hash)) return this.saved.get(hash);
    // Starting a thread costs more than reading a small script.
    const job = source.length < 60_000 ? Promise.resolve().then(() => studyScript(source)) : new Promise((resolve) => { this.queue.push({ source, resolve }); this.pump(); });
    if (hash) this.saved.set(hash, job);
    return job;
  };

  pump() {
    while (this.queue.length) {
      let worker = this.idle.pop();
      if (!worker) {
        if (this.all.size >= this.size) return;
        try { worker = this.start(); } catch { const job = this.queue.shift(); job.resolve(studyScript(job.source)); continue; }
      }
      this.give(worker, this.queue.shift());
    }
  }

  start() {
    const worker = new Worker(globalThis.__WORKER_CODE__ ?? fileURLToPath(import.meta.url), { eval: !!globalThis.__WORKER_CODE__, resourceLimits: { maxOldGenerationSizeMb: 2048 } });
    worker.unref();
    this.all.add(worker);
    return worker;
  }

  give(worker, job) {
    const finish = (result, broken) => {
      clearTimeout(timer);
      worker.off('message', answer); // only our own: the thread needs its built-in ones
      worker.off('error', broke);
      if (broken) { this.all.delete(worker); worker.terminate(); } else { worker.unref(); this.idle.push(worker); }
      job.resolve(result);
      this.pump();
    };
    const giveUp = (why) => finish({ ...analyseAsText(job.source, why), blobs: [] }, true);
    const timer = setTimeout(() => giveUp('it took too long to read'), TIME_LIMIT);
    worker.ref();
    const answer = ({ result }) => finish(result, false);
    const broke = () => giveUp('it needed too much memory to read');
    worker.once('message', answer);
    worker.once('error', broke);
    worker.postMessage({ id: this.next++, source: job.source });
  }

  forget() { this.saved.clear(); }
  async close() { await Promise.all([...this.all].map((w) => w.terminate())); this.all.clear(); this.idle = []; }
}
