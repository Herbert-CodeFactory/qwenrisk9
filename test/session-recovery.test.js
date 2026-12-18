'use strict';

let restoreSession;
try { ({ restoreSession } = require('../public/js/session-recovery')); } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}

const identity = { gameId: 'game-1', country: 'SWE', ownerId: 'owner-1' };
const game = { id: 'game-1', provinces: { SWE: { name: 'Sweden' } }, players: [{ country: 'SWE', ownerId: 'owner-1' }] };
const ok = data => ({ ok: true, json: async () => data });

test('does not report recovery when browser storage silently discards the new session', async () => {
  const storage = { getItem: jest.fn(() => 'previous-session'), setItem: jest.fn() };
  const fetch = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok(game));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'game-1', secureContext: true, storage, fetch }))
    .rejects.toThrow('Unable to store recovered session');
  expect(storage.getItem('qwenrisk9.session')).toBe('previous-session');
});

test('validates the recovered session and matching game before storing the token', async () => {
  expect(typeof restoreSession).toBe('function');
  const storage = { setItem: jest.fn(), getItem: jest.fn(() => 'test-token') };
  const fetch = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok(game));
  expect(await restoreSession({ token: 'test-token', expectedGameId: 'game-1', secureContext: true, storage, fetch })).toEqual({ identity, game });
  expect(storage.setItem).toHaveBeenCalledWith('qwenrisk9.session', 'test-token');
  expect(fetch.mock.calls.map(call => call[0])).toEqual(['/api/session/restore', '/api/game']);
});

test('rejects invalid credentials and changed game without overwriting an existing session', async () => {
  const storage = { setItem: jest.fn() };
  const denied = jest.fn().mockResolvedValue({ ok: false, status: 401 });
  await expect(restoreSession({ token: 'bad', expectedGameId: 'game-1', secureContext: true, storage, fetch: denied })).rejects.toThrow('Unable to restore session');
  const changed = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok({ ...game, id: 'different-game' }));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'game-1', secureContext: true, storage, fetch: changed })).rejects.toThrow('Game state changed');
  const switched = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok(game));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'different-game', secureContext: true, storage, fetch: switched })).rejects.toThrow('Game state changed');
  const raced = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok(game));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'game-1', isCurrentGame: () => false, secureContext: true, storage, fetch: raced })).rejects.toThrow('Game state changed');
  const stale = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok({ ...game, revision: 1 }));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'game-1', isCurrentGame: (_id, state) => !state || state.revision >= 2, secureContext: true, storage, fetch: stale })).rejects.toThrow('Game state changed');
  const ambiguous = jest.fn().mockResolvedValueOnce(ok(identity)).mockResolvedValueOnce(ok({ ...game, players: [...game.players, { country: 'SWE', ownerId: 'owner-2' }] }));
  await expect(restoreSession({ token: 'test-token', expectedGameId: 'game-1', secureContext: true, storage, fetch: ambiguous })).rejects.toThrow('Game state changed');
  expect(storage.setItem).not.toHaveBeenCalled();
});

test('does not send credentials from an insecure context', async () => {
  const fetch = jest.fn();
  const storage = { setItem: jest.fn() };
  await expect(restoreSession({ token: 'test-token', secureContext: false, storage, fetch })).rejects.toThrow('secure connection');
  expect(fetch).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
});
