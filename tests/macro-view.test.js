import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MACROS, MACRO_KEYS, MACRO_ROTATION_MODES, MACRO_SPAMMER_MODES,
  MAX_MACRO_ROTATIONS, MAX_MACRO_STEPS, MIN_SPAM_INTERVAL, MAX_SPAM_INTERVAL, MAX_STEP_DELAY,
  normalizeMacroKey, normalizeMacros, macroKeyLabel, macroModeLabel,
  macroKeyOptions, macroTriggerOptions, macroModeOptions, macroRotationSummary,
  macroWarningBody, macroEntryNoticeBody, macroStepRowHtml, rotationEditorBody, macrosPanelBody, macrosViewBody, nextMacroTrigger
} from '../src/macro-view.js';
import { translate } from '../src/i18n.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const helpers = { esc, I: name => '<svg data-icon="' + name + '"></svg>' };

test('macro defaults and key normalization are stable', () => {
  assert.deepEqual(normalizeMacros(null), {
    version: 1,
    spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 },
    rotations: []
  });
  assert.deepEqual(normalizeMacros(undefined), DEFAULT_MACROS);
  assert.deepEqual(normalizeMacros('bad'), DEFAULT_MACROS);
  assert.equal(normalizeMacroKey('q'), 'Q');
  assert.equal(normalizeMacroKey(' Space '), 'Space');
  assert.equal(normalizeMacroKey(' ', 'F2'), 'F2');
  assert.equal(normalizeMacroKey('F12'), 'F12');
  assert.equal(normalizeMacroKey('F13', 'F2'), 'F2');
  assert.equal(normalizeMacroKey('nope', 'bad'), 'Q');
  assert.equal(MACRO_KEYS.length, 49);
  assert.deepEqual(MACRO_SPAMMER_MODES, ['hold', 'toggle']);
  assert.deepEqual(MACRO_ROTATION_MODES, ['hold', 'toggle', 'press']);
});

test('macro normalization clamps spammer, rotation and step values', () => {
  const normalized = normalizeMacros({
    spammer: { enabled: true, key: 'E', trigger: 'space', mode: 'press', intervalMs: 99999 },
    rotations: [
      {
        id: 'bad id!!',
        name: '  Combo  ',
        trigger: 'f5',
        mode: 'toggle',
        enabled: true,
        steps: [
          { key: 'w', delayMs: -50 },
          { key: 'Space', delayMs: 99999 },
          { key: 'invalid', delayMs: 'bad' }
        ]
      },
      { id: 'same', name: 'One' },
      { id: 'same', name: 'Two', steps: [] }
    ]
  });
  assert.equal(normalized.spammer.enabled, true);
  assert.equal(normalized.spammer.key, 'Q');
  assert.equal(normalized.spammer.trigger, 'Space');
  assert.equal(normalized.spammer.mode, 'hold');
  assert.equal(normalized.spammer.intervalMs, MAX_SPAM_INTERVAL);
  assert.equal(normalized.rotations[0].id, 'badid');
  assert.equal(normalized.rotations[0].name, 'Combo');
  assert.equal(normalized.rotations[0].trigger, 'F5');
  assert.equal(normalized.rotations[0].mode, 'toggle');
  assert.equal(normalized.rotations[0].enabled, true);
  assert.deepEqual(normalized.rotations[0].steps, [
    { key: 'W', delayMs: 0 },
    { key: 'Space', delayMs: MAX_STEP_DELAY },
    { key: 'Q', delayMs: 150 }
  ]);
  assert.equal(normalized.rotations[1].steps.length, 1);
  assert.equal(normalized.rotations[2].steps.length, 1);
  assert.equal(normalized.rotations[0].id === normalized.rotations[1].id, false);
  assert.equal(normalized.rotations[1].id === normalized.rotations[2].id, false);

  const manyRotations = Array.from({ length: MAX_MACRO_ROTATIONS + 5 }, (_, index) => ({ name: 'R' + index }));
  const manySteps = Array.from({ length: MAX_MACRO_STEPS + 4 }, () => ({ key: 'A', delayMs: 10 }));
  const limited = normalizeMacros({ rotations: [{ name: 'Lots', steps: manySteps }, ...manyRotations] });
  assert.equal(limited.rotations.length, MAX_MACRO_ROTATIONS);
  assert.equal(limited.rotations[0].steps.length, MAX_MACRO_STEPS);

  const low = normalizeMacros({ spammer: { intervalMs: 1 }, rotations: [{ steps: [{ delayMs: -10 }] }] });
  assert.equal(low.spammer.intervalMs, MIN_SPAM_INTERVAL);
  assert.equal(low.rotations[0].steps[0].delayMs, 0);
  assert.equal(normalizeMacros({ spammer: { intervalMs: 'bad' } }).spammer.intervalMs, 50);
});

