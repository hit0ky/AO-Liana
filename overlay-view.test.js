import test from 'node:test';
import assert from 'node:assert/strict';
import { OVERLAY_WIDGETS, OVERLAY_CORNERS, DEFAULT_OVERLAY, overlayBody } from './overlay-view.js';

const zone = {
  name: 'Test Zone <b>',
  tier: 6,
  type: 'tunnel, breci',
  chests: { 'Big Gold Chest': 1, 'Small Gold Chest': 2, 'Blue Chest': 3, 'Green Chest': 0 }
};

test('overlay defaults cover expected widgets and position', () => {
  assert.deepEqual(OVERLAY_CORNERS, ['tr', 'tl', 'br', 'bl']);
  assert.deepEqual(OVERLAY_WIDGETS, ['pveFame', 'fameCredits', 'might', 'favor', 'portal']);
  assert.equal(DEFAULT_OVERLAY.enabled, false);
  assert.equal(DEFAULT_OVERLAY.configured, false);
  assert.equal(DEFAULT_OVERLAY.collapsed, false);
  assert.equal(DEFAULT_OVERLAY.hidden, false);
  assert.equal(DEFAULT_OVERLAY.corner, 'tr');
  assert.equal(DEFAULT_OVERLAY.x, null);
  assert.equal(DEFAULT_OVERLAY.y, null);
  assert.equal(DEFAULT_OVERLAY.scale, 1);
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
  assert.match(html, /T6 · Туннель · Брецилен/);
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
  assert.match(waiting, /Наведите курсор на портал в игре/);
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
  assert.match(waiting, /Hover the cursor over a portal in the game/);
});
