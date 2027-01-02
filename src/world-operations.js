'use strict';

const { createUnitInstance } = require('./unit-instances');
const UnitCapabilities = require('../public/js/unit-capabilities');
const Cities = require('./cities');
const Buildings = require('./buildings');
const Economy = require('./city-economy');
const { DAY_MS } = require('./game-clock');
const TechnologyResearch = require('./technology-research');
const { canEnter, canTraverse, findRoute } = require('../public/js/unit-routing');
const SeaPassages = require('../public/js/sea-passages');
const { legDurationMs } = require('./movement-distance');
const { routeTimes } = require('../public/js/movement-eta');
const movementAnchors = Object.fromEntries(Object.entries(require('../assets/city-districts.json'))
  .map(([id, district]) => [id, district.anchor]));

function bump(state) {
  state.revision = (Number.isSafeInteger(state.revision) ? state.revision : 0) + 1;
}

function initializeWorld(state, now) {
  Cities.initialize(state);
  state.recruitQueue ??= [];
  state.researchQueue ??= [];
  state.researchedTechnologies ??= [];
  if (!Array.isArray(state.researchQueue) || !Array.isArray(state.researchedTechnologies)) throw new Error('Invalid research state');
  state.researchQueue.sort((a, b) => a.readyAt - b.readyAt || a.startedAt - b.startedAt);
  if (!Array.isArray(state.units)) state.units = [];
  for (const unit of state.units) if (unit && unit.cityId === undefined) Cities.garrison(state, unit);
  if (!state.economy || !Number.isFinite(state.economy.lastDayAt)) {
    state.economy = { lastDayAt: now, day: 0 };
  }
  for (const player of state.players || []) initializePlayer(state, player);
}

function initializePlayer(state, player) {
  Economy.initializePlayer(player);
  if (!Object.prototype.hasOwnProperty.call(player, 'cash')) player.cash = state.provinces[player.country]?.cityId ? 300 : 1;
  if (!player.startingGarrisonsInitialized) {
    const cityProvinceIds = Object.entries(state.provinces || {})
      .filter(([, province]) => province?.cityId && Cities.ownerOf(province) === player.ownerId)
      .map(([provinceId]) => provinceId);
    const startingProvinceIds = cityProvinceIds.length ? cityProvinceIds : player.infantryInitialized ? [] : [player.country];
    for (const provinceId of startingProvinceIds) {
      const alreadyGarrisoned = state.units.some(unit => unit?.ownerId === player.ownerId && unit.provinceId === provinceId &&
        UnitCapabilities.isMotorizedInfantry(unit));
      if (alreadyGarrisoned) continue;
      const unit = createUnitInstance({ typeId: 'infantry', ownerId: player.ownerId, provinceId });
      state.units.push(unit);
      Cities.garrison(state, unit);
    }
    player.infantryInitialized = true;
    player.startingGarrisonsInitialized = true;
  }
}

