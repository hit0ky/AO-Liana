import { translate } from './i18n.js';

export const MACRO_VERSION = 1;
export const MACRO_KEYS = Object.freeze([
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  ...'0123456789'.split(''),
  'Space',
  ...Array.from({ length: 12 }, (_, index) => 'F' + (index + 1))
]);
export const MACRO_TRIGGERS = MACRO_KEYS;
export const MACRO_ROTATION_MODES = Object.freeze(['hold', 'toggle', 'press']);
export const MACRO_SPAMMER_MODES = Object.freeze(['hold', 'toggle']);
export const MAX_MACRO_ROTATIONS = 20;
export const MAX_MACRO_STEPS = 12;
export const MIN_SPAM_INTERVAL = 20;
export const MAX_SPAM_INTERVAL = 1000;
export const MAX_STEP_DELAY = 5000;
export const MAX_CLICKER_CLICKS = 500;
export const MAX_CLICK_PRESETS = 30;
export const MAX_CLICK_PRESET_NAME = 40;
export const MIN_CLICK_PRESET_NAME = 1;
export const MIN_CLICKER_DELAY = 20;
export const MAX_CLICKER_DELAY = 60000;
export const DEFAULT_CLICKER_DELAY = 300;
export const MIN_CLICKER_REPEATS = 0;
export const MAX_CLICKER_REPEATS = 999;
export const DEFAULT_CLICKER_REPEATS = 1;

export const MACRO_MODE_LABELS = Object.freeze({
  hold: 'Удержание',
  toggle: 'Переключатель',
  press: 'Нажатие'
});

export const DEFAULT_MACROS = Object.freeze({
  version: MACRO_VERSION,
  spammer: Object.freeze({ enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 }),
  rotations: Object.freeze([]),
  clicker: Object.freeze({
    enabled: false,
    recordKey: 'F8',
    playKey: 'F9',
    delayMs: DEFAULT_CLICKER_DELAY,
    repeats: DEFAULT_CLICKER_REPEATS,
    clicks: Object.freeze([]),
    presets: Object.freeze([]),
    activePresetId: ''
  })
});

const defaultEsc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function normalizeMacroKey(value, fallback = 'Q') {
  const raw = String(value ?? '').trim();
  const upper = raw.toUpperCase();
  if (upper === 'SPACE') return 'Space';
  if (MACRO_KEYS.includes(upper)) return upper;
  return MACRO_KEYS.includes(fallback) ? fallback : 'Q';
}

function normalizeMode(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function clampInteger(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function normalizeSpammer(raw, base = DEFAULT_MACROS.spammer) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : base.enabled,
    key: 'Q',
    trigger: normalizeMacroKey(source.trigger ?? base.trigger, base.trigger),
    mode: normalizeMode(source.mode, MACRO_SPAMMER_MODES, base.mode),
    intervalMs: clampInteger(source.intervalMs ?? base.intervalMs, MIN_SPAM_INTERVAL, MAX_SPAM_INTERVAL, base.intervalMs)
  };
}

function normalizeClick(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.x !== 'number' || !Number.isFinite(raw.x)) return null;
  if (typeof raw.y !== 'number' || !Number.isFinite(raw.y)) return null;
  return {
    x: Math.min(32767, Math.max(-32768, Math.round(raw.x))),
    y: Math.min(32767, Math.max(-32768, Math.round(raw.y)))
  };
}

export function normalizeClickPreset(raw, index = 0, usedIds = new Set()) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  let id = String(source.id ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!id || usedIds.has(id)) {
    let suffix = index + 1;
    id = 'preset-' + suffix;
    while (usedIds.has(id)) id = 'preset-' + (++suffix);
  }
  usedIds.add(id);
  return {
    id,
    name: String(source.name ?? '').trim().slice(0, MAX_CLICK_PRESET_NAME),
    clicks: Array.isArray(source.clicks) ? source.clicks.slice(0, MAX_CLICKER_CLICKS).map(normalizeClick).filter(Boolean) : []
  };
}

