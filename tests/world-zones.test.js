import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWorldZones, CITY_SOURCES } from '../scripts/build-world-zones.mjs';
import { buildWorldPois, formatSummary, parseClusterPois, parseDngTiers, parseWorldXml, validateZonePois } from '../scripts/build-world-pois.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'world-zones.json'), 'utf8'));
const zones = data.zones;
const BASE_KEYS = ['name', 'color', 'tier', 'biome', 'quality', 'city', 'x', 'y', 'portal'];
const KEYS = [...BASE_KEYS, 'pois'];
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
    city: 'Fort Sterling', x: 76.23, y: -235.27, portal: false,
    pois: [
      { kind: 'static', entrance: 'main', tier: 5, x: -2, y: -60 },
      { kind: 'factionOutpost', x: -310, y: -230 },
      { kind: 'factionOutpost', x: -170, y: 130 },
      { kind: 'factionOutpost', x: 90, y: 190 }
    ]
  });
  assert.deepEqual(zones.find(zone => zone.name === 'Black Monastery'), {
    name: 'Black Monastery', color: 'black', tier: 8, biome: 'swamp', quality: 6,
    city: '', x: -73.76, y: 191.85, portal: false,
    pois: []
  });
  assert.deepEqual(zones.find(zone => zone.name === 'Caerleon'), {
    name: 'Caerleon', color: 'city-black', tier: 7, biome: 'highland', quality: null,
    city: 'Caerleon', x: 28.21, y: -288.95, portal: false,
    pois: []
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
  for (const zone of result.zones) assert.deepEqual(Object.keys(zone), BASE_KEYS);
});

const POI_KINDS = ['castle', 'castleOutpost', 'smuggler', 'static', 'factionOutpost', 'resourceHotspot', 'territory'];
const POI_FIELDS = {
  castle: ['kind', 'x', 'y'],
  castleOutpost: ['kind', 'x', 'y'],
  smuggler: ['kind', 'x', 'y'],
  static: ['kind', 'entrance', 'tier', 'x', 'y'],
  factionOutpost: ['kind', 'x', 'y'],
  resourceHotspot: ['kind', 'x', 'y', 'resource'],
  territory: ['kind', 'res', 'x', 'y']
};
const RESOURCES = new Set(['ore', 'wood', 'fiber', 'hide', 'rock']);
const ENTRANCES = new Set(['main', 'side']);
const TERRITORY_RES = new Set(['resource', 'farm']);
const poiKey = poi => [poi.kind, poi.entrance || '', poi.tier || '', poi.resource || '', poi.res || '', poi.x, poi.y].join('|');
const poiKeys = list => list.map(poiKey).sort();

test('world zones have valid sorted POI arrays', () => {
  const rank = kind => POI_KINDS.indexOf(kind);
  for (const zone of zones) {
    assert.ok(Array.isArray(zone.pois), zone.name);
    const seen = new Set();
    for (const poi of zone.pois) {
      assert.ok(POI_KINDS.includes(poi.kind), zone.name + ': ' + poi.kind);
      assert.deepEqual(Object.keys(poi).sort(), POI_FIELDS[poi.kind].slice().sort(), zone.name + ': ' + poi.kind);
      assert.ok(Number.isInteger(poi.x) && poi.x >= -500 && poi.x <= 500, zone.name + ': x=' + poi.x);
      assert.ok(Number.isInteger(poi.y) && poi.y >= -500 && poi.y <= 500, zone.name + ': y=' + poi.y);
      if (poi.kind === 'static') {
        assert.ok(ENTRANCES.has(poi.entrance), zone.name + ': ' + poi.entrance);
        assert.ok(Number.isInteger(poi.tier) && poi.tier >= 3 && poi.tier <= 8, zone.name + ': ' + poi.tier);
      }
      if (poi.kind === 'resourceHotspot') assert.ok(RESOURCES.has(poi.resource), zone.name + ': ' + poi.resource);
      if (poi.kind === 'territory') assert.ok(TERRITORY_RES.has(poi.res), zone.name + ': ' + poi.res);
      const key = poiKey(poi);
      assert.equal(seen.has(key), false, zone.name + ' has duplicate POI ' + key);
      seen.add(key);
    }
    for (let i = 1; i < zone.pois.length; i++) {
      const prev = zone.pois[i - 1];
      const cur = zone.pois[i];
      const order = rank(prev.kind) - rank(cur.kind) || prev.y - cur.y || prev.x - cur.x;
      assert.ok(order <= 0, zone.name + ': POIs are not sorted at index ' + i);
    }
    const maxOne = kind => zone.pois.filter(poi => poi.kind === kind).length <= 1;
    assert.ok(maxOne('castle'), zone.name);
    assert.ok(maxOne('castleOutpost'), zone.name);
    assert.ok(maxOne('smuggler'), zone.name);
    const statics = zone.pois.filter(poi => poi.kind === 'static');
    assert.ok(statics.length <= 3, zone.name);
    assert.ok(statics.filter(poi => poi.entrance === 'main').length <= 1, zone.name);
  }
  const maxStatic = Math.max(...zones.map(zone => zone.pois.filter(poi => poi.kind === 'static').length));
  assert.equal(maxStatic, 3);
  assert.equal(Math.max(...zones.map(zone => zone.pois.filter(poi => poi.kind === 'static' && poi.entrance === 'main').length)), 1);
});

