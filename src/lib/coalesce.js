'use strict';

/**
 * An async function that never runs twice at once. A call during a run waits for one more run that starts after it,
 * shared by every such call, so it sees changes made before it; with {join: true} the current run is enough.
 */
function coalesce(work) {
  let running = null;
  let next = null;
  const start = ({ join = false } = {}) => {
    if (!running) {
      running = Promise.resolve().then(work).finally(() => { running = null; });
      return running;
    }
    if (join) return running;
    next ??= running.catch(() => {}).then(() => {
      next = null;
      return start();
    });
    return next;
  };
  return start;
}

module.exports = { coalesce };
