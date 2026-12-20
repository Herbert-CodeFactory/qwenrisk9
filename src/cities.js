'use strict';

const DEFENSE = 1.66;
// No player-built structures are approved yet. Costs are per successive level.
const catalog = Object.freeze({});
const ownerOf = province => typeof province?.ownerId === 'string' ? province.ownerId.split('|')[0] : null;

function initialize(state) {
  state.cities ??= {};
  for (const [provinceId, province] of Object.entries(state.provinces || {})) {
    if (!province?.city && !province?.cityId) continue;
    if (!province.cityId) {
      province.cityId = `city:${provinceId}`;
      state.cities[province.cityId] = { id: province.cityId, provinceId, name: province.city,
        capital: !!province.capital, population: province.population, buildings: {} };
      delete province.city;
      delete province.population;
    }
    const city = state.cities[province.cityId];
    if (!city || city.id !== province.cityId || city.provinceId !== provinceId ||
        !Number.isSafeInteger(city.population) || city.population < 0 || !city.buildings ||
        Array.isArray(city.buildings) || typeof city.buildings !== 'object' ||
        Object.values(city.buildings).some(level => !Number.isSafeInteger(level) || level < 1)) {
      throw new Error(`Invalid city: ${provinceId}`);
    }
  }
}

function garrison(state, unit) {
  const province = state.provinces[unit.provinceId];
  if (unit.typeId === 'infantry' && province?.cityId && ownerOf(province) === unit.ownerId) unit.cityId = province.cityId;
}

function upgrade(state, ownerId, cityId, type, definitions = catalog) {
  const city = typeof cityId === 'string' && Object.hasOwn(state.cities, cityId) && state.cities[cityId];
  const player = state.players.find(p => p.ownerId === ownerId);
  if (!city || !player || !ownerId || ownerOf(state.provinces[city.provinceId]) !== ownerId) return { error: 'City not controlled' };
  if (typeof type !== 'string' || !Object.hasOwn(definitions, type)) return { error: 'Unknown building' };
  const current = city.buildings[type] ?? 0;
  const cost = definitions[type].costs[current];
  if (!Number.isSafeInteger(cost) || cost < 0) return { error: 'Upgrade unavailable' };
  if (!Number.isFinite(player.cash) || player.cash < cost) return { error: 'Insufficient funds' };
  player.cash -= cost;
  city.buildings[type] = current + 1;
  return { cityId, type, level: current + 1 };
}

function cancelProduction(state, provinceId) {
  if (state.recruitQueue) state.recruitQueue = state.recruitQueue.filter(order => order.provinceId !== provinceId);
}

module.exports = { DEFENSE, ownerOf, initialize, garrison, upgrade, cancelProduction };
