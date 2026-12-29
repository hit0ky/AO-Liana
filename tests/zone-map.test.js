import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zoneColor, zoneBiome, zoneMapItems, zoneMapSvg, zoneMapIconSvg, ZONE_MAP_MODELS, ZONE_MAP_WIDTH, ZONE_MAP_HEIGHT } from '../src/zone-map.js';
import { translate } from '../src/i18n.js';

const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const moduleSource = fs.readFileSync(new URL('../src/zone-map.js', import.meta.url), 'utf8');
const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
const build = fs.readFileSync(new URL('../desktop/Build-Desktop.ps1', import.meta.url), 'utf8');
const zones = JSON.parse(fs.readFileSync(new URL('../src/data/zones.json', import.meta.url), 'utf8'));
const worldZones = JSON.parse(fs.readFileSync(new URL('../src/data/world-zones.json', import.meta.url), 'utf8')).zones;
const worldByName = name => worldZones.find(zone => zone.name === name);

function mapLabels(svg) {
  return [...svg.matchAll(/<g class="zm-label zm-label-([^"]*)"><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)]
    .map(m => ({ kind: m[1], x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) }));
}
function mapLabelTexts(svg) {
  return [...svg.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
}
function mapMarkers(svg) {
  return [...svg.matchAll(/<g class="zm-item ([^"]*)" transform="translate\(([-\d.]+) ([-\d.]+)\)">([\s\S]*?)<\/g>/g)].map(m => {
    const x = Number(m[2]), y = Number(m[3]);
    const images = [...m[4].matchAll(/<image class="([^"]*)" href="([^"]+)" x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)].map(im => ({
      cls: im[1], href: im[2], x: x + Number(im[3]), y: y + Number(im[4]), w: Number(im[5]), h: Number(im[6])
    }));
    return { cls: m[1], x, y, images };
  });
}
function mapIcons(svg) {
  return mapMarkers(svg).flatMap(marker => marker.images);
}
function mapHrefs(svg) {
  return [...svg.matchAll(/<image [^>]*href="([^"]+)"/g)].map(m => m[1]);
}
function pngOk(file) {
  const buf = fs.readFileSync(file);
  return buf.length > 1000 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a;
}
function terrainFragment(svg) {
  const m = svg.match(/fill="url\(#[^)]+-bg\)"\/>([\s\S]*?)<rect width="480" height="270" fill="url\(#[^)]+-vg\)"/);
  return m ? m[1] : '';
}
function overlapArea(a, b, pad = 0) {
  const x0 = Math.max(a.x, b.x - pad), x1 = Math.min(a.x + a.w, b.x + b.w + pad);
  const y0 = Math.max(a.y, b.y - pad), y1 = Math.min(a.y + a.h, b.y + b.h + pad);
  return x1 > x0 + 0.01 && y1 > y0 + 0.01 ? (x1 - x0) * (y1 - y0) : 0;
}

test('zone color maps type and tier to black, red, yellow or blue', () => {
  assert.equal(zoneColor({ type: 'black', tier: 6 }), 'black');
  assert.equal(zoneColor({ type: 'black', tier: 8 }), 'black');
  assert.equal(zoneColor({ type: 'royal', tier: 4 }), 'blue');
  assert.equal(zoneColor({ type: 'royal', tier: 5 }), 'yellow');
  assert.equal(zoneColor({ type: 'royal', tier: 6 }), 'red');
  assert.equal(zoneColor({ type: 'royal', tier: 7 }), 'black');
  assert.equal(zoneColor({ type: 'tunnel', tier: 4 }), 'blue');
  assert.equal(zoneColor({ type: 'tunnel', tier: 5 }), 'yellow');
  assert.equal(zoneColor({ type: 'tunnel', tier: 6 }), 'yellow');
  assert.equal(zoneColor({ type: 'tunnel', tier: 8 }), 'black');
  assert.equal(zoneColor({ type: 'ho, tunnel', tier: 6 }), 'yellow');
  assert.equal(zoneColor({ type: 'tunnel, breci', tier: 8 }), 'black');
  assert.equal(zoneColor({ type: 'gold portal, tunnel', tier: 8 }), 'black');
  assert.equal(zoneColor({ type: 'gold port', tier: 4 }), 'blue');
  assert.equal(zoneColor({ color: 'black' }), 'black');
  assert.equal(zoneColor({ color: 'red' }), 'red');
  assert.equal(zoneColor({ color: 'yellow' }), 'yellow');
  assert.equal(zoneColor({ color: 'blue' }), 'blue');
  assert.equal(zoneColor({ color: 'city' }), 'blue');
  assert.equal(zoneColor({ color: 'city-black' }), 'black');
  assert.equal(zoneColor({ type: 'OPENPVP_BLACK_5', tier: 5 }), 'black');
  assert.equal(zoneColor({ type: 'OPENPVP_RED', tier: 6 }), 'red');
  assert.equal(zoneColor({ type: 'OPENPVP_YELLOW', tier: 4 }), 'yellow');
  assert.equal(zoneColor({ type: 'OPENPVP_BLUE', tier: 3 }), 'blue');
  assert.equal(zoneColor({ type: 'SAFEAREA', tier: 2 }), 'blue');
  assert.equal(zoneColor({ type: 'PLAYERCITY_BLACK_SMUGGLERSDEN', tier: 6 }), 'black');
  assert.equal(zoneColor({ type: 'PLAYERCITY_BLACK_REST', tier: 1 }), 'black');
  assert.equal(zoneColor({ type: 'PLAYERCITY_SAFEAREA_01', tier: 1 }), 'blue');
  assert.equal(zoneColor({ type: 'BLACK', tier: 8 }), 'black');
  assert.equal(zoneColor({ type: 'RED', tier: 6 }), 'red');
  assert.equal(zoneColor({ type: 'YELLOW', tier: 5 }), 'yellow');
  assert.equal(zoneColor({ type: 'BLUE', tier: 4 }), 'blue');
});

test('zone biome detects world biomes, avalon and generic fallback', () => {
  for (const biome of ['forest', 'highland', 'mountain', 'steppe', 'swamp']) {
    assert.equal(zoneBiome({ pois: [], biome }), biome);
    assert.equal(zoneBiome({ pois: [{ kind: 'castle', x: 0, y: 0 }], biome }), biome);
  }
  assert.equal(zoneBiome({ pois: [], biome: 'Forest' }), 'forest');
  assert.equal(zoneBiome({ pois: [], biome: 'mists' }), 'generic');
  assert.equal(zoneBiome({ pois: [], biome: 'lava' }), 'generic');
  assert.equal(zoneBiome({ pois: [], biome: '' }), 'generic');
  assert.equal(zoneBiome({ pois: [] }), 'generic');
  assert.equal(zoneBiome({ name: 'No-Pois' }), 'generic');
  assert.equal(zoneBiome({ resNodes: [], dungeons: {}, chests: {} }), 'avalon');
  assert.equal(zoneBiome(zones['Casos-Aiagsum']), 'avalon');
  assert.equal(zoneBiome({ resNodes: [] }), 'avalon');
  assert.equal(zoneBiome(null), 'generic');
  assert.equal(zoneBiome(undefined), 'generic');
  assert.equal(zoneBiome('forest'), 'generic');
  assert.equal(zoneBiome({ type: 'royal', tier: 4 }), 'generic');
});

test('zone map terrain is biome-specific and deterministic', () => {
  const worldSamples = [
    ['forest', 'Darkbough Snag'],
    ['highland', 'Adrens Hill'],
    ['mountain', 'Avalanche Ravine'],
    ['steppe', 'Astolat'],
    ['swamp', 'Darkground Swamp']
  ];
  for (const [biome, name] of worldSamples) {
    const zone = worldByName(name);
    assert.ok(zone, name);
    assert.equal(zoneBiome(zone), biome, name);
    const svg = zoneMapSvg(zone, { name, language: 'ru' });
    assert.ok(svg.includes('<g class="zm-terrain zm-biome-' + biome + '">'), name + ': biome class');
    assert.ok(terrainFragment(svg).includes('class="zm-terrain zm-biome-' + biome + '"'), name + ': terrain fragment');
    assert.equal(zoneMapSvg(zone, { name, language: 'ru' }), svg, name + ': deterministic');
  }
  const avalonSvg = zoneMapSvg(zones['Casos-Aiagsum'], { name: 'Casos-Aiagsum', language: 'ru' });
  assert.ok(avalonSvg.includes('<g class="zm-terrain zm-biome-avalon">'));
  const genericSvg = zoneMapSvg({ color: 'black', tier: 5, pois: [] }, { name: 'Generic', language: 'ru' });
  assert.ok(genericSvg.includes('<g class="zm-terrain zm-biome-generic">'));

  const base = { color: 'black', tier: 6, pois: [{ kind: 'castle', x: 0, y: 0 }] };
  const fragments = {};
  for (const biome of ['forest', 'highland', 'mountain', 'steppe', 'swamp']) {
    fragments[biome] = terrainFragment(zoneMapSvg({ ...base, biome }, { name: 'Same-Seed', language: 'ru' }));
  }
  fragments.avalon = terrainFragment(zoneMapSvg(zones['Casos-Aiagsum'], { name: 'Same-Seed', language: 'ru' }));
  fragments.generic = terrainFragment(zoneMapSvg({ ...base }, { name: 'Same-Seed', language: 'ru' }));
  const keys = Object.keys(fragments);
  for (const key of keys) {
    assert.ok(fragments[key].includes('zm-biome-' + key), key + ': fragment has biome class');
    assert.ok(fragments[key].length > 200, key + ': terrain has content');
    assert.ok(!fragments[key].includes('http'), key + ': no external url');
  }
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const a = fragments[keys[i]], b = fragments[keys[j]];
      const bodyA = a.replace(/^<g class="zm-terrain zm-biome-[a-z]+">/, '');
      const bodyB = b.replace(/^<g class="zm-terrain zm-biome-[a-z]+">/, '');
      assert.notEqual(a, b, keys[i] + ' vs ' + keys[j] + ': terrain differs');
      assert.notEqual(bodyA, bodyB, keys[i] + ' vs ' + keys[j] + ': terrain shapes differ');
    }
  }
  const forestA = terrainFragment(zoneMapSvg(worldByName('Darkbough Snag'), { name: 'Darkbough Snag', language: 'ru' }));
  const forestB = terrainFragment(zoneMapSvg(worldByName('Birchcopse'), { name: 'Birchcopse', language: 'ru' }));
  assert.notEqual(forestA, forestB, 'same biome with different seeds differs');
  const swampEn = zoneMapSvg(worldByName('Darkground Swamp'), { name: 'Darkground Swamp', language: 'en' });
  assert.ok(swampEn.includes('zm-biome-swamp'), 'biome independent of language');
});

