'use strict';

const fs = require('fs');
const path = require('path');
const styles = require('../public/js/country-identity');
const identities = require('../public/data/country-identity.json');
const { getCountryCatalog } = require('../src/map/country-world');

test('every mapped country has a fixed distinct color and playable countries have local flags', () => {
  const countries = getCountryCatalog();
  expect(Object.keys(identities).sort()).toEqual(countries.map(country => country.code).sort());
  expect(new Set(Object.values(identities).map(identity => identity.color)).size).toBe(countries.length);
  for (const country of countries) {
    expect(identities[country.code].color).toMatch(/^#[0-9a-f]{6}$/);
    const flag = styles.flagPath(identities, country.code);
    if (country.playable) expect(flag).not.toBe('');
    if (flag) expect(fs.existsSync(path.join(__dirname, '..', flag.slice(1)))).toBe(true);
  }
  expect(identities.SWE.color).toBe('#3579b9');
  expect(styles.flagPath(identities, 'SWE')).toBe('/public/flags/se.svg');
  expect(styles.flagPath(identities, 'KOS')).toBe('/public/flags/xk.svg');
});

test('captured land uses its owner country color without changing stored territory identity', () => {
  const players = [{ ownerId: 'p_owner', country: 'SWE' }];
  const owners = styles.ownerCountries(players);
  expect(styles.colorFor(identities, 'NOR', null, owners)).toBe(identities.NOR.color);
  expect(styles.colorFor(identities, 'NOR', 'p_owner|infantry:2', owners)).toBe(identities.SWE.color);
  expect(styles.colorFor(identities, 'SWE', 'ai_NOR', owners)).toBe(identities.NOR.color);
  expect(styles.colorFor(identities, 'SWE', 'unknown', owners)).toBe(identities.SWE.color);
  expect(styles.flagPath(identities, 'unknown')).toBe('');
});

test('every mapped country has a two-color palette, including Sweden and Denmark flag colors', () => {
  for (const country of getCountryCatalog()) {
    const palette = styles.paletteFor(identities, country.code);
    expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.accent).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.primary).not.toBe(palette.accent);
  }
  expect(styles.paletteFor(identities, 'SWE')).toEqual({ primary: '#005293', accent: '#fecb00' });
  expect(styles.paletteFor(identities, 'DNK')).toEqual({ primary: '#c8102e', accent: '#ffffff' });
});

test('owner country resolves captured land for palettes without changing unclaimed country identity', () => {
  const owners = styles.ownerCountries([{ ownerId: 'player', country: 'SWE' }]);
  expect(styles.countryFor(identities, 'NOR', 'player|infantry:2', owners)).toBe('SWE');
  expect(styles.countryFor(identities, 'NOR', null, owners)).toBe('NOR');
  expect(styles.countryFor(identities, 'SWE', 'ai_DNK', owners)).toBe('DNK');
});
