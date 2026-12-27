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

export const MACRO_MODE_LABELS = Object.freeze({
  hold: 'Удержание',
  toggle: 'Переключатель',
  press: 'Нажатие'
});

export const DEFAULT_MACROS = Object.freeze({
  version: MACRO_VERSION,
  spammer: Object.freeze({ enabled: false, key: 'Q', trigger: 'F1', mode: 'hold', intervalMs: 50 }),
  rotations: Object.freeze([])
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
  const uniqueIds = new Set();
  for (let index = 0; index < rotations.length; index++) {
    if (uniqueIds.has(rotations[index].id)) rotations[index] = normalizeRotation({ ...rotations[index], id: '' }, index, uniqueIds);
    else uniqueIds.add(rotations[index].id);
  }
  return { version: MACRO_VERSION, spammer, rotations };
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
      '<label class="field"><span>' + esc(t('Название')) + '</span><input name="name" maxlength="40" required value="' + esc(rotation?.name || '') + '" placeholder="' + esc(t('Например, Комбо на луке')) + '"></label>' +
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

function macroActiveMeta(macros, language) {
  const active = (macros.spammer.enabled ? 1 : 0) + macros.rotations.filter(rotation => rotation.enabled).length;
  return active ? translate('Активно', language) + ': ' + active : translate('Выключено', language);
}

function macrosPanelInner(macros, language, helpers) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const spammer = macros.spammer;
  const rotationRows = macros.rotations.map(rotation => {
    const id = esc(rotation.id);
    return '<div class="macro-rotation">' +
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
    '<div class="macro-section-head"><div class="panel-title">' + I('target') + esc(t('Свои ротации')) + '</div>' +
      '<button class="btn small" type="button" data-macro-new>' + I('plus') + esc(t('Создать ротацию')) + '</button></div>' +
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
  const used = new Set([safe.spammer.trigger]);
  for (const rotation of safe.rotations) if (rotation.id !== excludeId) used.add(rotation.trigger);
  const preferred = [
    ...Array.from({ length: 12 }, (_, index) => 'F' + (index + 1)),
    ...MACRO_TRIGGERS
  ];
  return preferred.find(key => !used.has(key)) || 'F1';
}
