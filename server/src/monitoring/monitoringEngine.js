import { env } from '../config/env.js';
import { Monitor } from '../modules/monitors/monitor.model.js';
import { createScheduler } from './scheduler.js';
import { executeMonitoringJob } from './monitoring.worker.js';

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

export function createMonitoringEngine({
  maxConcurrency = env.MONITOR_MAX_CONCURRENCY,
  pollIntervalMs = env.MONITOR_POLL_INTERVAL_MS,
  shutdownTimeoutMs = env.MONITOR_SHUTDOWN_TIMEOUT_MS,
  checker,
  onError = error => console.error('Monitoring engine failed:', error.name),
} = {}) {
  const active = new Map();
  const mutations = new Set();
  let accepting = true;
  let stopping;
  const capacity = () => maxConcurrency - active.size;

  function begin(id, userId, scheduled) {
    id = String(id);
    if (!accepting) throw fail(503, 'Monitoring engine is stopping');
    if (active.has(id) || mutations.has(id)) throw fail(409, 'Monitor is executing or being modified');
    if (capacity() <= 0) throw fail(429, 'Monitoring capacity is currently exhausted');
    const controller = new AbortController();
    const job = { controller };
    job.promise = Promise.resolve()
      .then(() => executeMonitoringJob({ id, userId, scheduled, signal: controller.signal, checker }))
      .finally(() => { active.delete(id); });
    active.set(id, job);
    return job.promise;
  }

  const scheduler = createScheduler({
    intervalMs: pollIntervalMs,
    capacity,
    excludedIds: () => [...active.keys(), ...mutations],
    launch(id) {
      try {
        void begin(id, undefined, true).catch(error => {
          if (![404, 409].includes(error.status)) onError(error);
        });
      } catch (error) {
        if (![409, 429, 503].includes(error.status)) onError(error);
      }
    },
    onError,
  });

  async function manual(userId, id) {
    // Check ownership before exposing any execution or capacity information.
    const monitor = await Monitor.findOne({ _id: id, userId }).select('_id isPaused');
    if (!monitor) throw fail(404, 'Monitor not found');
    if (monitor.isPaused) throw fail(409, 'Monitor is paused');
    return begin(id, userId, false);
  }

  async function coordinate(id, operation) {
    id = String(id);
    if (mutations.has(id)) throw fail(409, 'Monitor is being modified');
    mutations.add(id);
    try {
      const job = active.get(id);
      if (job) {
        job.controller.abort();
        await job.promise.catch(() => {});
      }
      return await operation();
    } finally {
      mutations.delete(id);
    }
  }

  function start({ schedulerEnabled = env.MONITORING_ENABLED } = {}) {
    if (stopping) throw new Error('Stopped monitoring engine cannot restart');
    accepting = true;
    if (schedulerEnabled) scheduler.start();
  }

  function stop() {
    if (stopping) return stopping;
    accepting = false;
    const polling = scheduler.stop();
    const jobs = [...active.values()];
    for (const job of jobs) job.controller.abort();
    stopping = (async () => {
      let timeout;
      try {
        await Promise.race([
          Promise.allSettled([polling, ...jobs.map(job => job.promise)]),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Monitoring shutdown deadline exceeded')), shutdownTimeoutMs); }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    })();
    return stopping;
  }

  return { start, stop, manual, coordinate, poll: scheduler.poll, activeCount: () => active.size };
}

export const monitoringEngine = createMonitoringEngine();