test('zone map items describe resource nodes, dungeons and chests but skip factions', () => {
  const tieitos = zoneMapItems(zones['Tieitos-Ouultum']);
  const nodes = tieitos.filter(i => i.kind === 'resource');
  assert.equal(nodes.length, 4);
  assert.equal(nodes.filter(i => i.main === 'ore').length, 2);
  assert.equal(nodes.filter(i => i.main === 'hide').length, 2);
  assert.equal(nodes.filter(i => i.big).length, 2);
  assert.ok(nodes.every(i => i.tier === 7 && i.sub));
  assert.deepEqual(tieitos.filter(i => i.kind === 'dungeon'), []);
  assert.deepEqual(tieitos.filter(i => i.kind === 'chest'), [
    { kind: 'chest', type: 'green', count: 4 },
    { kind: 'chest', type: 'goldSmall', count: 1 }
  ]);

  const ugumlos = zoneMapItems(zones['Cases-Ugumlos']);
  assert.ok(zones['Cases-Ugumlos'].dungeons.factions.length > 0, 'zone data still carries factions');
  assert.equal(ugumlos.filter(i => i.kind === 'resource').length, 4);
  assert.deepEqual(ugumlos.filter(i => i.kind === 'dungeon'), [
    { kind: 'dungeon', type: 'solo', count: 1 },
    { kind: 'dungeon', type: 'group', count: 1 }
  ]);
  assert.deepEqual(ugumlos.filter(i => i.kind === 'faction'), []);
  assert.ok(ugumlos.some(i => i.kind === 'chest' && i.type === 'blueBig' && i.count === 1));

  const fetos = zoneMapItems(zones['Fetos-Aiaylos']);
  assert.ok(zones['Fetos-Aiaylos'].dungeons.factions.length > 0, 'zone data still carries factions');
  assert.deepEqual(fetos.filter(i => i.kind === 'resource'), []);
  assert.deepEqual(fetos.find(i => i.kind === 'dungeon' && i.type === 'group'), { kind: 'dungeon', type: 'group', count: 4 });
  assert.deepEqual(fetos.filter(i => i.kind === 'faction'), []);

  const aximam = zoneMapItems(zones['Casos-Aximam']);
  assert.ok(zones['Casos-Aximam'].dungeons.factions.length > 0, 'zone data still carries factions');
  assert.deepEqual(aximam.filter(i => i.kind === 'faction'), []);

  const oba = zoneMapItems(zones['Cetos-Obaelos']);
  assert.deepEqual(oba.filter(i => i.kind === 'resource'), []);
  assert.equal(oba.find(i => i.kind === 'dungeon' && i.type === 'group').count, 2);

  const uruxtum = zoneMapItems(zones['Casos-Uruxtum']);
  assert.deepEqual(uruxtum.filter(i => i.kind === 'resource'), [{ kind: 'resource', main: 'wood', sub: 'fiber', big: false, tier: 6 }]);
});

test('zone map items tolerate missing data and legacy caches', () => {
  assert.deepEqual(zoneMapItems({}), []);
  assert.deepEqual(zoneMapItems(null), []);
  assert.deepEqual(zoneMapItems({ resNodes: [], chests: { 'Green Chest': 2 }, dungeons: {} }).map(i => i.kind), ['chest']);
  const legacy = zoneMapItems({ chests: { 'Blue Chest': 1 } });
  assert.deepEqual(legacy, [{ kind: 'chest', type: 'blueBig', count: 1 }]);
  const subless = zoneMapItems({ resNodes: [{ main: 'ore', sub: null, big: false, tier: 8 }] });
  assert.deepEqual(zoneMapItems({ resNodes: [{ main: 'ore', sub: null, big: false, tier: 8 }] })[0].sub, null);
  const worldEmpty = zoneMapItems({ color: 'black', tier: 5, pois: [] });
  assert.deepEqual(worldEmpty, []);
  const worldBroken = zoneMapItems({ pois: [null, {}, { kind: 'unknown', x: 0, y: 0 }, { kind: 'castle', x: 'bad', y: 1 }, { kind: 'castle', x: 5, y: 6 }] });
  assert.deepEqual(worldBroken, [{ kind: 'castle', x: 5, y: 6 }]);
});

test('world zone items follow POIs with kind fields and safe fallbacks', () => {
  assert.deepEqual(zoneMapItems(worldByName('Wetgrave Bog')), [
    { kind: 'castle', x: 173, y: 167 },
    { kind: 'static', x: 280, y: -296, entrance: 'side', tier: 7 },
    { kind: 'territory', x: 150, y: -150, res: 'resource' }
  ]);
  assert.deepEqual(zoneMapItems(worldByName('Everwinter Passage')), [
    { kind: 'castleOutpost', x: 0, y: -20 },
    { kind: 'static', x: 220, y: -343, entrance: 'side', tier: 6 },
    { kind: 'resourceHotspot', x: 205, y: 205, resource: 'ore', tier: 7 },
    { kind: 'territory', x: -200, y: -160, res: 'farm' }
  ]);
  assert.deepEqual(zoneMapItems(worldByName('Runnelvein Sink')), [
    { kind: 'castle', x: 23, y: -33 },
    { kind: 'smuggler', x: -40, y: 170 },
    { kind: 'territory', x: -270, y: 290, res: 'resource' }
  ]);
  assert.deepEqual(zoneMapItems(worldByName('Anklesnag Mire')), [
    { kind: 'static', x: 300, y: 347, entrance: 'side', tier: 6 },
    { kind: 'factionOutpost', x: -330, y: -210, biome: 'swamp' }
  ]);
  const tharcal = zoneMapItems(worldByName('Tharcal Fissure'));
  assert.deepEqual(tharcal[0], { kind: 'static', x: -2, y: -60, entrance: 'main', tier: 5 });
  const plain = zoneMapItems(worldByName('Battlebrae Plain'));
  assert.deepEqual(plain.filter(i => i.kind === 'static'), [
    { kind: 'static', x: -319, y: 357, entrance: 'side', tier: 8 },
    { kind: 'static', x: 330, y: 364, entrance: 'side', tier: 7 }
  ]);
  assert.ok(zoneMapItems(worldByName('Tharcal Fissure')).every(i => !('faction' in i)));
  assert.deepEqual(zoneMapItems(worldByName('Black Monastery')), []);
  const fallback = zoneMapItems({ pois: [
    { kind: 'static', faction: 'BAD', x: 0, y: 0 },
    { kind: 'static', entrance: 'top', tier: 11, x: 3, y: 4 },
    { kind: 'static', entrance: 'main', tier: 1.4, x: 5, y: 6 },
    { kind: 'resourceHotspot', resource: 'gold', x: 1, y: 1 },
    { kind: 'territory', res: 'mine', x: 2, y: 2 }
  ] });
  assert.deepEqual(fallback, [
    { kind: 'static', x: 0, y: 0, entrance: 'side', tier: 5 },
    { kind: 'static', x: 3, y: 4, entrance: 'side', tier: 8 },
    { kind: 'static', x: 5, y: 6, entrance: 'main', tier: 3 },
    { kind: 'resourceHotspot', x: 1, y: 1, resource: 'rock', tier: 6 },
    { kind: 'territory', x: 2, y: 2, res: 'resource' }
  ]);
});

