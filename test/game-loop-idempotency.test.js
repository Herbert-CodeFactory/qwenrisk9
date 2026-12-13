const GameLoopManager = require('../src/game-loop');

describe('game loop execution of the same event object', () => {
  let loop;

  beforeEach(() => {
    jest.useFakeTimers();
    loop = new GameLoopManager();
  });

  afterEach(() => {
    loop.shutdown();
    jest.useRealTimers();
    delete global.gameLoopCheckpoint;
  });

  test('executes a fresh event once and marks it completed', () => {
    const handler = jest.fn(() => ({ success: true }));
    const event = { type: 'recruit', handler };
    expect(loop._executeEvent(event)).toEqual({ success: true });
    expect(event.completed).toBe(true);
    expect(loop._executeEvent(event)).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  test('does not execute an already-completed event', () => {
    const handler = jest.fn();
    expect(loop._executeEvent({ type: 'completed', completed: true, handler })).toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  test('returns null for an event without a handler', () => {
    expect(loop._executeEvent({ type: 'no-handler' })).toBeNull();
  });
});