function cloneClickPreset(preset) {
  return {
    id: preset.id,
    name: preset.name,
    clicks: preset.clicks.map(click => ({ x: click.x, y: click.y }))
  };
}

export function nextClickPresetId(presets = []) {
  const used = new Set((Array.isArray(presets) ? presets : [])
    .map(preset => preset && typeof preset === 'object' ? String(preset.id ?? '') : ''));
  let suffix = 1;
  while (used.has('preset-' + suffix)) suffix++;
  return 'preset-' + suffix;
}

function normalizeClicker(raw, base = DEFAULT_MACROS.clicker) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const clicks = Array.isArray(source.clicks)
    ? source.clicks.slice(0, MAX_CLICKER_CLICKS).map(normalizeClick).filter(Boolean)
    : Array.isArray(base.clicks)
      ? base.clicks.slice(0, MAX_CLICKER_CLICKS).map(click => ({ x: click.x, y: click.y }))
      : [];
  const basePresets = Array.isArray(base.presets) ? base.presets.slice(0, MAX_CLICK_PRESETS).map(cloneClickPreset) : [];
  const presets = Array.isArray(source.presets)
    ? (() => {
      const usedIds = new Set();
      return source.presets.slice(0, MAX_CLICK_PRESETS).map((entry, index) => normalizeClickPreset(entry, index, usedIds));
    })()
    : basePresets;
  const activeSource = Object.prototype.hasOwnProperty.call(source, 'activePresetId')
    ? (typeof source.activePresetId === 'string' ? source.activePresetId.trim() : '')
    : String(base.activePresetId ?? '');
  const activePresetId = presets.some(preset => preset.id === activeSource) ? activeSource : '';
  return {
    enabled: typeof source.enabled === 'boolean' ? source.enabled : base.enabled,
    recordKey: normalizeMacroKey(source.recordKey ?? base.recordKey, 'F8'),
    playKey: normalizeMacroKey(source.playKey ?? base.playKey, 'F9'),
    delayMs: clampInteger(source.delayMs ?? base.delayMs, MIN_CLICKER_DELAY, MAX_CLICKER_DELAY, base.delayMs ?? DEFAULT_CLICKER_DELAY),
    repeats: clampInteger(source.repeats ?? base.repeats, MIN_CLICKER_REPEATS, MAX_CLICKER_REPEATS, base.repeats ?? DEFAULT_CLICKER_REPEATS),
    clicks,
    presets,
    activePresetId
  };
}

function normalizeStep(raw, fallbackKey = 'Q', fallbackDelay = 150) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    key: normalizeMacroKey(source.key, fallbackKey),
    delayMs: clampInteger(source.delayMs, 0, MAX_STEP_DELAY, fallbackDelay)
  };
}

function normalizeRotation(raw, index = 0, usedIds = new Set()) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  let id = String(source.id ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!id || usedIds.has(id)) {
    let suffix = index + 1;
    id = 'rotation-' + suffix;
    while (usedIds.has(id)) id = 'rotation-' + (++suffix);
  }
  usedIds.add(id);
  const stepsSource = Array.isArray(source.steps) && source.steps.length
    ? source.steps.slice(0, MAX_MACRO_STEPS)
    : [{ key: 'Q', delayMs: 150 }];
  return {
    id,
    name: String(source.name ?? '').trim().slice(0, 40),
    trigger: normalizeMacroKey(source.trigger, 'F1'),
    mode: normalizeMode(source.mode, MACRO_ROTATION_MODES, 'hold'),
    enabled: source.enabled === true,
    steps: stepsSource.map(step => normalizeStep(step))
  };
}

function cloneRotation(rotation) {
  return {
    id: rotation.id,
    name: rotation.name,
    trigger: rotation.trigger,
    mode: rotation.mode,
    enabled: rotation.enabled,
    steps: rotation.steps.map(step => ({ key: step.key, delayMs: step.delayMs }))
  };
}