test('world zones POI aggregates match the validated extraction', () => {
  const kindCounts = count(zones.flatMap(zone => zone.pois.map(poi => poi.kind)));
  assert.deepEqual(kindCounts, {
    castle: 23,
    castleOutpost: 95,
    smuggler: 35,
    static: 348,
    factionOutpost: 273,
    resourceHotspot: 45,
    territory: 268
  });
  assert.equal(zones.reduce((sum, zone) => sum + zone.pois.length, 0), 1087);
  const zoneKindCounts = {};
  for (const zone of zones) {
    for (const kind of new Set(zone.pois.map(poi => poi.kind))) zoneKindCounts[kind] = (zoneKindCounts[kind] || 0) + 1;
  }
  assert.deepEqual(zoneKindCounts, {
    castle: 23,
    castleOutpost: 95,
    smuggler: 35,
    static: 290,
    factionOutpost: 99,
    resourceHotspot: 45,
    territory: 268
  });
  const hotspots = zones.flatMap(zone => zone.pois.filter(poi => poi.kind === 'resourceHotspot'));
  assert.equal(hotspots.length, 45);
  for (const poi of hotspots) assert.ok(RESOURCES.has(poi.resource));
});

test('world zones static dungeon POIs match main/side, tier and per-zone distribution', () => {
  const statics = zones.flatMap(zone => zone.pois.filter(poi => poi.kind === 'static'));
  assert.equal(statics.length, 348);
  assert.equal(statics.filter(poi => poi.entrance === 'main').length, 98);
  assert.equal(statics.filter(poi => poi.entrance === 'side').length, 250);
  assert.deepEqual(count(statics.map(poi => poi.tier)), { 3: 15, 4: 23, 5: 108, 6: 69, 7: 89, 8: 44 });
  const withStatic = zones.filter(zone => zone.pois.some(poi => poi.kind === 'static'));
  assert.equal(withStatic.length, 290);
  assert.deepEqual(count(withStatic.map(zone => {
    const list = zone.pois.filter(poi => poi.kind === 'static');
    return list.filter(poi => poi.entrance === 'main').length + '-' + list.filter(poi => poi.entrance === 'side').length;
  })), { '1-0': 88, '0-1': 147, '0-2': 42, '1-1': 10, '0-3': 3 });
  const colorStatics = color => {
    const colorZones = zones.filter(zone => zone.color === color);
    const list = colorZones.flatMap(zone => zone.pois.filter(poi => poi.kind === 'static'));
    return {
      main: list.filter(poi => poi.entrance === 'main').length,
      side: list.filter(poi => poi.entrance === 'side').length,
      mainZones: colorZones.filter(zone => zone.pois.some(poi => poi.kind === 'static' && poi.entrance === 'main')).length,
      sideZones: colorZones.filter(zone => zone.pois.some(poi => poi.kind === 'static' && poi.entrance === 'side')).length
    };
  };
  assert.deepEqual(colorStatics('black'), { main: 64, side: 165, mainZones: 64, sideZones: 134 });
  assert.deepEqual(colorStatics('red'), { main: 7, side: 21, mainZones: 7, sideZones: 17 });
  assert.deepEqual(colorStatics('yellow'), { main: 9, side: 32, mainZones: 9, sideZones: 25 });
  assert.deepEqual(colorStatics('blue'), { main: 18, side: 32, mainZones: 18, sideZones: 26 });
  assert.deepEqual(colorStatics('city'), { main: 0, side: 0, mainZones: 0, sideZones: 0 });
  assert.deepEqual(colorStatics('city-black'), { main: 0, side: 0, mainZones: 0, sideZones: 0 });
});