function advanceWorld(state, now, dayMs) {
  let changed = false;
  function payDaysThrough(time) {
    const elapsedDays = Math.max(0, Math.floor((time - state.economy.lastDayAt) / dayMs));
    if (!elapsedDays) return;
    // Defensive NPCs rebuild their home garrison, never a captured province.
    for (const npc of Array.isArray(state.aiOpponents) ? state.aiOpponents : []) {
      const home = state.provinces[npc?.homeProvince];
      if (home && npc.id === `ai_${home.countryId}` && home.ownerId === npc.id &&
          Number.isFinite(home.troops) && home.troops >= 0 && home.troops < 2) {
        home.troops = Math.min(2, home.troops + elapsedDays);
      }
    }
    Economy.settle(state, elapsedDays, Cities.ownerOf);
    state.economy.lastDayAt += elapsedDays * dayMs;
    state.economy.day = (state.economy.day || 0) + elapsedDays;
    changed = true;
  }
  for (;;) {
    const unit = state.units.filter(item => item.status === 'moving' && item.movement && item.movement.arrivesAt <= now)
      .sort((a, b) => a.movement.arrivesAt - b.movement.arrivesAt || String(a.id).localeCompare(String(b.id)))[0];
    // Finish production before arrivals at the same instant, even after downtime.
    const order = state.recruitQueue?.[0];
    const job = state.construction?.[0];
    const deadline = Math.min(now, unit?.movement.arrivesAt ?? Infinity);
    if (job && job.readyAt <= deadline && job.readyAt <= (order?.readyAt ?? Infinity)) {
      payDaysThrough(job.readyAt - 1);
      state.construction.shift();
      const { id, cityId, type, level, ownerId } = job;
      if (Cities.ownerOf(state.provinces[state.cities[cityId].provinceId]) === ownerId) {
        state.buildings[id] = { id, cityId, type, level };
      }
      changed = true;
      continue;
    }
    if (order && order.readyAt <= deadline) {
      state.recruitQueue.shift();
      if (Cities.ownerOf(state.provinces[order.provinceId]) === order.ownerId) {
        const recruit = { ...order, status: 'idle' };
        delete recruit.readyAt;
        delete recruit.startedAt;
        Cities.garrison(state, recruit);
        state.units.push(recruit);
      }
      changed = true;
      continue;
    }
    if (!unit) break;
    const movement = unit.movement;
    payDaysThrough(movement.arrivesAt);
    if (unit.hp > 0 && canTraverse(state, unit.ownerId, movement.from, movement.to) && canEnter(state, unit.ownerId, movement.to, unit.id)) {
      const target = state.provinces[movement.to];
      const ownerParts = typeof target.ownerId === 'string' ? target.ownerId.split('|') : [];
      if (ownerParts[0] !== unit.ownerId && UnitCapabilities.canCapture(unit)) {
        target.ownerId = [unit.ownerId, ...ownerParts.slice(1)].join('|');
        Cities.cancelProduction(state, movement.to);
      }
      unit.provinceId = movement.to;
      delete unit.cityId;
      Cities.garrison(state, unit);
      const remaining = Array.isArray(movement.remaining) ? movement.remaining : [];
      const next = remaining[0];
      const nextDuration = Array.isArray(movement.remainingDurationsMs) ? movement.remainingDurationsMs[0] : movement.durationMs;
      if (next && Number.isFinite(nextDuration) && nextDuration > 0 && canTraverse(state, unit.ownerId, unit.provinceId, next) && canEnter(state, unit.ownerId, unit.provinceId, unit.id) && canEnter(state, unit.ownerId, next, unit.id)) {
        unit.movement = { from: unit.provinceId, to: next, startedAt: movement.arrivesAt, arrivesAt: movement.arrivesAt + nextDuration, remaining: remaining.slice(1), durationMs: nextDuration };
        if (Array.isArray(movement.remainingDurationsMs)) unit.movement.remainingDurationsMs = movement.remainingDurationsMs.slice(1);
        if (Array.isArray(movement.remainingWaypoints)) {
          unit.movement.waypoints = movement.remainingWaypoints[0];
          unit.movement.remainingWaypoints = movement.remainingWaypoints.slice(1);
        }
        changed = true;
        continue;
      }
    }
    unit.status = 'idle';
    unit.movement = null;
    changed = true;
  }
  payDaysThrough(now);
  if (TechnologyResearch.completeDue(state, now)) changed = true;
  if (changed) bump(state);
  return changed;
}

function changeDayLength(state, now, newDayMs) {
  const oldDayMs = state.economy.dayLengthMs;
  const changed = oldDayMs !== newDayMs;
  if (Number.isFinite(oldDayMs) && oldDayMs > 0 && oldDayMs !== newDayMs) {
    advanceWorld(state, now, oldDayMs);
    const elapsed = Math.max(0, now - state.economy.lastDayAt);
    state.economy.lastDayAt = now - Math.floor(elapsed * newDayMs / oldDayMs);
  }
  state.economy.dayLengthMs = newDayMs;
  return changed;
}

