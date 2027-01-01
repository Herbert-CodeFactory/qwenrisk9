'use strict';

const goods = ['manpower', 'supplies', 'components', 'fuel', 'research', 'electronics'];
const focuses = ['cash', ...goods];
const empty = () => Object.fromEntries(goods.map(name => [name, 0]));
const createStartingStockpile = () => ({ ...empty(), components: 700, supplies: 750 });
const catalog = require('./building-catalog.json');
function bonuses(state) {
  const amounts = new Map();
  for (const { cityId, type, level } of Object.values(state.buildings || {})) {
    const spec = catalog[type]?.levels?.[level - 1];
    if (!spec) continue;
    const total = amounts.get(cityId) || { money:0, growth:0, heal:0, defense:0, manpower:0 };
    for (const k of Object.keys(total)) total[k] += spec[k] || 0;
    amounts.set(cityId, total);
  }
  return amounts;
}
function output(city, amounts) {
  const b = amounts.get(city.id) || {};
  return { output:city.population * (100 + (b.money || 0)) / 10,
    manpower:city.population * (1 + (b.manpower || 0)), components:city.population,
    supplies:city.population * 2, heal:10 + (b.heal || 0),
    growthRate:city.population && city.population < 20 ? 1000 + 10 * (b.growth || 0) : 0,
    defense:b.defense || 0 };
}

function initializePlayer(player) {
  if (player.stockpile === undefined) player.stockpile = empty();
  else if (player.stockpile && typeof player.stockpile === 'object' && !Array.isArray(player.stockpile)) {
    if (player.stockpile.research === undefined) player.stockpile.research = 0;
    if (player.stockpile.electronics === undefined) player.stockpile.electronics = 0;
  }
  if (!player.stockpile || goods.some(name => !Number.isSafeInteger(player.stockpile[name]) || player.stockpile[name] < 0)) {
    throw new Error('Invalid national stockpile');
  }
}

// The same projection powers both the public ledger and actual settlement.
function forecast(state, ownerOf, amounts = bonuses(state)) {
  const rates = new Map((state.players || []).map(p => [p?.ownerId, { cash: 0, ...empty() }]));
  for (const province of Object.values(state.provinces || {})) {
    const owner = ownerOf(province);
    const rate = owner && rates.get(owner);
    if (!rate) continue;
    const city = state.cities?.[province.cityId];
    if (!city) { rate.cash += 1; continue; }
    const daily = output(city, amounts);
    rate.cash += daily.output;
    rate.manpower += daily.manpower;
    rate.components += daily.components;
    rate.supplies += daily.supplies;
  }
  return rates;
}

function settle(state, days, ownerOf) {
  const amounts = bonuses(state);
  const players = new Map(state.players.map(p => [p.ownerId,p]));
  for (const player of state.players) {
    initializePlayer(player);
  }
  for (const province of Object.values(state.provinces)) {
    const player = players.get(ownerOf(province));
    if (!player) continue;
    const city = state.cities?.[province.cityId];
    if (!city) { player.cash = Math.min(Number.MAX_SAFE_INTEGER, player.cash + days); continue; }
    // Batch identical days until population changes. The final day pays before growth.
    for (let left = days; left > 0;) {
      const daily = output(city, amounts);
      const span = daily.growthRate ? Math.min(left, Math.ceil((10000 - city.growth) / daily.growthRate)) : left;
      player.cash = Math.min(Number.MAX_SAFE_INTEGER, player.cash + span * daily.output);
      player.stockpile.manpower = Math.min(Number.MAX_SAFE_INTEGER, player.stockpile.manpower + span * daily.manpower);
      player.stockpile.components = Math.min(Number.MAX_SAFE_INTEGER, player.stockpile.components + span * daily.components);
      player.stockpile.supplies = Math.min(Number.MAX_SAFE_INTEGER, player.stockpile.supplies + span * daily.supplies);
      city.growth += span * daily.growthRate;
      if (city.growth >= 10000) { city.population++; city.growth = city.population >= 20 ? 0 : city.growth - 10000; }
      left -= span;
    }
  }
  for (const unit of state.units) {
    const city = state.cities?.[unit.cityId];
    if (city && unit.status === 'idle' && unit.hp > 0 && unit.hp < unit.maxHp && city.provinceId === unit.provinceId &&
        ownerOf(state.provinces[unit.provinceId]) === unit.ownerId) {
      unit.hp = Math.min(unit.maxHp, unit.hp + days * output(city, amounts).heal);
    }
  }
}

module.exports = { focuses, bonuses, output, initializePlayer, createStartingStockpile, forecast, settle };