test('zone map svg builds reusable models and localized marker titles', () => {
  const svg = zoneMapSvg(zones['Cases-Ugumlos'], { name: 'Cases-Ugumlos', language: 'ru' });
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.includes('viewBox="0 0 ' + ZONE_MAP_WIDTH + ' ' + ZONE_MAP_HEIGHT + '"'));
  assert.ok(svg.includes('class="zone-map"'));
  assert.ok(svg.includes('role="img"'));
  assert.ok(svg.includes('aria-label="Cases-Ugumlos · Схема локации"'));
  const hrefs = mapHrefs(svg);
  for (const href of ['/assets/poi-res-ore.png?v=2', '/assets/poi-res-rock.png?v=2', '/assets/poi-res-wood.png?v=2', '/assets/poi-res-hide.png?v=2', '/assets/poi-dungeon-solo.png?v=2', '/assets/poi-dungeon-group.png?v=2', '/assets/poi-chest-green.png?v=2', '/assets/poi-chest-blue.png?v=2']) {
    assert.ok(hrefs.includes(href), 'missing asset ' + href);
  }
  assert.equal(hrefs.length, 12, 'each resource node has main and extra image plus other markers');
  assert.ok(hrefs.every(href => !/poi-faction-(her|mor|und|kpr|ava)\.png/.test(href)), 'no faction markers on avalon map');
  assert.ok(!svg.includes('/assets/poi-faction-'), 'no faction chips in avalon map');
  assert.ok(!svg.includes('<use href="#'), 'icons are embedded rasters, not svg symbols');
  const icons = mapIcons(svg);
  assert.ok(icons.some(icon => icon.href === '/assets/poi-res-hide.png?v=2' && icon.w === 44), 'hide resource drawn as item image');
  assert.ok(icons.some(icon => icon.href === '/assets/poi-res-rock.png?v=2' && icon.w === 56), 'big resource node is larger');
  const texts = [...svg.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
  for (const text of ['Руда T7', 'Камень T7', 'Древесина T7', 'Шкуры T7', 'большая нода', '+ Камень', '+ Древесина', '+ Волокно', '+ Руда', 'Соло-подземелье', 'Групповое подземелье', 'Зелёный сундук', 'Синий сундук']) {
    assert.ok(texts.includes(text), 'missing map label ' + text);
  }
  for (const text of ['Еретики', 'Моргана', 'Фракция']) assert.ok(!svg.includes(text), 'avalon map must not mention ' + text);
  assert.equal(texts.filter(t => t === 'Групповое подземелье').length, 1);
  assert.ok(!svg.includes('>T7</text>'), 'tier is part of the text label instead of a tiny badge');
  assert.ok(svg.includes('class="zm-labels"'));
  assert.ok(svg.includes('Руда T7 · малая нода · доп. ресурс: Камень'));
  assert.ok(svg.includes('Камень T7 · большая нода · доп. ресурс: Древесина'));
  assert.ok(svg.includes('Шкуры T7 · малая нода · доп. ресурс: Руда'));
  assert.ok(zoneMapSvg(zones['Tieitos-Ouultum'], { name: 'Tieitos-Ouultum', language: 'ru' }).includes('Шкуры T7 · большая нода · доп. ресурс: Руда'));
  assert.ok(svg.includes('Соло-подземелье'));
  assert.ok(svg.includes('Групповое подземелье'));
  assert.ok(svg.includes('Сундук: Зелёный'));
  assert.ok(!svg.includes('http'), 'svg must not contain external urls');
  assert.ok(!svg.includes('Math.random'));

  const tieitos = zoneMapSvg(zones['Tieitos-Ouultum'], { name: 'Tieitos-Ouultum', language: 'ru' });
  const tieitosIcons = mapIcons(tieitos);
  assert.ok(tieitosIcons.some(icon => icon.href === '/assets/poi-res-hide.png?v=2' && icon.w === 56), 'big hide node uses large hide image');
  assert.ok(tieitosIcons.some(icon => icon.href === '/assets/poi-res-hide.png?v=2' && icon.w === 44), 'small hide node uses regular hide image');
  assert.ok(mapHrefs(tieitos).includes('/assets/poi-chest-gold-small.png?v=2'));
  const tieitosTexts = [...tieitos.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
  for (const text of ['Шкуры T7', 'Руда T7', 'большая нода', '+ Руда', '+ Камень', 'Зелёный сундук ×4', 'Малый золотой сундук']) {
    assert.ok(tieitosTexts.includes(text), 'Tieitos missing label ' + text);
  }
  const counts = zoneMapSvg(zones['Fetos-Aiaylos'], { name: 'Fetos-Aiaylos', language: 'ru' });
  const countTexts = [...counts.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
  assert.ok(counts.includes('×4'));
  assert.ok(countTexts.includes('Групповое подземелье ×4'));
  assert.ok(countTexts.includes('Зелёный сундук ×6'));
  assert.ok(counts.includes('Групповое подземелье ×4'));
  assert.ok(counts.includes('Сундук: Зелёный ×6'));
  const dup = zoneMapSvg(zones['Casos-Aximam'], { name: 'Casos-Aximam', language: 'ru' });
  assert.ok(!dup.includes('Моргана'));
  assert.ok(!dup.includes('Фракция:'));
  assert.ok(!dup.includes('/assets/poi-faction-'));
  assert.ok(mapHrefs(dup).length === 8, 'Casos-Aximam markers without factions');

  const en = zoneMapSvg(zones['Tieitos-Ouultum'], { name: 'Tieitos-Ouultum', language: 'en' });
  assert.ok(en.includes('Tieitos-Ouultum · Zone map'));
  assert.ok(en.includes('Ore T7 · small node · secondary resource: Stone'));
  for (const text of ['Hide T7', 'large node', '+ Ore', 'Green chest ×4', 'Small gold chest']) {
    assert.ok(en.includes('>' + text + '</tspan>'), 'en missing label ' + text);
  }
  const de = zoneMapSvg(zones['Casos-Aximam'], { name: 'Casos-Aximam', language: 'de' });
  assert.ok(!de.includes('Morgana'));
  assert.ok(!de.includes('Fraktion'));
  assert.ok(de.includes('Truhe: Grün ×2'));
  assert.ok(de.includes('Casos-Aximam · Zonenkarte'));
  for (const text of ['Grüne Truhe ×2', 'Blaue Truhe ×2', '+ Stein']) {
    assert.ok(de.includes(text), 'de missing label ' + text);
  }
  const deBig = zoneMapSvg(zones['Tieitos-Ouultum'], { name: 'Tieitos-Ouultum', language: 'de' });
  for (const text of ['Häute T7', 'große Ader', '+ Erz', '+ Stein']) {
    assert.ok(deBig.includes('>' + text + '</tspan>'), 'de missing big label ' + text);
  }
  const es = zoneMapSvg(zones['Fetos-Aiaylos'], { name: 'Fetos-Aiaylos', language: 'es' });
  assert.ok(es.includes('Mazmorra de grupo ×4'));
  assert.ok(!es.includes('Facción'));
  assert.ok(!es.includes('Herejes') && !es.includes('Guardianes'));
  assert.ok(es.includes('Fetos-Aiaylos · Mapa de la zona'));
  for (const text of ['Cofre verde ×6']) {
    assert.ok(es.includes(text), 'es missing label ' + text);
  }
});

test('world zone svg builds POI symbols and localized marker titles', () => {
  assert.deepEqual(ZONE_MAP_MODELS.pois, ['castle', 'castleOutpost', 'smuggler', 'static', 'factionOutpost', 'resourceHotspot', 'territory']);
  const wetgrave = worldByName('Wetgrave Bog');
  const svg = zoneMapSvg(wetgrave, { name: 'Wetgrave Bog', language: 'ru' });
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('viewBox="0 0 ' + ZONE_MAP_WIDTH + ' ' + ZONE_MAP_HEIGHT + '"'));
  assert.ok(svg.includes('aria-label="Wetgrave Bog · Схема локации"'));
  assert.ok(mapHrefs(svg).includes('/assets/poi-castle.png?v=2'));
  assert.ok(mapHrefs(svg).includes('/assets/poi-static-side.png?v=2'));
  assert.ok(mapHrefs(svg).includes('/assets/poi-territory.png?v=2'));
  assert.ok(!svg.includes('poi-static-UND') && !svg.includes('poi-static-MOR') && !svg.includes('poi-static-KPR'));
  assert.equal((svg.match(/class="zm-item /g) || []).length, 3);
  const titles = [...svg.matchAll(/<title>([^<]+)<\/title>/g)].map(m => m[1]);
  assert.deepEqual(titles, ['Wetgrave Bog · Схема локации', 'Замок', 'Статик T7 · боковой вход', 'Клайм · ресурсы']);
  assert.ok(!svg.includes('zm-empty'));
  assert.ok(!svg.includes('http'));
  const wetLabels = [...svg.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
  assert.deepEqual(wetLabels, ['Замок', 'Статик T7', 'боковой вход', 'Клайм']);

  const everwinter = worldByName('Everwinter Passage');
  const ru = zoneMapSvg(everwinter, { name: 'Everwinter Passage', language: 'ru' });
  assert.ok(ru.includes('Застава'));
  assert.ok(ru.includes('Статик T6 · боковой вход'));
  assert.ok(ru.includes('Ресурсный хотспот: Руда'));
  assert.ok(ru.includes('Клайм · ферма'));
  for (const href of ['/assets/poi-castle-outpost.png?v=2', '/assets/poi-static-side.png?v=2', '/assets/poi-hotspot-ore.png?v=2', '/assets/poi-territory.png?v=2']) {
    assert.ok(mapHrefs(ru).includes(href), 'Everwinter missing ' + href);
  }
  const ruLabels = [...ru.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
  assert.deepEqual(ruLabels, ['Застава', 'Статик T6', 'боковой вход', 'Хотспот: Руда', 'Клайм']);
  assert.equal((ru.match(/class="zm-item /g) || []).length, 4);
  const en = zoneMapSvg(everwinter, { name: 'Everwinter Passage', language: 'en' });
  for (const text of ['Everwinter Passage · Zone map', 'Castle outpost', 'Static T6 · side entrance', 'Resource hotspot: Ore', 'Claim · farm']) {
    assert.ok(en.includes(text), 'en missing ' + text);
  }
  for (const text of ['Static T6', 'side entrance', 'Hotspot: Ore', 'Claim']) {
    assert.ok(en.includes('>' + text + '</tspan>'), 'en label missing ' + text);
  }
  const de = zoneMapSvg(everwinter, { name: 'Everwinter Passage', language: 'de' });
  for (const text of ['Everwinter Passage · Zonenkarte', 'Burgaußenposten', 'Statik T6 · Seiteneingang', 'Ressourcen-Hotspot: Erz', 'Claim · Farm']) {
    assert.ok(de.includes(text), 'de missing ' + text);
  }
  for (const text of ['Statik T6', 'Seiteneingang', 'Hotspot: Erz', 'Claim']) {
    assert.ok(de.includes('>' + text + '</tspan>'), 'de label missing ' + text);
  }
  const es = zoneMapSvg(everwinter, { name: 'Everwinter Passage', language: 'es' });
  for (const text of ['Everwinter Passage · Mapa de la zona', 'Puesto de castillo', 'Estático T6 · entrada lateral', 'Punto de recursos: Mineral', 'Reclamación · granja']) {
    assert.ok(es.includes(text), 'es missing ' + text);
  }
  for (const text of ['Estático T6', 'entrada lateral', 'Punto de recursos:', 'Reclamación']) {
    assert.ok(es.includes('>' + text + '</tspan>'), 'es label missing ' + text);
  }
  const mainSvg = zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'ru' });
  assert.ok(mainSvg.includes('<title>Статик T5 · главный вход</title>'));
  for (const text of ['Статик T5', 'главный вход']) assert.ok(mainSvg.includes('>' + text + '</tspan>'), 'main static label missing ' + text);
  assert.ok(mapIcons(mainSvg).some(icon => icon.href === '/assets/poi-static-main.png?v=2' && icon.w === 52 && icon.h === 52));
  const sideSvg = zoneMapSvg(worldByName('Wetgrave Bog'), { name: 'Wetgrave Bog', language: 'ru' });
  assert.ok(mapIcons(sideSvg).some(icon => icon.href === '/assets/poi-static-side.png?v=2' && icon.w === 30 && icon.h === 30));
  const sideIcons = mapIcons(zoneMapSvg(worldByName('Battlebrae Plain'), { name: 'Battlebrae Plain', language: 'ru' }));
  assert.equal(sideIcons.filter(icon => icon.href === '/assets/poi-static-side.png?v=2' && icon.w === 30).length, 2);
  const mainIcon = mapIcons(mainSvg).find(icon => icon.href === '/assets/poi-static-main.png?v=2');
  assert.ok(mainIcon.w > sideIcons[0].w, 'main static icon is larger than side');
  assert.ok(mainSvg.includes('Статик T5 · главный вход'));
  assert.equal(zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'en' }).includes('Static T5 · main entrance'), true);
  assert.equal(zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'de' }).includes('Statik T5 · Haupteingang'), true);
  assert.equal(zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'es' }).includes('Estático T5 · entrada principal'), true);
  const forbidden = ['Моргана', 'Нежить', 'Хранители', 'Morgana', 'Undead', 'Keepers', 'Untote', 'Hüter', 'No-muertos', 'Guardianes', 'Статическое подземелье', 'Территория (ресурсы)', 'Фермерская территория', 'Подземелье ('];
  for (const [language, out] of [['ru', mainSvg], ['en', zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'en' })], ['de', zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'de' })], ['es', zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'es' })], ['ru', sideSvg], ['en', en], ['de', de], ['es', es]]) {
    for (const word of forbidden) assert.ok(!out.includes(word), language + ': forbidden ' + word);
  }
  for (const [language, out] of [['en', en], ['de', de], ['es', es]]) {
    const markerTitles = [...out.matchAll(/<title>([^<]+)<\/title>/g)].map(m => m[1]);
    assert.equal(markerTitles.length, 5, language + ': titles');
    for (const title of markerTitles) assert.ok(!/[А-Яа-яЁё]/.test(title), language + ': raw cyrillic in ' + title);
    const markerLabels = [...out.matchAll(/<tspan[^>]*>([^<]+)<\/tspan>/g)].map(m => m[1]);
    assert.equal(mapLabels(out).length, 4, language + ': labels');
    assert.ok(markerLabels.length >= 4, language + ': label text lines');
    for (const label of markerLabels) assert.ok(label.trim().length > 0 && !/[А-Яа-яЁё]/.test(label), language + ': raw cyrillic in label ' + label);
    assert.ok(!out.includes('Нет данных о POI'), language + ': raw empty key');
  }

  const runnel = zoneMapSvg(worldByName('Runnelvein Sink'), { name: 'Runnelvein Sink', language: 'en' });
  assert.ok(runnel.includes('Smuggler&#39;s den'));
  assert.ok(mapHrefs(runnel).includes('/assets/poi-smuggler.png?v=2'));
  const anklesnag = zoneMapSvg(worldByName('Anklesnag Mire'), { name: 'Anklesnag Mire', language: 'en' });
  assert.ok(anklesnag.includes('Faction outpost'));
  assert.ok(mapHrefs(anklesnag).includes('/assets/poi-faction-outpost-swamp.png?v=2'));
});

