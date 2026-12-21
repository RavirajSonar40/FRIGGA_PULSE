import { Monitor } from '../modules/monitors/monitor.model.js';

export function createScheduler({ intervalMs, capacity, excludedIds, launch, model = Monitor, onError = error => console.error('Monitoring scheduler failed:', error.name) }) {
  let running = false;
  let timer;
  let polling;

  function poll() {
    if (!running) return Promise.resolve();
    if (polling) return polling;
    polling = (async () => {
      const limit = capacity();
      if (limit <= 0) return;
      const monitors = await model.find({
        isPaused: false,
        nextCheckAt: { $lte: new Date() },
        _id: { $nin: excludedIds() },
      }).sort({ nextCheckAt: 1, _id: 1 }).limit(limit).select('_id').lean();
      for (const monitor of monitors) {
        if (!running || capacity() <= 0) break;
        launch(String(monitor._id));
      }
    })().catch(onError).finally(() => { polling = null; });
    return polling;
  }

  function start() {
    if (running) return;
    running = true;
    timer = setInterval(() => { void poll(); }, intervalMs);
    timer.unref();
    void poll();
  }

  function stop() {
    running = false;
    clearInterval(timer);
    return polling ?? Promise.resolve();
  }

  return { start, stop, poll };
}