test('macro normalization merges partial updates over a base config', () => {
  const base = normalizeMacros({
    spammer: { enabled: true, trigger: 'F3', mode: 'toggle', intervalMs: 80 },
    rotations: [{ id: 'r1', name: 'Burst', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 90 }] }]
  });
  const enabled = normalizeMacros({ spammer: { enabled: false } }, base);
  assert.equal(enabled.spammer.enabled, false);
  assert.equal(enabled.spammer.trigger, 'F3');
  assert.equal(enabled.spammer.mode, 'toggle');
  assert.equal(enabled.spammer.intervalMs, 80);
  assert.deepEqual(enabled.rotations, base.rotations);
  const rotationOff = normalizeMacros({ rotations: [{ ...base.rotations[0], enabled: false }] }, base);
  assert.equal(rotationOff.spammer.enabled, true);
  assert.equal(rotationOff.rotations[0].enabled, false);
  const empty = normalizeMacros({ rotations: [] }, base);
  assert.deepEqual(empty.rotations, []);
  const kept = normalizeMacros({}, base);
  assert.deepEqual(kept.rotations, base.rotations);
});

test('macro labels and option helpers translate and mark selections', () => {
  assert.equal(macroKeyLabel('Space', 'ru'), 'Пробел');
  assert.equal(macroKeyLabel('Space', 'en'), 'Space');
  assert.equal(macroKeyLabel('Q', 'de'), 'Q');
  assert.equal(macroModeLabel('hold', 'ru'), 'Удержание');
  assert.equal(macroModeLabel('hold', 'en'), 'Hold');
  assert.equal(macroModeLabel('toggle', 'de'), 'Umschalten');
  assert.equal(macroModeLabel('press', 'es'), 'Pulsación');
  assert.equal(macroModeLabel('unknown', 'en'), 'Hold');

  const keys = macroKeyOptions('None', 'en');
  assert.match(keys, /<option value="Q" selected>Q<\/option>/);
  assert.match(keys, /<option value="Space">Space<\/option>/);
  assert.equal((keys.match(/<option /g) || []).length, MACRO_KEYS.length);
  const triggers = macroTriggerOptions('F2', 'ru');
  assert.match(triggers, /<option value="F2" selected>F2<\/option>/);
  const modes = macroModeOptions('press', MACRO_ROTATION_MODES, 'de');
  assert.match(modes, /<option value="press" selected>Druck<\/option>/);
  assert.equal((modes.match(/<option /g) || []).length, 3);
  assert.equal((macroModeOptions('toggle', MACRO_SPAMMER_MODES, 'es').match(/<option /g) || []).length, 2);
});

test('macro rotation summary describes hotkey, mode and steps', () => {
  const summary = macroRotationSummary({
    trigger: 'F4',
    mode: 'press',
    steps: [{ key: 'Q', delayMs: 50 }, { key: 'W', delayMs: 100 }, { key: 'Space', delayMs: 10 }]
  }, 'en');
  assert.equal(summary, 'F4 · Press · 3 steps.: Q → W → Space');
  const ru = macroRotationSummary({ trigger: 'F4', mode: 'hold', steps: [{ key: 'Q' }] }, 'ru');
  assert.match(ru, /Удержание/);
  assert.match(ru, /Пробел|Q/);
});

