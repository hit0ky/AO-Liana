import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MACROS, MACRO_KEYS, MACRO_ROTATION_MODES, MACRO_SPAMMER_MODES,
  MAX_MACRO_ROTATIONS, MAX_MACRO_STEPS, MIN_SPAM_INTERVAL, MAX_SPAM_INTERVAL, MAX_STEP_DELAY,
  MAX_CLICKER_CLICKS, MIN_CLICKER_DELAY, MAX_CLICKER_DELAY, DEFAULT_CLICKER_DELAY,
  MIN_CLICKER_REPEATS, MAX_CLICKER_REPEATS, DEFAULT_CLICKER_REPEATS,
  MAX_CLICK_PRESETS, MAX_CLICK_PRESET_NAME, MIN_CLICK_PRESET_NAME,
  normalizeMacroKey, normalizeMacros, normalizeClickPreset, nextClickPresetId, macroKeyLabel, macroModeLabel,
  macroKeyOptions, macroTriggerOptions, macroModeOptions, macroRotationSummary,
  macroWarningBody, macroEntryNoticeBody, macroStepRowHtml, rotationEditorBody, clickerSaveModalBody, macrosPanelBody, macrosViewBody, nextMacroTrigger
} from '../src/macro-view.js';
import { translate } from '../src/i18n.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const helpers = { esc, I: name => '<svg data-icon="' + name + '"></svg>' };

