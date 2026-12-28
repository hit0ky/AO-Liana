import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorldZones, CITY_SOURCES } from '../scripts/build-world-zones.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'world-zones.json'), 'utf8'));
const zones = data.zones;
const KEYS = ['name', 'color', 'tier', 'biome', 'quality', 'city', 'x', 'y', 'portal'];
const COLORS = new Set(['blue', 'yellow', 'red', 'black', 'city', 'city-black']);
const BIOMES = new Set(['forest', 'highland', 'steppe', 'swamp', 'mountain', 'mists', '']);
const count = values => values.reduce((map, value) => (map[value] = (map[value] || 0) + 1, map), {});

test('world zones file contains 414 sorted unique zones with stable schema', () => {
  assert.deepEqual(Object.keys(data), ['zones']);
  assert.equal(zones.length, 414);
  assert.equal(new Set(zones.map(zone => zone.name)).size, 414);
  assert.deepEqual(zones.map(zone => zone.name), zones.map(zone => zone.name).slice().sort());
  for (const zone of zones) {
    assert.deepEqual(Object.keys(zone), KEYS);
    assert.equal(typeof zone.name, 'string');
    assert.ok(zone.name.length > 0);
    assert.equal(typeof zone.color, 'string');
    assert.ok(Number.isInteger(zone.tier));
    assert.equal(typeof zone.biome, 'string');
    assert.ok(zone.quality === null || Number.isInteger(zone.quality));
    assert.equal(typeof zone.city, 'string');
    assert.ok(Number.isFinite(zone.x) && Number.isFinite(zone.y));
    assert.equal(typeof zone.portal, 'boolean');
  }
});

test('world zones colors and counts match the source map', () => {
  for (const zone of zones) assert.ok(COLORS.has(zone.color), zone.name + ': ' + zone.color);
  const colors = count(zones.map(zone => zone.color));
  assert.equal(colors.blue, 52);
  assert.equal(colors.yellow, 42);
  assert.equal(colors.red, 30);
  assert.equal(colors.black, 276);
  assert.equal((colors.city || 0) + (colors['city-black'] || 0), 14);
  assert.equal(colors.city, 5);
  assert.equal(colors['city-black'], 9);
});

test('world zones quality is set for every black zone and null elsewhere', () => {
  for (const zone of zones) {
    if (zone.color === 'black') assert.ok(Number.isInteger(zone.quality) && zone.quality >= 1 && zone.quality <= 6, zone.name);
    else assert.equal(zone.quality, null, zone.name);
  }
  const black = zones.filter(zone => zone.color === 'black');
  assert.equal(black.filter(zone => zone.quality !== null).length, 276);
  assert.deepEqual(count(black.map(zone => zone.quality)), { 1: 65, 2: 84, 3: 42, 4: 38, 5: 27, 6: 20 });
});

test('world zones biomes are valid and cover all zones', () => {
  for (const zone of zones) assert.ok(BIOMES.has(zone.biome), zone.name + ': ' + zone.biome);
  const biomes = count(zones.map(zone => zone.biome));
  assert.equal(biomes[''], undefined);
  assert.equal(zones.filter(zone => zone.biome).length, 414);
  assert.deepEqual(biomes, { highland: 83, swamp: 83, mountain: 83, forest: 83, steppe: 82 });
});

test('world zones nearest city is populated for royal zones and cities map to themselves', () => {
  for (const zone of zones) assert.ok(zone.city === '' || CITY_SOURCES.includes(zone.city), zone.name + ': ' + zone.city);
  for (const zone of zones.filter(zone => zone.color === 'blue' || zone.color === 'yellow')) {
    assert.ok(CITY_SOURCES.includes(zone.city), zone.name + ': ' + zone.city);
  }
  for (const name of CITY_SOURCES) {
    const city = zones.find(zone => zone.name === name);
    assert.ok(city);
    assert.equal(city.city, name);
  }
  assert.equal(zones.find(zone => zone.name === 'Caerleon').color, 'city-black');
  assert.equal(zones.find(zone => zone.name === "Arthur's Rest").city, '');
  assert.equal(zones.filter(zone => zone.color === 'black' && zone.city === '').length, 276);
});

test('world zones mark the five Avalon portal exits', () => {
  const portals = zones.filter(zone => zone.portal).map(zone => zone.name);
  assert.deepEqual(portals, ['Bridgewatch Portal', 'Fort Sterling Portal', 'Lymhurst Portal', 'Martlock Portal', 'Thetford Portal']);
  for (const zone of zones.filter(zone => zone.portal)) {
    assert.ok(zone.name.endsWith(' Portal'));
    assert.equal(zone.color, 'city-black');
    assert.equal(zone.city, '');
  }
  for (const zone of zones.filter(zone => !zone.portal)) assert.ok(!zone.name.endsWith(' Portal'));
});

