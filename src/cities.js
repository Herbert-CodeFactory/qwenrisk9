'use strict';

const DEFENSE = 1.66;
const Buildings = require('./buildings');
const Economy = require('./city-economy');
const ownerOf = province => typeof province?.ownerId === 'string' ? province.ownerId.split('|')[0] : null;

function initialize(state) {
  state.cities ??= {};
  for (const [provinceId, province] of Object.entries(state.provinces || {})) {
    if (!province?.city && !province?.cityId) continue;
    if (!province.cityId) {
      province.cityId = `city:${provinceId}`;
      state.cities[province.cityId] = { id: province.cityId, provinceId, name: province.city,
        capital: !!province.capital, population: province.population };
      delete province.city;
      delete province.population;
    }
    const city = state.cities[province.cityId];
    if (!city || city.id !== province.cityId || city.provinceId !== provinceId ||
        !Number.isSafeInteger(city.population) || city.population < 0 ||
        (city.focus !== undefined && !Economy.focuses.includes(city.focus))) {
      throw new Error(`Invalid city: ${provinceId}`);
    }
    city.focus ??= 'supplies';
    if (city.buildings !== undefined) {
      if (!city.buildings || typeof city.buildings !== 'object' || Array.isArray(city.buildings) || Object.keys(city.buildings).length) {
        throw new Error(`Invalid embedded buildings: ${provinceId}`);
      }
      delete city.buildings;
    }
  }
  Buildings.initialize(state);
}

function garrison(state, unit) {
  const province = state.provinces[unit.provinceId];
  if (unit.typeId === 'infantry' && province?.cityId && ownerOf(province) === unit.ownerId) unit.cityId = province.cityId;
}

function controlled(state, ownerId, cityId) {
  const city = typeof cityId === 'string' && Object.hasOwn(state.cities, cityId) && state.cities[cityId];
  return city && ownerId && ownerOf(state.provinces[city.provinceId]) === ownerId ? city : null;
}

function setFocus(state, ownerId, cityId, focus) {
  const city = controlled(state, ownerId, cityId);
  if (!city) return { error: 'City not controlled' };
  if (!Economy.focuses.includes(focus)) return { error: 'Unknown production focus' };
  const changed = city.focus !== focus;
  city.focus = focus;
  return { cityId, focus, changed };
}

function upgrade(state, ownerId, cityId, type, level, now, definitions) {
  const player = state.players.find(p => p.ownerId === ownerId);
  if (!player || !controlled(state, ownerId, cityId)) return { error: 'City not controlled' };
  return Buildings.upgrade(state, player, cityId, type, level, now, definitions);
}

function cancelProduction(state, provinceId) {
  if (state.construction) state.construction = state.construction.filter(job => job.cityId !== state.provinces[provinceId]?.cityId);
  if (state.recruitQueue) state.recruitQueue = state.recruitQueue.filter(order => order.provinceId !== provinceId);
}

module.exports = { DEFENSE, ownerOf, initialize, garrison, upgrade, setFocus, cancelProduction };