test('world zones POI coverage by color matches the validated extraction', () => {
  const summary = color => {
    const list = zones.filter(zone => zone.color === color);
    const kinds = {};
    for (const zone of list) {
      for (const kind of new Set(zone.pois.map(poi => poi.kind))) kinds[kind] = (kinds[kind] || 0) + 1;
    }
    return { zones: list.length, withoutPois: list.filter(zone => !zone.pois.length).length, kinds };
  };
  assert.deepEqual(summary('black'), {
    zones: 276,
    withoutPois: 7,
    kinds: { territory: 268, static: 194, castle: 23, castleOutpost: 95, smuggler: 35, resourceHotspot: 30 }
  });
  assert.deepEqual(summary('red'), {
    zones: 30,
    withoutPois: 0,
    kinds: { factionOutpost: 30, static: 20, resourceHotspot: 10 }
  });
  assert.deepEqual(summary('yellow'), {
    zones: 42,
    withoutPois: 0,
    kinds: { static: 33, factionOutpost: 42 }
  });
  assert.deepEqual(summary('blue'), {
    zones: 52,
    withoutPois: 6,
    kinds: { static: 43, resourceHotspot: 5, factionOutpost: 27 }
  });
  assert.deepEqual(summary('city'), { zones: 5, withoutPois: 5, kinds: {} });
  assert.deepEqual(summary('city-black'), { zones: 9, withoutPois: 9, kinds: {} });
  assert.deepEqual(
    zones.filter(zone => zone.color === 'black' && !zone.pois.length).map(zone => zone.name).sort(),
    ['Black Monastery', 'Citadel of Ash', 'Daemonium Keep', 'Eldersleep', 'Eye of the Forest', 'Unhallowed Cloister', 'Wailing Bulwark']
  );
});

test('world zones POIs match control examples', () => {
  const check = (name, expected) => {
    const zone = zones.find(item => item.name === name);
    assert.ok(zone, name);
    assert.deepEqual(poiKeys(zone.pois), poiKeys(expected), name);
  };
  check('Runnelvein Sink', [
    { kind: 'castle', x: 23, y: -33 },
    { kind: 'smuggler', x: -40, y: 170 },
    { kind: 'territory', res: 'resource', x: -270, y: 290 }
  ]);
  check('Wetgrave Bog', [
    { kind: 'castle', x: 173, y: 167 },
    { kind: 'static', entrance: 'side', tier: 7, x: 280, y: -296 },
    { kind: 'territory', res: 'resource', x: 150, y: -150 }
  ]);
  check('Everwinter Passage', [
    { kind: 'castleOutpost', x: 0, y: -20 },
    { kind: 'static', entrance: 'side', tier: 6, x: 220, y: -343 },
    { kind: 'resourceHotspot', x: 205, y: 205, resource: 'ore' },
    { kind: 'territory', res: 'farm', x: -200, y: -160 }
  ]);
  check('Anklesnag Mire', [
    { kind: 'static', entrance: 'side', tier: 6, x: 300, y: 347 },
    { kind: 'factionOutpost', x: -330, y: -210 }
  ]);
});

