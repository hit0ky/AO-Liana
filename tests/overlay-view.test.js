import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERLAY_WIDGETS, OVERLAY_CORNERS, DEFAULT_OVERLAY, OVERLAY_THEMES, DEFAULT_OVERLAY_THEME, normalizeOverlayTheme, formatBuffTime, overlayBody, normalizeZoneKey, buildZoneKeyIndex, resolveOverlayZone } from '../src/overlay-view.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const worldZones = JSON.parse(readFileSync(path.join(root, 'src', 'data', 'world-zones.json'), 'utf8')).zones;
const worldZone = name => {
  const zone = worldZones.find(item => item.name === name);
  assert.ok(zone, 'missing world zone: ' + name);
  return { kind: 'ordinary', ...zone };
};
const order = (html, ...parts) => parts.map(part => html.indexOf(part));

const zone = {
  name: 'Test Zone <b>',
  tier: 6,
  type: 'tunnel, breci',
  chests: { 'Big Gold Chest': 1, 'Small Gold Chest': 2, 'Blue Chest': 3, 'Green Chest': 0 }
};

test('overlay defaults cover expected widgets and position', () => {
  assert.deepEqual(OVERLAY_CORNERS, ['tr', 'tl', 'br', 'bl']);
  assert.deepEqual(OVERLAY_WIDGETS, ['pveFame', 'fameCredits', 'might', 'favor', 'buffs', 'portal']);
  assert.deepEqual(DEFAULT_OVERLAY.widgets, ['pveFame', 'fameCredits', 'might', 'favor', 'portal']);
  assert.equal(DEFAULT_OVERLAY.enabled, false);
  assert.equal(DEFAULT_OVERLAY.configured, false);
  assert.equal(DEFAULT_OVERLAY.collapsed, false);
  assert.equal(DEFAULT_OVERLAY.hidden, false);
  assert.equal(DEFAULT_OVERLAY.buffAlerts, true);
  assert.equal(DEFAULT_OVERLAY.corner, 'tr');
  assert.equal(DEFAULT_OVERLAY.x, null);
  assert.equal(DEFAULT_OVERLAY.y, null);
  assert.equal(DEFAULT_OVERLAY.opacity, 0.85);
  assert.equal(DEFAULT_OVERLAY.scaleX, 1);
  assert.equal(DEFAULT_OVERLAY.scaleY, 1);
  assert.equal('scale' in DEFAULT_OVERLAY, false);
  assert.equal('loot' in DEFAULT_OVERLAY, false);
  assert.equal('zone' in DEFAULT_OVERLAY, false);
});

test('overlay renders selected stats and portal card with chest counts', () => {
  const html = overlayBody({ status: 'running', stats: { pveFame: 1234567, fameCredits: 42, might: 150, favor: 12.5 } },
    { ...DEFAULT_OVERLAY, widgets: ['pveFame', 'favor', 'portal'] }, zone, 'ru');
  assert.match(html, /Захват активен/);
  assert.match(html, /Слава PvE/);
  assert.match(html, /1\s234\s567/);
  assert.match(html, /Благосклонность/);
  assert.match(html, /12,5/);
  assert.equal(html.includes('Свободка'), false);
  assert.equal(html.includes('Могущество'), false);
  assert.match(html, /Test Zone &lt;b&gt;/);
  assert.match(html, /T6 · Туннель · Brecilien/);
  assert.match(html, /Большой золотой/);
  assert.match(html, /2/);
  assert.match(html, /Синий/);
});

