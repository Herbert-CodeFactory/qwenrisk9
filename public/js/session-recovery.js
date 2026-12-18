'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SessionRecovery = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const pendingKey = 'qwenrisk9.pendingJoin';
  const sessionKey = 'qwenrisk9.session';

  function readPendingJoin(storage) {
    const raw = storage.getItem(pendingKey);
    if (raw === null) return null;
    let value;
    try { value = JSON.parse(raw); } catch (_) { throw new Error('Invalid pending join'); }
    if (!value || Array.isArray(value) || !['gameId', 'country', 'ownerId', 'token'].every(key => typeof value[key] === 'string' && value[key])) {
      throw new Error('Invalid pending join');
    }
    return value;
  }

  function stagePendingJoin(storage, value) {
    if (storage.getItem(pendingKey) !== null) throw new Error('A pending join must be recovered first');
    if (!value || !['gameId', 'country', 'ownerId', 'token'].every(key => typeof value[key] === 'string' && value[key])) throw new Error('Invalid pending join');
    const serialized = JSON.stringify({ gameId: value.gameId, country: value.country, ownerId: value.ownerId, token: value.token });
    storage.setItem(pendingKey, serialized);
    if (storage.getItem(pendingKey) !== serialized) throw new Error('Unable to retain pending join');
  }

  async function restoreSession({ token, expectedGameId, expectedIdentity, isCurrentGame = () => true, secureContext, storage, fetch }) {
    if (!secureContext) throw new Error('Session recovery requires a secure connection');
    if (typeof token !== 'string' || !token) throw new Error('Enter a recovery session');
    const response = await fetch('/api/session/restore', {
      method: 'POST', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store'
    });
    if (!response.ok) throw new Error('Unable to restore session');
    const identity = await response.json();
    if (!identity || ![identity.gameId, identity.country, identity.ownerId].every(value => typeof value === 'string' && value)) {
      throw new Error('Invalid restored identity');
    }
    if (expectedIdentity && (identity.gameId !== expectedIdentity.gameId || identity.country !== expectedIdentity.country || identity.ownerId !== expectedIdentity.ownerId)) {
      throw new Error('Restored identity does not match the pending join');
    }
    const stateResponse = await fetch('/api/game', { cache: 'no-store' });
    if (!stateResponse.ok) throw new Error('Unable to refresh game state');
    const game = await stateResponse.json();
    const players = Array.isArray(game?.players) ? game.players : [];
    const matches = players.filter(player => player && (player.ownerId === identity.ownerId || player.country === identity.country));
    if (game?.id !== identity.gameId || game.id !== expectedGameId || !isCurrentGame(identity.gameId, game) || !game.provinces || !Object.prototype.hasOwnProperty.call(game.provinces, identity.country) || matches.length !== 1 || matches[0].ownerId !== identity.ownerId || matches[0].country !== identity.country) {
      throw new Error('Game state changed while restoring session');
    }
    try {
      storage.setItem(sessionKey, token);
      if (storage.getItem(sessionKey) !== token) throw new Error('Session was not retained');
    } catch (_) {
      throw new Error('Unable to store recovered session');
    }
    return { identity, game };
  }

  async function recoverPendingJoin({ expectedGameId, isCurrentGame = () => true, secureContext, storage, fetch }) {
    const pending = readPendingJoin(storage);
    if (!pending) return null;
    if (pending.gameId !== expectedGameId) throw new Error('Pending join belongs to another game');
    const originalSession = storage.getItem(sessionKey);
    const rawPending = storage.getItem(pendingKey);
    const restored = await restoreSession({ token: pending.token, expectedGameId, expectedIdentity: pending, secureContext, storage, fetch,
      isCurrentGame: (id, game) => isCurrentGame(id, game) && storage.getItem(sessionKey) === originalSession && storage.getItem(pendingKey) === rawPending });
    if (storage.getItem(pendingKey) === rawPending) storage.removeItem(pendingKey);
    return restored;
  }
  return { restoreSession, stagePendingJoin, readPendingJoin, recoverPendingJoin };
});
