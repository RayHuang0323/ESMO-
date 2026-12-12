/**
 * Decoded assets belong to live seats, keyed by an immutable version URL.
 * A render never acquires a lease. Unmounting a seat releases exactly one lease.
 */
export function createCandidateAssetCache({ load, dispose, limit = 2, timeoutMs = 20000 }) {
  const entries = new Map();
  const queue = [];
  const counts = { loaded: 0, disposed: 0, failures: 0, cancelled: 0, peakEntries: 0 };
  let inFlight = 0;

  function remove(entry) {
    if (entries.get(entry.key) === entry) entries.delete(entry.key);
  }

  function discard(asset) {
    dispose(asset);
    counts.disposed++;
  }

  function pump() {
    while (inFlight < limit && queue.length) {
      const entry = queue.shift();
      if (entry.clients === 0) continue;
      entry.state = 'loading';
      inFlight++;
      const timer = setTimeout(() => entry.controller.abort(new Error('Hero load timed out')), timeoutMs);
      Promise.resolve().then(() => load(entry.key, entry.controller.signal)).then((asset) => {
        if (!entry.clients || entry.controller.signal.aborted) {
          discard(asset);
          throw entry.controller.signal.reason ?? new Error('Hero load cancelled');
        }
        entry.asset = asset;
        entry.state = 'ready';
        counts.loaded++;
        entry.resolve(asset);
      }).catch((error) => {
        entry.state = 'failed';
        if (entry.clients) counts.failures++;
        remove(entry);
        entry.reject(error);
      }).finally(() => {
        clearTimeout(timer);
        inFlight--;
        pump();
      });
    }
  }

  function acquire(key) {
    let entry = entries.get(key);
    if (!entry) {
      entry = { key, clients: 0, state: 'queued', controller: new AbortController() };
      entry.promise = new Promise((resolve, reject) => Object.assign(entry, { resolve, reject }));
      entries.set(key, entry);
      queue.push(entry);
      counts.peakEntries = Math.max(counts.peakEntries, entries.size);
    }
    entry.clients++;
    pump();
    let released = false;
    return {
      promise: entry.promise,
      release() {
        if (released) return;
        released = true;
        if (--entry.clients) return;
        remove(entry);
        if (entry.asset) {
          discard(entry.asset);
          entry.asset = null;
        } else if (entry.state !== 'failed') {
          counts.cancelled++;
          entry.controller.abort(new Error('Hero seat released'));
          if (entry.state === 'queued') {
            const index = queue.indexOf(entry);
            if (index !== -1) queue.splice(index, 1);
            entry.reject(entry.controller.signal.reason);
          }
        }
      },
    };
  }

  function status() {
    const rows = [...entries.values()].map(({ key, clients, state }) => ({ key, clients, state }));
    return { ...counts, entries: rows, active: rows.reduce((total, row) => total + row.clients, 0),
      pending: queue.length, inFlight };
  }

  return { acquire, status };
}