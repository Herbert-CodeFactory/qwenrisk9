'use strict';

const DEFENSE = 1.66;
const Buildings = require('./buildings');
const { focuses } = require('./city-economy');
const UnitCapabilities = require('../public/js/unit-capabilities');

const ownerOf = province => typeof province?.ownerId === 'string' ? province.ownerId.split('|')[0] : null;

function initialize(state) {
  state.cities ??= {};
  const created = [];
  for (const [provinceId, province] of Object.entries(state.provinces || {})) {
    if (!province?.city && !province?.cityId) continue;
    if (!province.cityId) {
      province.cityId = `city:${provinceId}`;
      state.cities[province.cityId] = { id: province.cityId, provinceId, name: province.city,
        capital: !!province.capital, coastal: !!province.coastal, population: province.population, growth: 0 };
      created.push(state.cities[province.cityId]);
      delete province.city;
      delete province.population;
    }
    const city = state.cities[province.cityId];
    if (!city || city.id !== province.cityId || city.provinceId !== provinceId ||
        !Number.isSafeInteger(city.population) || city.population < 0 ||
        !Number.isSafeInteger(city.growth) || city.growth < 0 || city.growth >= 10000) {
      throw new Error(`Invalid city: ${provinceId}`);
    }

  }
  Buildings.initialize(state);
  for (const city of created) Buildings.seed(state, city);
}

function garrison(state, unit) {
  const province = state.provinces[unit.provinceId];
  if (UnitCapabilities.isMotorizedInfantry(unit) && province?.cityId && ownerOf(province) === unit.ownerId) unit.cityId = province.cityId;
}

function controlled(state, ownerId, cityId) {
  const city = typeof cityId === 'string' && Object.hasOwn(state.cities, cityId) && state.cities[cityId];
  return city && ownerId && ownerOf(state.provinces[city.provinceId]) === ownerId ? city : null;
}


function upgrade(state, ownerId, cityId, type, level, now, definitions) {
  const player = state.players.find(p => p.ownerId === ownerId);
  if (!player || !controlled(state, ownerId, cityId)) return { error: 'City not controlled' };
  const catalog = definitions ?? Buildings.catalog;
  const result = Buildings.upgrade(state, player, cityId, type, level, now, catalog);
  if (result.changed && result.order) result.order.cost = { ...catalog[type].levels[level - 1].cost };
  return result;
}

function cancelConstruction(state, ownerId, cityId, type, now, definitions = Buildings.catalog) {
  const player = state.players.find(p => p.ownerId === ownerId);
  if (!player || !controlled(state, ownerId, cityId)) return { error: 'City not controlled' };
  if (!Number.isSafeInteger(now)) return { error: 'Invalid cancellation time' };
  const queue = state.construction.filter(job => job.cityId === cityId).sort((a,b) => a.readyAt - b.readyAt);
  const index = queue.findIndex(job => job.type === type);
  if (index < 0) return { error: 'Construction not found' };
  const job = queue[index];
  if (job.ownerId !== ownerId) return { error: 'Construction not controlled' };
  const costs = job.cost ?? definitions?.[job.type]?.levels?.[job.level - 1]?.cost;
  if (!costs || typeof costs !== 'object' || Array.isArray(costs) ||
      Object.entries(costs).some(([name, amount]) => !focuses.includes(name) || !Number.isSafeInteger(amount) || amount < 0 ||
        (name !== 'cash' && !Object.hasOwn(player.stockpile, name)))) return { error: 'Invalid construction cost' };
  const refund = {};
  for (const [name, amount] of Object.entries(costs)) {
    const balance = name === 'cash' ? player.cash : player.stockpile[name];
    const returned = name === 'cash' ? amount / 2 : Math.floor(amount / 2);
    if (!Number.isFinite(balance) || balance < 0 || !Number.isFinite(returned)) return { error: 'Invalid resource balance' };
    refund[name] = returned;
  }
  const suffix = queue.slice(index + 1);
  let nextStart = queue[index - 1]?.readyAt ?? now;
  const rescheduled = [];
  for (const queued of suffix) {
    const duration = queued.readyAt - queued.startedAt;
    const readyAt = nextStart + duration;
    if (!Number.isSafeInteger(duration) || duration <= 0 || !Number.isSafeInteger(readyAt) || readyAt <= nextStart) {
      return { error: 'Invalid construction schedule' };
    }
    rescheduled.push({ job:queued, startedAt:nextStart, readyAt });
    nextStart = readyAt;
  }
  state.construction = state.construction.filter(item => item !== job);
  for (const item of rescheduled) Object.assign(item.job, { startedAt:item.startedAt, readyAt:item.readyAt });
  state.construction.sort((a,b) => a.readyAt - b.readyAt);
  for (const [name, amount] of Object.entries(refund)) {
    if (name === 'cash') player.cash = Math.min(Number.MAX_SAFE_INTEGER, player.cash + amount);
    else player.stockpile[name] = Math.min(Number.MAX_SAFE_INTEGER, player.stockpile[name] + amount);
  }
  return { changed:true, cancelled:{ cityId, type, level:job.level }, refund };
}

function cancelProduction(state, provinceId) {
  if (state.construction) state.construction = state.construction.filter(job => job.cityId !== state.provinces[provinceId]?.cityId);
  if (state.recruitQueue) state.recruitQueue = state.recruitQueue.filter(order => order.provinceId !== provinceId);
}

module.exports = { DEFENSE, ownerOf, initialize, garrison, upgrade, cancelConstruction, cancelProduction };