function recruitInfantry(state, ownerId, provinceId, now = Date.now()) {
  if (typeof provinceId !== 'string' || !provinceId || !Object.prototype.hasOwnProperty.call(state.provinces, provinceId)) {
    return { error: 'Invalid province ID' };
  }
  const player = state.players.find(p => p.ownerId === ownerId);
  const province = state.provinces[provinceId];
  if (typeof ownerId !== 'string' || !ownerId || !player || !province || typeof province.ownerId !== 'string' || province.ownerId.split('|')[0] !== ownerId) return { error: 'Territory is not owned by player' };
  const cost = UnitCapabilities.getUnitSpec('infantry')?.recruitmentCost;
  if (!cost || typeof cost !== 'object' || Array.isArray(cost) || Object.entries(cost).some(([resource, amount]) =>
    !Economy.focuses.includes(resource) || !Number.isSafeInteger(amount) || amount < 0)) return { error: 'Invalid recruitment cost' };
  for (const [resource, amount] of Object.entries(cost)) {
    const balance = resource === 'cash' ? player.cash : player.stockpile?.[resource];
    const validBalance = resource === 'cash'
      ? Number.isFinite(balance) && balance >= 0 && balance <= Number.MAX_SAFE_INTEGER
      : Number.isSafeInteger(balance) && balance >= 0;
    if (!validBalance) return { error: 'Invalid balance' };
    if (balance < amount) return { error: resource === 'cash' ? 'Insufficient funds' : `Insufficient ${resource}` };
  }
  if ((province.cityId || province.rural) && !state.buildings?.[Buildings.key(province.cityId,'army')]) return { error:'Army Base required' };
  const queue = state.recruitQueue ?? [];
  const previous = queue.findLast(order => order.provinceId === provinceId);
  const startedAt = Math.max(now, previous?.readyAt ?? now);
  const readyAt = startedAt + (state.economy?.dayLengthMs ?? DAY_MS);
  if (!Number.isSafeInteger(readyAt) || readyAt <= startedAt) return { error: 'Invalid training time' };
  const unit = { ...createUnitInstance({ typeId: 'infantry', ownerId, provinceId }), status: 'queued', startedAt, readyAt };
  for (const [resource, amount] of Object.entries(cost)) {
    if (resource === 'cash') player.cash -= amount;
    else player.stockpile[resource] -= amount;
  }
  queue.push(unit);
  state.recruitQueue = queue.sort((a,b) => a.readyAt - b.readyAt);
  bump(state);
  return { unit };
}

function startResearch(state, ownerId, technologyId, now = Date.now()) {
  const result = TechnologyResearch.startResearch(state, ownerId, technologyId, now);
  if (result.order) bump(state);
  return result;
}

