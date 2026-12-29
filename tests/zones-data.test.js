import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildZones, RESOURCE_TYPES, FACTION_CODES } from '../scripts/build-zones.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(path.join(root, 'src', 'data', 'zones.json'), 'utf8');
const zones = JSON.parse(raw);
const names = Object.keys(zones);
const KEYS = ['type', 'tier', 'chests', 'resTier', 'resNodes', 'dungeons'];
const count = values => values.reduce((map, value) => (map[value] = (map[value] || 0) + 1, map), {});
const allZones = Object.entries(zones);

test('zones file keeps 400 sorted zones with old fields followed by enrichment fields', () => {
  assert.equal(names.length, 400);
  assert.equal(new Set(names).size, 400);
  assert.deepEqual(names, names.slice().sort());
  assert.equal(raw.split('\n').length, 1);
  assert.ok(!raw.endsWith('\n'));
  for (const [name, zone] of allZones) {
    assert.deepEqual(Object.keys(zone), KEYS, name);
    assert.equal(typeof zone.type, 'string', name);
    assert.ok(Number.isInteger(zone.tier), name);
    assert.ok(zone.chests && typeof zone.chests === 'object', name);
    assert.deepEqual(Object.keys(zone.chests), ['Big Gold Chest', 'Small Gold Chest', 'Blue Chest', 'Green Chest'], name);
    assert.deepEqual(Object.keys(zone.dungeons), ['solo', 'group', 'elite', 'factions'], name);
  }
});

test('zones enrichment values stay within allowed domains', () => {
  for (const [name, zone] of allZones) {
    assert.ok(zone.resTier === null || Number.isInteger(zone.resTier), name + ': resTier');
    assert.ok(Array.isArray(zone.resNodes), name + ': resNodes');
    for (const node of zone.resNodes) {
      assert.deepEqual(Object.keys(node), ['main', 'sub', 'big', 'tier'], name);
      assert.ok(RESOURCE_TYPES.includes(node.main), name + ': main ' + node.main);
      assert.ok(node.sub === null || RESOURCE_TYPES.includes(node.sub), name + ': sub ' + node.sub);
      assert.equal(typeof node.big, 'boolean', name + ': big');
      assert.ok([6, 7, 8].includes(node.tier), name + ': tier ' + node.tier);
    }
    const dungeons = zone.dungeons;
    for (const key of ['solo', 'group', 'elite']) {
      assert.ok(Number.isInteger(dungeons[key]) && dungeons[key] >= 0, name + ': ' + key);
    }
    assert.ok(Array.isArray(dungeons.factions), name + ': factions');
    for (const faction of dungeons.factions) assert.ok(FACTION_CODES.includes(faction), name + ': faction ' + faction);
  }
});

test('zones enrichment totals match the community dataset', () => {
  const resTiers = count(allZones.map(([, zone]) => String(zone.resTier)));
  assert.deepEqual(resTiers, { 6: 78, 7: 252, 8: 30, null: 40 });
  const nodeCounts = count(allZones.map(([, zone]) => zone.resNodes.length));
  assert.deepEqual(nodeCounts, { 0: 40, 1: 80, 2: 160, 3: 70, 4: 42, 5: 6, 6: 2 });
  const nodes = allZones.flatMap(([, zone]) => zone.resNodes);
  assert.equal(nodes.length, 820);
  assert.equal(nodes.filter(node => node.big).length, 260);
  assert.deepEqual(count(nodes.map(node => node.tier)), { 6: 220, 7: 540, 8: 60 });
  assert.deepEqual(count(nodes.map(node => node.main)), { ore: 164, rock: 164, wood: 164, hide: 164, fiber: 164 });
  assert.deepEqual(count(nodes.map(node => node.sub)), { rock: 164, wood: 164, fiber: 164, ore: 164, hide: 164 });
  const solo = allZones.map(([, zone]) => zone.dungeons.solo);
  const group = allZones.map(([, zone]) => zone.dungeons.group);
  const elite = allZones.map(([, zone]) => zone.dungeons.elite);
  const factions = allZones.map(([, zone]) => zone.dungeons.factions);
  assert.equal(solo.filter(value => value > 0).length, 80);
  assert.equal(group.filter(value => value > 0).length, 180);
  assert.equal(elite.filter(value => value > 0).length, 6);
  assert.equal(factions.filter(list => list.length > 0).length, 222);
  assert.equal(solo.reduce((sum, value) => sum + value, 0), 84);
  assert.equal(group.reduce((sum, value) => sum + value, 0), 248);
  assert.equal(elite.reduce((sum, value) => sum + value, 0), 6);
  assert.equal(factions.reduce((sum, list) => sum + list.length, 0), 338);
});

