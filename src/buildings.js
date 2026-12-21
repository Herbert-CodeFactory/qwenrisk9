'use strict';

// Only server definitions may authorize construction. No playable types yet.
const catalog = Object.freeze({});
const key = (cityId, type) => `building:${encodeURIComponent(cityId)}:${encodeURIComponent(type)}`;

function initialize(state) {
  state.buildings ??= {};
  if (typeof state.buildings !== 'object' || Array.isArray(state.buildings)) throw new Error('Invalid building registry');
  for (const [id, b] of Object.entries(state.buildings)) {
    if (b?.id !== id || typeof b.cityId !== 'string' || !Object.hasOwn(state.cities, b.cityId) ||
        typeof b.type !== 'string' || !b.type || id !== key(b.cityId, b.type) ||
        !Number.isSafeInteger(b.level) || b.level < 1) throw new Error(`Invalid building: ${id}`);
  }
}

function upgrade(state, player, cityId, type, definitions = catalog) {
  if (typeof type !== 'string' || !type || !Object.hasOwn(definitions, type)) return { error: 'Unknown building' };
  const id = key(cityId, type);
  const level = state.buildings[id]?.level ?? 0;
  const cost = definitions[type].costs[level];
  if (!Number.isSafeInteger(cost) || cost < 0) return { error: 'Upgrade unavailable' };
  if (!Number.isFinite(player.cash) || player.cash < cost) return { error: 'Insufficient funds' };
  player.cash -= cost;
  return (state.buildings[id] = { id, cityId, type, level: level + 1 });
}

module.exports = { initialize, upgrade };