export function normalizeMacros(raw, base = null) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const fallback = base && typeof base === 'object' && !Array.isArray(base) ? normalizeMacros(base) : null;
  const fallbackSpammer = fallback ? fallback.spammer : DEFAULT_MACROS.spammer;
  const spammer = normalizeSpammer(source.spammer, fallbackSpammer);
  const rotations = Array.isArray(source.rotations)
    ? source.rotations.slice(0, MAX_MACRO_ROTATIONS).map((entry, index) => normalizeRotation(entry, index, new Set()))
    : fallback
      ? fallback.rotations.slice(0, MAX_MACRO_ROTATIONS).map(cloneRotation)
      : [];
  const fallbackClicker = fallback ? fallback.clicker : DEFAULT_MACROS.clicker;
  const clicker = normalizeClicker(source.clicker, fallbackClicker);
  const uniqueIds = new Set();
  for (let index = 0; index < rotations.length; index++) {
    if (uniqueIds.has(rotations[index].id)) rotations[index] = normalizeRotation({ ...rotations[index], id: '' }, index, uniqueIds);
    else uniqueIds.add(rotations[index].id);
  }
  return { version: MACRO_VERSION, spammer, rotations, clicker };
}

export function macroKeyLabel(key, language = 'ru') {
  const normalized = normalizeMacroKey(key);
  return normalized === 'Space' ? translate('Пробел', language) : normalized;
}

export function macroModeLabel(mode, language = 'ru') {
  return translate(MACRO_MODE_LABELS[mode] || MACRO_MODE_LABELS.hold, language);
}

export function macroKeyOptions(selected, language = 'ru') {
  const current = normalizeMacroKey(selected);
  return MACRO_KEYS.map(key =>
    '<option value="' + key + '"' + (key === current ? ' selected' : '') + '>' + escapeHtml(macroKeyLabel(key, language)) + '</option>'
  ).join('');
}

export function macroTriggerOptions(selected, language = 'ru') {
  const current = normalizeMacroKey(selected, 'F1');
  return MACRO_TRIGGERS.map(key =>
    '<option value="' + key + '"' + (key === current ? ' selected' : '') + '>' + escapeHtml(macroKeyLabel(key, language)) + '</option>'
  ).join('');
}

export function macroModeOptions(selected, options = MACRO_ROTATION_MODES, language = 'ru') {
  const allowed = Array.isArray(options) ? options : MACRO_ROTATION_MODES;
  const current = allowed.includes(selected) ? selected : allowed[0];
  return allowed.map(mode =>
    '<option value="' + mode + '"' + (mode === current ? ' selected' : '') + '>' + escapeHtml(macroModeLabel(mode, language)) + '</option>'
  ).join('');
}

function escapeHtml(value) {
  return defaultEsc(value);
}

export function macroRotationSummary(rotation, language = 'ru') {
  const safe = normalizeMacros({ rotations: [rotation] }).rotations[0];
  if (!safe) return '';
  const keys = safe.steps.map(step => macroKeyLabel(step.key, language)).join(' → ');
  return macroKeyLabel(safe.trigger, language) + ' · ' + macroModeLabel(safe.mode, language) + ' · ' + safe.steps.length + ' ' + translate('шаг.', language) + ': ' + keys;
}

export function macroWarningBody(language = 'ru', helpers = {}) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  return '<div class="macro-warning-copy">' +
    '<p><b>' + esc(t('Спамер и авто-ротации могут считаться читом.')) + '</b></p>' +
    '<p>' + esc(t('Использование этих функций может нарушать правила Albion Online и привести к блокировке аккаунта.')) + '</p>' +
    '<p>' + esc(t('Включая функцию, вы подтверждаете, что понимаете риск, и берёте всю ответственность на себя.')) + '</p>' +
    '</div>';
}

export function macroEntryNoticeBody(language = 'ru', helpers = {}) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  return '<div class="macro-entry-notice">' +
    macroWarningBody(language, helpers) +
    '<label class="macro-entry-hide"><input type="checkbox" data-macro-notice-hide><span>' + esc(t('Не показывать больше')) + '</span></label>' +
    '</div>';
}