const SAMPLE_WORLD_XML = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<world><clusters>',
  '<cluster id="1001" file="1001_A.cluster.xml" displayname="Alpha" type="OPENPVP_BLACK_5" worldmapposition="10.5 -20.5">',
  '  <territories>',
  '    <territory id="t1" name="Alpha Tor" territorytype="WATCHTOWER" resourcetype="Farm" center="-200 -160" size="150 150" />',
  '    <territory id="t2" name="Alpha Keep" territorytype="CASTLE" castletype="SMALLCASTLE" center="20 30" />',
  '  </territories>',
  '  <exits>',
  '    <exit id="e1" targetid="uuid-1@DNG-UND-01-MAIN-010" targettype="Cluster" pos="280 -296" roadtype="Primary" staticdungeonentrance="Side" staticdungeonid="sd-1" staticdungeonfaction="None" minimapicon="ClusterExit" />',
  '    <exit id="e2" targetid="uuid-2@DNG-KPR-02-MAIN-04" targettype="DungeonGroup" pos="-2.5 -60.5" staticdungeonentrance="Main" staticdungeonid="sd-2" staticdungeonfaction="Keeper" />',
  '    <exit id="e3" targetid="uuid-3@0339" targettype="Cluster" pos="-380.5 -159.5" roadtype="Primary" minimapicon="ClusterExit" />',
  '  </exits>',
  '  <minimapmarkers>',
  '    <marker type="Castle" pos="23 -33" />',
  '  </minimapmarkers>',
  '  <fortificationclustermarkers>',
  '    <marker id="f1" pos="1 2" rot="Rot0Deg" ground="WallStraight" type="TERRITORY_CASTLE_WALLS" />',
  '    <marker pos="3 4" rot="Rot0Deg" ground="WallStraight" />',
  '  </fortificationclustermarkers>',
  '  <worldmapmarkers>',
  '    <marker type="LevelMarker_Smugglers_Den" pos="-40 170" />',
  '    <marker type="Ore" pos="205 205" />',
  '  </worldmapmarkers>',
  '</cluster>',
  '<cluster id="1002" file="1002_B.cluster.xml" displayname="Beta" type="" worldmapposition="0 0">',
  '  <exits />',
  '  <minimapmarkers><marker type="Castle_Outpost" pos="0 -20" /></minimapmarkers>',
  '</cluster>',
  '<cluster id="DNG-UND-01-MAIN-010" file="DNG-UND-01-MAIN-010_DNG_FR_GREEN_T7_UND_OUT_Q2.cluster.xml" displayname="Test Depths" type="DUNGEON_BLACK_1"></cluster>',
  '<cluster id="DNG-MOR-02-MAIN-01" file="DNG-MOR-02-MAIN-01_DNG_FR_GREEN_T2_MOR_OUT_Q2.cluster.xml" displayname="Test Depths Two" type="DUNGEON_BLACK_1"></cluster>',
  '<cluster id="DNG-KPR-02-MAIN-04" file="DNG-KPR-02-MAIN-04_DNG_FR_GREEN_KPR_OUT_Q2.cluster.xml" displayname="Test Depths Three" type="DUNGEON_BLACK_1"></cluster>',
  '<cluster id="1003" file="1003_WRL_SW_AUTO_T5_KPR_OUT_Q2.cluster.xml" displayname="Gamma" type="OPENPVP_BLACK_2"></cluster>',
  '</clusters></world>'
].join('\n');

test('parseWorldXml reads clusters, marker sections, territories and static dungeon exits', () => {
  const clusters = parseWorldXml(SAMPLE_WORLD_XML);
  assert.equal(clusters.length, 6);
  assert.deepEqual(clusters[0], {
    id: '1001',
    name: 'Alpha',
    file: '1001_A.cluster.xml',
    type: 'OPENPVP_BLACK_5',
    watch: '10.5 -20.5',
    markers: [['Castle', '23 -33'], ['LevelMarker_Smugglers_Den', '-40 170'], ['Ore', '205 205']],
    territories: [
      { name: 'Alpha Tor', type: 'WATCHTOWER', res: 'Farm', center: '-200 -160' },
      { name: 'Alpha Keep', type: 'CASTLE', res: '', center: '20 30' }
    ],
    exits: [
      { entrance: 'side', pos: '280 -296', targetid: 'uuid-1@DNG-UND-01-MAIN-010', staticdungeonid: 'sd-1', staticdungeonfaction: 'None' },
      { entrance: 'main', pos: '-2.5 -60.5', targetid: 'uuid-2@DNG-KPR-02-MAIN-04', staticdungeonid: 'sd-2', staticdungeonfaction: 'Keeper' }
    ]
  });
  assert.deepEqual(clusters[1], {
    id: '1002',
    name: 'Beta',
    file: '1002_B.cluster.xml',
    type: '',
    watch: '0 0',
    markers: [['Castle_Outpost', '0 -20']],
    territories: [],
    exits: []
  });
  assert.deepEqual(clusters[2].exits, []);
  assert.deepEqual(clusters[5].exits, []);
  assert.deepEqual(parseWorldXml(''), []);
});

test('parseDngTiers maps DNG cluster ids to dungeon tiers from cluster file names', () => {
  const tiers = parseDngTiers(SAMPLE_WORLD_XML);
  assert.deepEqual([...tiers], [['DNG-UND-01-MAIN-010', 7], ['DNG-MOR-02-MAIN-01', 2]]);
  assert.deepEqual([...parseDngTiers('')], []);
});