test('overlay renders portal waiting, missing and stopped states without fight or loot blocks', () => {
  const state = {
    status: 'stopped',
    stats: { pveFame: 0, fameCredits: 0, might: 0, favor: 0 },
    loot: { totals: [{ quantity: 2 }, { quantity: 3 }] },
    dps: { encounter: { rows: [{ name: 'A' }], elapsedMs: 10000, totalDamage: 50000, totalHealing: 5000 } }
  };
  const missing = overlayBody(state, { widgets: ['portal'] }, { name: 'Ghost <Zone>', missing: true }, 'ru');
  assert.match(missing, /Захват остановлен/);
  assert.match(missing, /Ghost &lt;Zone&gt;/);
  assert.match(missing, /Зона не найдена/);
  assert.equal(missing.includes('Выход'), false);
  assert.equal(missing.includes('Текущий бой'), false);
  assert.equal(missing.includes('Лут'), false);
  const missingEn = overlayBody(state, { widgets: ['portal'] }, { name: 'Lymhurst', missing: true }, 'en');
  assert.match(missingEn, /Lymhurst/);
  assert.match(missingEn, /Zone not found/);
  const waiting = overlayBody({ status: 'starting' }, { widgets: ['portal'] }, null, 'ru');
  assert.match(waiting, /Запуск захвата…/);
  assert.match(waiting, /Наведите курсор на локацию или портал в игре/);
});

test('overlay renders blue and yellow ordinary zones as tier, name and nearest city', () => {
  const config = { widgets: ['portal'] };
  const blue = overlayBody({}, config, worldZone('Chillhag'), 'ru');
  assert.match(blue, /<span>Зона<\/span>/);
  assert.match(blue, /<div class="ov-zone ov-zone-card z-blue"><span class="ov-pill">Тир 3<\/span><b class="ov-zone-name">Chillhag<\/b><span class="ov-zone-meta"><span class="ov-zone-key">Ближайший город:<\/span><span class="ov-zone-val">Thetford<\/span><\/span><\/div>/);
  const blueOrder = order(blue, 'Тир 3', 'Chillhag', 'Ближайший город:', 'Thetford');
  assert.ok(blueOrder[0] >= 0 && blueOrder[0] < blueOrder[1] && blueOrder[1] < blueOrder[2] && blueOrder[2] < blueOrder[3]);

  const yellow = overlayBody({}, config, worldZone('Adrens Hill'), 'en');
  assert.match(yellow, /<div class="ov-zone ov-zone-card z-yellow"><span class="ov-pill">Tier 5<\/span><b class="ov-zone-name">Adrens Hill<\/b><span class="ov-zone-meta"><span class="ov-zone-key">Nearest city:<\/span><span class="ov-zone-val">Martlock<\/span><\/span><\/div>/);
  const yellowOrder = order(yellow, 'Tier 5', 'Adrens Hill', 'Nearest city:', 'Martlock');
  assert.ok(yellowOrder[0] >= 0 && yellowOrder[0] < yellowOrder[1] && yellowOrder[1] < yellowOrder[2] && yellowOrder[2] < yellowOrder[3]);

  const spanish = overlayBody({}, config, worldZone('Chillhag'), 'es');
  assert.match(spanish, /Ciudad más cercana:<\/span><span class="ov-zone-val">Thetford/);

  const noCity = overlayBody({}, config, { kind: 'ordinary', name: 'NoCity', color: 'yellow', tier: 2, biome: '', quality: null, city: '', portal: false }, 'ru');
  assert.match(noCity, /<b class="ov-zone-name">NoCity<\/b>/);
  assert.equal(noCity.includes('Ближайший город'), false);
});

test('overlay renders red ordinary zones as name, tier and biome', () => {
  const config = { widgets: ['portal'] };
  const ru = overlayBody({}, config, worldZone('Anklesnag Mire'), 'ru');
  assert.match(ru, /<div class="ov-zone ov-zone-card z-red"><b class="ov-zone-name">Anklesnag Mire<\/b><span class="ov-pill">Тир 6<\/span><span class="ov-zone-tag">Болото<\/span><\/div>/);
  const ruOrder = order(ru, 'Anklesnag Mire', 'Тир 6', 'Болото');
  assert.ok(ruOrder[0] >= 0 && ruOrder[0] < ruOrder[1] && ruOrder[1] < ruOrder[2]);
  const en = overlayBody({}, config, worldZone('Anklesnag Mire'), 'en');
  assert.match(en, /<div class="ov-zone ov-zone-card z-red"><b class="ov-zone-name">Anklesnag Mire<\/b><span class="ov-pill">Tier 6<\/span><span class="ov-zone-tag">Swamp<\/span><\/div>/);
  const noBiome = overlayBody({}, config, { kind: 'ordinary', name: 'Bare Red', color: 'red', tier: 7, biome: '', quality: null, city: '', portal: false }, 'en');
  assert.match(noBiome, /<div class="ov-zone ov-zone-card z-red"><b class="ov-zone-name">Bare Red<\/b><span class="ov-pill">Tier 7<\/span><\/div>/);
});

