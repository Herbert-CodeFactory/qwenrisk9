/**
 * Single-callback simulation scheduler.
 *
 * GameLoopManager owns exactly one timer. Each firing calls the injected
 * `onTick(now)` callback with an epoch-millisecond timestamp from the
 * injected clock, so callers decide what settling means. It owns no game
 * state, pending-event queue, active-order map, synthetic subsystem timers,
 * or checkpoint: the authoritative transition (WorldOperations.advanceWorld
 * in the server wrapper) remains the sole owner of gameplay outcomes, and
 * persistence stays in that wrapper.
 *
 * Instances are independent: one manager is bound to one game-state closure,
 * with no module-level state, so a future multi-game host can create one
 * scheduler per game without sharing timers or queues.
 */

'use strict';

const DEFAULT_CONFIG = {
  intervalMs: 1000,
};

function resolveClock(clock) {
  if (clock === undefined) return () => Date.now();
  if (typeof clock === 'function') return clock;
  if (clock && typeof clock.now === 'function') return () => clock.now();
  throw new TypeError('clock must be a function or an object exposing now()');
}

class GameLoopManager {
  /**
   * @param {Object} options
   * @param {(now: number) => void} options.onTick Called with the epoch-ms clock value on each tick.
   * @param {number} [options.intervalMs] Timer cadence in ms (alias: tickRateMs). Default 1000.
   * @param {Function|{now: Function}} [options.clock] Epoch-ms clock. Default Date.now.
   * @param {Function} [options.setInterval] Interval factory. Default global setInterval.
   * @param {Function} [options.clearInterval] Interval canceller. Default global clearInterval.
   */
  constructor(options = {}) {
    if (!options || typeof options !== 'object' || Array.isArray(options)) {
      throw new TypeError('GameLoopManager options must be an object');
    }
    if (typeof options.onTick !== 'function') {
      throw new TypeError('GameLoopManager requires an onTick(now) callback');
    }
    const intervalMs = options.intervalMs ?? options.tickRateMs ?? DEFAULT_CONFIG.intervalMs;
    if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0) {
      throw new RangeError('intervalMs must be a positive safe integer');
    }
    this._onTick = options.onTick;
    this._intervalMs = intervalMs;
    this._clock = resolveClock(options.clock);
    this._setInterval = options.setInterval ?? options.setIntervalFn ?? setInterval;
    this._clearInterval = options.clearInterval ?? options.clearIntervalFn ?? clearInterval;
    if (typeof this._setInterval !== 'function' || typeof this._clearInterval !== 'function') {
      throw new TypeError('setInterval and clearInterval must be functions');
    }
    this._timer = null;
    this._running = false;
  }

  /** Register the single timer. Idempotent: returns false if already running. */
  start() {
    if (this._running) return false;
    this._timer = this._setInterval(() => {
      if (!this._running) return;
      try {
        this.tick();
      } catch (err) {
        // A failing tick must not kill the scheduler; the next tick retries
        // from the authoritative persisted state.
        console.error('[GameLoop] Tick error:', err.message);
      }
    }, this._intervalMs);
    this._running = true;
    return true;
  }

  /** Clear the single timer. Idempotent: returns false if not running. */
  stop() {
    if (!this._running) return false;
    this._running = false;
    const timer = this._timer;
    this._timer = null;
    this._clearInterval(timer);
    return true;
  }

  /** Alias for stop(). */
  shutdown() {
    return this.stop();
  }

  isRunning() {
    return this._running;
  }

  isPaused() {
    return !this._running;
  }

  /** Invoke onTick once with the current injected epoch-ms clock value. */
  tick() {
    const now = this._clock();
    if (!Number.isFinite(now)) throw new TypeError('clock must return a finite epoch-millisecond timestamp');
    this._onTick(now);
  }
}

module.exports = GameLoopManager;
module.exports.DEFAULT_CONFIG = DEFAULT_CONFIG;
