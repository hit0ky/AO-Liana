import test from 'node:test';
import assert from 'node:assert/strict';
import { BUFF_ALERT_MS, FOOD_ALERT_MS, isFoodBuff, collectBuffAlerts, buffAlertDisplayMs, buffAlertHtml } from '../src/buff-alert.js';

test('food buffs are detected by FOOD_ prefix', () => {
  assert.equal(isFoodBuff({ name: 'FOOD_HEALTH_REG_P6' }), true);
  assert.equal(isFoodBuff({ name: 'food_fish_health_reg_p1' }), true);
  assert.equal(isFoodBuff({ name: 'SPRINT' }), false);
  assert.equal(isFoodBuff({ name: 'FOOD' }), false);
  assert.equal(isFoodBuff(null), false);
});

test('collectBuffAlerts triggers once per buff when nearing expiry', () => {
  const seen = new Set();
  const now = 1000000;
  const buffs = [
    { id: 4092, name: 'SPRINT', kind: 'buff', endsAt: now + 30000 },
    { id: 4222, name: 'FOOD_HEALTH_REG_P6', kind: 'buff', endsAt: now + 120000 },
    { id: 2944, name: 'RENDINGCOMBO_ROOT', kind: 'debuff', endsAt: now + 5000 }
  ];
  assert.deepEqual(collectBuffAlerts(buffs, now, seen), []);

  const soon = [
    { id: 4092, name: 'SPRINT', kind: 'buff', endsAt: now + BUFF_ALERT_MS - 1000 },
    { id: 4222, name: 'FOOD_HEALTH_REG_P6', kind: 'buff', endsAt: now + FOOD_ALERT_MS - 1000 }
  ];
  const alerts = collectBuffAlerts(soon, now, seen);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].food, true);
  assert.equal(alerts[0].name, 'FOOD_HEALTH_REG_P6');
  assert.equal(alerts[1].food, false);
  assert.equal(alerts[1].name, 'SPRINT');
  assert.deepEqual(collectBuffAlerts(soon, now + 500, seen), []);
});

test('collectBuffAlerts handles missing endsAt, refreshed buffs and pruning', () => {
  const seen = new Set();
  const now = 500000;
  const byRemaining = collectBuffAlerts([{ id: 1, name: 'SHIELD', remainingMs: 5000 }], now, seen);
  assert.equal(byRemaining.length, 1);
  assert.equal(byRemaining[0].food, false);

  const refreshed = collectBuffAlerts([{ id: 1, name: 'SHIELD', endsAt: now + 9000 }], now, seen);
  assert.equal(refreshed.length, 1);
  assert.equal(refreshed[0].key.includes(String(now + 9000)), true);

  assert.deepEqual(collectBuffAlerts([], now + 10000, seen), []);
  assert.equal(seen.size, 0);
});

test('buff alerts render localized mascot reminder cards in all languages', () => {
  const food = { key: '4222:1', food: true, name: 'FOOD_HEALTH_REG_P6', remainingMs: 45000 };
  const buff = { key: '4092:1', food: false, name: 'SPRINT', remainingMs: 8000 };
  assert.equal(buffAlertDisplayMs(food), 12000);
  assert.equal(buffAlertDisplayMs(buff), 9000);
  const ru = buffAlertHtml(food, 'ru');
  assert.match(ru, /class="buff-alert-card food"/);
  assert.match(ru, /src="\/assets\/mascot-think\.png"/);
  assert.match(ru, /Еда заканчивается!/);
  assert.match(ru, /пора перекусить/);
  assert.match(ru, /Осталось: 0:45/);
  assert.equal(ru.includes('FOOD_HEALTH_REG_P6'), false);
  const en = buffAlertHtml(buff, 'en');
  assert.match(en, /Effect is ending!/);
  assert.match(en, /refresh the effect/);
  assert.match(en, /SPRINT/);
  assert.match(en, /Left: 0:08/);
  const de = buffAlertHtml(food, 'de');
  assert.match(de, /Essen läuft ab!/);
  assert.match(de, /Liana erinnert dich/);
  assert.match(de, /Verbleibend: 0:45/);
  const es = buffAlertHtml(buff, 'es');
  assert.match(es, /¡Un efecto está por terminar!/);
  assert.match(es, /renueva el efecto/);
  assert.match(es, /Restante: 0:08/);
  const escaped = buffAlertHtml({ food: false, name: 'BAD<tag>', remainingMs: 1000 }, 'en');
  assert.equal(escaped.includes('<tag>'), false);
  assert.match(escaped, /BAD&lt;tag&gt;/);
});