export function macroStepRowHtml(step, language = 'ru', helpers = {}) {
  const safe = normalizeStep(step);
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  return '<div class="macro-step" data-macro-step>' +
    '<label class="field"><span>' + esc(t('Клавиша')) + '</span><select data-macro-step-key>' + macroKeyOptions(safe.key, language) + '</select></label>' +
    '<label class="field"><span>' + esc(t('Пауза после нажатия, мс')) + '</span><input type="number" min="0" max="' + MAX_STEP_DELAY + '" step="10" data-macro-step-delay value="' + safe.delayMs + '"></label>' +
    '<button class="btn icon-btn small macro-step-remove" type="button" data-macro-step-remove aria-label="' + esc(t('Удалить шаг')) + '" title="' + esc(t('Удалить шаг')) + '">' + I('trash') + '</button>' +
    '</div>';
}

export function rotationEditorBody(rotation = {}, language = 'ru', helpers = {}) {
  const safe = normalizeMacros({ rotations: [{ ...rotation, enabled: false }] }).rotations[0];
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  return '<input type="hidden" name="id" value="' + esc(rotation?.id || '') + '">' +
    '<div class="stack macro-editor">' +
      '<div class="notice macro-warning">' + esc(t('Использование может считаться читом и привести к бану. Вы берёте ответственность на себя.')) + '</div>' +
      '<label class="field"><span>' + esc(t('Название')) + '</span><input name="name" maxlength="40" required autofocus value="' + esc(rotation?.name || '') + '" placeholder="' + esc(t('Например, Комбо на луке')) + '"></label>' +
      '<div class="form-grid">' +
        '<label class="field"><span>' + esc(t('Горячая клавиша')) + '</span><select name="trigger">' + macroTriggerOptions(safe.trigger, language) + '</select></label>' +
        '<label class="field"><span>' + esc(t('Режим')) + '</span><select name="mode">' + macroModeOptions(safe.mode, MACRO_ROTATION_MODES, language) + '</select></label>' +
      '</div>' +
      '<div class="macro-steps-head"><span class="section-label">' + esc(t('Шаги ротации')) + '</span>' +
        '<button type="button" class="btn small" data-macro-step-add>' + (helpers.I ? helpers.I('plus') : '') + esc(t('Добавить шаг')) + '</button></div>' +
      '<div class="macro-steps" data-macro-steps>' + safe.steps.map(step => macroStepRowHtml(step, language, helpers)).join('') + '</div>' +
      '<p class="muted macro-hint">' + esc(t('Шаги выполняются по порядку с указанной паузой после каждого нажатия.')) + '</p>' +
    '</div>' +
    '<div class="modal-actions"><button class="btn" type="button" data-action="close">' + esc(t('Отмена')) + '</button><button class="btn primary" type="submit">' + esc(t('Сохранить')) + '</button></div>';
}

function macroClickerPresetsHtml(clicker, language, helpers) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const presets = clicker.presets;
  const rows = presets.map(preset => {
    const id = esc(preset.id);
    const active = preset.id === clicker.activePresetId;
    const label = preset.name || t('Без названия');
    return '<div class="clicker-preset' + (active ? ' active' : '') + '" data-clicker-preset-row="' + id + '">' +
      '<button type="button" class="clicker-preset-pick" data-clicker-preset="' + id + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + esc(label) + '">' +
        '<span class="clicker-preset-name">' + esc(label) + '</span>' +
        '<small>' + preset.clicks.length + ' ' + esc(t('кликов')) + '</small>' +
      '</button>' +
      '<button type="button" class="btn small icon-btn clicker-preset-action" data-clicker-preset-rename="' + id + '" title="' + esc(t('Переименовать')) + '" aria-label="' + esc(t('Переименовать')) + '">' + I('edit') + '</button>' +
      '<button type="button" class="btn small icon-btn clicker-preset-action danger" data-clicker-preset-delete="' + id + '" title="' + esc(t('Удалить')) + '" aria-label="' + esc(t('Удалить')) + '">' + I('trash') + '</button>' +
    '</div>';
  }).join('');
  return '<div class="clicker-presets" data-clicker-presets>' +
    '<div class="clicker-presets-head">' +
      '<span class="section-label">' + esc(t('Сохранённые записи')) + '</span>' +
      '<span class="muted macro-hint">' + presets.length + ' / ' + MAX_CLICK_PRESETS + '</span>' +
    '</div>' +
    (presets.length
      ? '<div class="clicker-preset-list">' + rows + '</div>'
      : '<div class="clicker-presets-empty muted">' + esc(t('Нет сохранённых записей')) + '</div>') +
  '</div>';
}