test('macro defaults and key normalization are stable', () => {
  assert.deepEqual(normalizeMacros(null), {
    version: 1,
    spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 },
    rotations: [],
    clicker: { enabled: false, recordKey: 'F8', playKey: 'F9', delayMs: DEFAULT_CLICKER_DELAY, repeats: DEFAULT_CLICKER_REPEATS, clicks: [], presets: [], activePresetId: '' }
  });
  assert.equal(MAX_CLICKER_CLICKS, 500);
  assert.equal(MIN_CLICKER_DELAY, 20);
  assert.equal(MAX_CLICKER_DELAY, 60000);
  assert.equal(DEFAULT_CLICKER_DELAY, 300);
  assert.equal(MIN_CLICKER_REPEATS, 0);
  assert.equal(MAX_CLICKER_REPEATS, 999);
  assert.equal(DEFAULT_CLICKER_REPEATS, 1);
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

test('macro normalization clamps clicker fields and drops invalid clicks', () => {
  const normalized = normalizeMacros({
    clicker: {
      enabled: true,
      recordKey: 'f10',
      playKey: 'space',
      delayMs: 999999,
      repeats: 999999,
      clicks: [
        { x: 100.4, y: 200.6 },
        { x: -40000, y: 40000 },
        null,
        { x: 'bad', y: 10 },
        { x: Infinity, y: 10 },
        { x: 10 },
        [],
        { x: 1, y: 2 }
      ]
    }
  });
  assert.equal(normalized.clicker.enabled, true);
  assert.equal(normalized.clicker.recordKey, 'F10');
  assert.equal(normalized.clicker.playKey, 'Space');
  assert.equal(normalized.clicker.delayMs, MAX_CLICKER_DELAY);
  assert.equal(normalized.clicker.repeats, MAX_CLICKER_REPEATS);
  assert.deepEqual(normalized.clicker.clicks, [
    { x: 100, y: 201 },
    { x: -32768, y: 32767 },
    { x: 1, y: 2 }
  ]);

  const low = normalizeMacros({ clicker: { delayMs: 1, recordKey: 'bad', playKey: 'bad' } });
  assert.equal(low.clicker.delayMs, MIN_CLICKER_DELAY);
  assert.equal(low.clicker.recordKey, 'F8');
  assert.equal(low.clicker.playKey, 'F9');
  assert.equal(normalizeMacros({ clicker: { delayMs: 'bad' } }).clicker.delayMs, DEFAULT_CLICKER_DELAY);
  assert.deepEqual(normalizeMacros({ clicker: { clicks: 'bad' } }).clicker.clicks, []);

  const lowRepeats = normalizeMacros({ clicker: { repeats: -5 } });
  assert.equal(lowRepeats.clicker.repeats, MIN_CLICKER_REPEATS);
  assert.equal(normalizeMacros({ clicker: { repeats: 0 } }).clicker.repeats, 0);
  assert.equal(normalizeMacros({ clicker: { repeats: 5.6 } }).clicker.repeats, 6);
  assert.equal(normalizeMacros({ clicker: { repeats: 'bad' } }).clicker.repeats, DEFAULT_CLICKER_REPEATS);
  assert.equal(normalizeMacros({ clicker: { repeats: 999999 } }).clicker.repeats, MAX_CLICKER_REPEATS);

  const manyClicks = Array.from({ length: MAX_CLICKER_CLICKS + 10 }, (_, index) => ({ x: index, y: index }));
  const limited = normalizeMacros({ clicker: { clicks: manyClicks } });
  assert.equal(limited.clicker.clicks.length, MAX_CLICKER_CLICKS);
  assert.deepEqual(limited.clicker.clicks[MAX_CLICKER_CLICKS - 1], { x: MAX_CLICKER_CLICKS - 1, y: MAX_CLICKER_CLICKS - 1 });
});

test('macro normalization merges partial updates over a base config', () => {
  const base = normalizeMacros({
    spammer: { enabled: true, trigger: 'F3', mode: 'toggle', intervalMs: 80 },
    rotations: [{ id: 'r1', name: 'Burst', trigger: 'F4', mode: 'press', enabled: true, steps: [{ key: 'Q', delayMs: 90 }] }],
    clicker: { enabled: true, recordKey: 'F10', playKey: 'F11', delayMs: 450, repeats: 4, clicks: [{ x: 10, y: 20 }, { x: 30, y: 40 }] }
  });
  const enabled = normalizeMacros({ spammer: { enabled: false } }, base);
  assert.equal(enabled.spammer.enabled, false);
  assert.equal(enabled.spammer.trigger, 'F3');
  assert.equal(enabled.spammer.mode, 'toggle');
  assert.equal(enabled.spammer.intervalMs, 80);
  assert.deepEqual(enabled.rotations, base.rotations);
  assert.deepEqual(enabled.clicker, base.clicker);
  const rotationOff = normalizeMacros({ rotations: [{ ...base.rotations[0], enabled: false }] }, base);
  assert.equal(rotationOff.spammer.enabled, true);
  assert.equal(rotationOff.rotations[0].enabled, false);
  const empty = normalizeMacros({ rotations: [] }, base);
  assert.deepEqual(empty.rotations, []);
  const kept = normalizeMacros({}, base);
  assert.deepEqual(kept.rotations, base.rotations);

  const clickerOff = normalizeMacros({ clicker: { enabled: false } }, base);
  assert.equal(clickerOff.clicker.enabled, false);
  assert.equal(clickerOff.clicker.recordKey, 'F10');
  assert.equal(clickerOff.clicker.playKey, 'F11');
  assert.equal(clickerOff.clicker.delayMs, 450);
  assert.equal(clickerOff.clicker.repeats, 4);
  assert.deepEqual(clickerOff.clicker.clicks, base.clicker.clicks);
  const cleared = normalizeMacros({ clicker: { clicks: [] } }, base);
  assert.deepEqual(cleared.clicker.clicks, []);
  assert.equal(cleared.clicker.delayMs, 450);
  assert.equal(cleared.clicker.repeats, 4);
  const delayOnly = normalizeMacros({ clicker: { delayMs: 700 } }, base);
  assert.equal(delayOnly.clicker.delayMs, 700);
  assert.equal(delayOnly.clicker.repeats, 4);
  assert.deepEqual(delayOnly.clicker.clicks, base.clicker.clicks);
  const repeatsOnly = normalizeMacros({ clicker: { repeats: 0 } }, base);
  assert.equal(repeatsOnly.clicker.repeats, 0);
  assert.equal(repeatsOnly.clicker.delayMs, 450);
  assert.equal(repeatsOnly.clicker.recordKey, 'F10');
  assert.equal(repeatsOnly.clicker.playKey, 'F11');
  assert.deepEqual(repeatsOnly.clicker.clicks, base.clicker.clicks);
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
test('macro panel renders clicker card with controls, status and disabled state', () => {
  const html = macrosPanelBody(DEFAULT_MACROS, 'ru', helpers);
  assert.match(html, /data-clicker-enabled>/);
  assert.match(html, /<b>Запись кликов<\/b>/);
  assert.match(html, /Записывает клики мыши по горячей клавише/);
  assert.match(html, /data-clicker-record-key/);
  assert.match(html, /<option value="F8" selected>F8<\/option>/);
  assert.match(html, /data-clicker-play-key/);
  assert.match(html, /<option value="F9" selected>F9<\/option>/);
  assert.match(html, /data-clicker-delay value="300"/);
  assert.match(html, /min="20" max="60000"/);
  assert.match(html, /Повторы \(0 — бесконечно\)/);
  assert.match(html, /data-clicker-repeats value="1"/);
  assert.match(html, /min="0" max="999" step="1" data-clicker-repeats value="1">/);
  assert.match(html, /data-clicker-until-stopped aria-pressed="false"/);
  assert.match(html, />Пока не выключишь<\/button>/);
  assert.match(html, /title="Первое нажатие клавиши запуска — старт, повторное — стоп"/);
  assert.match(html, /data-clicker-status>Кликов пока нет</);
  assert.match(html, /data-clicker-record-toggle disabled>Начать запись</);
  assert.match(html, /data-clicker-save disabled>Сохранить запись</);
  assert.match(html, /data-clicker-clear disabled>Очистить</);
  assert.match(html, /повторы: 1 — один проход, 0 — бесконечно, повторное нажатие клавиши запуска останавливает/);

  const enabled = macrosPanelBody({
    clicker: { enabled: true, recordKey: 'F10', playKey: 'F11', delayMs: 450, repeats: 3, clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }
  }, 'en', helpers);
  assert.match(enabled, /data-clicker-enabled checked>/);
  assert.match(enabled, /<option value="F10" selected>F10<\/option>/);
  assert.match(enabled, /<option value="F11" selected>F11<\/option>/);
  assert.match(enabled, /data-clicker-delay value="450"/);
  assert.match(enabled, /data-clicker-repeats value="3">/);
  assert.match(enabled, /data-clicker-until-stopped aria-pressed="false"/);
  assert.match(enabled, />Until stopped<\/button>/);
  assert.match(enabled, /Repeats \(0 — infinite\)/);
  assert.match(enabled, /data-clicker-status>Recording saved: 2 clicks</);
  assert.match(enabled, /data-clicker-record-toggle>Start recording</);
  assert.match(enabled, /data-clicker-save>Save recording</);
  assert.match(enabled, /data-clicker-clear>Clear</);

  const savedRu = macrosPanelBody({
    clicker: { enabled: true, repeats: 0, clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }
  }, 'ru', helpers);
  assert.match(savedRu, /data-clicker-status>Запись сохранена: 2 кликов</);
  assert.match(savedRu, /data-clicker-repeats value="0" disabled>/);
  assert.match(savedRu, /data-clicker-until-stopped aria-pressed="true"/);
  assert.match(savedRu, />Пока не выключишь<\/button>/);
  assert.match(savedRu, /В режиме «Пока не выключишь» клики повторяются бесконечно/);

  const untilStoppedEn = macrosViewBody({
    clicker: { enabled: true, repeats: 0, clicks: [{ x: 1, y: 2 }] }
  }, 'en', helpers);
  assert.match(untilStoppedEn, /data-clicker-until-stopped aria-pressed="true"/);
  assert.match(untilStoppedEn, />Until stopped<\/button>/);
  assert.match(untilStoppedEn, /data-clicker-repeats value="0" disabled>/);
  assert.match(untilStoppedEn, /title="First press of the play hotkey starts, pressing it again stops"/);
  assert.match(untilStoppedEn, /In “Until stopped” mode, clicks repeat indefinitely/);
  assert.match(savedRu, /data-clicker-save>Сохранить запись</);

  const recording = macrosViewBody(DEFAULT_MACROS, 'ru', { ...helpers, recording: { recording: true, count: 7 } });
  assert.match(recording, /data-clicker-status>Идёт запись… Кликов: 7</);
  assert.match(recording, /data-clicker-record-toggle disabled>Остановить запись</);
  assert.match(recording, /data-clicker-save disabled>Сохранить запись</);

  const recordingWithClicks = macrosViewBody({
    clicker: { enabled: true, clicks: [{ x: 1, y: 2 }] }
  }, 'en', { ...helpers, recording: { recording: true, count: 5 } });
  assert.match(recordingWithClicks, /data-clicker-save disabled>Save recording</);
  assert.match(recordingWithClicks, /data-clicker-status>Recording… Clicks: 5</);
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

test('click presets normalize ids, names, clicks and limits', () => {
  assert.equal(MAX_CLICK_PRESETS, 30);
  assert.equal(MAX_CLICK_PRESET_NAME, 40);
  assert.equal(MIN_CLICK_PRESET_NAME, 1);
  assert.deepEqual(DEFAULT_MACROS.clicker.presets, []);
  assert.equal(DEFAULT_MACROS.clicker.activePresetId, '');

  const longName = '  ' + 'N'.repeat(60) + '  ';
  const normalized = normalizeMacros({
    clicker: {
      activePresetId: 'farm',
      presets: [
        {
          id: 'farm',
          name: longName,
          clicks: [{ x: 10.4, y: 20.6 }, null, { x: 'bad', y: 1 }, { x: -99999, y: 99999 }]
        },
        { id: 'bad id!!', name: '  Empty clicks  ', clicks: 'bad' },
        { id: 'farm', name: 'Duplicate', clicks: [{ x: 1, y: 2 }] },
        { name: 'No id', clicks: [] },
        { id: 'x'.repeat(80), name: 'Long id' },
        'garbage',
        null
      ]
    }
  });
  const { presets, activePresetId } = normalized.clicker;
  assert.equal(activePresetId, 'farm');
  assert.equal(presets.length, 7);
  assert.deepEqual(presets[0], {
    id: 'farm',
    name: 'N'.repeat(40),
    clicks: [{ x: 10, y: 21 }, { x: -32768, y: 32767 }]
  });
  assert.deepEqual(presets[1], { id: 'badid', name: 'Empty clicks', clicks: [] });
  assert.deepEqual(presets[2], { id: 'preset-3', name: 'Duplicate', clicks: [{ x: 1, y: 2 }] });
  assert.deepEqual(presets[3], { id: 'preset-4', name: 'No id', clicks: [] });
  assert.equal(presets[4].id, 'x'.repeat(40));
  assert.equal(presets[5].id.startsWith('preset-'), true);
  assert.equal(presets[6].id.startsWith('preset-'), true);
  assert.equal(new Set(presets.map(preset => preset.id)).size, presets.length);

  const emptyName = normalizeMacros({ clicker: { presets: [{ id: 'a', name: '   ', clicks: [] }] } });
  assert.equal(emptyName.clicker.presets[0].name, '');

  const manyPresets = Array.from({ length: MAX_CLICK_PRESETS + 5 }, (_, index) => ({
    id: 'p' + index,
    name: 'Preset ' + index,
    clicks: [{ x: index, y: index }]
  }));
  const limited = normalizeMacros({ clicker: { presets: manyPresets, activePresetId: 'p29' } });
  assert.equal(limited.clicker.presets.length, MAX_CLICK_PRESETS);
  assert.equal(limited.clicker.activePresetId, 'p29');
  assert.equal(normalizeMacros({ clicker: { presets: manyPresets, activePresetId: 'p40' } }).clicker.activePresetId, '');

  const manyClicks = Array.from({ length: MAX_CLICKER_CLICKS + 10 }, (_, index) => ({ x: index, y: index }));
  const limitedClicks = normalizeMacros({ clicker: { presets: [{ id: 'big', name: 'Big', clicks: manyClicks }] } });
  assert.equal(limitedClicks.clicker.presets[0].clicks.length, MAX_CLICKER_CLICKS);
  assert.deepEqual(limitedClicks.clicker.presets[0].clicks[MAX_CLICKER_CLICKS - 1], { x: MAX_CLICKER_CLICKS - 1, y: MAX_CLICKER_CLICKS - 1 });

  assert.equal(normalizeMacros({ clicker: { activePresetId: 'ghost' } }).clicker.activePresetId, '');
  assert.equal(normalizeMacros({ clicker: { presets: [{ id: 'a', name: 'A', clicks: [] }], activePresetId: 42 } }).clicker.activePresetId, '');
  assert.equal(normalizeMacros({ clicker: { presets: 'bad', activePresetId: 'a' } }).clicker.activePresetId, '');
  assert.deepEqual(normalizeMacros({ clicker: { presets: 'bad' } }).clicker.presets, []);
});

test('click preset helper normalizes single preset and generates next id', () => {
  const preset = normalizeClickPreset({ name: '  Solo  ', clicks: [{ x: 5, y: 6 }, { x: 'no', y: 1 }] });
  assert.deepEqual(preset, { id: 'preset-1', name: 'Solo', clicks: [{ x: 5, y: 6 }] });
  assert.deepEqual(normalizeClickPreset(null, 2), { id: 'preset-3', name: '', clicks: [] });
  const used = new Set(['preset-1']);
  assert.equal(normalizeClickPreset({ id: 'preset-1' }, 0, used).id, 'preset-2');
  assert.equal(normalizeClickPreset({ id: 'custom' }, 0, used).id, 'custom');
  assert.equal(nextClickPresetId(null), 'preset-1');
  assert.equal(nextClickPresetId([]), 'preset-1');
  assert.equal(nextClickPresetId([{ id: 'preset-1' }, { id: 'preset-2' }]), 'preset-3');
  assert.equal(nextClickPresetId([{ id: 'preset-2' }, null, 'bad']), 'preset-1');
});

test('macro normalization merges clicker presets over base and keeps unrelated fields', () => {
  const base = normalizeMacros({
    clicker: {
      enabled: true,
      recordKey: 'F10',
      playKey: 'F11',
      delayMs: 450,
      repeats: 4,
      clicks: [{ x: 10, y: 20 }],
      presets: [
        { id: 'p1', name: 'Farm', clicks: [{ x: 1, y: 2 }] },
        { id: 'p2', name: 'Mine', clicks: [{ x: 3, y: 4 }, { x: 5, y: 6 }] }
      ],
      activePresetId: 'p2'
    }
  });

  const enabled = normalizeMacros({ clicker: { enabled: false } }, base);
  assert.equal(enabled.clicker.enabled, false);
  assert.equal(enabled.clicker.recordKey, 'F10');
  assert.equal(enabled.clicker.playKey, 'F11');
  assert.equal(enabled.clicker.delayMs, 450);
  assert.equal(enabled.clicker.repeats, 4);
  assert.deepEqual(enabled.clicker.clicks, [{ x: 10, y: 20 }]);
  assert.deepEqual(enabled.clicker.presets, base.clicker.presets);
  assert.equal(enabled.clicker.activePresetId, 'p2');

  const clicksOnly = normalizeMacros({ clicker: { clicks: [{ x: 7, y: 8 }] } }, base);
  assert.deepEqual(clicksOnly.clicker.clicks, [{ x: 7, y: 8 }]);
  assert.deepEqual(clicksOnly.clicker.presets, base.clicker.presets);
  assert.equal(clicksOnly.clicker.activePresetId, 'p2');

  const presetsOnly = normalizeMacros({
    clicker: { presets: [{ id: 'p3', name: 'New', clicks: [{ x: 9, y: 9 }] }] }
  }, base);
  assert.deepEqual(presetsOnly.clicker.presets, [{ id: 'p3', name: 'New', clicks: [{ x: 9, y: 9 }] }]);
  assert.equal(presetsOnly.clicker.activePresetId, '');
  assert.deepEqual(presetsOnly.clicker.clicks, [{ x: 10, y: 20 }]);
  assert.equal(presetsOnly.clicker.recordKey, 'F10');
  assert.equal(presetsOnly.clicker.delayMs, 450);
  assert.equal(presetsOnly.clicker.repeats, 4);

  const presetsKeepActive = normalizeMacros({
    clicker: { presets: [{ id: 'p1', name: 'Farm renamed', clicks: [{ x: 1, y: 2 }] }, base.clicker.presets[1]] }
  }, base);
  assert.equal(presetsKeepActive.clicker.activePresetId, 'p2');

  const withActive = normalizeMacros({
    clicker: {
      presets: [{ id: 'p1', name: 'Farm', clicks: [{ x: 1, y: 2 }] }, base.clicker.presets[1]],
      activePresetId: 'p1'
    }
  }, base);
  assert.equal(withActive.clicker.activePresetId, 'p1');
  assert.deepEqual(withActive.clicker.clicks, [{ x: 10, y: 20 }]);
  assert.equal(withActive.clicker.enabled, true);

  const resetActive = normalizeMacros({
    clicker: { presets: base.clicker.presets.map(preset => ({ ...preset })), activePresetId: '' }
  }, base);
  assert.equal(resetActive.clicker.activePresetId, '');

  const ghostActive = normalizeMacros({ clicker: { activePresetId: 'ghost' } }, base);
  assert.equal(ghostActive.clicker.activePresetId, '');

  const clearedPresets = normalizeMacros({ clicker: { presets: [] } }, base);
  assert.deepEqual(clearedPresets.clicker.presets, []);
  assert.equal(clearedPresets.clicker.activePresetId, '');
  assert.deepEqual(clearedPresets.clicker.clicks, [{ x: 10, y: 20 }]);

  const keptBase = normalizeMacros({}, base);
  assert.notEqual(keptBase.clicker.presets[0], base.clicker.presets[0]);
  assert.notEqual(keptBase.clicker.presets[0].clicks[0], base.clicker.presets[0].clicks[0]);
  keptBase.clicker.presets[0].clicks[0].x = 999;
  assert.deepEqual(base.clicker.presets[0].clicks, [{ x: 1, y: 2 }]);
  assert.deepEqual(keptBase.clicker.presets[1].clicks, [{ x: 3, y: 4 }, { x: 5, y: 6 }]);
  assert.equal(normalizeMacros({ clicker: { presets: [] } }, { clicker: { presets: [base.clicker.presets[0]], activePresetId: 'p1' } }).clicker.activePresetId, '');
});

test('legacy macros without click presets stay compatible', () => {
  const legacy = normalizeMacros({
    version: 1,
    spammer: { enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 },
    rotations: [],
    clicker: { enabled: true, recordKey: 'F8', playKey: 'F9', delayMs: 250, repeats: 2, clicks: [{ x: 11, y: 22 }] }
  });
  assert.deepEqual(legacy.clicker, {
    enabled: true,
    recordKey: 'F8',
    playKey: 'F9',
    delayMs: 250,
    repeats: 2,
    clicks: [{ x: 11, y: 22 }],
    presets: [],
    activePresetId: ''
  });
  assert.deepEqual(normalizeMacros({ clicker: { presets: null, activePresetId: null } }).clicker.presets, []);
  assert.equal(normalizeMacros({ clicker: { presets: null, activePresetId: null } }).clicker.activePresetId, '');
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
    'Эта горячая клавиша уже используется', 'Ротация удалена',
    'Запись кликов', 'Записывает клики мыши по горячей клавише и повторяет их в тех же местах с заданной задержкой.',
    'Горячая клавиша записи', 'Горячая клавиша запуска', 'Задержка между кликами, мс',
    'Начать запись', 'Остановить запись', 'Идёт запись… Кликов:', 'Записано кликов:', 'Кликов пока нет',
    'Повторы (0 — бесконечно)', 'Сохранить запись', 'Запись сохранена:', 'Запись остановлена: кликов нет', 'кликов',
    'Нажмите горячую клавишу записи, кликните по экрану в нужных местах и нажмите её снова — запись сохранится. Воспроизведение — по горячей клавише запуска, пока активно окно Albion Online; повторы: 1 — один проход, 0 — бесконечно, повторное нажатие клавиши запуска останавливает.',
    'Нажмите горячую клавишу записи, кликните по экрану в нужных местах и нажмите её снова — запись сохранится. Воспроизведение — по горячей клавише запуска, пока активно окно Albion Online; повторы: 1 — один проход, 0 — бесконечно, повторное нажатие клавиши запуска останавливает. В режиме «Пока не выключишь» клики повторяются бесконечно, пока не нажать клавишу запуска ещё раз (или кнопку записи/остановки).',
    'Пока не выключишь', 'Первое нажатие клавиши запуска — старт, повторное — стоп',
    'Нажмите горячую клавишу записи, кликните по экрану в нужных местах и нажмите её снова. Воспроизведение — по горячей клавише запуска, пока активно окно Albion Online.',
    'Запись кликов включена', 'Запись кликов выключена', 'Сначала включите запись кликов', 'Записанные клики очищены',
    'Не удалось выполнить команду записи', 'Не удалось сохранить запись',
    'Название', 'Название записи', 'Сохранить запись кликов', 'Например, Рыбалка',
    'Если название совпадает с сохранённой записью, её клики обновятся.',
    'Сохранённые записи', 'Нет сохранённых записей', 'Удалить запись?',
    'Переименовать', 'Переименовать запись', 'Лимит сохранённых записей (30)',
    'Достигнут лимит сохранённых записей (30)', 'Запись', 'Введите название записи',
    'Запись с таким названием уже есть', 'Запись удалена', 'Запись переименована',
    'Сначала остановите запись', 'Запись будет удалена из сохранённых.',
    'Выбрана запись:', 'Быстрый выбор ротации', 'Выбрана ротация:', 'Быстрый выбор'
  ];
  for (const language of ['en', 'de', 'es']) {
    for (const key of keys) {
      assert.notEqual(translate(key, language), key, language + ' missing ' + key);
    }
  }
});

test('clicker card renders saved presets with active highlight and actions', () => {
  const html = macrosPanelBody({
    clicker: {
      enabled: true,
      clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }],
      activePresetId: 'fish',
      presets: [
        { id: 'fish', name: '<b>Рыбалка</b>', clicks: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
        { id: 'farm', name: 'Фарм', clicks: [{ x: 5, y: 6 }] }
      ]
    }
  }, 'ru', helpers);
  assert.match(html, /data-clicker-presets/);
  assert.match(html, /<span class="section-label">Сохранённые записи<\/span>/);
  assert.match(html, /2 \/ 30/);
  assert.match(html, /class="clicker-preset active" data-clicker-preset-row="fish"/);
  assert.match(html, /class="clicker-preset" data-clicker-preset-row="farm"/);
  assert.match(html, /data-clicker-preset="fish" aria-pressed="true"/);
  assert.match(html, /data-clicker-preset="farm" aria-pressed="false"/);
  assert.match(html, /data-clicker-preset-rename="fish"/);
  assert.match(html, /data-clicker-preset-delete="farm"/);
  assert.match(html, /2 кликов/);
  assert.match(html, /1 кликов/);
  assert.match(html, /&lt;b&gt;Рыбалка&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Рыбалка<\/b>/);
  assert.match(html, /data-clicker-status>Запись сохранена: 2 кликов · &lt;b&gt;Рыбалка&lt;\/b&gt;</);
  assert.match(html, /data-icon="edit"/);
  assert.match(html, /data-icon="trash"/);
  assert.match(html, /title="Переименовать" aria-label="Переименовать"/);

  const stale = macrosPanelBody({
    clicker: {
      clicks: [{ x: 9, y: 9 }],
      activePresetId: 'fish',
      presets: [{ id: 'fish', name: 'Рыбалка', clicks: [{ x: 1, y: 2 }] }]
    }
  }, 'ru', helpers);
  assert.match(stale, /data-clicker-status>Запись сохранена: 1 кликов</);
  assert.doesNotMatch(stale, /1 кликов · Рыбалка/);

  const empty = macrosPanelBody(DEFAULT_MACROS, 'en', helpers);
  assert.match(empty, /Saved recordings/);
  assert.match(empty, /0 \/ 30/);
  assert.match(empty, /No saved recordings/);
  assert.doesNotMatch(empty, /data-clicker-preset=/);
});

test('clicker save modal body renders naming form in all locales', () => {
  const save = clickerSaveModalBody('Рыбалка', 'ru', helpers);
  assert.match(save, /<input type="hidden" name="presetId" value="">/);
  assert.match(save, /<span>Название записи<\/span>/);
  assert.match(save, /<input name="name" maxlength="40" required autofocus autocomplete="off" value="Рыбалка" placeholder="Например, Рыбалка" data-clicker-preset-name>/);
  assert.match(save, /data-clicker-save-error hidden/);
  assert.match(save, /Достигнут лимит сохранённых записей \(30\)/);
  assert.match(save, /<button class="btn" type="button" data-action="close">Отмена<\/button>/);
  assert.match(save, /<button class="btn primary" type="submit">Сохранить<\/button>/);

  const rename = clickerSaveModalBody('Старая', 'en', helpers, { rename: true, presetId: 'p"1' });
  assert.match(rename, /name="presetId" value="p&quot;1"/);
  assert.match(rename, /<span>Recording name<\/span>/);
  assert.match(rename, /<button class="btn primary" type="submit">Rename<\/button>/);
  assert.match(rename, /e\.g\., Fishing/);

  const unsafe = clickerSaveModalBody('"><script>alert(1)</script>', 'ru', helpers);
  assert.match(unsafe, /value="&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;"/);
  assert.doesNotMatch(unsafe, /<script>alert\(1\)<\/script>/);

  const german = clickerSaveModalBody('', 'de', helpers);
  assert.match(german, /Aufnahmename/);
  assert.match(german, /Speichern/);
  assert.equal(translate('Сохранить запись кликов', 'de'), 'Klickaufnahme speichern');
  const spanish = clickerSaveModalBody('', 'es', helpers);
  assert.match(spanish, /Nombre de la grabación/);
  assert.match(spanish, /Guardar/);
  assert.equal(translate('Сохранить запись кликов', 'es'), 'Guardar grabación de clics');
  assert.equal(translate('Переименовать запись', 'ru'), 'Переименовать запись');
  for (const language of ['en', 'de', 'es']) {
    for (const title of ['Сохранить запись кликов', 'Переименовать запись', 'Удалить запись?']) {
      assert.notEqual(translate(title, language), title, language + ' title ' + title);
    }
  }
});

test('rotation quick pick renders active state, hotkeys and hides without rotations', () => {
  const html = macrosViewBody({
    rotations: [
      { id: 'r1', name: '<b>Бурст</b>', trigger: 'F4', mode: 'hold', enabled: true, steps: [{ key: 'Q', delayMs: 50 }] },
      { id: 'r2', name: 'Фарм', trigger: 'F5', mode: 'toggle', enabled: false, steps: [{ key: 'W', delayMs: 120 }] }
    ]
  }, 'ru', helpers);
  assert.match(html, /data-macro-quick/);
  assert.match(html, /<span class="section-label">Быстрый выбор ротации<\/span>/);
  assert.match(html, /class="macro-quick-pick active" data-macro-rotation-select="r1" aria-pressed="true"/);
  assert.match(html, /class="macro-quick-pick" data-macro-rotation-select="r2" aria-pressed="false"/);
  assert.match(html, /<span class="macro-quick-name">&lt;b&gt;Бурст&lt;\/b&gt;<\/span><kbd class="macro-quick-key">F4<\/kbd>/);
  assert.match(html, /<span class="macro-quick-name">Фарм<\/span><kbd class="macro-quick-key">F5<\/kbd>/);
  assert.doesNotMatch(html, /<b>Бурст<\/b>/);
  assert.match(html, /<div class="macro-rotation" data-macro-rotation="r1">/);
  assert.match(html, /<div class="macro-rotation" data-macro-rotation="r2">/);

  const empty = macrosPanelBody(DEFAULT_MACROS, 'ru', helpers);
  assert.doesNotMatch(empty, /data-macro-quick/);
  assert.doesNotMatch(empty, /Быстрый выбор ротации/);

  const english = macrosViewBody({
    rotations: [{ id: 'r1', name: 'Burst', trigger: 'F4', enabled: true, steps: [{ key: 'Q', delayMs: 50 }] }]
  }, 'en', helpers);
  assert.match(english, /Quick rotation select/);
  assert.doesNotMatch(english, /Быстрый выбор ротации/);
});
