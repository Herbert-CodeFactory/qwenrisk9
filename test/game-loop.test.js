const GameLoopManager = require('../src/game-loop');

describe('game loop scheduling', () => {
  let loop;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    loop = new GameLoopManager({ tickRateMs: 1000, resourceCollectionIntervalMs: 3000, aiDecisionIntervalMs: 5000 });
  });

  afterEach(() => {
    loop.shutdown();
    jest.useRealTimers();
    delete global.gameLoopCheckpoint;
  });

  test('does not execute a future event before its due time', () => {
    const handler = jest.fn(() => ({ success: true }));
    loop.queueEvent({ type: 'future', timestamp: 3, handler });
    jest.advanceTimersByTime(2000);
    expect(handler).not.toHaveBeenCalled();
    expect(loop.eventQueue).toHaveLength(1);
    jest.advanceTimersByTime(1000);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(loop.eventQueue).toHaveLength(0);
    jest.advanceTimersByTime(2000);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test('fires configured periodic callbacks and stops them on shutdown', () => {
    const resources = jest.fn();
    const ai = jest.fn();
    loop.onResourceCollection(resources);
    loop.onAiDecision(ai);
    jest.advanceTimersByTime(6000);
    expect(resources).toHaveBeenCalledTimes(2);
    expect(ai).toHaveBeenCalledTimes(1);
    loop.shutdown();
    jest.advanceTimersByTime(6000);
    expect(resources).toHaveBeenCalledTimes(2);
    expect(ai).toHaveBeenCalledTimes(1);
  });

  test('retains future events and events queued by a running handler', () => {
    const calls = [];
    loop.queueEvent({ type: 'later', timestamp: 4, handler: () => { calls.push('later'); return true; } });
    loop.queueEvent({ type: 'first', timestamp: 1, handler: () => {
      calls.push('first');
      loop.queueEvent({ type: 'follow-up', timestamp: 2, handler: () => { calls.push('follow-up'); return true; } });
      return true;
    } });
    jest.advanceTimersByTime(1000);
    expect(calls).toEqual(['first']);
    expect(loop.eventQueue).toHaveLength(2);
    jest.advanceTimersByTime(3000);
    expect(calls).toEqual(['first', 'follow-up', 'later']);
    expect(loop.eventQueue).toHaveLength(0);
  });
});