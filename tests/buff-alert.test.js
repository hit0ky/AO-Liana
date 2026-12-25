import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REMINDER_BEFORE_MS,
  BUFF_ALERT_MS,
  FOOD_ALERT_MS,
  ALERT_DISPLAY_MS,
  isFoodBuff,
  buffAlertKind,
  buffDisplayName,
  collectBuffAlerts,
  buffAlertDisplayMs,
  buffAlertText,
  buffAlertHtml
} from '../src/buff-alert.js';

test('buff reminders trigger 5 minutes before expiry and live for 3 seconds', () => {
  assert.equal(REMINDER_BEFORE_MS, 5 * 60 * 1000);
  assert.equal(BUFF_ALERT_MS, REMINDER_BEFORE_MS);
  assert.equal(FOOD_ALERT_MS, REMINDER_BEFORE_MS);
  assert.equal(ALERT_DISPLAY_MS, 3000);
  assert.equal(buffAlertDisplayMs(), 3000);
});

test('food buffs are detected by FOOD_ prefix', () => {
  assert.equal(isFoodBuff({ name: 'FOOD_HEALTH_REG_P6' }), true);
  assert.equal(isFoodBuff({ name: 'food_fish_health_reg_p1' }), true);
  assert.equal(isFoodBuff({ name: 'SPRINT' }), false);
  assert.equal(isFoodBuff({ name: 'FOOD' }), false);
  assert.equal(isFoodBuff(null), false);
});

test('only food, Scroll of Fame and dragon fame buffs are alertable', () => {
  assert.equal(buffAlertKind({ name: 'FOOD_HEALTH_REG_P6' }), 'food');
  assert.equal(buffAlertKind({ name: 'T6_GENERAL_FAMEBUFF_SPELL' }), 'fameScroll');
  assert.equal(buffAlertKind({ name: 'QUESTITEM_STANDING_DRAGONS_FAME_BUFF' }), 'dragon');
  assert.equal(buffAlertKind({ name: 'QUESTITEM_STANDING_DRAGONS_STRONG_FAME_BUFF' }), 'dragon');
  assert.equal(buffAlertKind({ name: 'SPRINT' }), '');
  assert.equal(buffAlertKind({ name: 'ENERGYFIELD_EFFECT' }), '');
  assert.equal(buffAlertKind({ name: '' }), '');
  assert.equal(buffAlertKind(null), '');
});

test('collectBuffAlerts triggers once per buff within 5 minutes and ignores other effects', () => {
  const seen = new Set();
  const now = 1000000;
  const buffs = [
    { id: 4222, name: 'FOOD_HEALTH_REG_P6', kind: 'buff', endsAt: now + REMINDER_BEFORE_MS + 1000 },
    { id: 5001, name: 'T6_GENERAL_FAMEBUFF_SPELL', kind: 'buff', endsAt: now + 600000 },
    { id: 5002, name: 'QUESTITEM_STANDING_DRAGONS_FAME_BUFF', kind: 'buff', endsAt: now + 600000 },
    { id: 4092, name: 'SPRINT', kind: 'buff', endsAt: now + 1000 },
    { id: 5003, name: 'T6_GENERAL_FAMEBUFF_SPELL', kind: 'debuff', endsAt: now + 1000 }
  ];
  assert.deepEqual(collectBuffAlerts(buffs, now, seen), []);

  const soon = [
    { id: 4222, name: 'FOOD_HEALTH_REG_P6', kind: 'buff', endsAt: now + REMINDER_BEFORE_MS },
    { id: 5001, name: 'T6_GENERAL_FAMEBUFF_SPELL', kind: 'buff', endsAt: now + 200000 },
    { id: 5002, name: 'QUESTITEM_STANDING_DRAGONS_FAME_BUFF', kind: 'buff', endsAt: now + 100000 },
    { id: 4092, name: 'SPRINT', kind: 'buff', endsAt: now + 1000 }
  ];
  const alerts = collectBuffAlerts(soon, now, seen);
  assert.deepEqual(alerts.map(alert => alert.kind), ['food', 'dragon', 'fameScroll']);
  assert.equal(alerts[0].food, true);
  assert.equal(alerts[1].food, false);
  assert.equal(alerts[2].food, false);
  assert.equal(alerts[0].name, 'FOOD_HEALTH_REG_P6');
  assert.deepEqual(collectBuffAlerts(soon, now + 500, seen), []);
});