test('zones keep old fields and include exact expected entries', () => {
  assert.deepEqual(zones['Cases-Ugumlos'], {
    type: 'black',
    tier: 6,
    chests: { 'Big Gold Chest': 0, 'Small Gold Chest': 0, 'Blue Chest': 1, 'Green Chest': 1 },
    resTier: 7,
    resNodes: [
      { main: 'ore', sub: 'rock', big: false, tier: 7 },
      { main: 'rock', sub: 'wood', big: true, tier: 7 },
      { main: 'wood', sub: 'fiber', big: false, tier: 7 },
      { main: 'hide', sub: 'ore', big: false, tier: 7 }
    ],
    dungeons: { solo: 1, group: 1, elite: 0, factions: ['HER', 'MOR'] }
  });
  assert.deepEqual(zones['Tieitos-Ouultum'], {
    type: 'black',
    tier: 6,
    chests: { 'Big Gold Chest': 0, 'Small Gold Chest': 1, 'Blue Chest': 0, 'Green Chest': 4 },
    resTier: 7,
    resNodes: [
      { main: 'ore', sub: 'rock', big: false, tier: 7 },
      { main: 'hide', sub: 'ore', big: true, tier: 7 },
      { main: 'hide', sub: 'ore', big: false, tier: 7 },
      { main: 'ore', sub: 'rock', big: true, tier: 7 }
    ],
    dungeons: { solo: 0, group: 0, elite: 0, factions: [] }
  });
  assert.equal(zones['Cetos-Obaelos'].resTier, null);
  assert.deepEqual(zones['Cetos-Obaelos'].resNodes, []);
  assert.deepEqual(zones['Casos-Aximam'].dungeons.factions, ['MOR', 'MOR']);
  assert.deepEqual(zones['Casos-Uruxtum'], {
    type: 'royal',
    tier: 4,
    chests: { 'Big Gold Chest': 0, 'Small Gold Chest': 0, 'Blue Chest': 1, 'Green Chest': 6 },
    resTier: 6,
    resNodes: [{ main: 'wood', sub: 'fiber', big: false, tier: 6 }],
    dungeons: { solo: 0, group: 1, elite: 0, factions: ['MOR'] }
  });
  const types = count(allZones.map(([, zone]) => zone.type));
  assert.deepEqual(types, { black: 140, tunnel: 70, royal: 60, 'tunnel, breci': 10, 'gold portal, tunnel': 20, 'ho, tunnel': 100 });
  assert.equal(zones['Casitos-Avaelum'].type, 'royal');
  assert.equal(zones['Casitos-Avaelum'].tier, 6);
  assert.deepEqual(zones['Casitos-Avaelum'].chests, { 'Big Gold Chest': 1, 'Small Gold Chest': 0, 'Blue Chest': 0, 'Green Chest': 8 });
  assert.equal(zones['Casitos-Alieam'].type, 'tunnel');
  assert.equal(zones['Casitos-Alieam'].tier, 4);
  assert.deepEqual(zones['Casitos-Alieam'].chests, { 'Big Gold Chest': 0, 'Small Gold Chest': 0, 'Blue Chest': 1, 'Green Chest': 2 });
});

test('buildZones preserves zone order and old fields while adding source data', () => {
  const current = {
    Alpha: { type: 'black', tier: 6, chests: { 'Blue Chest': 1, 'Green Chest': 2 } },
    Beta: { type: 'royal', tier: 4, chests: { 'Blue Chest': 0, 'Green Chest': 1 } }
  };
  const source = [
    { name: 'Beta', resTier: null, resNodes: [], dungeons: { solo: 0, group: 0, elite: 0, factions: [] } },
    { name: 'Alpha', resTier: 7, resNodes: [{ main: 'ore', sub: null, big: true, tier: 7 }], dungeons: { solo: 1, group: 2, elite: 1, factions: ['MOR', 'MOR'] } }
  ];
  const result = buildZones(current, source);
  assert.deepEqual(Object.keys(result), ['Alpha', 'Beta']);
  assert.deepEqual(result.Alpha, {
    ...current.Alpha,
    resTier: 7,
    resNodes: [{ main: 'ore', sub: null, big: true, tier: 7 }],
    dungeons: { solo: 1, group: 2, elite: 1, factions: ['MOR', 'MOR'] }
  });
  assert.deepEqual(Object.keys(result.Alpha), KEYS);
  assert.deepEqual(result.Beta, {
    ...current.Beta,
    resTier: null,
    resNodes: [],
    dungeons: { solo: 0, group: 0, elite: 0, factions: [] }
  });
});

test('buildZones rejects mismatched names and invalid zone data', () => {
  const current = {
    Alpha: { type: 'black', tier: 6, chests: { 'Blue Chest': 1 } },
    Beta: { type: 'royal', tier: 4, chests: { 'Blue Chest': 0 } }
  };
  const base = name => ({ name, resTier: 7, resNodes: [], dungeons: { solo: 0, group: 0, elite: 0, factions: [] } });
  assert.throws(() => buildZones(current, [base('Alpha')]), /Zone names do not match.*missing in source.*Beta/);
  assert.throws(() => buildZones(current, [base('Alpha'), base('Beta'), base('Gamma')]), /Zone names do not match.*Gamma/);
  assert.throws(() => buildZones(current, [base('Alpha'), base('Alpha')]), /Duplicate source zone/);
  assert.throws(() => buildZones(current, 'nope'), /must be an array/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), resTier: '7' }, base('Beta')]), /resTier is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), resNodes: [{ main: 'gold', sub: 'rock', big: false, tier: 7 }] }, base('Beta')]), /main is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), resNodes: [{ main: 'ore', sub: 'gold', big: false, tier: 7 }] }, base('Beta')]), /sub is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), resNodes: [{ main: 'ore', sub: 'rock', big: 'yes', tier: 7 }] }, base('Beta')]), /big is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), resNodes: [{ main: 'ore', sub: 'rock', big: false, tier: 9 }] }, base('Beta')]), /tier is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), dungeons: { solo: -1, group: 0, elite: 0, factions: [] } }, base('Beta')]), /dungeons\.solo is invalid/);
  assert.throws(() => buildZones(current, [{ ...base('Alpha'), dungeons: { solo: 0, group: 0, elite: 0, factions: ['NOPE'] } }, base('Beta')]), /invalid code/);
});