test('parseClusterPois ignores secondary dungeon templates and extracts other template instances with fallback flags', () => {
  const clusterXml = [
    '<root>',
    '  <templateinstance id="i1" ref="L_SW_ResourceLandmark_01" pos="10 0 20" />',
    '  <templateinstance id="i2" ref="S_FR_SecondaryDungeonEntrance_Undead_01" pos="-10 5 30" />',
    '  <templateinstance id="i3" ref="S_HL_SecondaryDungeonEntrance_Morgana_01" pos="-20 0 -40" rot="90" />',
    '  <templateinstance id="i4" ref="S_SW_SecondaryDungeonEntrance_Keeper_01" pos="30 0 40">',
    '    <child />',
    '  </templateinstance>',
    '  <templateinstance id="i5" ref="S_SW_FactionOutpost" pos="50 0 60" />',
    '  <templateinstance id="i6" ref="S_SW_BlackBankEntrance_01" pos="-40 8 170" />',
    '  <templateinstance id="i7" ref="S_SW_CastleOutpost" pos="70 0 80" />',
    '  <templateinstance id="i8" ref="M_SW_Castle_01" pos="20 8 -30" />',
    '  <templateinstance id="i9" ref="S_SW_SecondaryDungeonEntrance_Dragon_01" pos="1 2 3" />',
    '  <templateinstance id="i10" ref="B_SW_Exit_02" pos="5 0 6" />',
    '  <templateinstance id="i11" ref="S_SW_FactionOutpost" pos="bad" />',
    '</root>'
  ].join('\n');
  assert.deepEqual(parseClusterPois(clusterXml), [
    { kind: 'resourceHotspot', x: 10, y: 20 },
    { kind: 'factionOutpost', x: 50, y: 60 },
    { kind: 'smuggler', x: -40, y: 170, fallback: true },
    { kind: 'castleOutpost', x: 70, y: 80, fallback: true },
    { kind: 'castle', x: 20, y: -30, fallback: true }
  ]);
});

const SAMPLE_ALPHA_CLUSTER = [
  '<root>',
  '  <templateinstance ref="L_SW_ResourceLandmark_01" pos="0 0 0" />',
  '  <templateinstance ref="L_SW_ResourceLandmark_01" pos="50 0 0" />',
  '  <templateinstance ref="S_SW_FactionOutpost" pos="-330 0 -210" />',
  '  <templateinstance ref="S_SW_BlackBankEntrance_01" pos="300 0 300" />',
  '  <templateinstance ref="S_SW_CastleOutpost" pos="100 0 100" />',
  '  <templateinstance ref="M_SW_Castle_01" pos="120 0 120" />',
  '</root>'
].join('\n');

const SAMPLE_BETA_CLUSTER = [
  '<root>',
  '  <templateinstance ref="L_SW_ResourceLandmark_01" pos="5 0 0" />',
  '  <templateinstance ref="S_SW_BlackBankEntrance_01" pos="-40 8 170" />',
  '  <templateinstance ref="S_SW_CastleOutpost" pos="0 0 -20" />',
  '  <templateinstance ref="M_SW_Castle_01" pos="30 0 -40" />',
  '  <templateinstance ref="S_SW_FactionOutpost" pos="-330 0 -210" />',
  '</root>'
].join('\n');

const SAMPLE_GAMMA_CLUSTER = '<root><templateinstance ref="M_SW_Castle_01" pos="30 0 -40" /></root>';

const SAMPLE_BUILD_WORLD_XML = [
  '<world><clusters>',
  '<cluster id="1" file="1_a.cluster.xml" displayname="Alpha" type="OPENPVP_BLACK_5" worldmapposition="0 0">',
  '  <territories>',
  '    <territory name="Alpha Farm" territorytype="WATCHTOWER" resourcetype="Farm" center="-200 -160" />',
  '    <territory name="Alpha Castle" territorytype="CASTLE" center="1 1" />',
  '  </territories>',
  '  <exits>',
  '    <exit id="x1" targetid="uuid-1@DNG-UND-01-MAIN-010" targettype="Cluster" pos="10 20" staticdungeonentrance="Side" staticdungeonid="sd-1" staticdungeonfaction="None" />',
  '    <exit id="x2" targetid="uuid-2@DNG-KPR-02-MAIN-04" targettype="DungeonGroup" pos="-220.5 50.5" staticdungeonentrance="Main" staticdungeonid="sd-2" staticdungeonfaction="Keeper" />',
  '    <exit id="x3" targetid="uuid-3@0339" targettype="Cluster" pos="-380.5 -159.5" />',
  '  </exits>',
  '  <minimapmarkers>',
  '    <marker type="Castle" pos="23 -33" />',
  '    <marker type="Castle_Outpost" pos="0 -20" />',
  '    <marker type="Wood" pos="40 0" />',
  '    <marker type="Fiber" pos="10 0" />',
  '    <marker type="Ore" pos="300 0" />',
  '  </minimapmarkers>',
  '  <worldmapmarkers>',
  '    <marker type="LevelMarker_Smugglers_Den" pos="-40 170" />',
  '    <marker type="WORLDMAP_MARKER_SMUGGLERS_DEN" pos="11 11" />',
  '  </worldmapmarkers>',
  '</cluster>',
  '<cluster id="2" file="2_b.cluster.xml" displayname="Beta" type="OPENPVP_BLACK_5" worldmapposition="0 0">',
  '  <minimapmarkers><marker type="Stone" pos="10 0" /></minimapmarkers>',
  '</cluster>',
  '<cluster id="3" file="3_c.cluster.xml" displayname="Gamma" type="" worldmapposition="0 0">',
  '  <minimapmarkers><marker type="Castle" pos="10 10" /></minimapmarkers>',
  '</cluster>',
  '<cluster id="DNG-UND-01-MAIN-010" file="DNG-UND-01-MAIN-010_DNG_FR_GREEN_T7_UND_OUT_Q2.cluster.xml" displayname="Alpha Depths" type="DUNGEON_BLACK_1"></cluster>',
  '<cluster id="DNG-KPR-02-MAIN-04" file="DNG-KPR-02-MAIN-04_DNG_FR_GREEN_T5_KPR_OUT_Q1.cluster.xml" displayname="Beta Depths" type="DUNGEON_BLACK_1"></cluster>',
  '</clusters></world>'
].join('\n');