export function clickerSaveModalBody(name = '', language = 'ru', helpers = {}, options = {}) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const rename = options.rename === true;
  const presetId = options.presetId ? String(options.presetId) : '';
  return '<input type="hidden" name="presetId" value="' + esc(presetId) + '">' +
    '<div class="stack clicker-save-form">' +
      '<label class="field"><span>' + esc(t('Название записи')) + '</span>' +
        '<input name="name" maxlength="' + MAX_CLICK_PRESET_NAME + '" required autofocus autocomplete="off" value="' + esc(name) + '" placeholder="' + esc(t('Например, Рыбалка')) + '" data-clicker-preset-name></label>' +
      '<p class="muted macro-hint">' + esc(t('Если название совпадает с сохранённой записью, её клики обновятся.')) + '</p>' +
      '<div class="notice macro-save-error" data-clicker-save-error hidden>' + esc(t('Достигнут лимит сохранённых записей (30)')) + '</div>' +
    '</div>' +
    '<div class="modal-actions"><button class="btn" type="button" data-action="close">' + esc(t('Отмена')) + '</button>' +
      '<button class="btn primary" type="submit">' + esc(t(rename ? 'Переименовать' : 'Сохранить')) + '</button></div>';
}

function macroRotationQuickHtml(rotations, language, helpers) {
  if (!rotations.length) return '';
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const buttons = rotations.map(rotation => {
    const id = esc(rotation.id);
    const label = rotation.name || t('Без названия');
    return '<button type="button" class="macro-quick-pick' + (rotation.enabled ? ' active' : '') + '" data-macro-rotation-select="' + id + '" aria-pressed="' + (rotation.enabled ? 'true' : 'false') + '" title="' + esc(label) + '">' +
      '<span class="macro-quick-name">' + esc(label) + '</span>' +
      '<kbd class="macro-quick-key">' + esc(macroKeyLabel(rotation.trigger, language)) + '</kbd>' +
    '</button>';
  }).join('');
  return '<div class="macro-quick" data-macro-quick>' +
    '<span class="section-label">' + esc(t('Быстрый выбор ротации')) + '</span>' +
    '<div class="macro-quick-list">' + buttons + '</div>' +
  '</div>';
}

function macroActiveMeta(macros, language) {
  const active = (macros.spammer.enabled ? 1 : 0) + macros.rotations.filter(rotation => rotation.enabled).length + (macros.clicker && macros.clicker.enabled ? 1 : 0);
  return active ? translate('Активно', language) + ': ' + active : translate('Выключено', language);
}