test('overlay renders black ordinary zones as biome, quality, name and tier', () => {
  const config = { widgets: ['portal'] };
  const ru = overlayBody({}, config, worldZone('Deathreach Priory'), 'ru');
  assert.match(ru, /<div class="ov-zone ov-zone-card z-black"><span class="ov-zone-tag">Болото<\/span><span class="ov-zone-meta"><span class="ov-zone-key">Качество зоны:<\/span><span class="ov-zone-val">3<\/span><span class="ov-zone-pips" aria-hidden="true"><i class="on"><\/i><i class="on"><\/i><i class="on"><\/i><i><\/i><i><\/i><i><\/i><\/span><\/span><b class="ov-zone-name">Deathreach Priory<\/b><span class="ov-pill">Тир 8<\/span><\/div>/);
  const ruOrder = order(ru, 'Болото', 'Качество зоны:', 'Deathreach Priory', 'Тир 8');
  assert.ok(ruOrder[0] >= 0 && ruOrder[0] < ruOrder[1] && ruOrder[1] < ruOrder[2] && ruOrder[2] < ruOrder[3]);
  const en = overlayBody({}, config, worldZone('Deathreach Priory'), 'en');
  assert.match(en, /<div class="ov-zone ov-zone-card z-black"><span class="ov-zone-tag">Swamp<\/span><span class="ov-zone-meta"><span class="ov-zone-key">Zone quality:<\/span><span class="ov-zone-val">3<\/span><span class="ov-zone-pips" aria-hidden="true"><i class="on"><\/i><i class="on"><\/i><i class="on"><\/i><i><\/i><i><\/i><i><\/i><\/span><\/span><b class="ov-zone-name">Deathreach Priory<\/b><span class="ov-pill">Tier 8<\/span><\/div>/);
  const noQuality = overlayBody({}, config, { kind: 'ordinary', name: 'NoQuality', color: 'black', tier: 5, biome: 'forest', quality: null, city: '', portal: false }, 'en');
  assert.match(noQuality, /<div class="ov-zone ov-zone-card z-black"><span class="ov-zone-tag">Forest<\/span><b class="ov-zone-name">NoQuality<\/b><span class="ov-pill">Tier 5<\/span><\/div>/);
  assert.equal(noQuality.includes('quality'), false);
  assert.equal(noQuality.includes('ov-zone-pips'), false);
});

