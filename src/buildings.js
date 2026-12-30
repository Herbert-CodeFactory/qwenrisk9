'use strict';

const catalog = require('./building-catalog.json');
const { focuses } = require('./city-economy');
const key = (cityId, type) => `building:${encodeURIComponent(cityId)}:${encodeURIComponent(type)}`;

function validAmounts(values) {
  return values && typeof values === 'object' && !Array.isArray(values) && Object.entries(values).every(([name, amount]) =>
    focuses.includes(name) && Number.isSafeInteger(amount) && amount >= 0);
}

function initialize(state) {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) throw new Error('Invalid building catalog');
  for (const [type, def] of Object.entries(catalog)) {
    if (!/^[a-z][a-z0-9_-]*$/.test(type) || typeof def?.name !== 'string' || !def.name.trim() ||
        !Array.isArray(def.levels) || !def.levels.length || def.levels.some(spec =>
          !Number.isFinite(spec?.days) || spec.days <= 0 || !validAmounts(spec.cost) ||
          ['money','growth','heal','defense','manpower'].some(k => k in spec && (!Number.isSafeInteger(spec[k]) || spec[k]<0)))) throw new Error(`Invalid building definition: ${type}`);
  }
  state.construction ??= [];
  if (!Array.isArray(state.construction)) throw new Error('Invalid construction queue');
  state.buildings ??= {};
  if (typeof state.buildings !== 'object' || Array.isArray(state.buildings)) throw new Error('Invalid building registry');
  for (const [id, b] of Object.entries(state.buildings)) {
    if (b?.id !== id || typeof b.cityId !== 'string' || !Object.hasOwn(state.cities, b.cityId) ||
        typeof b.type !== 'string' || !b.type || id !== key(b.cityId, b.type) ||
        !Number.isSafeInteger(b.level) || b.level < 1) throw new Error(`Invalid building: ${id}`);
  }
  const tails = new Map(), pending = new Set();
  for (const job of state.construction) {
    const city = state.cities[job?.cityId];
    if (!city || city.id !== job.cityId || typeof job.type !== 'string' || !job.type || job.id !== key(city.id, job.type) ||
        !job.ownerId || job.ownerId !== state.provinces[city.provinceId]?.ownerId?.split('|')[0] ||
        job.level !== (state.buildings[job.id]?.level ?? 0) + 1 || pending.has(job.id) ||
        !Number.isSafeInteger(job.startedAt) || !Number.isSafeInteger(job.readyAt) || job.readyAt <= job.startedAt ||
        (tails.has(city.id) && tails.get(city.id) !== job.startedAt)) throw new Error('Invalid construction order');
    pending.add(job.id);
    tails.set(city.id, job.readyAt);
  }
  state.construction.sort((a,b) => a.readyAt - b.readyAt);
}

function upgrade(state, player, cityId, type, target, now, definitions = catalog) {
  if (typeof type !== 'string' || !type || !Object.hasOwn(definitions, type)) return { error: 'Unknown building' };
  if (definitions[type].coastal && !state.cities[cityId].coastal) return { error: 'Requires a coastal city' };
  const id = key(cityId, type);
  const level = state.buildings[id]?.level ?? 0;
  if (!Number.isSafeInteger(target) || target < 1) return { error: 'Invalid target level' };
  if (target <= level) return { completed: true, changed: false };
  const spec = definitions[type].levels[level];
  if (!spec || target !== level + 1) return { error: 'Upgrade unavailable' };
  const queue = state.construction.filter(job => job.cityId === cityId);
  const existing = queue.find(job => job.id === id);
  if (existing) return { order: existing, changed: false };
  const startedAt = Math.max(now, queue.at(-1)?.readyAt ?? now);
  const readyAt = startedAt + Math.ceil(spec.days * state.economy.dayLengthMs);
  if (!Number.isSafeInteger(readyAt) || readyAt <= startedAt) return { error: 'Invalid build duration' };
  const costs = Object.entries(spec.cost);
  for (const [name, amount] of costs) {
    const balance = name === 'cash' ? player.cash : player.stockpile[name];
    if (!focuses.includes(name) || !Number.isSafeInteger(amount) || amount < 0 || !Number.isFinite(balance) || balance < amount) {
      return { error: `Insufficient or invalid ${name === 'cash' ? 'Money' : name}` };
    }
  }
  for (const [name, amount] of costs) {
    if (name === 'cash') player.cash -= amount;
    else player.stockpile[name] -= amount;
  }
  const order = { id, cityId, type, ownerId: player.ownerId, level: target, startedAt, readyAt };
  state.construction.push(order);
  state.construction.sort((a,b) => a.readyAt - b.readyAt);
  return { order, changed: true };
}

function seed(state, city) {
  if (!city.capital) return;
  for (const [type,level] of [['army',1],['air',1],...(city.coastal ? [['port',2]] : [])]) {
    const id = key(city.id,type);
    state.buildings[id] = { id, cityId:city.id, type, level };
  }
}

module.exports = { initialize, upgrade, catalog, seed, key };