function orderMovement(state, ownerId, unitId, destinationId, now, timing, append = false) {
  if (typeof append !== 'boolean') return { error: 'Invalid append flag' };
  const unit = state.units.find(u => u.id === unitId);
  if (!unit || unit.ownerId !== ownerId) return { error: 'Unit is not owned by player' };
  const moving = unit.status === 'moving' && unit.movement;
  if ((!moving && unit.status !== 'idle') || unit.hp <= 0) return { error: 'Unit is moving or unavailable' };
  if (!Number.isFinite(now)) return { error: 'Invalid movement timing' };
  const tail = moving && append ? routeTimes(unit) : null;
  if (moving && append && !Number.isSafeInteger(tail?.finalAt)) return { error: 'Invalid queued movement' };
  const prefix = tail ? moving.remaining ?? [] : [];
  if (!Array.isArray(prefix)) return { error: 'Invalid queued movement' };
  const origin = tail ? tail.finalId : moving ? moving.to : unit.provinceId;
  if (moving && (!Number.isFinite(unit.movement.arrivesAt) || !Number.isFinite(unit.movement.startedAt))) return { error: 'Invalid current movement' };
  if (!canEnter(state, ownerId, origin, unit.id)) return { error: 'Origin is hostile or defended' };
  const hasPlanner = timing && typeof timing === 'object' && Object.prototype.hasOwnProperty.call(timing, 'routePlanner');
  const planner = hasPlanner ? timing.routePlanner : null;
  if (tail && origin === destinationId) return { error: 'Destination already last in route' };
  if (prefix.length && (hasPlanner !== Array.isArray(moving.remainingWaypoints) ||
      (hasPlanner && moving.remainingWaypoints.length !== prefix.length))) return { error: 'Incompatible queued route' };
  if (moving && unit.movement.waypoints !== undefined && !hasPlanner && origin !== destinationId) {
    return { error: 'Route planner unavailable for moving unit' };
  }
  let route, durations, waypoints;
  try {
    const start = tail ? tail.finalAt : moving ? moving.arrivesAt : now;
    if (!Number.isSafeInteger(start)) throw new Error('Invalid movement timing');
    if (hasPlanner && typeof planner !== 'function') throw new Error('Invalid route planner');
    if (hasPlanner && !(moving && origin === destinationId)) {
      const startPath = prefix.length ? moving.remainingWaypoints.at(-1) : moving?.waypoints;
      const legs = planner({ state, ownerId, unitId: unit.id, origin, destinationId, timing, startPath });
      if (!Array.isArray(legs) || !legs.length || legs[legs.length - 1]?.to !== destinationId) throw new Error('Invalid route plan');
      route = []; durations = []; waypoints = [];
      let from = origin, at = start;
      let endpoint = startPath?.at(-1);
      for (const leg of legs) {
        if (!leg || typeof leg.to !== 'string' || !canTraverse(state, ownerId, from, leg.to) ||
            !canEnter(state, ownerId, leg.to, unit.id) ||
            !Number.isSafeInteger(leg.durationMs) || leg.durationMs <= 0 || !Number.isSafeInteger(at + leg.durationMs) ||
            !Array.isArray(leg.waypoints) || leg.waypoints.length < 2) throw new Error('Invalid route plan');
        let last = -1;
        const path = leg.waypoints.map(point => {
          if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isSafeInteger(point.offsetMs) ||
              point.offsetMs <= last || point.offsetMs > leg.durationMs) throw new Error('Invalid route plan');
          last = point.offsetMs;
          return { x: point.x, y: point.y, at: at + point.offsetMs };
        });
        if (leg.waypoints[0].offsetMs !== 0 || last !== leg.durationMs ||
            (endpoint && (endpoint.x !== path[0].x || endpoint.y !== path[0].y))) throw new Error('Invalid route plan');
        endpoint = path[path.length - 1];
        route.push(leg.to); durations.push(leg.durationMs); waypoints.push(path);
        from = leg.to; at += leg.durationMs;
      }
    } else {
      route = moving && origin === destinationId ? [] : findRoute(state, ownerId, unit.id, origin, destinationId);
      if (!route) return { error: 'Destination is not a reachable neighbor or is hostile or defended' };
      let from = origin;
      durations = route.map(to => {
        const base = typeof timing === 'number' ? timing : legDurationMs(movementAnchors[from], movementAnchors[to], timing);
        const duration = state.provinces[from].crossings?.includes(to) ? Math.ceil(base * 1.5) : base;
        if (!Number.isSafeInteger(duration) || duration <= 0) throw new Error('Invalid movement timing');
        from = to;
        return duration;
      });
      if (!Number.isSafeInteger(start + durations.reduce((sum, duration) => sum + duration, 0))) throw new Error('Invalid movement timing');
    }
  } catch (_) { return { error: 'Invalid movement timing or missing geography' }; }
  if (moving) {
    if (prefix.length) {
      const previous = moving.remainingDurationsMs ?? prefix.map(() => moving.durationMs);
      route = prefix.concat(route);
      durations = previous.concat(durations);
      if (waypoints) waypoints = moving.remainingWaypoints.concat(waypoints);
    }
    if (append && route.length > 1024) return { error: 'Movement queue is full' };
    unit.movement = { ...unit.movement, remaining: route, remainingDurationsMs: durations };
    if (waypoints) unit.movement.remainingWaypoints = waypoints;
    else delete unit.movement.remainingWaypoints;
    bump(state);
    return { unit };
  }
  const durationMs = durations[0];
  unit.movement = { from: unit.provinceId, to: route[0], startedAt: now, arrivesAt: now + durationMs, remaining: route.slice(1), durationMs, remainingDurationsMs: durations.slice(1) };
  if (waypoints) {
    unit.movement.waypoints = waypoints[0];
    unit.movement.remainingWaypoints = waypoints.slice(1);
  }
  unit.status = 'moving';
  bump(state);
  return { unit };
}

