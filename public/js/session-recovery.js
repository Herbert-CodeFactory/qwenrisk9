'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SessionRecovery = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  async function restoreSession({ token, expectedGameId, isCurrentGame = () => true, secureContext, storage, fetch }) {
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
    const stateResponse = await fetch('/api/game', { cache: 'no-store' });
    if (!stateResponse.ok) throw new Error('Unable to refresh game state');
    const game = await stateResponse.json();
    const players = Array.isArray(game?.players) ? game.players : [];
    const matches = players.filter(player => player && (player.ownerId === identity.ownerId || player.country === identity.country));
    if (game?.id !== identity.gameId || game.id !== expectedGameId || !isCurrentGame(identity.gameId, game) || !game.provinces || !Object.prototype.hasOwnProperty.call(game.provinces, identity.country) || matches.length !== 1 || matches[0].ownerId !== identity.ownerId || matches[0].country !== identity.country) {
      throw new Error('Game state changed while restoring session');
    }
    try {
      storage.setItem('qwenrisk9.session', token);
      if (storage.getItem('qwenrisk9.session') !== token) throw new Error('Session was not retained');
    } catch (_) {
      throw new Error('Unable to store recovered session');
    }
    return { identity, game };
  }
  return { restoreSession };
});