function macroClickerCardHtml(clicker, language, helpers) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const rawRecording = helpers.recording && typeof helpers.recording === 'object' ? helpers.recording : null;
  const recording = {
    recording: rawRecording ? rawRecording.recording === true : false,
    count: rawRecording ? Math.max(0, Math.trunc(Number(rawRecording.count) || 0)) : 0
  };
  const clickCount = clicker.clicks.length;
  const activePreset = clicker.presets.find(preset => preset.id === clicker.activePresetId) || null;
  const activeName = activePreset && JSON.stringify(activePreset.clicks) === JSON.stringify(clicker.clicks)
    ? (activePreset.name || t('Без названия'))
    : '';
  const status = recording.recording
    ? t('Идёт запись… Кликов:') + ' ' + recording.count
    : clickCount
      ? t('Запись сохранена:') + ' ' + clickCount + ' ' + t('кликов') + (activeName ? ' · ' + activeName : '')
      : t('Кликов пока нет');
  const recordLabel = recording.recording ? t('Остановить запись') : t('Начать запись');
  const saveDisabled = !clickCount || recording.recording;
  const untilStopped = clicker.repeats === 0;
  return '<div class="macro-card">' +
    '<label class="settings-toggle macro-enable"><input type="checkbox" data-clicker-enabled' + (clicker.enabled ? ' checked' : '') + '>' +
      '<span><b>' + esc(t('Запись кликов')) + '</b><small>' + esc(t('Записывает клики мыши по горячей клавише и повторяет их в тех же местах с заданной задержкой.')) + '</small></span></label>' +
    '<div class="macro-controls">' +
      '<label class="field"><span>' + esc(t('Горячая клавиша записи')) + '</span><select data-clicker-record-key>' + macroTriggerOptions(clicker.recordKey, language) + '</select></label>' +
      '<label class="field"><span>' + esc(t('Горячая клавиша запуска')) + '</span><select data-clicker-play-key>' + macroTriggerOptions(clicker.playKey, language) + '</select></label>' +
      '<label class="field"><span>' + esc(t('Задержка между кликами, мс')) + '</span><input type="number" min="' + MIN_CLICKER_DELAY + '" max="' + MAX_CLICKER_DELAY + '" step="10" data-clicker-delay value="' + clicker.delayMs + '"></label>' +
      '<label class="field"><span>' + esc(t('Повторы (0 — бесконечно)')) + '</span><input type="number" min="' + MIN_CLICKER_REPEATS + '" max="' + MAX_CLICKER_REPEATS + '" step="1" data-clicker-repeats value="' + clicker.repeats + '"' + (untilStopped ? ' disabled' : '') + '></label>' +
      '<div class="field clicker-until-field"><button class="btn small clicker-until-toggle" type="button" data-clicker-until-stopped aria-pressed="' + (untilStopped ? 'true' : 'false') + '" title="' + esc(t('Первое нажатие клавиши запуска — старт, повторное — стоп')) + '">' + esc(t('Пока не выключишь')) + '</button></div>' +
    '</div>' +
    '<div class="macro-section-head">' +
      '<span class="muted macro-hint" data-clicker-status>' + esc(status) + '</span>' +
      '<div class="macro-rotation-actions">' +
        '<button class="btn small" type="button" data-clicker-record-toggle' + (clicker.enabled ? '' : ' disabled') + '>' + esc(recordLabel) + '</button>' +
        '<button class="btn small" type="button" data-clicker-save' + (saveDisabled ? ' disabled' : '') + '>' + esc(t('Сохранить запись')) + '</button>' +
        '<button class="btn small danger" type="button" data-clicker-clear' + (clickCount ? '' : ' disabled') + '>' + esc(t('Очистить')) + '</button>' +
      '</div>' +
    '</div>' +
    macroClickerPresetsHtml(clicker, language, helpers) +
    '<p class="muted macro-hint">' + esc(t('Нажмите горячую клавишу записи, кликните по экрану в нужных местах и нажмите её снова — запись сохранится. Воспроизведение — по горячей клавише запуска, пока активно окно Albion Online; повторы: 1 — один проход, 0 — бесконечно, повторное нажатие клавиши запуска останавливает. В режиме «Пока не выключишь» клики повторяются бесконечно, пока не нажать клавишу запуска ещё раз (или кнопку записи/остановки).')) + '</p>' +
    '</div>';
}