test('macro warning body includes cheat, ban and responsibility text in every language', () => {
  const ru = macroWarningBody('ru', helpers);
  assert.match(ru, /Спамер и авто-ротации могут считаться читом/);
  assert.match(ru, /привести к блокировке аккаунта/);
  assert.match(ru, /берёте всю ответственность на себя/);
  const en = macroWarningBody('en', helpers);
  assert.match(en, /may be considered cheating/);
  assert.match(en, /lead to account suspension/);
  assert.match(en, /take full responsibility/);
  const de = macroWarningBody('de', helpers);
  assert.match(de, /Cheating/);
  assert.match(de, /Kontosperrung/);
  assert.match(de, /Verantwortung/);
  const es = macroWarningBody('es', helpers);
  assert.match(es, /trampa/);
  assert.match(es, /suspensión de la cuenta/);
  assert.match(es, /responsabilidad/);
});

test('macro entry notice renders warning and hide checkbox in every language', () => {
  for (const [language, label] of [['ru', 'Не показывать больше'], ['en', 'Don&#39;t show again'], ['de', 'Nicht mehr anzeigen'], ['es', 'No mostrar más']]) {
    const html = macroEntryNoticeBody(language, helpers);
    assert.match(html, /class="macro-warning-copy"/);
    assert.match(html, /data-macro-notice-hide/);
    assert.ok(html.includes(label), language + ' missing ' + label);
  }
  assert.match(macroEntryNoticeBody('ru', helpers), /блокировке аккаунта/);
  assert.match(macroEntryNoticeBody('en', helpers), /account suspension/);
});

test('macro panel renders warning, spammer controls, rotations and escaping', () => {
  const html = macrosPanelBody({
    spammer: { enabled: true, trigger: 'F2', mode: 'toggle', intervalMs: 80 },
    rotations: [
      {
        id: 'r1',
        name: '<script>alert(1)</script>',
        trigger: 'F4',
        mode: 'press',
        enabled: true,
        steps: [{ key: 'Q', delayMs: 50 }, { key: 'W', delayMs: 80 }]
      }
    ]
  }, 'en', helpers);
  assert.match(html, /<summary class="panel-head settings-summary">/);
  assert.match(html, /Spammer and rotations/);
  assert.match(html, /Active: 2/);
  assert.match(html, /macro-warning/);
  assert.match(html, /may be considered cheating/);
  assert.match(html, /Account suspension is possible/);
  assert.match(html, /take full responsibility/);
  assert.match(html, /data-setting-spammer checked/);
  assert.match(html, /<option value="F2" selected>F2<\/option>/);
  assert.match(html, /<option value="toggle" selected>Toggle<\/option>/);
  assert.match(html, /data-macro-spammer-interval value="80"/);
  assert.match(html, /data-macro-rotation-enabled="r1" checked/);
  assert.match(html, /data-macro-edit="r1"/);
  assert.match(html, /data-macro-delete="r1"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /data-icon="swords"/);
  assert.match(html, /data-icon="target"/);
  assert.match(html, /data-icon="edit"/);
  assert.match(html, /data-icon="trash"/);

  const empty = macrosPanelBody(DEFAULT_MACROS, 'ru', helpers);
  assert.match(empty, /Выключено/);
  assert.match(empty, /Ротаций пока нет\./);
  assert.match(empty, /Спамер и авто-ротации могут считаться читом\. Возможна блокировка аккаунта/);
  assert.match(empty, /ответственность на себя/);
  assert.doesNotMatch(empty, /data-macro-rotation-enabled/);
  assert.match(empty, /<option value="Space">Пробел<\/option>/);
});

