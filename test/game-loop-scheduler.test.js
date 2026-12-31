'use strict';

const GameLoopManager = require('../src/game-loop');

// A controllable interval registry: captures the single callback the
// scheduler registers so tests can fire it at chosen injected-clock times.
function fakeIntervals() {
  const timers = new Map();
  let nextId = 1;
  return {
    timers,
    setInterval: jest.fn((callback, ms) => {
      const id = nextId++;
      timers.set(id, { callback, ms });
      return id;
    }),
    clearInterval: jest.fn(id => { timers.delete(id); }),
    fireAll() {
      for (const { callback } of [...timers.values()]) callback();
    },
  };
}

function makeLoop(overrides = {}) {
  const intervals = overrides.intervals || fakeIntervals();
  let now = 1_000_000;
  const loop = new GameLoopManager({
    onTick: overrides.onTick || jest.fn(),
    intervalMs: overrides.intervalMs ?? 1000,
    clock: overrides.clock || (() => now),
    setInterval: intervals.setInterval,
    clearInterval: intervals.clearInterval,
  });
  return { loop, intervals, setNow: value => { now = value; }, getNow: () => now };
}

describe('GameLoopManager scheduler', () => {
  test('does not register a timer until start() is called', () => {
    const { loop, intervals } = makeLoop();
    expect(intervals.setInterval).not.toHaveBeenCalled();
    expect(loop.isRunning()).toBe(false);
    expect(loop.isPaused()).toBe(true);
    loop.stop();
  });

  test('registers exactly one timer with the configured interval on start', () => {
    const { loop, intervals } = makeLoop({ intervalMs: 250 });
    expect(loop.start()).toBe(true);
    expect(intervals.setInterval).toHaveBeenCalledTimes(1);
    expect(intervals.setInterval.mock.calls[0][1]).toBe(250);
    expect(intervals.timers.size).toBe(1);
    expect(loop.isRunning()).toBe(true);
    expect(loop.isPaused()).toBe(false);
    loop.stop();
  });

  test('start() is idempotent and does not create a second timer', () => {
    const { loop, intervals } = makeLoop();
    expect(loop.start()).toBe(true);
    expect(loop.start()).toBe(false);
    expect(loop.start()).toBe(false);
    expect(intervals.setInterval).toHaveBeenCalledTimes(1);
    expect(intervals.timers.size).toBe(1);
    loop.stop();
  });

  test('stop() is idempotent and clears the only timer', () => {
    const { loop, intervals } = makeLoop();
    loop.start();
    const timerId = [...intervals.timers.keys()][0];
    expect(loop.stop()).toBe(true);
    expect(intervals.clearInterval).toHaveBeenCalledTimes(1);
    expect(intervals.clearInterval).toHaveBeenCalledWith(timerId);
    expect(intervals.timers.size).toBe(0);
    expect(loop.isRunning()).toBe(false);
    expect(loop.stop()).toBe(false);
    expect(intervals.clearInterval).toHaveBeenCalledTimes(1);
  });

  test('shutdown() is an idempotent alias for stop()', () => {
    const { loop, intervals } = makeLoop();
    loop.start();
    loop.shutdown();
    expect(loop.isRunning()).toBe(false);
    loop.shutdown();
    expect(intervals.clearInterval).toHaveBeenCalledTimes(1);
  });

  test('can be restarted after stop with a fresh single timer', () => {
    const { loop, intervals } = makeLoop();
    loop.start();
    loop.stop();
    expect(loop.start()).toBe(true);
    expect(intervals.setInterval).toHaveBeenCalledTimes(2);
    expect(intervals.timers.size).toBe(1);
    loop.stop();
  });

  test('invokes onTick with the injected epoch-millisecond clock value at fire time', () => {
    const onTick = jest.fn();
    const { loop, intervals, setNow } = makeLoop({ onTick });
    loop.start();
    setNow(1_234_567);
    intervals.fireAll();
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onTick).toHaveBeenCalledWith(1_234_567);
    setNow(1_234_999);
    intervals.fireAll();
    expect(onTick).toHaveBeenLastCalledWith(1_234_999);
    loop.stop();
  });

  test('does not invoke onTick after stop', () => {
    const onTick = jest.fn();
    const { loop, intervals } = makeLoop({ onTick });
    loop.start();
    const { callback } = [...intervals.timers.values()][0];
    loop.stop();
    callback();
    expect(onTick).not.toHaveBeenCalled();
  });

  test('tick() invokes onTick once with the current injected clock value', () => {
    const onTick = jest.fn();
    const { loop, setNow } = makeLoop({ onTick });
    setNow(42_000);
    loop.tick();
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onTick).toHaveBeenCalledWith(42_000);
  });

  test('a throwing timer callback does not remove the timer or stop the loop', () => {
    const onTick = jest.fn(() => { throw new Error('boom'); });
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { loop, intervals } = makeLoop({ onTick });
    try {
      loop.start();
      expect(() => intervals.fireAll()).not.toThrow();
      expect(intervals.timers.size).toBe(1);
      expect(loop.isRunning()).toBe(true);
      intervals.fireAll();
      expect(onTick).toHaveBeenCalledTimes(2);
    } finally {
      errorSpy.mockRestore();
      loop.stop();
    }
  });

  test('instances are independent and share no timer or state', () => {
    const a = makeLoop();
    const b = makeLoop();
    a.loop.start();
    expect(a.loop.isRunning()).toBe(true);
    expect(b.loop.isRunning()).toBe(false);
    b.loop.start();
    a.loop.stop();
    expect(a.loop.isRunning()).toBe(false);
    expect(b.loop.isRunning()).toBe(true);
    expect(b.intervals.timers.size).toBe(1);
    b.loop.stop();
  });

  test('accepts a clock object exposing now() and tickRateMs as an interval alias', () => {
    const intervals = fakeIntervals();
    let now = 7_000;
    const onTick = jest.fn();
    const loop = new GameLoopManager({
      onTick,
      tickRateMs: 400,
      clock: { now: () => now },
      setInterval: intervals.setInterval,
      clearInterval: intervals.clearInterval,
    });
    loop.start();
    expect(intervals.setInterval.mock.calls[0][1]).toBe(400);
    intervals.fireAll();
    expect(onTick).toHaveBeenCalledWith(7_000);
    loop.stop();
  });

  test('rejects construction without a callback or with an invalid interval', () => {
    expect(() => new GameLoopManager({})).toThrow(TypeError);
    expect(() => new GameLoopManager({ onTick: 'not-a-function' })).toThrow(TypeError);
    expect(() => new GameLoopManager({ onTick: () => {}, intervalMs: 0 })).toThrow(RangeError);
    expect(() => new GameLoopManager({ onTick: () => {}, intervalMs: -5 })).toThrow(RangeError);
    expect(() => new GameLoopManager({ onTick: () => {}, intervalMs: 1.5 })).toThrow(RangeError);
  });

  test('tick() rejects a non-finite injected clock value', () => {
    const loop = new GameLoopManager({ onTick: jest.fn(), clock: () => NaN });
    expect(() => loop.tick()).toThrow(TypeError);
  });

  test('owns no event queue, active orders, or checkpoint state', () => {
    const { loop } = makeLoop();
    expect(loop).not.toHaveProperty('eventQueue');
    expect(loop).not.toHaveProperty('activeOrders');
    expect(loop).not.toHaveProperty('intervals');
    expect(typeof loop.queueEvent).toBe('undefined');
    expect(typeof loop.checkpoint).toBe('undefined');
    expect(typeof loop.restoreCheckpoint).toBe('undefined');
    expect(typeof loop.getLastCheckpoint).toBe('undefined');
    expect(global.gameLoopCheckpoint).toBeUndefined();
    loop.stop();
  });
});