function setPassageBlockade(state, ownerId, unitId, passageId, active) {
  const passage = typeof passageId === 'string' && Object.prototype.hasOwnProperty.call(SeaPassages.passages, passageId)
    ? SeaPassages.passages[passageId] : null;
  const unit = state.units.find(item => item.id === unitId);
  if (typeof active !== 'boolean' || passage?.blockadeable === false || !SeaPassages.exists(state, passage)) return { error: 'Invalid passage or blockade order' };
  if (!unit || typeof ownerId !== 'string' || !ownerId || unit.ownerId !== ownerId) return { error: 'Unit is not owned by player' };
  if (!SeaPassages.navalTypes.has(unit.typeId) || !Number.isFinite(unit.hp) || unit.hp <= 0 || unit.status !== 'idle') return { error: 'Naval unit is unavailable' };
  if (active && unit.seaZoneId !== passage.seaZoneId) return { error: 'Naval unit is not in this sea passage' };
  if (!active && unit.blockadePassageId !== passage.id) return { error: 'Unit is not blockading this passage' };
  if (active && unit.blockadePassageId === passage.id) return { ok: true };
  if (active) {
    unit.blockadePassageId = passage.id;
    for (const crossing of state.units) {
      if (!crossing || crossing.ownerId === ownerId || crossing.status !== 'moving' || !crossing.movement) continue;
      if (SeaPassages.between(crossing.movement.from, crossing.movement.to) !== passage) continue;
      crossing.status = 'idle';
      delete crossing.movement;
    }
  } else delete unit.blockadePassageId;
  bump(state);
  return { ok: true };
}

// Provisional direct fire: one attack per infantry unit every five seconds.
function attackUnit(state, ownerId, unitId, targetId, now) {
  if (typeof unitId !== 'string' || typeof targetId !== 'string' || !Number.isFinite(now)) return { error: 'Invalid unit or target' };
  const attacker = state.units.find(unit => unit.id === unitId);
  const target = state.units.find(unit => unit.id === targetId);
  if (!attacker || attacker.ownerId !== ownerId) return { error: 'Unit is not owned by player' };
  if (!target || target.ownerId === ownerId || target.id === attacker.id) return { error: 'Target must be an enemy unit' };
  if (!UnitCapabilities.isMotorizedInfantry(attacker) || attacker.status !== 'idle' || !Number.isFinite(attacker.hp) || attacker.hp <= 0) return { error: 'Attacker is unavailable' };
  if (target.status !== 'idle' || !Number.isFinite(target.hp) || target.hp <= 0) return { error: 'Target is unavailable' };
  const source = Object.prototype.hasOwnProperty.call(state.provinces, attacker.provinceId) ? state.provinces[attacker.provinceId] : null;
  const targetExists = Object.prototype.hasOwnProperty.call(state.provinces, target.provinceId);
  if (!source || !targetExists || (attacker.provinceId !== target.provinceId && (!Array.isArray(source.neighbors) || !source.neighbors.includes(target.provinceId)))) return { error: 'Target is out of range' };
  if (Number.isFinite(attacker.attackReadyAt) && attacker.attackReadyAt > now) return { error: 'Attack is on cooldown' };
  if (!Number.isFinite(attacker.attackValue) || attacker.attackValue <= 0) return { error: 'Attacker has no attack power' };
  const province = state.provinces[target.provinceId];
  const defended = province.cityId && province.cityId === target.cityId && Cities.ownerOf(province) === target.ownerId;
  const fort = defended ? Economy.bonuses(state).get(target.cityId)?.defense || 0 : 0;
  const damage = Math.min(target.hp, attacker.attackValue / (defended ? Cities.DEFENSE * (1 + fort / 100) : 1));
  target.hp -= damage;
  target.isAlive = target.hp > 0;
  if (!target.isAlive) target.status = 'destroyed';
  attacker.attackReadyAt = now + 5000;
  bump(state);
  return { damage, target };
}

function setGarrison(state, ownerId, unitId, active) {
  const unit = state.units.find(u => u.id === unitId);
  const province = state.provinces[unit?.provinceId];
  if (typeof active !== 'boolean' || !unit || unit.ownerId !== ownerId || unit.status !== 'idle' ||
      unit.typeId !== 'infantry' || !(unit.hp > 0) || !province?.cityId || Cities.ownerOf(province) !== ownerId) {
    return { error: 'Garrison unavailable' };
  }
  unit.cityId = active ? province.cityId : null;
  bump(state);
  return { ok: true };
}

module.exports = { initializeWorld, initializePlayer, advanceWorld, changeDayLength, recruitInfantry, startResearch, orderMovement, setPassageBlockade, attackUnit, setGarrison };
