'use strict';

const goods = ['manpower', 'supplies', 'components', 'fuel', 'research'];
const focuses = ['cash', ...goods];
const empty = () => Object.fromEntries(goods.map(name => [name, 0]));
const catalog = require('./building-catalog.json');
function bonuses(state) {
  const amounts = new Map();
  for (const { cityId, type, level } of Object.values(state.buildings || {})) {
    const focus = state.cities[cityId].focus;
    const bonus = catalog[type]?.levels?.[level - 1]?.bonus?.[focus] ?? 0;
    amounts.set(cityId, (amounts.get(cityId) || 0) + bonus);
  }
  return amounts;
}
const output = (city, amounts) => city.population ? city.population + (amounts.get(city.id) || 0) : 0;

function initializePlayer(player) {
  if (player.stockpile === undefined) player.stockpile = empty();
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
    rate.cash += 1;
    const city = state.cities?.[province.cityId];
    if (city) rate[city.focus] += output(city, amounts);
  }
  return rates;
}

function settle(state, days, ownerOf) {
  const rates = forecast(state, ownerOf);
  for (const player of state.players) {
    initializePlayer(player);
    const rate = rates.get(player.ownerId);
    player.cash = Math.min(Number.MAX_SAFE_INTEGER, player.cash + days * rate.cash);
    for (const name of goods) {
      player.stockpile[name] = Math.min(Number.MAX_SAFE_INTEGER, player.stockpile[name] + days * rate[name]);
    }
  }
}

module.exports = { focuses, bonuses, output, initializePlayer, forecast, settle };
