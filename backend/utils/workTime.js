// Turns the append-only complaint_work_logs events into the numbers the UI
// shows. Nothing here is stored: durations are always recomputed from the
// log, so they can never drift out of sync with it.

/**
 * @param {{action: string, created_at: Date|string}[]} logs events, any order
 * @param {Date} now used to close an open working/paused segment
 * @returns {{state: string, startedAt: Date|null, completedAt: Date|null,
 *            activeMs: number, pausedMs: number, sessionCount: number}}
 */
function summarize(logs, now = new Date()) {
  const events = [...logs].sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || (a.log_id || 0) - (b.log_id || 0));

  let state = 'not_started';
  let activeMs = 0;
  let pausedMs = 0;
  let startedAt = null;
  let completedAt = null;
  let sessionCount = 0;
  let segmentStart = null;

  const close = (at) => {
    if (segmentStart === null) return;
    const span = Math.max(0, new Date(at) - segmentStart);
    if (state === 'working') activeMs += span;
    if (state === 'paused') pausedMs += span;
    segmentStart = null;
  };

  events.forEach((e) => {
    const at = new Date(e.created_at);
    if (e.action === 'start') {
      close(at);
      state = 'working';
      segmentStart = at;
      sessionCount += 1;
      if (!startedAt) startedAt = at;
      completedAt = null;
    } else if (e.action === 'pause' && state === 'working') {
      close(at);
      state = 'paused';
      segmentStart = at;
    } else if (e.action === 'resume' && state === 'paused') {
      close(at);
      state = 'working';
      segmentStart = at;
    } else if (e.action === 'complete' && (state === 'working' || state === 'paused')) {
      close(at);
      state = 'completed';
      completedAt = at;
    }
  });

  // A segment still open right now counts up to `now`.
  if (state === 'working' || state === 'paused') close(now);

  return { state, startedAt, completedAt, activeMs, pausedMs, sessionCount };
}

module.exports = { summarize };