const SAMPLE_ORR_ZONES = {
  1: { name: 'Alpha', file: '1_a' },
  2: { name: 'Beta', file: '2_b' },
  3: { name: 'Gamma', file: '3_c' }
};

const SAMPLE_WORLD_ZONES = {
  zones: [
    { name: 'Alpha', color: 'black', tier: 6, portal: false },
    { name: 'Beta', color: 'red', tier: 6, portal: false },
    { name: 'Gamma', color: 'black', tier: 7, portal: false }
  ]
};

const sampleClusters = () => new Map([
  ['1_a', SAMPLE_ALPHA_CLUSTER],
  ['2_b', SAMPLE_BETA_CLUSTER],
  ['3_c', SAMPLE_GAMMA_CLUSTER]
]);

test('buildWorldPois prefers world.xml markers, binds resources to nearest hotspots and sorts POIs', () => {
  const result = buildWorldPois({
    worldXml: SAMPLE_BUILD_WORLD_XML,
    clusterXmlByName: sampleClusters(),
    orrZones: SAMPLE_ORR_ZONES,
    worldZones: SAMPLE_WORLD_ZONES
  });
  assert.deepEqual(Object.keys(result), ['zones']);
  const byName = Object.fromEntries(result.zones.map(zone => [zone.name, zone]));
  assert.deepEqual(Object.keys(byName.Alpha), ['name', 'color', 'tier', 'portal', 'pois']);
  assert.deepEqual(byName.Alpha.pois, [
    { kind: 'castle', x: 23, y: -33 },
    { kind: 'castleOutpost', x: 0, y: -20 },
    { kind: 'smuggler', x: -40, y: 170 },
    { kind: 'static', entrance: 'side', tier: 7, x: 10, y: 20 },
    { kind: 'static', entrance: 'main', tier: 5, x: -220, y: 51 },
    { kind: 'factionOutpost', x: -330, y: -210 },
    { kind: 'resourceHotspot', x: 0, y: 0, resource: 'fiber' },
    { kind: 'resourceHotspot', x: 50, y: 0, resource: 'wood' },
    { kind: 'resourceHotspot', x: 300, y: 0, resource: 'ore' },
    { kind: 'territory', res: 'farm', x: -200, y: -160 }
  ]);
});

test('buildWorldPois uses cluster fallbacks only without matching world.xml markers', () => {
  const result = buildWorldPois({
    worldXml: SAMPLE_BUILD_WORLD_XML,
    clusterXmlByName: sampleClusters(),
    orrZones: SAMPLE_ORR_ZONES,
    worldZones: SAMPLE_WORLD_ZONES
  });
  const byName = Object.fromEntries(result.zones.map(zone => [zone.name, zone]));
  assert.deepEqual(byName.Beta.pois, [
    { kind: 'castle', x: 30, y: -40 },
    { kind: 'castleOutpost', x: 0, y: -20 },
    { kind: 'smuggler', x: -40, y: 170 },
    { kind: 'factionOutpost', x: -330, y: -210 },
    { kind: 'resourceHotspot', x: 5, y: 0, resource: 'rock' }
  ]);
  assert.deepEqual(byName.Gamma.pois, [{ kind: 'castle', x: 30, y: -40 }]);
});

