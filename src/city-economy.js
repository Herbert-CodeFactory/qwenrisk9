'use strict';

const goods = ['manpower', 'supplies', 'components', 'fuel', 'research'];
const focuses = ['cash', ...goods];
const empty = () => Object.fromEntries(goods.map(name => [name, 0]));
const output = city => city.population;

function initializePlayer(player) {
  if (player.stockpile === undefined) player.stockpile = empty();
  if (!player.stockpile || goods.some(name => !Number.isSafeInteger(player.stockpile[name]) || player.stockpile[name] < 0)) {
    throw new Error('Invalid national stockpile');
  }
}

// The same projection powers both the public ledger and actual settlement.
function forecast(state, ownerOf) {
  const rates = new Map((state.players || []).map(p => [p?.ownerId, { cash: 0, ...empty() }]));
  for (const province of Object.values(state.provinces || {})) {
    const owner = ownerOf(province);
    const rate = owner && rates.get(owner);
    if (!rate) continue;
    rate.cash += 1;
    const city = state.cities?.[province.cityId];
    if (city) rate[city.focus] += output(city);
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

module.exports = { focuses, output, initializePlayer, forecast, settle };
