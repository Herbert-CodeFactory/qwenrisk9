(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MovementETA = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function routeTimes(unit) {
    const movement = unit && unit.status === 'moving' && unit.movement;
    if (!movement || !movement.to || !Number.isSafeInteger(movement.arrivesAt)) return null;
    const remaining = Array.isArray(movement.remaining) ? movement.remaining : [];
    const durations = Array.isArray(movement.remainingDurationsMs) ? movement.remainingDurationsMs : remaining.map(() => movement.durationMs);
    let finalAt = movement.arrivesAt;
    if (durations.length !== remaining.length || durations.some(value => !Number.isSafeInteger(value) || value <= 0)) finalAt = null;
    else {
      finalAt += durations.reduce((sum, duration) => sum + duration, 0);
      if (!Number.isSafeInteger(finalAt)) finalAt = null;
    }
    return { nextId: movement.to, nextAt: movement.arrivesAt, finalId: remaining[remaining.length - 1] || movement.to, finalAt };
  }

  function formatTime(timestamp, now) {
    if (!Number.isSafeInteger(timestamp)) return 'Unknown';
    const date = new Date(timestamp), current = new Date(now);
    if (!Number.isFinite(date.getTime())) return 'Unknown';
    const clock = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    if (date.toDateString() === current.toDateString()) return clock;
    return `${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() !== current.getFullYear() ? { year: 'numeric' } : {}) })} ${clock}`;
  }

  return { routeTimes, formatTime };
});