test('buildWorldPois reports missing zone metadata and missing cluster files', () => {
  assert.throws(() => buildWorldPois({
    worldXml: SAMPLE_BUILD_WORLD_XML,
    clusterXmlByName: sampleClusters(),
    orrZones: { 1: { name: 'Alpha', file: '1_a' } },
    worldZones: { zones: [{ name: 'Unknown', color: 'black', tier: 5 }] }
  }), /World zone "Unknown": no cluster file in zones metadata/);
  assert.throws(() => buildWorldPois({
    worldXml: SAMPLE_BUILD_WORLD_XML,
    clusterXmlByName: new Map([['1_a', SAMPLE_ALPHA_CLUSTER]]),
    orrZones: { 2: { name: 'Beta', file: '2_b' } },
    worldZones: { zones: [{ name: 'Beta', color: 'red', tier: 6 }] }
  }), /World zone "Beta": cluster file not found: 2_b\.cluster\.xml/);
});

test('buildWorldPois validates POI coordinates, uniqueness limits and hotspot resources', () => {
  const simpleCluster = '<root><templateinstance ref="S_SW_FactionOutpost" pos="0 0 0" /></root>';
  const run = (worldXml, clusterXml, zoneName = 'Alpha') => buildWorldPois({
    worldXml,
    clusterXmlByName: new Map([['1_a', clusterXml]]),
    orrZones: { 1: { name: zoneName, file: '1_a' } },
    worldZones: { zones: [{ name: zoneName, color: 'black', tier: 6 }] }
  });
  const worldWithMarkers = markers => `<world><clusters><cluster id="1" file="1_a.cluster.xml" displayname="Alpha" type="OPENPVP_BLACK_5"><minimapmarkers>${markers}</minimapmarkers></cluster></clusters></world>`;
  assert.throws(() => run(worldWithMarkers('<marker type="Castle" pos="10 10" /><marker type="Castle" pos="20 20" />'), simpleCluster), /more than one castle/);
  assert.throws(() => run(worldWithMarkers('<marker type="Castle" pos="600 0" />'), simpleCluster), /invalid x: 600/);
  assert.throws(() => run(worldWithMarkers('<marker type="Castle" pos="0 -600" />'), simpleCluster), /invalid y: -600/);
  assert.throws(() => run(worldWithMarkers(''), '<root><templateinstance ref="L_SW_ResourceLandmark_01" pos="0 0 0" /></root>'), /invalid resource: undefined/);
  const ok = run(worldWithMarkers('<marker type="Castle" pos="10 10" />'), simpleCluster);
  assert.deepEqual(ok.zones[0].pois, [
    { kind: 'castle', x: 10, y: 10 },
    { kind: 'factionOutpost', x: 0, y: 0 }
  ]);
});

test('buildWorldPois validates static dungeon exits and tier targets', () => {
  const simpleCluster = '<root><templateinstance ref="S_SW_FactionOutpost" pos="0 0 0" /></root>';
  const dng = (id, tier) => `<cluster id="${id}" file="${id}_DNG_FR_GREEN_T${tier}_UND_OUT_Q2.cluster.xml" displayname="Test Dungeon" type="DUNGEON_BLACK_1"></cluster>`;
  const exit = (entrance, pos = '10 20') => `<exits><exit targetid="u@DNG-UND-01-MAIN-010" pos="${pos}" staticdungeonentrance="${entrance}" /></exits>`;
  const run = (exitsXml, dngClusters = dng('DNG-UND-01-MAIN-010', 7)) => buildWorldPois({
    worldXml: `<world><clusters><cluster id="1" file="1_a.cluster.xml" displayname="Alpha" type="OPENPVP_BLACK_5">${exitsXml}</cluster>${dngClusters}</clusters></world>`,
    clusterXmlByName: new Map([['1_a', simpleCluster]]),
    orrZones: { 1: { name: 'Alpha', file: '1_a' } },
    worldZones: { zones: [{ name: 'Alpha', color: 'black', tier: 6 }] }
  });
  assert.deepEqual(run(exit('Main')).zones[0].pois, [
    { kind: 'static', entrance: 'main', tier: 7, x: 10, y: 20 },
    { kind: 'factionOutpost', x: 0, y: 0 }
  ]);
  assert.deepEqual(run(exit('Side', '-343.5 299.5')).zones[0].pois, [
    { kind: 'static', entrance: 'side', tier: 7, x: -343, y: 300 },
    { kind: 'factionOutpost', x: 0, y: 0 }
  ]);
  assert.throws(() => run(exit('Top')), /World zone "Alpha": invalid static entrance: Top/);
  assert.throws(() => run(exit('Side'), ''), /World zone "Alpha": static dungeon tier not found for u@DNG-UND-01-MAIN-010/);
  assert.throws(() => run(exit('Side'), dng('DNG-UND-01-MAIN-010', 2)), /World zone "Alpha": invalid static dungeon tier 2 for DNG-UND-01-MAIN-010/);
  assert.throws(() => run(exit('Side'), dng('DNG-UND-01-MAIN-010', 9)), /World zone "Alpha": invalid static dungeon tier 9 for DNG-UND-01-MAIN-010/);
  assert.throws(() => run(exit('Side', 'bad')), /World zone "Alpha": static entrance has invalid pos: bad/);
  assert.throws(() => run(`${exit('Main')}${exit('Main')}`), /more than 1 static main/);
  assert.throws(() => run(`${exit('Side')}${exit('Side')}${exit('Side')}${exit('Side')}`), /more than 3 static/);
});

