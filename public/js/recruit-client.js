'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RecruitClient = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function createClient({ storage, randomId, fetch }) {
    function pending({ gameId, ownerId }) {
      const key = `qwenrisk9.pendingRecruit.${JSON.stringify([gameId, ownerId])}`;
      const saved = storage.getItem(key);
      if (saved === null) return null;
      const value = JSON.parse(saved);
      if (!value || typeof value.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value.requestId) || typeof value.provinceId !== 'string' || !value.provinceId) throw new Error('Invalid pending recruitment request');
      return value;
    }
    async function submit({ gameId, ownerId, provinceId, token }) {
      if (![gameId, ownerId, provinceId, token].every(value => typeof value === 'string' && value)) {
        throw new Error('A game, player, territory and session are required');
      }
      const key = `qwenrisk9.pendingRecruit.${JSON.stringify([gameId, ownerId])}`;
      let order = pending({ gameId, ownerId });
      if (order) {
        if (order.provinceId !== provinceId) throw new Error(`Retry the pending recruitment in ${order.provinceId} first`);
      } else {
        order = { provinceId, requestId: randomId() };
        if (typeof order.requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(order.requestId)) throw new Error('Unable to create recruitment request ID');
        const serialized = JSON.stringify(order);
        try {
          storage.setItem(key, serialized);
          if (storage.getItem(key) !== serialized) throw new Error('Unable to store pending recruitment');
        } catch (error) {
          const failure = new Error(error?.message || 'Unable to store pending recruitment');
          failure.requestNotSent = true;
          throw failure;
        }
      }
      const response = await fetch('/api/units/recruit', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(order)
      });
      const data = await response.json();
      if (response.ok || response.status === 400) storage.removeItem(key);
      return { ok: response.ok, status: response.status, data };
    }
    return { submit, pending };
  }
  return { createClient };
});