test('world zone svg shows localized empty state for zones without POIs', () => {
  const emptyZone = worldByName('Black Monastery');
  assert.equal(zoneMapItems(emptyZone).length, 0);
  const cases = [
    ['ru', 'Нет данных о POI', 'Схема локации'],
    ['en', 'No POI data', 'Zone map'],
    ['de', 'Keine POI-Daten', 'Zonenkarte'],
    ['es', 'Sin datos de POI', 'Mapa de la zona']
  ];
  for (const [language, emptyText, mapText] of cases) {
    const svg = zoneMapSvg(emptyZone, { name: 'Black Monastery', language });
    assert.ok(svg.includes('class="zm-empty"'), language + ': empty label');
    assert.ok(svg.includes('aria-label="Black Monastery · ' + mapText + '"'), language + ': aria');
    assert.equal((svg.match(/class="zm-item /g) || []).length, 0, language + ': no markers');
    assert.equal((svg.match(/<title>/g) || []).length, 1, language + ': single title');
    assert.ok(!svg.includes('http'), language + ': external url');
    assert.ok(svg.includes('>' + emptyText + '</text>'), language + ': missing ' + emptyText);
  }
  const broken = zoneMapSvg({ name: 'Broken', color: 'blue', tier: 2, pois: [null, { kind: 'nope', x: 0, y: 0 }] }, { name: 'Broken', language: 'en' });
  assert.ok(broken.includes('zm-empty'));
  assert.ok(broken.includes('No POI data'));
});

test('every world zone builds a valid deterministic map', () => {
  assert.equal(worldZones.length, 414);
  const svgs = new Map();
  const biomeCounts = { forest: 0, highland: 0, mountain: 0, steppe: 0, swamp: 0 };
  let withPois = 0, withoutPois = 0;
  for (const zone of worldZones) {
    const name = zone.name;
    const items = zoneMapItems(zone);
    assert.equal(items.length, (zone.pois || []).length, name + ': items count');
    if (items.length) withPois++; else withoutPois++;
    let svg;
    assert.doesNotThrow(() => { svg = zoneMapSvg(zone, { name, language: 'ru' }); }, name);
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), name);
    const biome = zoneBiome(zone);
    assert.ok(biomeCounts[biome] !== undefined, name + ': world biome ' + biome);
    biomeCounts[biome]++;
    assert.ok(svg.includes('<g class="zm-terrain zm-biome-' + biome + '">'), name + ': biome class ' + biome);
    const escName = name.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    assert.ok(svg.includes('aria-label="' + escName + ' · Схема локации"'), name);
    assert.ok((svg.match(/class="zm-item /g) || []).length === items.length, name + ': marker groups');
    assert.ok(!svg.includes('http'), name + ': external url');
    assert.equal(svg.includes('class="zm-empty"'), items.length === 0, name + ': empty label');
    const markerTitles = [...svg.matchAll(/<title>([^<]+)<\/title>/g)].map(m => m[1]);
    assert.equal(markerTitles.length, items.length + 1, name + ': titles');
    for (const title of markerTitles.slice(1)) assert.ok(title.trim().length > 0, name + ': empty title');
    const positions = [...svg.matchAll(/class="zm-item [^"]*" transform="translate\(([-\d.]+) ([-\d.]+)\)"/g)].map(m => [Number(m[1]), Number(m[2])]);
    assert.equal(positions.length, items.length, name + ': marker positions');
    for (const [x, y] of positions) {
      assert.ok(x >= 30 && x <= 450, name + ': x within map bounds ' + x);
      assert.ok(y >= 30 && y <= 240, name + ': y within map bounds ' + y);
    }
    assert.equal(zoneMapSvg(zone, { name, language: 'ru' }), svg, name + ': deterministic');
    svgs.set(name, svg);
  }
  assert.ok(withPois > 300, 'most world zones have POIs');
  assert.ok(withoutPois >= 7, 'some world zones have no POIs');
  assert.equal(Object.values(biomeCounts).reduce((a, b) => a + b, 0), 414, 'every world zone has a biome');
  for (const biome of Object.keys(biomeCounts)) assert.ok(biomeCounts[biome] > 50, biome + ': zones rendered');
  assert.notEqual(svgs.get('Wetgrave Bog'), svgs.get('Everwinter Passage'));
  assert.notEqual(svgs.get('Runnelvein Sink'), svgs.get('Anklesnag Mire'));
  for (const color of ['black', 'red', 'yellow', 'blue']) {
    const sample = worldZones.find(zone => zone.color === color && (zone.pois || []).length);
    assert.ok(sample, 'sample zone for ' + color);
    const svg = svgs.get(sample.name);
    assert.ok(svg.includes('class="zm-item '), color + ': markers');
  }
  for (const color of ['city', 'city-black']) {
    const cities = worldZones.filter(zone => zone.color === color);
    assert.ok(cities.length > 0, color + ': zones exist');
    assert.ok(cities.every(zone => (zone.pois || []).length === 0), color + ': no POIs');
    for (const zone of cities) assert.ok(svgs.get(zone.name).includes('zm-empty'), zone.name + ': empty label');
  }
});

test('zone map svg renders empty and broken zones without throwing', () => {
  for (const input of [{}, null, undefined, { type: 'royal', tier: 4 }, { resNodes: [], dungeons: null, chests: null }]) {
    const svg = zoneMapSvg(input, { name: 'Empty-Zone', language: 'ru' });
    assert.ok(svg.startsWith('<svg '));
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(svg.includes('Схема локации'));
  }
  const empty = zoneMapSvg({}, { name: 'Empty-Zone', language: 'ru' });
  assert.ok(empty.includes('zm-frame'));
  assert.ok(!empty.includes('zm-item '));
});

test('every zone builds a valid deterministic map', () => {
  const names = Object.keys(zones);
  assert.ok(names.length >= 400);
  const svgs = new Map();
  for (const name of names) {
    const zone = zones[name];
    const items = zoneMapItems(zone);
    assert.equal(items.filter(i => i.kind === 'resource').length, (zone.resNodes || []).length, name + ': resource markers');
    assert.equal(zoneBiome(zone), 'avalon', name + ': avalon biome');
    let svg;
    assert.doesNotThrow(() => { svg = zoneMapSvg(zone, { name, language: 'ru' }); }, name);
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), name);
    assert.ok(svg.includes('<g class="zm-terrain zm-biome-avalon">'), name + ': avalon biome class');
    assert.ok(svg.includes('aria-label="' + name + ' · Схема локации"'), name);
    assert.ok((svg.match(/class="zm-item /g) || []).length === items.length, name + ': marker groups');
    assert.ok(!svg.includes('http'), name + ': external url');
    const markerTitles = [...svg.matchAll(/<title>([^<]+)<\/title>/g)].map(m => m[1]);
    assert.equal(markerTitles.length, items.length + 1, name + ': titles');
    for (const title of markerTitles.slice(1)) assert.ok(title.trim().length > 0, name + ': empty title');
    const again = zoneMapSvg(zone, { name, language: 'ru' });
    assert.equal(svg, again, name + ': deterministic');
    svgs.set(name, svg);
  }
  const tieitos = svgs.get('Tieitos-Ouultum');
  const ugumlos = svgs.get('Cases-Ugumlos');
  assert.notEqual(tieitos, ugumlos);
  const unique = new Set(svgs.values());
  assert.ok(unique.size > 300, 'different zones should produce different maps');
  assert.ok(!moduleSource.includes('Math.random'), 'zone-map must not use Math.random');
  assert.deepEqual(ZONE_MAP_MODELS.resources, ['ore', 'wood', 'fiber', 'hide', 'rock']);
  assert.deepEqual(ZONE_MAP_MODELS.dungeons, ['solo', 'group', 'elite']);
  assert.ok(!('factions' in ZONE_MAP_MODELS), 'factions removed from zone map model');
  assert.deepEqual(ZONE_MAP_MODELS.chests, ['green', 'blueBig', 'goldSmall', 'goldBig']);
});

test('zone map labels are readable, localized and never overlap', () => {
  const check = (name, zone, language) => {
    const svg = zoneMapSvg(zone, { name, language });
    const items = zoneMapItems(zone);
    const labels = mapLabels(svg);
    const icons = mapIcons(svg);
    const texts = mapLabelTexts(svg);
    assert.equal(labels.length, items.length, name + ' ' + language + ': label count');
    assert.ok(icons.length >= items.length, name + ' ' + language + ': icon count');
    for (const icon of icons) assert.ok(icon.href.startsWith('/assets/poi-') && /\?v=2$/.test(icon.href) && icon.w > 0 && icon.h > 0, name + ' ' + language + ': icon image');
    assert.ok(texts.length >= labels.length, name + ' ' + language + ': label text count');
    for (const text of texts) {
      assert.ok(text.trim().length > 0, name + ' ' + language + ': empty label');
      if (language !== 'ru') {
        assert.ok(!/[А-Яа-яЁё]/.test(text), name + ' ' + language + ': raw cyrillic label ' + text);
        assert.ok(!text.includes('Схема локации') && !text.includes('сундук'), name + ' ' + language + ': raw key ' + text);
      }
    }
    for (const label of labels) {
      assert.ok(label.x >= 11 && label.y >= 11 && label.x + label.w <= 469 && label.y + label.h <= 259, name + ' ' + language + ': label inside frame ' + JSON.stringify(label));
    }
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        assert.equal(overlapArea(labels[i], labels[j]), 0, name + ' ' + language + ': labels overlap ' + i + '-' + j);
      }
      for (const icon of icons) {
        assert.ok(overlapArea(labels[i], icon) <= 0.5, name + ' ' + language + ': label covers icon ' + JSON.stringify(labels[i]));
      }
    }
  };
  for (const language of ['ru', 'en', 'de', 'es']) {
    for (const [name, zone] of Object.entries(zones)) check(name, zone, language);
    for (const zone of worldZones) check(zone.name, zone, language);
  }
});

test('app wires world zones into search, preview, history and POI summary', () => {
  assert.ok(app.includes("json('/data/world-zones.json').catch(()=>({zones:[]}))"));
  assert.ok(app.includes('let zones={}, worldZones={}'));
  assert.ok(app.includes("const isWorldZone=z=>Array.isArray(z?.pois);"));
  assert.ok(app.includes('function resolveMapZone(name){return name?(zones[name]||worldZones[name]||null):null;}'));
  assert.ok(app.includes('const worldZoneTypeKeys={black:'));
  assert.ok(app.includes('[...Object.keys(zones),...Object.keys(worldZones)]'));
  assert.ok(app.includes('data-map-zone="'));
  assert.ok(app.includes("e.target.closest('[data-map-zone]')"));
  assert.ok(app.includes('function mapZonePill(z){'));
  assert.ok(app.includes('const zoneTier=Math.max(2,Math.min(8,Math.round(Number(z?.tier)||6)));'));
  assert.ok(app.includes("{kind:'resourceHotspot',resource:res,tier:zoneTier}"));
  assert.ok(app.includes("if(isWorldZone(z))return tier+' · '+esc(translate(worldZoneTypeKey(z),language));"));
  assert.ok(app.includes('function poiRows(z){'));
  assert.ok(app.includes("'<div class=\"loot-row poi-row '+cls+'\"><span>'+zoneMapIconSvg(item)+esc(label)+'</span><b>'+fmt(count)+'</b></div>'"));
  for (const key of ['castle', 'castleOutpost', 'smuggler', 'static', 'factionOutpost', 'resourceHotspot', 'territory']) {
    assert.ok(app.includes("kind==='" + key + "'"), 'poiRows handles ' + key);
  }
  assert.ok(app.includes("{kind:'factionOutpost',biome:z?.biome}"));
  assert.ok(app.includes('function poiRows(z){'));
  assert.ok(app.includes("translate('Статик',language)"));
  assert.ok(app.includes("translate('Клайм',language)"));
  assert.ok(app.includes("translate('ресурсы',language)"));
  assert.ok(app.includes("translate('ферма',language)"));
  assert.ok(app.includes("translate(entrance==='main'?'главный вход':'боковой вход',language)"));
  assert.ok(app.includes("'poi-static poi-static-'+entrance"));
  assert.ok(!app.includes('Статическое подземелье'));
  assert.ok(!app.includes('Территория (ресурсы)'));
  assert.ok(!app.includes('Фермерская территория'));
  assert.ok(!app.includes('poiFactionNames'));
  assert.ok(!app.includes('p.faction'));
  assert.ok(app.includes('function legendRows(z){'));
  assert.ok(app.includes("if(item.kind==='resource')"));
  assert.ok(app.includes("world?'POI зоны':'Легенда зоны'"));
  assert.ok(app.includes("translate('большая нода',language)"));
  assert.ok(app.includes("legendChestNames={green:'Зелёный сундук',blueBig:'Синий сундук',goldSmall:'Малый золотой сундук',goldBig:'Большой золотой сундук'}"));
  assert.ok(!app.includes('legendFactionNames'));
  assert.ok(!app.includes("item.kind==='faction'"));
  assert.ok(!app.includes('zone-legend-faction'));
  assert.ok(!app.includes('zone-faction-'));
  assert.ok(app.includes("zone-legend-row"));
  assert.ok(app.includes("translate(world?'Нет данных о POI':'Нет данных',language)"));
  assert.ok(app.includes("'zone-preview-chests zone-poi-summary'"));
  assert.ok(app.includes("if(!world&&!showTitle)return {cls:'zone-preview-chests',html:chestRows(z)};"));
  assert.ok(app.includes("chestIconTypes={'Big Gold Chest':'goldBig','Small Gold Chest':'goldSmall','Blue Chest':'blueBig','Green Chest':'green'}"));
  assert.ok(app.includes("zoneMapIconSvg({kind:'chest',type:chestIconTypes[k]})+label"));
  assert.ok(app.includes("world?'Проверенная зона':'Последний проверенный портал'"));
  assert.ok(app.includes("mapPreviews.map(n=>({name:n,zone:resolveMapZone(n)})).filter(e=>e.zone)"));
  assert.ok(app.includes('function openMapZone(name){'));
  assert.ok(app.includes('function promoteMapZone(name){'));
  assert.ok((app.match(/if\(!name\|\|!resolveMapZone\(name\)\)return;/g) || []).length >= 2);
  assert.ok(app.includes("'Навигация / Карта зон'"));
  assert.ok(app.includes('Название зоны, например Runnelvein Sink или Cases-Ugumlos'));
  assert.ok(app.includes('Зона Авалона или Опен Ворлд'));
  assert.ok(app.includes('Найдите зону Авалона или Опен Ворлд и смотрите её схему и POI.'));
  assert.ok(css.includes('.zone-poi-summary .poi-summary-title{'));
  assert.ok(css.includes('.zone-poi-summary .zm-chip{'));
  assert.ok(css.includes('.zone-preview-chests .zm-chip{'));
  assert.ok(css.includes('.zone-legend-extra{'));
  assert.ok(css.includes('.poi-row .icon{'));
  assert.ok(css.includes('.poi-empty{'));
  assert.ok(css.includes('.zone-preview-history .poi-row{'));
});

test('zone-map module is wired into server routes, desktop build, app and styles', () => {
  assert.ok(/const files = new Map\(\[[\s\S]*?\['\/zone-map\.js', \['zone-map\.js', 'text\/javascript; charset=utf-8'\]\]/.test(server));
  const listMatch = build.match(/\$sources\s*=\s*@\(([\s\S]*?)\)/);
  assert.ok(listMatch && listMatch[1].includes("'zone-map.js'"));
  assert.ok(app.includes("import { zoneColor, zoneMapSvg, zoneMapItems, zoneMapIconSvg } from './zone-map.js';"));
  assert.ok(moduleSource.includes('export function zoneMapIconSvg(item, opts = {})'));
  const chip = zoneMapIconSvg({ kind: 'resource', main: 'hide', sub: 'ore', big: true, tier: 7 });
  assert.ok(chip.startsWith('<svg class="zm-chip" viewBox="0 0 32 32"') && chip.endsWith('</svg>'));
  assert.ok(chip.includes('<image class="zm-ico" href="/assets/poi-res-hide.png?v=2"'));
  assert.ok(!chip.includes('http'));
  assert.ok(zoneMapIconSvg({ kind: 'chest', type: 'goldBig', count: 2 }).includes('href="/assets/poi-chest-gold-big.png?v=2"'));
  assert.ok(zoneMapIconSvg({ kind: 'chest', type: 'goldSmall', count: 1 }).includes('href="/assets/poi-chest-gold-small.png?v=2"'));
  const mainChip = zoneMapIconSvg({ kind: 'static', entrance: 'main' }, { className: 'x' });
  const sideChip = zoneMapIconSvg({ kind: 'static', entrance: 'side' });
  assert.ok(mainChip.startsWith('<svg class="zm-chip zm-chip-main x" viewBox="0 0 32 32"'));
  assert.ok(sideChip.startsWith('<svg class="zm-chip zm-chip-side" viewBox="0 0 32 32"'));
  assert.ok(mainChip.includes('href="/assets/poi-static-main.png?v=2"'));
  assert.ok(sideChip.includes('href="/assets/poi-static-side.png?v=2"'));
  assert.notEqual(mainChip, sideChip);
  assert.equal(zoneMapIconSvg({ kind: 'static' }).startsWith('<svg class="zm-chip zm-chip-side"'), true);
  assert.ok(zoneMapIconSvg({ kind: 'territory', res: 'resource' }).includes('href="/assets/poi-territory.png?v=2"'));
  assert.ok(zoneMapIconSvg({ kind: 'territory', res: 'farm' }).includes('href="/assets/poi-territory.png?v=2"'));
  assert.equal(zoneMapIconSvg(null), '');
  assert.equal(zoneMapIconSvg({ kind: 'unknown' }), '');
  assert.ok(!app.includes('const zoneColor='));
  assert.ok(!app.includes('const zoneImage='));
  assert.ok(!app.includes('img.zone-shot'));
  assert.ok(app.includes('zoneMapSvg(z,{name:main,language})'));
  assert.ok(app.includes('class="zone-emblem zone-img zone-img-\'+mainColor+\'"'));
  assert.ok(app.includes("e.target.closest('.item-frame')"));
  assert.ok(app.includes('<div class="zone-emblem">\'+itemImage(item)+\'</div>'));
  assert.ok(css.includes('.zone-preview-main .zone-emblem .zone-map{position:absolute;inset:0;z-index:1;width:100%;height:100%;display:block;border-radius:inherit}'));
  assert.ok(css.includes('aspect-ratio:16/9'));
  assert.ok(!css.includes('zone-shot'));
  for (const color of ['black', 'blue', 'yellow', 'red']) {
    assert.ok(css.includes('.zone-preview-main .zone-emblem.zone-img-' + color + '{'), color);
    assert.ok(css.includes('html[data-theme="light"] .zone-preview-main .zone-emblem.zone-img-' + color + '{'), 'light ' + color);
  }
  assert.ok(css.includes('.zone-emblem .item-frame{height:76px;width:76px;border:0;background:transparent}'));
  for (const color of ['black', 'red', 'yellow', 'blue']) {
    assert.ok(!fs.existsSync(new URL('../src/assets/zone-' + color + '.png', import.meta.url)), 'zone-' + color + '.png should be removed');
  }
});

test('zone map uses local albion map png assets in map and legend', () => {
  const assetDir = new URL('../src/assets/', import.meta.url);
  const files = fs.readdirSync(assetDir).filter(name => /^poi-.*\.png$/.test(name));
  assert.equal(files.length, 36, 'poi assets count: ' + files.length);
  const expected = [
    'poi-castle.png', 'poi-castle-outpost.png', 'poi-smuggler.png', 'poi-territory.png',
    'poi-faction-outpost.png', 'poi-faction-outpost-forest.png', 'poi-faction-outpost-highland.png', 'poi-faction-outpost-steppe.png', 'poi-faction-outpost-swamp.png',
    'poi-static-main.png', 'poi-static-main-group.png', 'poi-static-main-elite.png', 'poi-static-main-raid.png', 'poi-static-side.png',
    'poi-hotspot-hide.png', 'poi-hotspot-ore.png', 'poi-hotspot-wood.png', 'poi-hotspot-fiber.png', 'poi-hotspot-rock.png',
    'poi-chest-gold-big.png', 'poi-chest-green.png', 'poi-chest-blue.png', 'poi-chest-gold-small.png',
    'poi-faction-her.png', 'poi-faction-mor.png', 'poi-faction-und.png', 'poi-faction-kpr.png', 'poi-faction-ava.png',
    'poi-dungeon-solo.png', 'poi-dungeon-group.png', 'poi-dungeon-elite.png',
    'poi-res-hide.png', 'poi-res-ore.png', 'poi-res-rock.png', 'poi-res-wood.png', 'poi-res-fiber.png'
  ];
  assert.equal(expected.length, 36);
  assert.deepEqual(files.slice().sort(), expected.slice().sort(), 'exact poi asset set');
  for (const stale of ['poi-faction-outpost-caerleon.png', 'poi-static-main-solo.png', 'poi-territory-farm.png', 'poi-territory-resource.png']) {
    assert.ok(!files.includes(stale), 'no stale poi asset ' + stale);
  }
  for (const file of files) {
    assert.ok(!/^poi-res-.*-\d+\.png$/.test(file), 'no tiered resource asset ' + file);
    const buf = fs.readFileSync(new URL(file, assetDir));
    assert.ok(buf.length > 0, 'non-empty png ' + file);
    assert.ok(pngOk(new URL(file, assetDir)), 'valid png ' + file);
  }
  const seen = new Set();
  const collect = (html, label) => {
    const hrefs = mapHrefs(html);
    for (const href of hrefs) {
      assert.ok(href.startsWith('/assets/poi-'), label + ': local poi asset ' + href);
      assert.ok(/^\/assets\/poi-[a-z0-9-]+\.png\?v=2$/.test(href), label + ': versioned asset url ' + href);
      assert.ok(!/^https?:/i.test(href), label + ': external asset ' + href);
      const name = href.slice('/assets/'.length).replace(/\?v=2$/, '');
      assert.ok(files.includes(name), label + ': referenced asset exists ' + name);
      assert.ok(pngOk(new URL(name, assetDir)), label + ': referenced png valid ' + name);
      seen.add(name);
    }
  };
  for (const [name, zone] of Object.entries(zones)) {
    const svg = zoneMapSvg(zone, { name, language: 'ru' });
    collect(svg, name);
    assert.ok(mapHrefs(svg).length >= zoneMapItems(zone).length, name + ': images per marker');
  }
  for (const zone of worldZones) {
    const svg = zoneMapSvg(zone, { name: zone.name, language: 'ru' });
    collect(svg, zone.name);
    if (zoneMapItems(zone).length) assert.ok(mapHrefs(svg).length >= zoneMapItems(zone).length, zone.name + ': images per marker');
  }
  const avalonAllA = {
    name: 'All-Avalon-A', color: 'black', tier: 8,
    resNodes: [
      { main: 'ore', sub: 'rock', big: true, tier: 6 },
      { main: 'wood', sub: 'fiber', big: false, tier: 7 },
      { main: 'hide', sub: 'ore', big: false, tier: 8 },
      { main: 'fiber', sub: null, big: true, tier: 6 }
    ],
    dungeons: { solo: 1, group: 2, elite: 1, factions: ['HER', 'MOR', 'UND', 'KPR', 'AVA'] },
    chests: {}
  };
  const allA = zoneMapSvg(avalonAllA, { name: 'All-Avalon-A', language: 'ru' });
  collect(allA, 'all avalon types');
  for (const href of ['/assets/poi-res-ore.png?v=2', '/assets/poi-res-rock.png?v=2', '/assets/poi-res-wood.png?v=2', '/assets/poi-res-fiber.png?v=2', '/assets/poi-res-hide.png?v=2', '/assets/poi-dungeon-solo.png?v=2', '/assets/poi-dungeon-group.png?v=2', '/assets/poi-dungeon-elite.png?v=2']) {
    assert.ok(mapHrefs(allA).includes(href), 'all avalon missing ' + href);
  }
  assert.ok(mapHrefs(allA).every(href => !/poi-faction-(her|mor|und|kpr|ava)\.png/.test(href)), 'no faction markers even with faction codes in data');
  assert.ok(!allA.includes('Фракция') && !allA.includes('Моргана'), 'no faction labels in avalon map');
  assert.ok(mapHrefs(allA).every(href => !/poi-res-[a-z]+-\d+\.png/.test(href)), 'no tiered resource assets');
  const avalonAllChests = {
    name: 'All-Avalon-Chests', color: 'black', tier: 6,
    resNodes: [{ main: 'rock', sub: null, big: false, tier: 6 }],
    dungeons: {},
    chests: { 'Green Chest': 1, 'Blue Chest': 1, 'Small Gold Chest': 1, 'Big Gold Chest': 1 }
  };
  const allChests = zoneMapSvg(avalonAllChests, { name: 'All-Avalon-Chests', language: 'ru' });
  collect(allChests, 'all avalon chests');
  for (const href of ['/assets/poi-chest-green.png?v=2', '/assets/poi-chest-blue.png?v=2', '/assets/poi-chest-gold-small.png?v=2', '/assets/poi-chest-gold-big.png?v=2']) {
    assert.ok(mapHrefs(allChests).includes(href), 'all chests missing ' + href);
  }
  const chestSizes = mapIcons(allChests).filter(icon => icon.href.includes('poi-chest-'));
  const bigGold = chestSizes.find(icon => icon.href === '/assets/poi-chest-gold-big.png?v=2');
  const smallGold = chestSizes.find(icon => icon.href === '/assets/poi-chest-gold-small.png?v=2');
  assert.ok(bigGold.w > smallGold.w, 'big gold chest is larger than small gold chest');
  for (const res of ['ore', 'wood', 'fiber', 'hide', 'rock']) {
    const chips = [];
    for (let tier = 2; tier <= 8; tier++) {
      const chip = zoneMapIconSvg({ kind: 'resource', main: res, tier });
      assert.ok(chip.includes('href="/assets/poi-res-' + res + '.png?v=2"'), 'chip res ' + res + ' tier ' + tier);
      assert.ok(!chip.includes('http'), 'chip res local ' + res);
      collect(chip, 'chip res ' + res + tier);
      chips.push(chip);
    }
    assert.ok(chips.every(chip => chip === chips[0]), 'resource asset ignores tier for ' + res);
  }
  for (const res of ['ore', 'wood', 'fiber', 'hide', 'rock']) {
    const chips = [];
    for (let tier = 2; tier <= 8; tier++) {
      const hotspot = zoneMapSvg({ name: 'Hot-' + tier, color: 'black', tier, pois: [{ kind: 'resourceHotspot', x: 0, y: 0, resource: res }] }, { name: 'Hot-' + tier, language: 'ru' });
      assert.ok(mapHrefs(hotspot).includes('/assets/poi-hotspot-' + res + '.png?v=2'), 'hotspot ' + res + ' tier ' + tier);
      collect(hotspot, 'hotspot ' + res + ' ' + tier);
      const chip = zoneMapIconSvg({ kind: 'resourceHotspot', resource: res, tier });
      assert.ok(chip.includes('href="/assets/poi-hotspot-' + res + '.png?v=2"'), 'hotspot chip ' + res + ' tier ' + tier);
      collect(chip, 'hotspot chip ' + res + ' ' + tier);
      chips.push(chip);
    }
    assert.ok(chips.every(chip => chip === chips[0]), 'hotspot asset ignores tier for ' + res);
  }
  const worldChips = [
    { kind: 'castle' },
    { kind: 'castleOutpost' },
    { kind: 'smuggler' },
    { kind: 'static', entrance: 'main' },
    { kind: 'static', entrance: 'main', tier: 3 },
    { kind: 'static', entrance: 'main', tier: 5 },
    { kind: 'static', entrance: 'main', tier: 6 },
    { kind: 'static', entrance: 'main', tier: 7 },
    { kind: 'static', entrance: 'main', tier: 8 },
    { kind: 'static', entrance: 'side' },
    { kind: 'factionOutpost' },
    { kind: 'factionOutpost', biome: 'forest' },
    { kind: 'factionOutpost', biome: 'highland' },
    { kind: 'factionOutpost', biome: 'mountain' },
    { kind: 'factionOutpost', biome: 'steppe' },
    { kind: 'factionOutpost', biome: 'swamp' },
    { kind: 'territory', res: 'resource' },
    { kind: 'territory', res: 'farm' }
  ];
  for (const item of worldChips) {
    const chip = zoneMapIconSvg(item);
    assert.ok(chip.startsWith('<svg class="zm-chip'), 'world chip ' + JSON.stringify(item));
    collect(chip, 'chip ' + item.kind);
  }
  for (const kind of ['solo', 'group', 'elite']) collect(zoneMapIconSvg({ kind: 'dungeon', type: kind }), 'dungeon chip ' + kind);
  for (const code of ['HER', 'MOR', 'UND', 'KPR', 'AVA']) assert.equal(zoneMapIconSvg({ kind: 'faction', code }), '', 'faction chip removed ' + code);
  for (const type of ['green', 'blueBig', 'goldSmall', 'goldBig']) collect(zoneMapIconSvg({ kind: 'chest', type }), 'chest chip ' + type);
  const avalonWorld = {
    name: 'All-World', color: 'black', tier: 6,
    pois: [
      { kind: 'castle', x: 0, y: 0 },
      { kind: 'castleOutpost', x: 60, y: 0 },
      { kind: 'smuggler', x: -60, y: 0 },
      { kind: 'static', x: 0, y: 60, entrance: 'main', tier: 8 },
      { kind: 'static', x: 60, y: 60, entrance: 'side', tier: 6 },
      { kind: 'factionOutpost', x: -60, y: 60 },
      { kind: 'resourceHotspot', x: 0, y: -60, resource: 'wood', tier: 7 },
      { kind: 'territory', x: 60, y: -60, res: 'resource' },
      { kind: 'territory', x: -60, y: -60, res: 'farm' }
    ]
  };
  const worldSvg = zoneMapSvg(avalonWorld, { name: 'All-World', language: 'ru' });
  collect(worldSvg, 'all world types');
  for (const href of ['/assets/poi-castle.png?v=2', '/assets/poi-castle-outpost.png?v=2', '/assets/poi-smuggler.png?v=2', '/assets/poi-static-main-raid.png?v=2', '/assets/poi-static-side.png?v=2', '/assets/poi-faction-outpost.png?v=2', '/assets/poi-hotspot-wood.png?v=2', '/assets/poi-territory.png?v=2']) {
    assert.ok(mapHrefs(worldSvg).includes(href), 'world missing ' + href);
  }
  const worldIcons = mapIcons(worldSvg);
  const mainStatic = worldIcons.find(icon => icon.href === '/assets/poi-static-main-raid.png?v=2');
  const sideStatic = worldIcons.find(icon => icon.href === '/assets/poi-static-side.png?v=2');
  assert.ok(mainStatic.w > sideStatic.w, 'main static larger than side');
  const legacyFactionAssets = ['poi-faction-her.png', 'poi-faction-mor.png', 'poi-faction-und.png', 'poi-faction-kpr.png', 'poi-faction-ava.png'];
  for (const legacy of legacyFactionAssets) {
    assert.ok(files.includes(legacy), 'legacy faction asset kept on disk ' + legacy);
    assert.ok(!seen.has(legacy), 'legacy faction asset is not rendered ' + legacy);
  }
  assert.equal(seen.size, expected.length - legacyFactionAssets.length, 'every active poi asset is referenced');
});

test('world poi assets follow biome and static tier', () => {
  const asset = item => {
    const m = zoneMapIconSvg(item).match(/href="([^"]+)"/);
    return m ? m[1] : '';
  };
  assert.equal(asset({ kind: 'castle' }), '/assets/poi-castle.png?v=2');
  assert.equal(asset({ kind: 'castleOutpost' }), '/assets/poi-castle-outpost.png?v=2');
  assert.equal(asset({ kind: 'smuggler' }), '/assets/poi-smuggler.png?v=2');
  assert.equal(asset({ kind: 'territory', res: 'resource' }), '/assets/poi-territory.png?v=2');
  assert.equal(asset({ kind: 'territory', res: 'farm' }), '/assets/poi-territory.png?v=2');
  for (const res of ['ore', 'wood', 'fiber', 'hide', 'rock']) {
    assert.equal(asset({ kind: 'resourceHotspot', resource: res, tier: 7 }), '/assets/poi-hotspot-' + res + '.png?v=2');
  }
  const faction = [
    ['forest', '/assets/poi-faction-outpost-forest.png?v=2'],
    ['highland', '/assets/poi-faction-outpost-highland.png?v=2'],
    ['mountain', '/assets/poi-faction-outpost.png?v=2'],
    ['steppe', '/assets/poi-faction-outpost-steppe.png?v=2'],
    ['swamp', '/assets/poi-faction-outpost-swamp.png?v=2']
  ];
  for (const [biome, href] of faction) {
    assert.equal(asset({ kind: 'factionOutpost', biome }), href, 'chip biome ' + biome);
    assert.equal(asset({ kind: 'factionOutpost', biome: biome.toUpperCase() }), href, 'chip biome case ' + biome);
    const zone = { name: 'B-' + biome, color: 'black', tier: 6, biome, pois: [{ kind: 'factionOutpost', x: 0, y: 0 }] };
    assert.deepEqual(zoneMapItems(zone), [{ kind: 'factionOutpost', x: 0, y: 0, biome }], 'item biome ' + biome);
    assert.ok(mapHrefs(zoneMapSvg(zone, { name: zone.name, language: 'en' })).includes(href), 'map biome ' + biome);
  }
  assert.equal(asset({ kind: 'factionOutpost' }), '/assets/poi-faction-outpost.png?v=2');
  assert.equal(asset({ kind: 'factionOutpost', biome: 'mists' }), '/assets/poi-faction-outpost.png?v=2');
  const unknownBiome = { name: 'B-Unknown', color: 'black', tier: 6, biome: 'mists', pois: [{ kind: 'factionOutpost', x: 0, y: 0 }] };
  assert.deepEqual(zoneMapItems(unknownBiome), [{ kind: 'factionOutpost', x: 0, y: 0, biome: 'generic' }]);
  assert.ok(mapHrefs(zoneMapSvg(unknownBiome, { name: unknownBiome.name, language: 'en' })).includes('/assets/poi-faction-outpost.png?v=2'));

  const staticMains = [
    [3, '/assets/poi-static-main.png?v=2'],
    [4, '/assets/poi-static-main.png?v=2'],
    [5, '/assets/poi-static-main.png?v=2'],
    [6, '/assets/poi-static-main-group.png?v=2'],
    [7, '/assets/poi-static-main-elite.png?v=2'],
    [8, '/assets/poi-static-main-raid.png?v=2']
  ];
  for (const [tier, href] of staticMains) {
    assert.equal(asset({ kind: 'static', entrance: 'main', tier }), href, 'chip main T' + tier);
    const zone = { name: 'S-' + tier, color: 'black', tier, pois: [{ kind: 'static', entrance: 'main', tier, x: 0, y: 0 }] };
    assert.ok(mapHrefs(zoneMapSvg(zone, { name: zone.name, language: 'ru' })).includes(href), 'map main T' + tier);
  }
  assert.equal(asset({ kind: 'static', entrance: 'main' }), '/assets/poi-static-main.png?v=2');
  for (const tier of [3, 6, 8]) {
    assert.equal(asset({ kind: 'static', entrance: 'side', tier }), '/assets/poi-static-side.png?v=2', 'chip side T' + tier);
    const zone = { name: 'Side-' + tier, color: 'black', tier, pois: [{ kind: 'static', entrance: 'side', tier, x: 0, y: 0 }] };
    assert.ok(mapHrefs(zoneMapSvg(zone, { name: zone.name, language: 'ru' })).includes('/assets/poi-static-side.png?v=2'), 'map side T' + tier);
  }

  const adrens = worldByName('Adrens Hill');
  const adrensItems = zoneMapItems(adrens);
  assert.ok(adrensItems.filter(i => i.kind === 'factionOutpost').every(i => i.biome === 'highland'));
  const adrensSvg = zoneMapSvg(adrens, { name: 'Adrens Hill', language: 'ru' });
  assert.equal((adrensSvg.match(/href="\/assets\/poi-faction-outpost-highland\.png\?v=2"/g) || []).length, 3, 'Adrens Hill highland banners');
  const razor = worldByName('Razorrock Gulch');
  const razorSvg = zoneMapSvg(razor, { name: 'Razorrock Gulch', language: 'ru' });
  assert.ok(mapHrefs(razorSvg).includes('/assets/poi-castle-outpost.png?v=2'));
  assert.ok(mapHrefs(razorSvg).includes('/assets/poi-static-main-raid.png?v=2'));
  assert.ok(mapHrefs(razorSvg).includes('/assets/poi-territory.png?v=2'));
  const bonepool = worldByName('Bonepool Marsh');
  const bonepoolSvg = zoneMapSvg(bonepool, { name: 'Bonepool Marsh', language: 'ru' });
  assert.equal((bonepoolSvg.match(/href="\/assets\/poi-faction-outpost-swamp\.png\?v=2"/g) || []).length, 3, 'Bonepool Marsh swamp banners');

  const icons = mapIcons(adrensSvg);
  const main = mapIcons(zoneMapSvg(worldByName('Tharcal Fissure'), { name: 'Tharcal Fissure', language: 'ru' })).find(icon => icon.href === '/assets/poi-static-main.png?v=2');
  const side = icons.find(icon => icon.href === '/assets/poi-static-side.png?v=2');
  assert.ok(main.w > side.w, 'main static icon is larger than side');
});

test('zone map icon chips use map assets for every poi type', () => {
  const cases = [
    [{ kind: 'dungeon', type: 'solo' }, '/assets/poi-dungeon-solo.png?v=2', 'zm-chip'],
    [{ kind: 'dungeon', type: 'group' }, '/assets/poi-dungeon-group.png?v=2', 'zm-chip'],
    [{ kind: 'dungeon', type: 'elite' }, '/assets/poi-dungeon-elite.png?v=2', 'zm-chip'],
    [{ kind: 'chest', type: 'green' }, '/assets/poi-chest-green.png?v=2', 'zm-chip'],
    [{ kind: 'chest', type: 'blueBig' }, '/assets/poi-chest-blue.png?v=2', 'zm-chip'],
    [{ kind: 'chest', type: 'goldSmall' }, '/assets/poi-chest-gold-small.png?v=2', 'zm-chip'],
    [{ kind: 'chest', type: 'goldBig' }, '/assets/poi-chest-gold-big.png?v=2', 'zm-chip'],
    [{ kind: 'castle' }, '/assets/poi-castle.png?v=2', 'zm-chip'],
    [{ kind: 'castleOutpost' }, '/assets/poi-castle-outpost.png?v=2', 'zm-chip'],
    [{ kind: 'smuggler' }, '/assets/poi-smuggler.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost' }, '/assets/poi-faction-outpost.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'forest' }, '/assets/poi-faction-outpost-forest.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'highland' }, '/assets/poi-faction-outpost-highland.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'mountain' }, '/assets/poi-faction-outpost.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'steppe' }, '/assets/poi-faction-outpost-steppe.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'swamp' }, '/assets/poi-faction-outpost-swamp.png?v=2', 'zm-chip'],
    [{ kind: 'factionOutpost', biome: 'mists' }, '/assets/poi-faction-outpost.png?v=2', 'zm-chip'],
    [{ kind: 'static', entrance: 'main' }, '/assets/poi-static-main.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 3 }, '/assets/poi-static-main.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 4 }, '/assets/poi-static-main.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 5 }, '/assets/poi-static-main.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 6 }, '/assets/poi-static-main-group.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 7 }, '/assets/poi-static-main-elite.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'main', tier: 8 }, '/assets/poi-static-main-raid.png?v=2', 'zm-chip zm-chip-main'],
    [{ kind: 'static', entrance: 'side', tier: 8 }, '/assets/poi-static-side.png?v=2', 'zm-chip zm-chip-side'],
    [{ kind: 'static', entrance: 'side' }, '/assets/poi-static-side.png?v=2', 'zm-chip zm-chip-side'],
    [{ kind: 'static' }, '/assets/poi-static-side.png?v=2', 'zm-chip zm-chip-side'],
    [{ kind: 'territory', res: 'resource' }, '/assets/poi-territory.png?v=2', 'zm-chip'],
    [{ kind: 'territory', res: 'farm' }, '/assets/poi-territory.png?v=2', 'zm-chip'],
    [{ kind: 'resourceHotspot', resource: 'ore', tier: 4 }, '/assets/poi-hotspot-ore.png?v=2', 'zm-chip'],
    [{ kind: 'resourceHotspot', resource: 'wood', tier: 8 }, '/assets/poi-hotspot-wood.png?v=2', 'zm-chip'],
    [{ kind: 'resourceHotspot', resource: 'fiber', tier: 2 }, '/assets/poi-hotspot-fiber.png?v=2', 'zm-chip'],
    [{ kind: 'resourceHotspot', resource: 'hide', tier: 6 }, '/assets/poi-hotspot-hide.png?v=2', 'zm-chip'],
    [{ kind: 'resourceHotspot', resource: 'rock', tier: 7 }, '/assets/poi-hotspot-rock.png?v=2', 'zm-chip']
  ];
  for (const kind of ['ore', 'wood', 'fiber', 'hide', 'rock']) cases.push([{ kind: 'resource', main: kind, sub: null, big: false, tier: 7 }, '/assets/poi-res-' + kind + '.png?v=2', 'zm-chip']);
  for (const [item, href, cls] of cases) {
    const chip = zoneMapIconSvg(item);
    assert.ok(chip.startsWith('<svg class="' + cls + '" viewBox="0 0 32 32"'), 'chip class ' + JSON.stringify(item));
    assert.ok(chip.includes('<image class="zm-ico" href="' + href + '"'), 'chip asset ' + JSON.stringify(item));
    assert.ok(!chip.includes('http'), 'local chip ' + JSON.stringify(item));
  }
});

