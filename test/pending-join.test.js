'use strict';

const SessionRecovery = require('../public/js/session-recovery');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}

const pending = { gameId: 'game-one', country: 'USA', ownerId: 'new-owner', token: 'new-test-session' };
const game = { id: 'game-one', revision: 3, provinces: { USA: {} }, players: [{ country: 'USA', ownerId: 'new-owner' }] };
const options = (storage, fetch) => ({ storage, fetch, secureContext: true, expectedGameId: 'game-one', isCurrentGame: () => true });

test('pending join retains both credentials during a failed verification and resumes later', async () => {
  const storage = memoryStorage({ 'qwenrisk9.session': 'existing-test-session' });
  SessionRecovery.stagePendingJoin(storage, pending);
  expect(storage.getItem('qwenrisk9.session')).toBe('existing-test-session');
  await expect(SessionRecovery.recoverPendingJoin(options(storage, async () => { throw new Error('offline'); }))).rejects.toThrow('offline');
  expect(storage.getItem('qwenrisk9.session')).toBe('existing-test-session');
  expect(SessionRecovery.readPendingJoin(storage)).toEqual(pending);
  const fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => game });
  const result = await SessionRecovery.recoverPendingJoin(options(storage, fetch));
  expect(result.identity).toEqual({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner' });
  expect(storage.getItem('qwenrisk9.session')).toBe('new-test-session');
  expect(SessionRecovery.readPendingJoin(storage)).toBeNull();
});

test('pending join is not activated for a different game or player', async () => {
  const storage = memoryStorage({ 'qwenrisk9.session': 'existing-test-session' });
  SessionRecovery.stagePendingJoin(storage, pending);
  const fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', country: 'USA', ownerId: 'different-owner' }) });
  await expect(SessionRecovery.recoverPendingJoin(options(storage, fetch))).rejects.toThrow(/identity/i);
  expect(storage.getItem('qwenrisk9.session')).toBe('existing-test-session');
  expect(SessionRecovery.readPendingJoin(storage)).toEqual(pending);
  const wrongGame = { ...options(storage, fetch), expectedGameId: 'game-two' };
  await expect(SessionRecovery.recoverPendingJoin(wrongGame)).rejects.toThrow(/game/i);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a pending join cannot replace an existing pending join or a session changed during verification', async () => {
  const storage = memoryStorage({ 'qwenrisk9.session': 'existing-test-session' });
  SessionRecovery.stagePendingJoin(storage, pending);
  expect(() => SessionRecovery.stagePendingJoin(storage, { ...pending, country: 'CAN' })).toThrow(/pending/i);
  const fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'game-one', country: 'USA', ownerId: 'new-owner' }) })
    .mockImplementationOnce(async () => { storage.setItem('qwenrisk9.session', 'other-test-session'); return { ok: true, json: async () => game }; });
  await expect(SessionRecovery.recoverPendingJoin(options(storage, fetch))).rejects.toThrow(/changed/i);
  expect(storage.getItem('qwenrisk9.session')).toBe('other-test-session');
  expect(SessionRecovery.readPendingJoin(storage)).toEqual(pending);
});