function macrosPanelInner(macros, language, helpers) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const spammer = macros.spammer;
  const clicker = macros.clicker;
  const rotationRows = macros.rotations.map(rotation => {
    const id = esc(rotation.id);
    return '<div class="macro-rotation" data-macro-rotation="' + id + '">' +
      '<div class="macro-rotation-copy"><b>' + esc(rotation.name || t('Без названия')) + '</b><small>' + esc(macroRotationSummary(rotation, language)) + '</small></div>' +
      '<div class="macro-rotation-actions">' +
        '<label class="macro-inline-toggle"><input type="checkbox" data-macro-rotation-enabled="' + id + '"' + (rotation.enabled ? ' checked' : '') + '><span>' + esc(t('Включена')) + '</span></label>' +
        '<button class="btn small" type="button" data-macro-edit="' + id + '">' + I('edit') + esc(t('Изменить')) + '</button>' +
        '<button class="btn small danger" type="button" data-macro-delete="' + id + '">' + I('trash') + esc(t('Удалить')) + '</button>' +
      '</div>' +
      '</div>';
  }).join('');
  return '<div class="macro-panel-body">' +
    '<div class="notice macro-warning">' + esc(t('Спамер и авто-ротации могут считаться читом. Возможна блокировка аккаунта. Используя их, вы берёте всю ответственность на себя.')) + '</div>' +
    '<div class="macro-card">' +
      '<label class="settings-toggle macro-enable"><input type="checkbox" data-setting-spammer' + (spammer.enabled ? ' checked' : '') + '>' +
        '<span><b>' + esc(t('Q-спамер')) + '</b><small>' + esc(t('Автоматически нажимает Q, пока зажата горячая клавиша или включён переключатель.')) + '</small></span></label>' +
      '<div class="macro-controls">' +
        '<label class="field"><span>' + esc(t('Горячая клавиша')) + '</span><select data-macro-spammer-trigger>' + macroTriggerOptions(spammer.trigger, language) + '</select></label>' +
        '<label class="field"><span>' + esc(t('Режим')) + '</span><select data-macro-spammer-mode>' + macroModeOptions(spammer.mode, MACRO_SPAMMER_MODES, language) + '</select></label>' +
        '<label class="field"><span>' + esc(t('Интервал, мс')) + '</span><input type="number" min="' + MIN_SPAM_INTERVAL + '" max="' + MAX_SPAM_INTERVAL + '" step="5" data-macro-spammer-interval value="' + spammer.intervalMs + '"></label>' +
      '</div>' +
    '</div>' +
    macroClickerCardHtml(clicker, language, helpers) +
    '<div class="macro-section-head"><div class="panel-title">' + I('target') + esc(t('Свои ротации')) + '</div>' +
      '<button class="btn small" type="button" data-macro-new>' + I('plus') + esc(t('Создать ротацию')) + '</button></div>' +
    macroRotationQuickHtml(macros.rotations, language, helpers) +
    '<div class="macro-rotations">' + (rotationRows || '<div class="empty macro-empty">' + esc(t('Ротаций пока нет.')) + '</div>') + '</div>' +
    '<p class="muted macro-hint">' + esc(t('Горячие клавиши срабатывают только когда окно Albion Online активно. Клавиши отправляются через системный ввод Windows.')) + '</p>' +
  '</div>';
}

export function macrosPanelBody(raw, language = 'ru', helpers = {}) {
  const macros = normalizeMacros(raw);
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const meta = macroActiveMeta(macros, language);
  return '<summary class="panel-head settings-summary"><div class="panel-title">' + I('swords') + esc(t('Спамер и ротации')) + '</div>' +
    '<div class="panel-tools settings-summary-tools"><span class="settings-summary-meta">' + esc(meta) + '</span><span class="settings-chevron" aria-hidden="true">' + I('down') + '</span></div></summary>' +
    macrosPanelInner(macros, language, helpers);
}

export function macrosViewBody(raw, language = 'ru', helpers = {}) {
  const macros = normalizeMacros(raw);
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const meta = macroActiveMeta(macros, language);
  return '<section class="panel macros-panel" id="macros-panel">' +
    '<div class="panel-head"><div class="panel-title">' + I('script') + esc(t('Скрипты')) + '</div>' +
    '<div class="panel-tools"><span class="settings-summary-meta">' + esc(meta) + '</span></div></div>' +
    macrosPanelInner(macros, language, helpers) +
    '</section>';
}

export function nextMacroTrigger(macros, excludeId = '') {
  const safe = normalizeMacros(macros);
  const used = new Set([safe.spammer.trigger, safe.clicker.recordKey, safe.clicker.playKey]);
  for (const rotation of safe.rotations) if (rotation.id !== excludeId) used.add(rotation.trigger);
  const preferred = [
    ...Array.from({ length: 12 }, (_, index) => 'F' + (index + 1)),
    ...MACRO_TRIGGERS
  ];
  return preferred.find(key => !used.has(key)) || 'F1';
}