test('zone map translations exist in every locale', () => {
  const keys = ['Схема локации', 'Сундук', 'большая нода', 'малая нода', 'доп. ресурс', 'Соло-подземелье', 'Групповое подземелье', 'Элитное подземелье',
    'Зелёный сундук', 'Синий сундук', 'Малый золотой сундук', 'Большой золотой сундук', 'Хотспот', 'Легенда зоны',
    'Замок', 'Застава', 'Логово контрабандистов', 'Статик', 'Фракционный аванпост', 'Ресурсный хотспот', 'Клайм', 'главный вход', 'боковой вход', 'Главный вход', 'Боковой вход', 'ресурсы', 'ферма', 'Нет данных о POI', 'Нет данных',
    'Красная зона', 'Жёлтая зона', 'Синяя зона', 'Навигация / Карта зон', 'Карта зон',
    'Найдите зону Авалона или Опен Ворлд и смотрите её схему и POI.', 'Зона Авалона или Опен Ворлд',
    'Название зоны, например Runnelvein Sink или Cases-Ugumlos', 'Проверенная зона', 'POI зоны'];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
  const i18nSource = fs.readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
  for (const key of ['Подземелье (Моргана)', 'Подземелье (Нежить)', 'Подземелье (Хранители)', 'Статическое подземелье', 'Территория (ресурсы)', 'Фермерская территория', 'Фракция', 'Еретики', 'Моргана', 'Нежить', 'Хранители', 'Авалонцы']) {
    assert.ok(!i18nSource.includes(key), 'unused key should be removed: ' + key);
  }
  assert.equal(translate('Статик', 'en'), 'Static');
  assert.equal(translate('Клайм', 'en'), 'Claim');
  assert.equal(translate('главный вход', 'en'), 'main entrance');
  assert.equal(translate('боковой вход', 'es'), 'entrada lateral');
  for (const [name, language] of [['Руда', 'en'], ['Древесина', 'de'], ['Камень', 'es'], ['Волокно', 'de'], ['Шкуры', 'es']]) {
    assert.ok(translate(name, language) && translate(name, language) !== name, language + ' misses ' + name);
  }
  assert.equal(translate('Схема локации', 'en'), 'Zone map');
  assert.equal(translate('Фракционный аванпост', 'de'), 'Fraktionsaußenposten');
});