test('collectBuffAlerts handles missing endsAt, refreshed buffs and pruning', () => {
  const seen = new Set();
  const now = 500000;
  const byRemaining = collectBuffAlerts([{ id: 1, name: 'T6_GENERAL_FAMEBUFF_SPELL', remainingMs: 300000 }], now, seen);
  assert.equal(byRemaining.length, 1);
  assert.equal(byRemaining[0].kind, 'fameScroll');

  const refreshed = collectBuffAlerts([{ id: 1, name: 'T6_GENERAL_FAMEBUFF_SPELL', endsAt: now + 90000 }], now, seen);
  assert.equal(refreshed.length, 1);
  assert.equal(refreshed[0].key.includes(String(now + 90000)), true);

  assert.deepEqual(collectBuffAlerts([], now + 10000, seen), []);
  assert.equal(seen.size, 0);
});

test('buff names are shown as localized human labels', () => {
  assert.equal(buffDisplayName('FOOD_HEALTH_REG_P6', 'ru'), 'Еда на регенерацию');
  assert.equal(buffDisplayName('FOOD_CASTSPEED_CDR_HEALBONUS', 'en'), 'Omelette with healing bonus');
  assert.equal(buffDisplayName('FOOD_SEAWEED', 'de'), 'Algensalat');
  assert.equal(buffDisplayName('FOOD_GRILLEDFISH', 'es'), 'Pescado a la parrilla');
  assert.equal(buffDisplayName('FOOD_UNKNOWN', 'ru'), 'Еда');
  assert.equal(buffDisplayName('T6_GENERAL_FAMEBUFF_SPELL', 'ru'), 'Свиток славы');
  assert.equal(buffDisplayName('T6_GENERAL_FAMEBUFF_SPELL', 'en'), 'Scroll of Fame');
  assert.equal(buffDisplayName('QUESTITEM_STANDING_DRAGONS_FAME_BUFF', 'de'), 'Drachensegen');
  assert.equal(buffDisplayName('QUESTITEM_STANDING_DRAGONS_STRONG_FAME_BUFF', 'es'), 'Bendición del dragón mayor');
  assert.equal(buffDisplayName('ENERGYFIELD_EFFECT', 'ru'), '');
});

test('buff alerts render localized mascot reminder cards in all languages', () => {
  const food = { key: '4222:1', kind: 'food', food: true, name: 'FOOD_HEALTH_REG_P6', remainingMs: 45000 };
  const scroll = { key: '5001:1', kind: 'fameScroll', food: false, name: 'T6_GENERAL_FAMEBUFF_SPELL', remainingMs: 8000 };
  const dragon = { key: '5002:1', kind: 'dragon', food: false, name: 'QUESTITEM_STANDING_DRAGONS_STRONG_FAME_BUFF', remainingMs: 120000 };
  assert.equal(buffAlertDisplayMs(food), 3000);
  assert.equal(buffAlertDisplayMs(scroll), 3000);

  const ru = buffAlertHtml(food, 'ru');
  assert.match(ru, /class="buff-alert-card food"/);
  assert.match(ru, /src="\/assets\/mascot-think\.png"/);
  assert.match(ru, /Еда заканчивается!/);
  assert.match(ru, /пора перекусить/);
  assert.match(ru, /Еда на регенерацию/);
  assert.match(ru, /Осталось: 0:45/);
  assert.equal(ru.includes('FOOD_HEALTH_REG_P6'), false);

  const en = buffAlertHtml(scroll, 'en');
  assert.match(en, /class="buff-alert-card fame-scroll"/);
  assert.match(en, /Scroll of Fame is ending!/);
  assert.match(en, /renew the Scroll of Fame/);
  assert.match(en, /Scroll of Fame/);
  assert.match(en, /Left: 0:08/);
  assert.equal(en.includes('T6_GENERAL_FAMEBUFF_SPELL'), false);

  const de = buffAlertHtml(food, 'de');
  assert.match(de, /Essen läuft ab!/);
  assert.match(de, /Liana erinnert dich/);
  assert.match(de, /Verbleibend: 0:45/);

  const es = buffAlertHtml(dragon, 'es');
  assert.match(es, /class="buff-alert-card dragon"/);
  assert.match(es, /¡La bendición del dragón está por terminar!/);
  assert.match(es, /Bendición del dragón mayor/);
  assert.match(es, /Restante: 2:00/);

  const text = buffAlertText(dragon, 'ru');
  assert.equal(text.name, 'Сильное благословение дракона');
  assert.equal(text.timeText, 'Осталось: 2:00');
  assert.equal(text.displayMs, 3000);

  const escaped = buffAlertHtml({ kind: 'food', food: true, name: '', remainingMs: 1000 }, 'en');
  assert.equal(escaped.includes('<'), true);
  assert.equal(escaped.includes('<tag>'), false);
});