test('standalone macros view renders panel controls without settings accordion summary', () => {
  const html = macrosViewBody({
    spammer: { enabled: true, trigger: 'F2', mode: 'toggle', intervalMs: 80 },
    rotations: [{ id: 'r1', name: 'Burst', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 50 }] }]
  }, 'ru', helpers);
  assert.match(html, /<section class="panel macros-panel" id="macros-panel">/);
  assert.match(html, /<div class="panel-head"><div class="panel-title">/);
  assert.match(html, /Скрипты/);
  assert.match(html, /Активно: 2/);
  assert.match(html, /macro-warning/);
  assert.match(html, /ответственность на себя/);
  assert.match(html, /data-setting-spammer checked/);
  assert.match(html, /data-macro-edit="r1"/);
  assert.doesNotMatch(html, /<summary|settings-chevron/);
  const emptyEn = macrosViewBody(DEFAULT_MACROS, 'en', helpers);
  assert.match(emptyEn, /Scripts/);
  assert.match(emptyEn, /Off/);
  assert.match(emptyEn, /No rotations yet\./);
});
test('rotation editor and step rows render escaped values and clamped inputs', () => {
  const html = rotationEditorBody({
    id: 'r"1',
    name: '"><img src=x onerror=1>',
    trigger: 'F7',
    mode: 'toggle',
    steps: [{ key: 'Q', delayMs: 99 }, { key: 'Space', delayMs: 99999 }]
  }, 'en', helpers);
  assert.match(html, /name="id" value="r&quot;1"/);
  assert.match(html, /value="&quot;&gt;&lt;img src=x onerror=1&gt;"/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /Using this may be considered cheating and lead to a ban/);
  assert.match(html, /<option value="F7" selected>F7<\/option>/);
  assert.match(html, /<option value="toggle" selected>Toggle<\/option>/);
  assert.match(html, /data-macro-steps/);
  assert.equal((html.match(/data-macro-step>/g) || []).length, 2);
  assert.match(html, /data-macro-step-delay value="99"/);
  assert.match(html, /data-macro-step-delay value="5000"/);
  assert.match(html, /data-macro-step-add/);
  assert.match(html, /data-macro-step-remove/);
  assert.match(html, /data-icon="plus"/);
  assert.match(html, /data-icon="trash"/);

  const row = macroStepRowHtml({ key: 'Space', delayMs: -20 }, 'de', helpers);
  assert.match(row, /<option value="Space" selected>Leertaste<\/option>/);
  assert.match(row, /value="0"/);
  assert.match(row, /Taste/);
  assert.match(row, /Schritt entfernen|data-macro-step-remove/);
});

test('nextMacroTrigger skips used hotkeys and can ignore the edited rotation', () => {
  assert.equal(nextMacroTrigger(DEFAULT_MACROS), 'F2');
  const macros = {
    spammer: { trigger: 'F1' },
    rotations: [
      { id: 'r1', trigger: 'F2' },
      { id: 'r2', trigger: 'F3' }
    ]
  };
  assert.equal(nextMacroTrigger(macros), 'F4');
  assert.equal(nextMacroTrigger(macros, 'r1'), 'F2');
  assert.equal(nextMacroTrigger(null), 'F2');
  const functionKeys = { spammer: { trigger: 'F1' }, rotations: [] };
  for (let index = 2; index <= 12; index++) {
    functionKeys.rotations.push({ id: 'r-F' + index, trigger: 'F' + index });
  }
  assert.equal(nextMacroTrigger(functionKeys), 'A');
});

test('macro UI strings are translated in all supported languages', () => {
  const keys = [
    'Спамер и авто-ротации могут считаться читом.',
    'Использование этих функций может нарушать правила Albion Online и привести к блокировке аккаунта.',
    'Включая функцию, вы подтверждаете, что понимаете риск, и берёте всю ответственность на себя.',
    'Использование может считаться читом и привести к бану. Вы берёте ответственность на себя.',
    'Спамер и авто-ротации могут считаться читом. Возможна блокировка аккаунта. Используя их, вы берёте всю ответственность на себя.',
    'Q-спамер', 'Свои ротации', 'Предупреждение', 'Я понимаю, включить',
    'Скрипты', 'Не показывать больше',
    'Эта горячая клавиша уже используется', 'Ротация удалена'
  ];
  for (const language of ['en', 'de', 'es']) {
    for (const key of keys) {
      assert.notEqual(translate(key, language), key, language + ' missing ' + key);
    }
  }
});