test('validateZonePois enforces the static entrance and tier schema', () => {
  assert.doesNotThrow(() => validateZonePois('Alpha', [
    { kind: 'static', entrance: 'main', tier: 8, x: 0, y: 0 },
    { kind: 'static', entrance: 'side', tier: 3, x: 10, y: 10 },
    { kind: 'static', entrance: 'side', tier: 5, x: 20, y: 20 },
    { kind: 'castle', x: 0, y: 0 }
  ]));
  const bad = (pois, pattern) => assert.throws(() => validateZonePois('Alpha', pois), pattern);
  bad([{ kind: 'static', entrance: 'top', tier: 5, x: 0, y: 0 }], /invalid static entrance: top/);
  bad([{ kind: 'static', tier: 5, x: 0, y: 0 }], /invalid static entrance: undefined/);
  bad([{ kind: 'static', entrance: 'main', x: 0, y: 0 }], /invalid static tier: undefined/);
  bad([{ kind: 'static', entrance: 'main', tier: 2, x: 0, y: 0 }], /invalid static tier: 2/);
  bad([{ kind: 'static', entrance: 'main', tier: 9, x: 0, y: 0 }], /invalid static tier: 9/);
  bad([{ kind: 'static', entrance: 'main', tier: 7.5, x: 0, y: 0 }], /invalid static tier: 7.5/);
  bad([{ kind: 'static', entrance: 'main', tier: 5, faction: 'UND', x: 0, y: 0 }], /unexpected fields for static/);
  bad([
    { kind: 'static', entrance: 'main', tier: 5, x: 0, y: 0 },
    { kind: 'static', entrance: 'main', tier: 6, x: 10, y: 10 }
  ], /more than 1 static main/);
  bad([
    { kind: 'static', entrance: 'side', tier: 5, x: 0, y: 0 },
    { kind: 'static', entrance: 'side', tier: 5, x: 10, y: 10 },
    { kind: 'static', entrance: 'side', tier: 5, x: 20, y: 20 },
    { kind: 'static', entrance: 'side', tier: 5, x: 30, y: 30 }
  ], /more than 3 static/);
  bad([{ kind: 'castle', entrance: 'main', x: 0, y: 0 }], /unexpected fields for castle: entrance,kind,x,y/);
  bad([{ kind: 'castle', tier: 5, x: 0, y: 0 }], /unexpected fields for castle: kind,tier,x,y/);
});

test('formatSummary reports static entrance and tier breakdown', () => {
  const summary = formatSummary({
    zones: [
      {
        color: 'black',
        pois: [
          { kind: 'static', entrance: 'main', tier: 5, x: -220, y: 51 },
          { kind: 'static', entrance: 'side', tier: 7, x: 10, y: 20 },
          { kind: 'castle', x: 0, y: 0 }
        ]
      },
      { color: 'red', pois: [] }
    ]
  });
  assert.match(summary, /POIs by kind: castle=1, castleOutpost=0, smuggler=0, static=2, factionOutpost=0, resourceHotspot=0, territory=0/);
  assert.match(summary, /Static entrances: total=2, main=1, side=1; zones=1 \(main=1, side=1\)/);
  assert.match(summary, /Static tiers: T3=0, T4=0, T5=1, T6=0, T7=1, T8=0/);
  assert.match(summary, /black: zones=1, withPois=1, withoutPois=0; castle=1, static=1; static main=1 \(zones=1\), side=1 \(zones=1\)/);
  assert.match(summary, /red: zones=1, withPois=0, withoutPois=1; none; static main=0 \(zones=0\), side=0 \(zones=0\)/);
});