test('overlay renders city and city-black zones with marks and Avalon exit', () => {
  const config = { widgets: ['portal'] };
  const city = overlayBody({}, config, worldZone('Bridgewatch'), 'ru');
  assert.match(city, /<div class="ov-zone ov-zone-card z-city"><b class="ov-zone-name">Bridgewatch<\/b><span class="ov-pill">Город<\/span><span class="ov-zone-tag">Степь<\/span><\/div>/);
  assert.equal(city.includes('Город чёрной зоны'), false);
  assert.equal(city.includes('Выход в Дороги Авалона'), false);
  assert.equal(city.includes('Тир'), false);

  const cityBlack = overlayBody({}, config, worldZone("Arthur's Rest"), 'en');
  assert.match(cityBlack, /<div class="ov-zone ov-zone-card z-city-black"><b class="ov-zone-name">Arthur&#39;s Rest<\/b><span class="ov-pill">Black zone city<\/span><span class="ov-zone-tag">Mountain<\/span><\/div>/);
  assert.equal(cityBlack.includes('Exit to Roads of Avalon'), false);

  const portal = overlayBody({}, config, worldZone('Thetford Portal'), 'ru');
  assert.match(portal, /<div class="ov-zone ov-zone-card z-city-black"><b class="ov-zone-name">Thetford Portal<\/b><span class="ov-pill">Город чёрной зоны<\/span><span class="ov-zone-tag">Болото<\/span><span class="ov-zone-meta ov-zone-exit"><span class="ov-zone-val">Выход в Дороги Авалона<\/span><\/span><\/div>/);
  const portalOrder = order(portal, 'Thetford Portal', 'Город чёрной зоны', 'Болото', 'Выход в Дороги Авалона');
  assert.ok(portalOrder[0] >= 0 && portalOrder[0] < portalOrder[1] && portalOrder[1] < portalOrder[2] && portalOrder[2] < portalOrder[3]);

  const portalEs = overlayBody({}, config, worldZone('Thetford Portal'), 'es');
  assert.match(portalEs, /Ciudad de zona negra/);
  assert.match(portalEs, /Salida a los Caminos de Avalon/);

  const hidden = overlayBody({}, { widgets: ['pveFame'] }, worldZone('Bridgewatch'), 'ru');
  assert.equal(hidden.includes('Bridgewatch'), false);
});

test('overlay renders missing ordinary zones, escapes names and keeps the Avalon portal card', () => {
  const config = { widgets: ['portal'] };
  const missing = overlayBody({}, config, { kind: 'ordinary', name: 'Ghost <Zone>', missing: true }, 'ru');
  assert.match(missing, /<span>Зона<\/span>/);
  assert.match(missing, /<b>Ghost &lt;Zone&gt;<\/b>/);
  assert.match(missing, /Зона не найдена/);

  const escaped = overlayBody({}, config, { kind: 'ordinary', name: '<i>Bad</i>&Co', color: 'red', tier: 4, biome: 'swamp', quality: null, city: '', portal: false }, 'en');
  assert.equal(escaped.includes('<i>Bad</i>'), false);
  assert.match(escaped, /<div class="ov-zone ov-zone-card z-red"><b class="ov-zone-name">&lt;i&gt;Bad&lt;\/i&gt;&amp;Co<\/b><span class="ov-pill">Tier 4<\/span><span class="ov-zone-tag">Swamp<\/span><\/div>/);
  assert.match(escaped, /Tier 4/);
  assert.match(escaped, /Swamp/);

  const unknownColor = overlayBody({}, config, { kind: 'ordinary', name: 'Plain Zone', color: 'purple', tier: 3, biome: '', quality: null, city: '', portal: false }, 'en');
  assert.match(unknownColor, /<div class="ov-zone ov-zone-card z-neutral"><b class="ov-zone-name">Plain Zone<\/b><span class="ov-pill">Tier 3<\/span><\/div>/);

  const avalon = overlayBody({ status: 'running' }, config, { kind: 'avalon', ...zone }, 'ru');
  assert.match(avalon, /<span>Портал<\/span>/);
  assert.match(avalon, /T6 · Туннель · Brecilien/);
  assert.match(avalon, /Большой золотой/);
  const legacy = overlayBody({ status: 'running' }, config, zone, 'en');
  assert.match(legacy, /<span>Portal<\/span>/);
  assert.match(legacy, /Large gold/);
});

test('overlay shows a hint when no widgets are selected', () => {
  const html = overlayBody({}, { widgets: [] }, null, 'ru');
  assert.match(html, /Выберите, что показывать в настройках оверлея\./);
});

test('overlay renders a single strip with a toggle button when collapsed', () => {
  const state = { status: 'running', stats: { pveFame: 1500, fameCredits: 10, might: 0, favor: 0 } };
  const expanded = overlayBody(state, { ...DEFAULT_OVERLAY, widgets: ['pveFame', 'portal'] }, zone, 'ru');
  assert.match(expanded, /data-ov-toggle="0"/);
  assert.match(expanded, /title="Свернуть оверлей"/);
  assert.match(expanded, /data-ov-move="1"/);
  assert.match(expanded, /title="Переместить оверлей"/);
  assert.match(expanded, /Слава PvE/);

  const collapsed = overlayBody(state, { ...DEFAULT_OVERLAY, collapsed: true, widgets: ['pveFame', 'portal'] }, zone, 'ru');
  assert.match(collapsed, /ov-strip/);
  assert.match(collapsed, /AO Liana/);
  assert.match(collapsed, /ov-state on/);
  assert.match(collapsed, /data-ov-toggle="1"/);
  assert.match(collapsed, /title="Развернуть оверлей"/);
  assert.match(collapsed, /data-ov-move="1"/);
  assert.match(collapsed, /title="Переместить оверлей"/);
  assert.equal(collapsed.includes('class="ov-stat"'), false);
  assert.equal(collapsed.includes('ov-block'), false);
  assert.equal(collapsed.includes('Слава PvE'), false);
  assert.equal(collapsed.includes('Захват активен'), false);

  const english = overlayBody(state, { ...DEFAULT_OVERLAY, collapsed: true }, zone, 'en');
  assert.match(english, /title="Expand overlay"/);
  assert.match(english, /data-ov-move="1"/);
  assert.match(english, /title="Move overlay"/);
  const englishExpanded = overlayBody(state, { ...DEFAULT_OVERLAY }, zone, 'en');
  assert.match(englishExpanded, /title="Collapse overlay"/);
});

test('overlay translates to English', () => {
  const html = overlayBody({ status: 'running', stats: { pveFame: 1500, fameCredits: 10, might: 0, favor: 0 } },
    { widgets: ['pveFame', 'portal'] }, { ...zone, type: 'black' }, 'en');
  assert.match(html, /Capture active/);
  assert.match(html, /PvE fame/);
  assert.match(html, /Portal/);
  assert.match(html, /Black zone/);
  assert.match(html, /Large gold/);
  assert.match(html, /Small gold/);
  assert.match(html, /Blue/);
  assert.match(html, /Green/);
  const waiting = overlayBody({}, { widgets: ['portal'] }, null, 'en');
  assert.match(waiting, /Hover the cursor over a zone or portal in the game/);
});

test('zone normalization folds Cyrillic lookalikes and strips punctuation', () => {
  assert.equal(normalizeZoneKey('Glacierfall Passage'), 'glacierfallpassage');
  assert.equal(normalizeZoneKey('Glacierfall Passag\u0435'), 'glacierfallpassage');
  assert.equal(normalizeZoneKey('\u0261lacierf\u0430ll Passag\u0435'), 'glacierfallpassage');
  assert.equal(normalizeZoneKey('Glac\u0456erfall Passage'), 'glacierfallpassage');
  assert.equal(normalizeZoneKey("Arthur\u2019s Rest"), 'arthursrest');
  assert.equal(normalizeZoneKey("Arthur's Rest"), 'arthursrest');
  assert.equal(normalizeZoneKey('Arthurs  Rest'), 'arthursrest');
  assert.equal(normalizeZoneKey(' Cases-Ugumlos '), 'casesugumlos');
  assert.equal(normalizeZoneKey(''), '');
  assert.equal(normalizeZoneKey(null), '');
  assert.equal(normalizeZoneKey(' --- '), '');
});

test('zone resolver prefers exact names and falls back to normalized keys', () => {
  const zonesMap = Object.fromEntries(worldZones.map(item => [item.name, item]));
  const index = buildZoneKeyIndex(zonesMap);
  const exact = resolveOverlayZone(zonesMap, index, 'Glacierfall Passage', 'ordinary');
  assert.equal(exact.name, 'Glacierfall Passage');
  assert.equal(exact.missing, undefined);
  assert.equal(exact.color, 'black');
  assert.equal(exact.tier, 5);
  assert.equal(exact.biome, 'mountain');
  assert.equal(exact.quality, 2);

  const ocr = resolveOverlayZone(zonesMap, index, 'Glacierfall Passag\u0435', 'ordinary');
  assert.equal(ocr.name, 'Glacierfall Passage');
  assert.equal(ocr.missing, undefined);
  assert.equal(ocr.tier, 5);

  const spaced = resolveOverlayZone(zonesMap, index, ' glacierfall-passage ', 'ordinary');
  assert.equal(spaced.name, 'Glacierfall Passage');

  const apostrophe = resolveOverlayZone(zonesMap, index, 'Arthurs Rest', 'ordinary');
  assert.equal(apostrophe.name, "Arthur's Rest");
  assert.equal(apostrophe.color, 'city-black');

  const colliding = { 'A-B': { tier: 1 }, AB: { tier: 2 } };
  const collidingIndex = buildZoneKeyIndex(colliding);
  const exactCollision = resolveOverlayZone(colliding, collidingIndex, 'AB', 'ordinary');
  assert.equal(exactCollision.name, 'AB');
  assert.equal(exactCollision.tier, 2);
  const missing = resolveOverlayZone(zonesMap, index, 'Glacierfall Nope', 'ordinary');
  assert.deepEqual(missing, { kind: 'ordinary', name: 'Glacierfall Nope', missing: true });
  assert.equal(resolveOverlayZone(zonesMap, index, '', 'ordinary'), null);
  assert.equal(resolveOverlayZone(zonesMap, index, 'constructor', 'ordinary').missing, true);
});

test('avalon zone resolver supports normalized fallback without breaking exact match', () => {
  const avalonZones = { 'Cases-Ugumlos': { type: 'black', tier: 6, chests: {} }, 'Casitos-Alieam': { type: 'tunnel', tier: 4, chests: {} } };
  const index = buildZoneKeyIndex(avalonZones);
  const exact = resolveOverlayZone(avalonZones, index, 'Cases-Ugumlos', 'avalon');
  assert.equal(exact.kind, 'avalon');
  assert.equal(exact.name, 'Cases-Ugumlos');
  assert.equal(exact.tier, 6);
  const ocr = resolveOverlayZone(avalonZones, index, 'Cas\u0435s-Uguml\u043es', 'avalon');
  assert.equal(ocr.name, 'Cases-Ugumlos');
  assert.equal(ocr.kind, 'avalon');
  assert.equal(ocr.missing, undefined);
  const missing = resolveOverlayZone(avalonZones, index, 'Cases-Unknown', 'avalon');
  assert.deepEqual(missing, { kind: 'avalon', name: 'Cases-Unknown', missing: true });
  const resolved = resolveOverlayZone(Object.fromEntries(worldZones.map(item => [item.name, item])), buildZoneKeyIndex(Object.fromEntries(worldZones.map(item => [item.name, item]))), 'Glacierfall Passag\u0435', 'ordinary');
  const html = overlayBody({}, { widgets: ['portal'] }, resolved, 'ru');
  assert.match(html, /<b class="ov-zone-name">Glacierfall Passage<\/b>/);
  assert.match(html, /Тир 5/);
  assert.equal(html.includes('Зона не найдена'), false);
});

test('overlay theme accepts app themes and falls back to dark', () => {
  assert.deepEqual(OVERLAY_THEMES, ['dark', 'orange', 'light']);
  assert.equal(DEFAULT_OVERLAY_THEME, 'dark');
  assert.equal(normalizeOverlayTheme('dark'), 'dark');
  assert.equal(normalizeOverlayTheme('orange'), 'orange');
  assert.equal(normalizeOverlayTheme('light'), 'light');
  assert.equal(normalizeOverlayTheme(''), 'dark');
  assert.equal(normalizeOverlayTheme('neon'), 'dark');
  assert.equal(normalizeOverlayTheme(null), 'dark');
});

test('buff timer formats remaining time compactly', () => {
  assert.equal(formatBuffTime(0), '0:00');
  assert.equal(formatBuffTime(-50), '0:00');
  assert.equal(formatBuffTime(1000), '0:01');
  assert.equal(formatBuffTime(59999), '1:00');
  assert.equal(formatBuffTime(90000), '1:30');
  assert.equal(formatBuffTime(3600000), '1:00:00');
  assert.equal(formatBuffTime(3661001), '1:01:02');
  assert.equal(formatBuffTime(15 * 86400000 + 19 * 3600000 + 5000), '15d 19h');
});

test('overlay renders active buffs with icons, stacks, timer and warning state', () => {
  const state = {
    status: 'running',
    buffs: [
      { id: 4092, name: 'SPRINT', stacks: 1, durationMs: 60000, remainingMs: 45000, endsAt: 500000 },
      { id: 4222, name: 'FOOD_HEALTH_REG_P1', stacks: 3, durationMs: 1800000, remainingMs: 8000, endsAt: 800000 },
      { id: 7, name: 'EXPIRED', stacks: 1, durationMs: 5000, remainingMs: 0, endsAt: 1000 },
      { id: 2944, name: 'RENDINGCOMBO_ROOT', kind: 'debuff', stacks: 1, durationMs: 20000, remainingMs: 15000, endsAt: 500000 }
    ]
  };
  const html = overlayBody(state, { ...DEFAULT_OVERLAY, widgets: ['buffs'] }, null, 'ru');
  assert.match(html, /Эффекты/);
  assert.match(html, /class="ov-buffs"/);
  assert.match(html, /src="\/spell-image\/SPRINT"/);
  assert.match(html, /<i>S<\/i>/);
  assert.match(html, /data-buff-id="4092"/);
  assert.match(html, /data-buff-ends="500000"/);
  assert.match(html, /data-buff-dur="60000"/);
  assert.match(html, /0:45/);
  assert.match(html, /src="\/spell-image\/FOOD_HEALTH_REG_P1"/);
  assert.match(html, /×3/);
  assert.match(html, /class="ov-buff warn"[^>]*data-buff-id="4222"/);
  assert.match(html, /0:08/);
  assert.match(html, /class="ov-buff expired"[^>]*data-buff-id="7"/);
  assert.match(html, /class="ov-buff debuff" data-buff-id="2944"/);
  assert.match(html, /src="\/spell-image\/RENDINGCOMBO_ROOT"/);
  assert.match(html, /0:15/);
  assert.equal(html.includes('Нет активных эффектов'), false);
});

test('overlay shows buff empty state, translates and escapes names', () => {
  const empty = overlayBody({ status: 'running', buffs: [] }, { widgets: ['buffs'] }, null, 'ru');
  assert.match(empty, /Эффекты/);
  assert.match(empty, /Нет активных эффектов/);
  const english = overlayBody({ status: 'running', buffs: [] }, { widgets: ['buffs'] }, null, 'en');
  assert.match(english, /Effects/);
  assert.match(english, /No active effects/);
  const escaped = overlayBody({ buffs: [{ id: '1"><x>', name: 'BAD"><img src=x>', stacks: 2, durationMs: 20000, remainingMs: 20000 }] }, { widgets: ['buffs'] }, null, 'en');
  assert.match(escaped, /data-buff-id="1&quot;&gt;&lt;x&gt;"/);
  assert.match(escaped, /BAD%22%3E%3Cimg%20src%3Dx%3E/);
  assert.equal(escaped.includes('<img src=x>'), false);
  const noWidget = overlayBody({ buffs: [{ id: 1, name: 'SPRINT', durationMs: 1000, remainingMs: 1000 }] }, { widgets: ['pveFame'] }, null, 'ru');
  assert.equal(noWidget.includes('ov-buffs'), false);
});

test('overlay renders blocks in widget order and groups consecutive stats', () => {
  const state = { status: 'running', stats: { pveFame: 10, fameCredits: 20, might: 30, favor: 40 }, buffs: [] };
  const zoneData = { name: 'Test Zone', tier: 6, type: 'tunnel', chests: {} };

  const def = overlayBody(state, { ...DEFAULT_OVERLAY }, zoneData, 'ru');
  const defOrder = order(def, 'class="ov-stats"', 'Портал');
  assert.ok(defOrder[0] >= 0 && defOrder[0] < defOrder[1]);
  assert.equal((def.match(/class="ov-stats"/g) || []).length, 1);
  const defStats = order(def, 'Слава PvE', 'Свободка', 'Могущество', 'Благосклонность');
  assert.ok(defStats.every(i => i >= 0) && defStats[0] < defStats[1] && defStats[1] < defStats[2] && defStats[2] < defStats[3]);

  const portalFirst = overlayBody(state, { widgets: ['portal', 'pveFame', 'fameCredits', 'might', 'favor'] }, zoneData, 'ru');
  const pfOrder = order(portalFirst, 'Портал', 'class="ov-stats"', 'Слава PvE');
  assert.ok(pfOrder[0] >= 0 && pfOrder[0] < pfOrder[1] && pfOrder[1] < pfOrder[2]);
  assert.equal((portalFirst.match(/class="ov-stats"/g) || []).length, 1);

  const split = overlayBody(state, { widgets: ['pveFame', 'portal', 'favor'] }, zoneData, 'ru');
  assert.equal((split.match(/class="ov-stats"/g) || []).length, 2);
  const splitOrder = order(split, 'Слава PvE', 'Портал', 'Благосклонность');
  assert.ok(splitOrder[0] >= 0 && splitOrder[0] < splitOrder[1] && splitOrder[1] < splitOrder[2]);
  const firstGroup = split.slice(split.indexOf('<div class="ov-stats">'), split.indexOf('</div></section>', split.indexOf('<div class="ov-stats">')));
  assert.match(firstGroup, /Слава PvE/);
  assert.equal(firstGroup.includes('Благосклонность'), false);

  const buffsBetween = overlayBody(state, { widgets: ['might', 'buffs', 'pveFame', 'fameCredits'] }, zoneData, 'ru');
  assert.equal((buffsBetween.match(/class="ov-stats"/g) || []).length, 2);
  const bbOrder = order(buffsBetween, 'Могущество', 'Эффекты', 'Слава PvE', 'Свободка');
  assert.ok(bbOrder.every(i => i >= 0) && bbOrder[0] < bbOrder[1] && bbOrder[1] < bbOrder[2] && bbOrder[2] < bbOrder[3]);
  const betweenGroups = buffsBetween.slice(buffsBetween.indexOf('<div class="ov-stats">'));
  const groups = betweenGroups.split('<div class="ov-stats">').slice(1);
  assert.match(groups[0], /Могущество/);
  assert.equal(groups[0].includes('Слава PvE'), false);
  assert.match(groups[1], /Слава PvE/);
  assert.match(groups[1], /Свободка/);
  assert.equal(groups[1].includes('Могущество'), false);

  const dup = overlayBody(state, { widgets: ['pveFame', 'pveFame', 'portal'] }, zoneData, 'ru');
  assert.equal((dup.match(/class="ov-stats"/g) || []).length, 1);
  assert.equal((dup.match(/Слава PvE/g) || []).length, 1);
  assert.equal((dup.match(/Портал/g) || []).length, 1);

  const portalOnly = overlayBody(state, { widgets: ['unknown', 'portal'] }, zoneData, 'ru');
  assert.equal(portalOnly.includes('class="ov-stats"'), false);
  assert.match(portalOnly, /Портал/);

  const empty = overlayBody(state, { widgets: [] }, zoneData, 'ru');
  assert.match(empty, /Выберите, что показывать/);
  assert.equal(empty.includes('class="ov-stats"'), false);
});
