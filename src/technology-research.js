'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

const technologies = Object.freeze([
  Object.freeze({
    id: 'motorized-infantry-l1',
    name: 'Motorized Infantry L1',
    unitId: 'motorized-infantry',
    level: 1,
    cost: Object.freeze({ credits: 1000, components: 50, manpower: 2500 }),
    durationGameMs: MINUTE_MS,
    earliestDay: null,
    prerequisites: Object.freeze([]),
    provisionalCost: true
  }),
  Object.freeze({
    id: 'fighter-jet-l1',
    name: 'Fighter Jet L1',
    unitId: 'fighter-jet',
    level: 1,
    cost: Object.freeze({ credits: 2500, components: 250, manpower: 100, electronics: 100, fuel: 100 }),
    durationGameMs: MINUTE_MS,
    earliestDay: null,
    prerequisites: Object.freeze([]),
    provisionalCost: true
  }),
  Object.freeze({
    id: 'tank-l1',
    name: 'Tank L1',
    unitId: 'tank',
    level: 1,
    cost: Object.freeze({ credits: 5000, components: 1000, manpower: 1000, electronics: 50, fuel: 250 }),
    durationGameMs: DAY_MS,
    earliestDay: 3,
    prerequisites: Object.freeze([]),
    provisionalCost: true
  })
]);

function getTechnology(id) {
  return technologies.find(item => item.id === id) || null;
}

function listTechnologies() {
  return technologies.map(item => ({
    ...item,
    cost: { ...item.cost },
    prerequisites: [...item.prerequisites]
  }));
}

function startResearch(state, ownerId, technologyId, now) {
  const technology = getTechnology(technologyId);
  if (!technology) return { error: 'Unknown technology' };
  if (typeof ownerId !== 'string' || !ownerId || !Number.isSafeInteger(now)) return { error: 'Invalid research order' };

  const player = state.players.find(item => item?.ownerId === ownerId);
  if (!player) return { error: 'Player not found' };
  const day = state.economy?.day;
  if (technology.earliestDay !== null && (!Number.isSafeInteger(day) || day < technology.earliestDay)) {
    return { error: `Technology is available from Day ${technology.earliestDay}` };
  }
  if (technology.prerequisites.some(id => !state.researchedTechnologies.some(item =>
    item.ownerId === ownerId && item.technologyId === id))) return { error: 'Technology prerequisites are not complete' };
  if (state.researchQueue.some(item => item.ownerId === ownerId && item.technologyId === technology.id) ||
      state.researchedTechnologies.some(item => item.ownerId === ownerId && item.technologyId === technology.id)) {
    return { error: 'Technology is already researched or in progress' };
  }

  const balances = { credits: player.cash, ...player.stockpile };
  for (const [resource, amount] of Object.entries(technology.cost)) {
    const balance = balances[resource];
    if (!Number.isFinite(balance) || balance < 0 || balance > Number.MAX_SAFE_INTEGER) return { error: 'Invalid resource balance' };
    if (balance < amount) return { error: `Insufficient ${resource}` };
  }

  const dayLengthMs = state.economy?.dayLengthMs ?? DAY_MS;
  if (!Number.isSafeInteger(dayLengthMs) || dayLengthMs <= 0) return { error: 'Invalid research timing' };
  const durationMs = Math.max(1, Math.ceil(technology.durationGameMs * dayLengthMs / DAY_MS));
  const readyAt = now + durationMs;
  if (!Number.isSafeInteger(readyAt) || readyAt <= now) return { error: 'Invalid research timing' };

  for (const [resource, amount] of Object.entries(technology.cost)) {
    if (resource === 'credits') player.cash -= amount;
    else player.stockpile[resource] -= amount;
  }
  const order = { ownerId, technologyId: technology.id, startedAt: now, readyAt, cost: { ...technology.cost } };
  state.researchQueue.push(order);
  state.researchQueue.sort((a, b) => a.readyAt - b.readyAt || a.startedAt - b.startedAt);
  return { order };
}

function completeDue(state, now) {
  if (!Array.isArray(state?.researchQueue)) return false;
  if (!Array.isArray(state.researchedTechnologies)) state.researchedTechnologies = [];
  let changed = false;
  while (state.researchQueue[0]?.readyAt <= now) {
    const order = state.researchQueue.shift();
    if (!state.researchedTechnologies.some(item => item.ownerId === order.ownerId && item.technologyId === order.technologyId)) {
      state.researchedTechnologies.push({ ownerId: order.ownerId, technologyId: order.technologyId, completedAt: order.readyAt });
    }
    changed = true;
  }
  return changed;
}

module.exports = { DAY_MS, technologies, getTechnology, listTechnologies, startResearch, completeDue };