test('world zones contain expected concrete entries', () => {
  assert.deepEqual(zones.find(zone => zone.name === 'Tharcal Fissure'), {
    name: 'Tharcal Fissure', color: 'yellow', tier: 5, biome: 'mountain', quality: null,
    city: 'Fort Sterling', x: 76.23, y: -235.27, portal: false
  });
  assert.deepEqual(zones.find(zone => zone.name === 'Black Monastery'), {
    name: 'Black Monastery', color: 'black', tier: 8, biome: 'swamp', quality: 6,
    city: '', x: -73.76, y: 191.85, portal: false
  });
  assert.deepEqual(zones.find(zone => zone.name === 'Caerleon'), {
    name: 'Caerleon', color: 'city-black', tier: 7, biome: 'highland', quality: null,
    city: 'Caerleon', x: 28.21, y: -288.95, portal: false
  });
});

test('server exposes the static world zones route without the removed world map view', () => {
  const server = readFileSync(path.join(root, 'src', 'server.js'), 'utf8');
  assert.match(server, /\['\/data\/world-zones\.json',\s*\['data\/world-zones\.json',\s*'application\/json'\]\]/);
  assert.doesNotMatch(server, /world-map-view/);
});

test('buildWorldZones resolves nearest cities, ties, portals and biomes on synthetic data', () => {
  const positions = [
    { name: 'Thetford', x: 0, y: 0, color: 'blue' },
    { name: 'Lymhurst', x: 1, y: 1, color: 'blue' },
    { name: 'Tie', x: 2, y: 2, color: 'yellow' },
    { name: 'Near', x: 3, y: 3, color: 'red' },
    { name: 'Multi', x: 3.5, y: 3.5, color: 'yellow' },
    { name: 'Isolated', x: 4, y: 4, color: 'black' },
    { name: 'Rest', x: 5, y: 5, color: 'city' },
    { name: 'Lymhurst Portal', x: 6, y: 6, color: 'city' }
  ];
  const royalZones = [
    { name: 'Thetford', color: 'city', tier: 1, type: 'PLAYERCITY_SAFEAREA_01' },
    { name: 'Lymhurst', color: 'city', tier: 1, type: 'PLAYERCITY_SAFEAREA_02' },
    { name: 'Tie', color: 'yellow', tier: 4, type: 'OPENPVP_YELLOW' },
    { name: 'Near', color: 'red', tier: 6, type: 'OPENPVP_RED' },
    { name: 'Multi', color: 'yellow', tier: 4, type: 'OPENPVP_YELLOW' },
    { name: 'Isolated', color: 'black', tier: 8, type: 'OPENPVP_BLACK_6', quality: 6 },
    { name: 'Rest', color: 'city-black', tier: 1, type: 'PLAYERCITY_BLACK_REST' },
    { name: 'Lymhurst Portal', color: 'city-black', tier: 1, type: 'PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE' }
  ];
  const adjacency = {
    generatedAt: 'test',
    zones: {
      Thetford: { color: 'city', neighbors: [] },
      Lymhurst: { color: 'city', neighbors: [] },
      Tie: { color: 'yellow', neighbors: ['Thetford', 'Lymhurst'] },
      Near: { color: 'red', neighbors: ['Thetford'] },
      Multi: { color: 'yellow', neighbors: ['Lymhurst'] },
      Isolated: { color: 'black', neighbors: [] },
      Rest: { color: 'city-black', neighbors: [] }
    }
  };
  const aobd = {
    1: { name: 'Tie', file: '1000_CTY_FR_AUTO_T1_NON' },
    2: { name: 'Near', file: '2000_WRL_HL_GREEN_T5_NON' },
    3: { name: 'Multi', file: '3000_WRL_MN_MI_FR_T1_NON' },
    4: { name: 'Isolated', file: '4000_WRL_SW_GREEN_T8_NON' },
    5: { name: 'Rest', file: '5000_CTY_XX_AUTO_T1_NON' }
  };
  const result = buildWorldZones({ positions, royalZones, adjacency, aobd });
  assert.deepEqual(Object.keys(result), ['zones']);
  assert.deepEqual(result.zones.map(zone => zone.name), ['Isolated', 'Lymhurst', 'Lymhurst Portal', 'Multi', 'Near', 'Rest', 'Thetford', 'Tie']);
  const byName = Object.fromEntries(result.zones.map(zone => [zone.name, zone]));
  assert.equal(byName.Thetford.city, 'Thetford');
  assert.equal(byName.Lymhurst.city, 'Lymhurst');
  assert.equal(byName.Tie.city, 'Lymhurst');
  assert.equal(byName.Tie.biome, 'forest');
  assert.equal(byName.Tie.tier, 4);
  assert.equal(byName.Near.city, 'Thetford');
  assert.equal(byName.Near.biome, 'highland');
  assert.equal(byName.Multi.city, 'Lymhurst');
  assert.equal(byName.Multi.biome, 'mountain');
  assert.equal(byName.Isolated.city, '');
  assert.equal(byName.Isolated.quality, 6);
  assert.equal(byName.Isolated.biome, 'swamp');
  assert.equal(byName.Rest.color, 'city-black');
  assert.equal(byName.Rest.city, '');
  assert.equal(byName.Rest.biome, '');
  assert.equal(byName.Rest.quality, null);
  assert.equal(byName['Lymhurst Portal'].color, 'city-black');
  assert.equal(byName['Lymhurst Portal'].portal, true);
  for (const zone of result.zones) assert.deepEqual(Object.keys(zone), KEYS);
});
