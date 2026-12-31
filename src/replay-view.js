import { translate, normalizeLanguage, localeOf } from './i18n.js';

export const REPLAY_FPS = Object.freeze([120, 60, 30, 15]);
export const REPLAY_RESOLUTIONS = Object.freeze([1080, 720, 480]);
export const REPLAY_DURATIONS = Object.freeze([300, 180, 60, 30]);
export const REPLAY_HOTKEYS = Object.freeze(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12']);
export const REPLAY_CAPTURE_MODES = Object.freeze(['window', 'screen']);
export const HOTKEY_MODIFIER_ORDER = Object.freeze(['Ctrl', 'Alt', 'Shift']);
export const REPLAY_HOTKEY_FUNCTION_KEYS = Object.freeze(Array.from({ length: 12 }, (_, index) => 'F' + (index + 1)));
export const REPLAY_HOTKEY_NAMED_KEYS = Object.freeze({ Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Space: 'Space' });
export const REPLAY_HOTKEY_KEYS = Object.freeze([
  ...REPLAY_HOTKEY_FUNCTION_KEYS,
  ...Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index)),
  ...Array.from('0123456789'),
  ...Object.values(REPLAY_HOTKEY_NAMED_KEYS)
]);
export const REPLAY_RATES = Object.freeze([0.5, 1, 1.25, 1.5, 2]);
export const REPLAY_VOLUME_MIN = 0;
export const REPLAY_VOLUME_MAX = 200;
export const REPLAY_DURATION_LABELS = Object.freeze({ 300: '5 минут', 180: '3 минуты', 60: '1 минута', 30: '30 секунд' });
export const REPLAY_DEFAULT_SETTINGS = Object.freeze({
  fps: 60,
  resolution: 720,
  durationSec: 60,
  outputDir: '',
  audioOutput: 'default',
  audioInput: 'none',
  gameVolume: 100,
  micVolume: 100,
  hotkey: 'F10',
  captureMode: 'window',
  autoStart: false,
  recordWithoutAlbion: false
});

const HOTKEY_MAX_LENGTH = 64;
const HOTKEY_MODIFIER_ALIASES = Object.freeze({ CTRL: 'Ctrl', CONTROL: 'Ctrl', ALT: 'Alt', SHIFT: 'Shift' });
const HOTKEY_NAMED_KEY_TOKENS = Object.freeze({ INSERT: 'Insert', DELETE: 'Delete', HOME: 'Home', END: 'End', PAGEUP: 'PageUp', PAGEDOWN: 'PageDown', SPACE: 'Space' });
const EVENT_MODIFIER_KEYS = Object.freeze(['Control', 'Alt', 'Shift', 'Meta', 'OS', 'AltGraph']);
const EVENT_MODIFIER_CODES = Object.freeze(['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);
const EVENT_META_KEYS = Object.freeze(['Meta', 'OS', 'Win']);
const EVENT_META_CODES = Object.freeze(['MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']);
const EVENT_CODE_NAMES = Object.freeze({
  Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Space: 'Space',
  Numpad0: '0', Numpad1: '1', Numpad2: '2', Numpad3: '3', Numpad4: '4', Numpad5: '5', Numpad6: '6', Numpad7: '7', Numpad8: '8', Numpad9: '9'
});
const EVENT_KEY_NAMES = Object.freeze({ ' ': 'Space', Spacebar: 'Space', Space: 'Space', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' });
const REPLAY_HOTKEY_ERROR_LABELS = Object.freeze({
  win: 'Win не поддерживается, используйте Ctrl, Alt или Shift',
  needs_modifier: 'Для обычных клавиш добавьте Ctrl, Alt или Shift',
  unsupported: 'Эта клавиша не поддерживается'
});

function parseReplayHotkeyToken(token) {
  if (HOTKEY_NAMED_KEY_TOKENS[token]) return HOTKEY_NAMED_KEY_TOKENS[token];
  if (REPLAY_HOTKEY_FUNCTION_KEYS.includes(token)) return token;
  if (/^[A-Z0-9]$/.test(token)) return token;
  return '';
}

export function normalizeReplayHotkey(value) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!clean || clean.length > HOTKEY_MAX_LENGTH) return '';
  const segments = clean.split('+');
  const modifiers = new Set();
  let key = '';
  for (const segment of segments) {
    const token = segment.trim().toUpperCase();
    if (!token) return '';
    const modifier = HOTKEY_MODIFIER_ALIASES[token];
    if (modifier) {
      if (key || modifiers.has(modifier)) return '';
      modifiers.add(modifier);
      continue;
    }
    if (key) return '';
    const normalized = parseReplayHotkeyToken(token);
    if (!normalized) return '';
    key = normalized;
  }
  if (!key) return '';
  if (!REPLAY_HOTKEY_FUNCTION_KEYS.includes(key) && modifiers.size === 0) return '';
  return HOTKEY_MODIFIER_ORDER.filter(modifier => modifiers.has(modifier)).concat(key).join('+');
}

function replayHotkeyEventKey(event) {
  const code = typeof event?.code === 'string' ? event.code : '';
  const key = typeof event?.key === 'string' ? event.key : '';
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  if (EVENT_CODE_NAMES[code]) return EVENT_CODE_NAMES[code];
  if (/^F([1-9]|1[0-2])$/.test(key)) return key;
  if (/^[a-zA-Z0-9]$/.test(key)) return key.toUpperCase();
  return EVENT_KEY_NAMES[key] || '';
}

function replayHotkeyEventIsEscape(event) {
  return event?.key === 'Escape' || event?.key === 'Esc' || event?.code === 'Escape';
}

function replayHotkeyEventIsModifierOnly(event) {
  const key = typeof event?.key === 'string' ? event.key : '';
  const code = typeof event?.code === 'string' ? event.code : '';
  if (EVENT_MODIFIER_KEYS.includes(key) || EVENT_MODIFIER_CODES.includes(code)) return true;
  return !key && !code;
}

export function replayHotkeyFromEvent(event) {
  if (!event || typeof event !== 'object') return { ok: false, error: 'unsupported' };
  if (event.repeat === true) return { ok: false, error: 'repeat' };
  if (replayHotkeyEventIsEscape(event)) return { ok: false, error: 'cancel' };
  if (event.metaKey === true || EVENT_META_KEYS.includes(event.key) || EVENT_META_CODES.includes(event.code)) return { ok: false, error: 'win' };
  if (replayHotkeyEventIsModifierOnly(event)) return { ok: false, error: 'pending' };
  const key = replayHotkeyEventKey(event);
  if (!key || !REPLAY_HOTKEY_KEYS.includes(key)) return { ok: false, error: 'unsupported' };
  const modifiers = HOTKEY_MODIFIER_ORDER.filter(modifier => {
    if (modifier === 'Ctrl') return event.ctrlKey === true;
    if (modifier === 'Alt') return event.altKey === true;
    return event.shiftKey === true;
  });
  if (!REPLAY_HOTKEY_FUNCTION_KEYS.includes(key) && modifiers.length === 0) return { ok: false, error: 'needs_modifier' };
  return { ok: true, hotkey: modifiers.concat(key).join('+') };
}

export function replayHotkeyErrorText(error, language = 'ru') {
  const label = REPLAY_HOTKEY_ERROR_LABELS[String(error || '')];
  return label ? translate(label, normalizeLanguage(language)) : '';
}

const REPLAY_REASON_LABELS = Object.freeze({
  host_missing: 'Модуль откатов replay-host.exe не найден',
  host_failed: 'Не удалось запустить модуль откатов',
  host_exited: 'Модуль откатов завершил работу',
  host_timeout: 'Модуль откатов не отвечает',
  disposed: 'Служба откатов остановлена',
  host_unavailable: 'Модуль откатов недоступен'
});

const defaultEsc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const noIcon = () => '';

function replayNumber(value, list, fallback) {
  const number = Number(value);
  return list.includes(number) ? number : fallback;
}

function replayVolume(value, fallback = 100) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(REPLAY_VOLUME_MIN, Math.min(REPLAY_VOLUME_MAX, Math.round(number)));
}

export function normalizeReplaySettings(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const outputDir = typeof source.outputDir === 'string' ? source.outputDir.trim() : '';
  const audioOutput = typeof source.audioOutput === 'string' && source.audioOutput.trim() ? source.audioOutput.trim() : REPLAY_DEFAULT_SETTINGS.audioOutput;
  const audioInput = typeof source.audioInput === 'string' && source.audioInput.trim() ? source.audioInput.trim() : REPLAY_DEFAULT_SETTINGS.audioInput;
  const cleanCaptureMode = typeof source.captureMode === 'string' ? source.captureMode.replace(/[\u0000-\u001f\u007f]/g, '').trim().toLowerCase() : '';
  const captureMode = REPLAY_CAPTURE_MODES.includes(cleanCaptureMode) ? cleanCaptureMode : REPLAY_DEFAULT_SETTINGS.captureMode;
  const autoStart = typeof source.autoStart === 'boolean' ? source.autoStart : REPLAY_DEFAULT_SETTINGS.autoStart;
  const recordWithoutAlbion = typeof source.recordWithoutAlbion === 'boolean' ? source.recordWithoutAlbion : REPLAY_DEFAULT_SETTINGS.recordWithoutAlbion;
  return {
    fps: replayNumber(source.fps, REPLAY_FPS, REPLAY_DEFAULT_SETTINGS.fps),
    resolution: replayNumber(source.resolution, REPLAY_RESOLUTIONS, REPLAY_DEFAULT_SETTINGS.resolution),
    durationSec: replayNumber(source.durationSec, REPLAY_DURATIONS, REPLAY_DEFAULT_SETTINGS.durationSec),
    outputDir,
    audioOutput,
    audioInput,
    gameVolume: replayVolume(source.gameVolume, REPLAY_DEFAULT_SETTINGS.gameVolume),
    micVolume: replayVolume(source.micVolume, REPLAY_DEFAULT_SETTINGS.micVolume),
    hotkey: normalizeReplayHotkey(source.hotkey) || REPLAY_DEFAULT_SETTINGS.hotkey,
    captureMode,
    autoStart,
    recordWithoutAlbion
  };
}

export function replayActive(state) {
  return state?.running === true || state?.status === 'running' || state?.status === 'starting';
}

export function replayStatusInfo(state) {
  if (state && state.available === false) return { tone: 'error', label: 'Откаты недоступны' };
  const status = String(state?.status || '');
  if (status === 'error' || state?.lastError) return { tone: 'error', label: 'Ошибка откатов', active: replayActive(state) };
  if (replayActive(state)) return { tone: 'ok', label: 'Откаты включены', active: true };
  return { tone: 'idle', label: 'Откаты выключены', active: false };
}

export function replayClipDuration(clip) {
  const ms = Number(clip?.durationMs);
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0;
}

export function formatReplayClock(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = Math.floor(total % 60);
  const ss = String(secs).padStart(2, '0');
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + ss : minutes + ':' + ss;
}

export function formatReplaySeconds(value, language = 'ru') {
  const number = Math.max(0, Number(value) || 0);
  return number.toLocaleString(localeOf(language), { maximumFractionDigits: 1 }) + ' ' + translate('с', normalizeLanguage(language));
}

export function formatReplayBytes(bytes, language = 'ru') {
  const lang = normalizeLanguage(language);
  const size = Math.max(0, Number(bytes) || 0);
  if (size < 1024) return Math.round(size) + ' ' + translate('Б', lang);
  if (size < 1048576) return (size / 1024).toLocaleString(localeOf(lang), { maximumFractionDigits: 1 }) + ' ' + translate('КБ', lang);
  return (size / 1048576).toLocaleString(localeOf(lang), { maximumFractionDigits: 1 }) + ' ' + translate('МБ', lang);
}

export function formatReplayDate(value, language = 'ru') {
  if (value === null || value === undefined || value === '') return '';
  const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString(localeOf(normalizeLanguage(language)), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function replayClipQuality(clip) {
  const width = Number(clip?.width) || 0;
  const height = Number(clip?.height) || 0;
  const fps = Number(clip?.fps) || 0;
  const parts = [];
  if (width > 0 && height > 0) parts.push(width + '×' + height);
  if (fps > 0) parts.push(fps + ' FPS');
  return parts.join(' · ');
}

export function replayClipUrl(clip) {
  const url = typeof clip?.url === 'string' ? clip.url.trim() : '';
  if (url) return url;
  return '/api/replay/clips/' + encodeURIComponent(String(clip?.id ?? '')) + '/file';
}

export function replayLastSavedText(lastSaved, language = 'ru') {
  if (lastSaved === null || lastSaved === undefined || lastSaved === '') return '';
  if (typeof lastSaved === 'object') {
    const name = typeof lastSaved.fileName === 'string' ? lastSaved.fileName : '';
    const date = formatReplayDate(lastSaved.createdAt || lastSaved.savedAt || lastSaved.time, language);
    return [name, date].filter(Boolean).join(' · ');
  }
  const date = formatReplayDate(lastSaved, language);
  return date || String(lastSaved);
}

export function replayBufferText(state, language = 'ru') {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  if (state && state.available === false) return '—';
  if (!replayActive(state)) return t('Буфер не активен');
  const seconds = Math.max(0, Math.round(Number(state?.bufferSeconds) || 0));
  const label = state?.bufferReady ? t('Буфер готов') : t('Буфер заполняется');
  return label + ' · ' + seconds + ' ' + t('с');
}

function replayDeviceOptions(items, selected, language, noneLabel = '') {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const list = Array.isArray(items) ? items : [];
  const value = String(selected ?? '');
  const out = [];
  let matched = false;
  if (noneLabel) {
    const none = value === 'none' || value === '';
    if (none) matched = true;
    out.push('<option value="none"' + (none ? ' selected' : '') + '>' + defaultEsc(t(noneLabel)) + '</option>');
  } else {
    const hasDefault = list.some(item => String(item?.id ?? '') === 'default');
    const isDefault = value === 'default' || value === '';
    if (isDefault) matched = true;
    if (!hasDefault) out.push('<option value="default"' + (isDefault ? ' selected' : '') + '>' + defaultEsc(t('Устройство по умолчанию')) + '</option>');
  }
  for (const item of list) {
    const id = String(item?.id ?? '');
    if (!id) continue;
    const label = String(item?.name || id);
    const isSelected = id === value;
    if (isSelected) matched = true;
    out.push('<option value="' + defaultEsc(id) + '"' + (isSelected ? ' selected' : '') + '>' + defaultEsc(label) + (item?.isDefault ? ' (' + defaultEsc(t('по умолчанию')) + ')' : '') + '</option>');
  }
  if (!matched && value && !(noneLabel && value === 'none')) out.push('<option value="' + defaultEsc(value) + '" selected>' + defaultEsc(value) + '</option>');
  return out.join('');
}

export function replayStatusBody(state, ui = {}, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const settings = normalizeReplaySettings(state?.settings || {});
  const available = state?.available !== false;
  const active = replayActive(state);
  const info = replayStatusInfo(state);
  const busy = Boolean(ui?.busy);
  const loading = ui?.loading === true;
  const reasonRaw = typeof state?.reason === 'string' ? state.reason.trim() : '';
  const reason = REPLAY_REASON_LABELS[reasonRaw] ? t(REPLAY_REASON_LABELS[reasonRaw]) : (/^[a-z][a-z0-9_]*$/i.test(reasonRaw) ? (state?.lastError ? String(state.lastError) : '') : reasonRaw);
  const screenMode = settings.captureMode === 'screen';
  const fallbackScreen = !screenMode && settings.recordWithoutAlbion === true && available && !state?.windowFound;
  const windowTitle = typeof state?.windowTitle === 'string' ? state.windowTitle.trim() : '';
  const screenLabel = t('Весь экран');
  const windowLabel = (screenMode || fallbackScreen) ? t('Источник записи') : t('Окно Albion');
  const windowText = !available
    ? '—'
    : screenMode
      ? screenLabel + (windowTitle && windowTitle !== 'Весь экран' && windowTitle !== screenLabel ? ' · ' + windowTitle : '')
      : state?.windowFound
        ? t('Окно Albion найдено') + (windowTitle ? ' · ' + windowTitle : '')
        : fallbackScreen
          ? screenLabel + ' · ' + t('Окно Albion не найдено')
          : t('Окно Albion не найдено');
  const lastSaved = replayLastSavedText(state?.lastSaved, lang);
  const encoder = typeof state?.encoder === 'string' ? state.encoder.trim() : '';
  const lastError = state?.lastError ? String(state.lastError) : '';
  const badgeIcon = info.tone === 'ok' ? 'check' : info.tone === 'error' ? 'close' : 'clock';
  const unavailable = available ? '' : '<div class="notice replay-unavailable"><b>' + esc(t('Откаты недоступны')) + '</b>' + (reason ? '<span>' + esc(reason) + '</span>' : '') + '</div>';
  const toggleDisabled = (!available || busy || loading) ? ' disabled' : '';
  const toggleButton = '<button class="btn ' + (active ? 'danger' : 'primary') + '" type="button" data-action="replay-toggle" data-replay-toggle' + toggleDisabled + '>' +
    I(active ? 'pause' : 'play') + '<span>' + esc(t(active ? 'Остановить' : 'Включить откаты')) + '</span></button>';
  const saveDisabled = (!available || !active || busy || loading) ? ' disabled' : '';
  const saveTitle = (!active && available) ? ' title="' + esc(t('Сначала включите откаты')) + '"' : '';
  const saveButton = '<button class="btn" type="button" data-action="replay-save-clip" data-replay-save' + saveDisabled + saveTitle + '>' +
    I('save') + '<span>' + esc(t('Сохранить откат')) + '</span></button>';
  const refreshButton = '<button class="btn icon-btn" type="button" data-action="replay-refresh" title="' + esc(t('Обновить')) + '" aria-label="' + esc(t('Обновить')) + '"' + (loading ? ' disabled' : '') + '>' + I('refresh') + '</button>';
  const params = settings.fps + ' FPS · ' + settings.resolution + 'p · ' + formatReplayClock(settings.durationSec);
  const lastRow = lastSaved ? '<div class="replay-last-saved">' + I('film') + '<span>' + esc(t('Последний клип')) + ':</span><b>' + esc(lastSaved) + '</b></div>' : '';
  const encoderRow = encoder ? '<div class="replay-encoder"><span class="muted">' + esc(t('Кодировщик')) + ':</span><b>' + esc(encoder) + '</b></div>' : '';
  const errorRow = lastError && available ? '<div class="notice replay-error"><b>' + esc(t('Ошибка откатов')) + '</b><span>' + esc(t(lastError)) + '</span></div>' : '';
  return '<section class="panel replay-status-card" data-replay-status-card>' +
    '<div class="panel-head">' +
      '<div class="panel-title">' + I('film') + '<span>' + esc(t('Откаты')) + '</span></div>' +
      '<div class="panel-tools"><span class="replay-badge replay-badge-' + info.tone + '" data-replay-badge>' + I(badgeIcon) + '<span>' + esc(t(info.label)) + '</span></span></div>' +
    '</div>' +
    '<div class="pad stack replay-status-body">' +
      unavailable +
      '<div class="replay-meta-grid">' +
        '<div class="replay-meta"><span>' + esc(t('Статус')) + '</span><b>' + esc(t(info.label)) + '</b></div>' +
        '<div class="replay-meta"><span>' + esc(windowLabel) + '</span><b>' + esc(windowText) + '</b></div>' +
        '<div class="replay-meta"><span>' + esc(t('Буфер')) + '</span><b data-replay-buffer>' + esc(replayBufferText(state, lang)) + '</b></div>' +
        '<div class="replay-meta"><span>' + esc(t('Параметры')) + '</span><b>' + esc(params) + '</b></div>' +
      '</div>' +
      '<div class="replay-hotkey-row">' + I('play') + '<span>' + esc(t('Сохранить последние')) + ' ' + esc(String(settings.durationSec)) + ' ' + esc(t('с')) + ':</span><kbd class="replay-kbd">' + esc(settings.hotkey) + '</kbd></div>' +
      lastRow + encoderRow + errorRow +
      '<div class="replay-status-actions">' + toggleButton + saveButton + refreshButton + '</div>' +
    '</div>' +
  '</section>';
}

export function replaySettingsBody(state, draft, language = 'ru', helpers = {}, ui = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const settings = normalizeReplaySettings(draft || state?.settings || {});
  const available = state?.available !== false;
  const active = replayActive(state);
  const busy = Boolean(ui?.busy);
  const dirty = ui?.dirty === true;
  const devices = state?.devices && typeof state.devices === 'object' ? state.devices : {};
  const outputs = Array.isArray(devices.outputs) ? devices.outputs : [];
  const inputs = Array.isArray(devices.inputs) ? devices.inputs : [];
  const disabled = (!available || busy) ? ' disabled' : '';
  const option = (value, selected, label) => '<option value="' + esc(String(value)) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
  const fpsOptions = REPLAY_FPS.map(value => option(value, settings.fps, value + ' FPS')).join('');
  const resolutionOptions = REPLAY_RESOLUTIONS.map(value => option(value, settings.resolution, value + 'p')).join('');
  const durationOptions = REPLAY_DURATIONS.map(value => option(value, settings.durationSec, t(REPLAY_DURATION_LABELS[value]))).join('');
  const captureModeOptions = [
    option('window', settings.captureMode, t('Только окно Albion')),
    option('screen', settings.captureMode, t('Весь экран'))
  ].join('');
  const hotkeyCapture = ui?.hotkeyCapture && typeof ui.hotkeyCapture === 'object' ? ui.hotkeyCapture : {};
  const capturing = hotkeyCapture.active === true;
  const hotkeyError = capturing ? replayHotkeyErrorText(hotkeyCapture.error, lang) : '';
  const hotkeyButtonLabel = capturing ? t('Нажмите клавишу или комбинацию…') : t('Выбрать');
  const hotkeyField = '<div class="field replay-hotkey-field">' +
      '<span>' + esc(t('Горячая клавиша')) + '</span>' +
      '<div class="replay-hotkey-control' + (capturing ? ' capturing' : '') + '">' +
        '<kbd class="replay-kbd replay-hotkey-value' + (capturing ? ' capturing' : '') + '" data-replay-hotkey-value>' + esc(settings.hotkey) + '</kbd>' +
        '<button class="btn replay-hotkey-btn' + (capturing ? ' capturing' : '') + '" type="button" data-action="replay-capture-hotkey" aria-pressed="' + (capturing ? 'true' : 'false') + '"' + (capturing ? '' : disabled) + '>' + esc(hotkeyButtonLabel) + '</button>' +
      '</div>' +
      '<div class="replay-hotkey-hint" data-replay-hotkey-hint' + (capturing ? '' : ' hidden') + '>' + esc(t('Нажмите нужную клавишу или комбинацию. Esc — отмена.')) + '</div>' +
      '<div class="replay-hotkey-error" data-replay-hotkey-error role="alert"' + (hotkeyError ? '' : ' hidden') + '>' + esc(hotkeyError) + '</div>' +
    '</div>';
  const outputOptions = replayDeviceOptions(outputs, settings.audioOutput, lang);
  const inputOptions = replayDeviceOptions(inputs, settings.audioInput, lang, 'Без микрофона');
  const volumeRow = (key, label, value) =>
    '<label class="replay-volume-row"><span>' + esc(t(label)) + '</span>' +
      '<input type="range" min="' + REPLAY_VOLUME_MIN + '" max="' + REPLAY_VOLUME_MAX + '" step="5" value="' + esc(String(value)) + '" data-replay-setting="' + key + '" data-replay-range aria-label="' + esc(t(label)) + '"' + disabled + '>' +
      '<output data-replay-volume-out="' + key + '">' + esc(String(value)) + '%</output></label>';
  const restartNote = active
    ? '<div class="notice replay-restart-note">' + I('refresh') + '<span>' + esc(t('Изменение источника записи, FPS, разрешения или длительности при включённых откатах перезапустит буфер.')) + '</span></div>'
    : '';
  const checkRow = (key, title, hint, checked) =>
    '<label class="settings-toggle replay-option">' +
      '<input type="checkbox" data-replay-setting="' + key + '"' + (checked ? ' checked' : '') + disabled + '>' +
      '<span><b>' + esc(t(title)) + '</b><small>' + esc(t(hint)) + '</small></span>' +
    '</label>';
  return '<section class="panel replay-settings-panel" id="replay-settings-panel">' +
    '<div class="panel-head">' +
      '<div class="panel-title">' + I('settings') + '<span>' + esc(t('Настройки откатов')) + '</span></div>' +
      '<div class="panel-tools"><span class="muted replay-dirty" data-replay-dirty' + (dirty ? '' : ' hidden') + '>' + esc(t('Есть несохранённые изменения')) + '</span></div>' +
    '</div>' +
    '<div class="pad stack replay-settings-body">' +
      restartNote +
      '<div class="form-grid replay-settings-grid">' +
        '<label class="field"><span>' + esc(t('Что записывать')) + '</span><select data-replay-setting="captureMode" aria-label="' + esc(t('Что записывать')) + '"' + disabled + '>' + captureModeOptions + '</select></label>' +
        '<label class="field"><span>' + esc(t('FPS')) + '</span><select data-replay-setting="fps" aria-label="' + esc(t('FPS')) + '"' + disabled + '>' + fpsOptions + '</select></label>' +
        '<label class="field"><span>' + esc(t('Разрешение')) + '</span><select data-replay-setting="resolution" aria-label="' + esc(t('Разрешение')) + '"' + disabled + '>' + resolutionOptions + '</select></label>' +
        '<label class="field"><span>' + esc(t('Длительность отката')) + '</span><select data-replay-setting="durationSec" aria-label="' + esc(t('Длительность отката')) + '"' + disabled + '>' + durationOptions + '</select></label>' +
        hotkeyField +
      '</div>' +
      '<div class="replay-folder-row">' +
        '<label class="field replay-folder-field"><span>' + esc(t('Папка сохранения')) + '</span>' +
          '<input type="text" data-replay-setting="outputDir" value="' + esc(settings.outputDir) + '" placeholder="' + esc(t('Папка для клипов')) + '" aria-label="' + esc(t('Папка сохранения')) + '" spellcheck="false" autocomplete="off"' + disabled + '></label>' +
        '<div class="replay-folder-actions">' +
          '<button class="btn" type="button" data-action="replay-choose-folder" data-replay-folder-action' + disabled + '>' + I('folder') + '<span>' + esc(t('Выбрать папку')) + '</span></button>' +
          '<button class="btn" type="button" data-action="replay-open-folder" data-replay-folder-action' + disabled + '>' + I('folder') + '<span>' + esc(t('Открыть папку')) + '</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="form-grid replay-audio-grid">' +
        '<label class="field"><span>' + esc(t('Звук игры (устройство вывода)')) + '</span><select data-replay-setting="audioOutput" aria-label="' + esc(t('Звук игры (устройство вывода)')) + '"' + disabled + '>' + outputOptions + '</select></label>' +
        '<label class="field"><span>' + esc(t('Микрофон')) + '</span><select data-replay-setting="audioInput" aria-label="' + esc(t('Микрофон')) + '"' + disabled + '>' + inputOptions + '</select></label>' +
      '</div>' +
      '<div class="replay-volumes">' +
        volumeRow('gameVolume', 'Громкость игры', settings.gameVolume) +
        volumeRow('micVolume', 'Громкость микрофона', settings.micVolume) +
      '</div>' +
      '<div class="replay-options">' +
        checkRow('autoStart', 'Запускать откаты при запуске AO Liana', 'Откаты включатся автоматически при запуске приложения.', settings.autoStart) +
        checkRow('recordWithoutAlbion', 'Работать без открытого Albion', 'Если окно Albion не найдено, записывать весь экран.', settings.recordWithoutAlbion) +
      '</div>' +
      '<div class="replay-settings-actions">' +
        '<button class="btn primary" type="button" data-action="replay-save-settings" data-replay-save-settings' + ((!dirty || busy) ? ' disabled' : '') + '>' + I('check') + '<span>' + esc(t('Сохранить настройки')) + '</span></button>' +
      '</div>' +
    '</div>' +
  '</section>';
}

export function replayClipsBody(clips, selectedIds = [], language = 'ru', helpers = {}, ui = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const list = Array.isArray(clips) ? clips : [];
  const selected = new Set((selectedIds instanceof Set ? [...selectedIds] : Array.isArray(selectedIds) ? selectedIds : []).map(String));
  const busy = Boolean(ui?.busy);
  const selectedCount = list.filter(clip => selected.has(String(clip?.id))).length;
  const rows = list.map(clip => {
    const rawId = String(clip?.id ?? '');
    const id = esc(rawId);
    const name = String(clip?.fileName || t('Клип'));
    const isSelected = selected.has(rawId);
    const date = formatReplayDate(clip?.createdAt, lang);
    const duration = formatReplayClock(replayClipDuration(clip));
    const size = formatReplayBytes(clip?.sizeBytes, lang);
    const quality = replayClipQuality(clip);
    const noAudio = clip?.hasAudio === false;
    return '<article class="replay-clip' + (isSelected ? ' selected' : '') + '" data-replay-clip="' + id + '">' +
      '<label class="replay-clip-check" title="' + esc(t('Выбрать клип')) + '">' +
        '<input type="checkbox" data-replay-clip-check="' + id + '"' + (isSelected ? ' checked' : '') + ' aria-label="' + esc(t('Выбрать клип')) + '">' +
      '</label>' +
      '<div class="replay-clip-main">' +
        '<div class="replay-clip-name">' + I('film') + '<b title="' + esc(name) + '">' + esc(name) + '</b></div>' +
        '<div class="replay-clip-meta">' +
          (date ? '<span class="replay-chip">' + I('clock') + '<span>' + esc(date) + '</span></span>' : '') +
          '<span class="replay-chip">' + I('play') + '<span>' + esc(duration) + '</span></span>' +
          '<span class="replay-chip"><span>' + esc(size) + '</span></span>' +
          (quality ? '<span class="replay-chip"><span>' + esc(quality) + '</span></span>' : '') +
          (noAudio ? '<span class="replay-chip replay-chip-muted">' + I('mute') + '<span>' + esc(t('Без звука')) + '</span></span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="replay-clip-actions">' +
        '<button class="btn small primary" type="button" data-replay-play="' + id + '">' + I('play') + '<span>' + esc(t('Смотреть')) + '</span></button>' +
        '<button class="btn small" type="button" data-replay-trim-open="' + id + '">' + I('scissors') + '<span>' + esc(t('Монтаж')) + '</span></button>' +
        '<button class="btn small danger" type="button" data-replay-delete="' + id + '">' + I('trash') + '<span>' + esc(t('Удалить')) + '</span></button>' +
      '</div>' +
    '</article>';
  }).join('');
  const mergeDisabled = (selectedCount < 2 || busy) ? ' disabled' : '';
  const body = list.length
    ? '<div class="replay-clips-list">' + rows + '</div>'
    : '<div class="empty replay-empty">' + I('film') + '<b>' + esc(t('Клипов пока нет')) + '</b><p class="muted">' + esc(t('Нажмите «Сохранить откат» или горячую клавишу, чтобы сохранить клип.')) + '</p></div>';
  return '<section class="panel replay-gallery-panel" id="replay-clips-panel">' +
    '<div class="panel-head">' +
      '<div class="panel-title">' + I('film') + '<span>' + esc(t('Клипы')) + '</span>' + (list.length ? '<span class="replay-count">' + list.length + '</span>' : '') + '</div>' +
      '<div class="panel-tools"><button class="btn" type="button" data-action="replay-merge" data-replay-merge' + mergeDisabled + '>' + I('layers') + '<span data-replay-merge-label>' + esc(t('Склеить выбранные')) + ' (' + selectedCount + ')</span></button></div>' +
    '</div>' +
    '<div class="pad">' + body + '</div>' +
  '</section>';
}

function replayPlayerMarkup(clip, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const id = String(clip?.id ?? '');
  const url = replayClipUrl(clip);
  const duration = replayClipDuration(clip);
  const rateOptions = REPLAY_RATES.map(rate => '<option value="' + rate + '"' + (rate === 1 ? ' selected' : '') + '>' + rate + 'x</option>').join('');
  return '<div class="replay-player" data-replay-player data-replay-id="' + esc(id) + '">' +
    '<div class="replay-stage">' +
      '<video data-replay-video src="' + esc(url) + '" preload="metadata" playsinline></video>' +
      '<div class="replay-video-error" data-replay-video-error hidden></div>' +
    '</div>' +
    '<div class="replay-timeline" data-replay-timeline role="slider" tabindex="0" aria-label="' + esc(t('Позиция воспроизведения')) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">' +
      '<div class="replay-timeline-track">' +
        '<div class="replay-timeline-buffer" data-replay-buffer-bar></div>' +
        '<div class="replay-timeline-fill" data-replay-fill></div>' +
        '<span class="replay-timeline-thumb" data-replay-thumb></span>' +
      '</div>' +
    '</div>' +
    '<div class="replay-controls">' +
      '<button type="button" class="btn small icon-btn replay-play-toggle" data-replay-toggle title="' + esc(t('Воспроизвести')) + '" aria-label="' + esc(t('Воспроизвести')) + '">' +
        I('play', 'icon replay-icon-play') + I('pause', 'icon replay-icon-pause') +
      '</button>' +
      '<span class="replay-time"><b data-replay-current>' + formatReplayClock(0) + '</b> / <span data-replay-duration>' + formatReplayClock(duration) + '</span></span>' +
      '<div class="replay-volume">' +
        '<button type="button" class="btn small icon-btn replay-mute" data-replay-mute-btn title="' + esc(t('Звук')) + '" aria-label="' + esc(t('Звук')) + '">' +
          I('volume', 'icon replay-icon-volume') + I('mute', 'icon replay-icon-mute') +
        '</button>' +
        '<input type="range" min="0" max="100" step="1" value="100" data-replay-volume aria-label="' + esc(t('Громкость')) + '">' +
      '</div>' +
      '<label class="replay-speed"><span>' + esc(t('Скорость')) + '</span><select data-replay-rate aria-label="' + esc(t('Скорость')) + '">' + rateOptions + '</select></label>' +
      '<button type="button" class="btn small icon-btn replay-fullscreen" data-replay-fullscreen title="' + esc(t('Во весь экран')) + '" aria-label="' + esc(t('Во весь экран')) + '">' + I('expand') + '</button>' +
    '</div>' +
  '</div>';
}

export function replayPlayerModalBody(clip, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const id = esc(String(clip?.id ?? ''));
  return replayPlayerMarkup(clip, lang, helpers) +
    '<div class="replay-player-actions">' +
      '<button type="button" class="btn" data-replay-trim-open="' + id + '">' + I('scissors') + '<span>' + esc(t('Монтаж')) + '</span></button>' +
      '<button type="button" class="btn" data-action="close">' + '<span>' + esc(t('Закрыть')) + '</span></button>' +
    '</div>';
}

export function replayTrimCutsHtml(trim, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const cuts = Array.isArray(trim?.cuts) ? trim.cuts : [];
  if (!cuts.length) return '<div class="replay-cut-empty muted">' + esc(t('Вырезок звука нет')) + '</div>';
  return cuts.map((cut, index) =>
    '<div class="replay-cut" data-replay-cut="' + index + '">' +
      '<span class="replay-cut-range">' + I('mute') + '<b>' + esc(formatReplaySeconds(cut?.startSec, lang)) + '</b> — <b>' + esc(formatReplaySeconds(cut?.endSec, lang)) + '</b></span>' +
      '<button type="button" class="btn small icon-btn danger" data-replay-cut-remove="' + index + '" title="' + esc(t('Удалить вырезку')) + '" aria-label="' + esc(t('Удалить вырезку')) + '">' + I('trash') + '</button>' +
    '</div>').join('');
}

export function replayTrimCutStatusText(trim, language = 'ru') {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  if (trim?.pendingStart === null || trim?.pendingStart === undefined) return '';
  return t('Начало вырезки:') + ' ' + formatReplaySeconds(trim.pendingStart, lang) + ' · ' + t('Нажмите «Закончить вырезку текущим» на нужном моменте');
}

export function replayTrimModalBody(clip, trim, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const duration = replayClipDuration(clip);
  const clamp = value => Math.max(0, Math.min(duration, Number(value) || 0));
  const start = clamp(trim?.startSec);
  const end = clamp(trim?.endSec === undefined ? duration : trim.endSec);
  const length = Math.max(0, end - start);
  const mute = trim?.muteAudio === true;
  const pending = trim?.pendingStart !== null && trim?.pendingStart !== undefined;
  const round = value => String(Math.round(value * 100) / 100);
  return '<div class="replay-trim" data-replay-trim-panel>' +
    replayPlayerMarkup(clip, lang, helpers) +
    '<div class="replay-trim-panel">' +
      '<div class="replay-trim-range">' +
        '<div class="replay-trim-bound">' +
          '<label class="field"><span>' + esc(t('Начало, с')) + '</span>' +
            '<input type="number" min="0" max="' + round(duration) + '" step="0.1" value="' + round(start) + '" data-replay-bound="start" aria-label="' + esc(t('Начало, с')) + '"></label>' +
          '<button type="button" class="btn small" data-replay-trim-pick="start">' + esc(t('Взять текущее время')) + '</button>' +
        '</div>' +
        '<div class="replay-trim-bound">' +
          '<label class="field"><span>' + esc(t('Конец, с')) + '</span>' +
            '<input type="number" min="0" max="' + round(duration) + '" step="0.1" value="' + round(end) + '" data-replay-bound="end" aria-label="' + esc(t('Конец, с')) + '"></label>' +
          '<button type="button" class="btn small" data-replay-trim-pick="end">' + esc(t('Взять текущее время')) + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="replay-trim-length-row"><span class="muted">' + esc(t('Длительность обрезки')) + ':</span><b data-replay-trim-length>' + esc(formatReplaySeconds(length, lang)) + '</b></div>' +
      '<label class="settings-toggle replay-trim-mute">' +
        '<input type="checkbox" data-replay-mute' + (mute ? ' checked' : '') + '>' +
        '<span><b>' + esc(t('Убрать звук полностью')) + '</b><small>' + esc(t('Звук будет удалён из всего клипа.')) + '</small></span>' +
      '</label>' +
      '<div class="replay-cuts">' +
        '<div class="replay-cuts-head">' +
          '<span class="section-label">' + esc(t('Вырезки звука')) + '</span>' +
          '<div class="replay-cuts-actions">' +
            '<button type="button" class="btn small" data-replay-cut-start>' + I('mute') + '<span>' + esc(t('Начать вырезку с текущего')) + '</span></button>' +
            '<button type="button" class="btn small" data-replay-cut-end' + (pending ? '' : ' disabled') + '>' + I('mute') + '<span>' + esc(t('Закончить вырезку текущим')) + '</span></button>' +
          '</div>' +
        '</div>' +
        '<div class="replay-cuts-list" data-replay-cuts-list>' + replayTrimCutsHtml(trim, lang, helpers) + '</div>' +
        '<div class="replay-cut-status muted" data-replay-cut-status>' + esc(replayTrimCutStatusText(trim, lang)) + '</div>' +
        '<p class="muted replay-hint">' + esc(t('Вырезки задаются в секундах от начала клипа внутри выбранного диапазона: звук в этих местах будет убран.')) + '</p>' +
      '</div>' +
      '<div class="notice replay-error" data-replay-trim-error hidden></div>' +
      '<div class="modal-actions">' +
        '<button class="btn" type="button" data-action="close">' + esc(t('Отмена')) + '</button>' +
        '<button class="btn primary" type="submit" data-replay-trim-submit>' + esc(t('Обрезать и сохранить копию')) + '</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

export function replayDeleteModalBody(clip, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  return '<div class="stack replay-confirm">' +
    '<p>' + esc(t('Удалить клип')) + ' <b>' + esc(String(clip?.fileName || t('Клип'))) + '</b>?</p>' +
    '<p class="muted">' + esc(t('Файл будет удалён с диска. Отменить это действие нельзя.')) + '</p>' +
    '<div class="modal-actions">' +
      '<button class="btn" type="button" data-action="close">' + esc(t('Отмена')) + '</button>' +
      '<button class="btn danger" type="submit">' + esc(t('Удалить')) + '</button>' +
    '</div>' +
  '</div>';
}

export function replayViewBody(state, ui = {}, language = 'ru', helpers = {}) {
  const lang = normalizeLanguage(language);
  const t = value => translate(value, lang);
  const esc = typeof helpers.esc === 'function' ? helpers.esc : defaultEsc;
  const I = typeof helpers.I === 'function' ? helpers.I : noIcon;
  const heading = typeof helpers.heading === 'function'
    ? helpers.heading
    : (kicker, title, subtitle = '', actions = '') => '<div class="page-head"><div class="page-head-copy"><h1>' + title + '</h1>' + (subtitle ? '<p>' + subtitle + '</p>' : '') + '</div>' + (actions ? '<div class="panel-tools">' + actions + '</div>' : '') + '</div>';
  const title = t('Откаты');
  const subtitle = t('Клипы последних секунд боя: сохранить, посмотреть, обрезать и склеить.');
  const head = heading(t('Инструменты'), title, subtitle);
  if (!state) {
    const error = ui?.error ? String(ui.error) : '';
    return head + '<section class="panel replay-loading"><div class="pad">' +
      (error
        ? '<div class="notice replay-error"><b>' + esc(t(error)) + '</b></div><div class="replay-actions-row"><button class="btn primary" type="button" data-action="replay-refresh">' + I('refresh') + '<span>' + esc(t('Повторить')) + '</span></button></div>'
        : '<div class="empty">' + esc(t('Загрузка…')) + '</div>') +
    '</div></section>';
  }
  const draft = ui?.draft ? normalizeReplaySettings(ui.draft) : normalizeReplaySettings(state.settings || {});
  const clips = Array.isArray(ui?.clips) ? ui.clips : Array.isArray(state.clips) ? state.clips : [];
  const selected = ui?.selected instanceof Set ? [...ui.selected] : Array.isArray(ui?.selected) ? ui.selected : [];
  return head + '<div class="stack replay-layout">' +
    '<div id="replay-status">' + replayStatusBody(state, ui, lang, helpers) + '</div>' +
    '<div id="replay-settings">' + replaySettingsBody(state, draft, lang, helpers, ui) + '</div>' +
    '<div id="replay-gallery">' + replayClipsBody(clips, selected, lang, helpers, ui) + '</div>' +
  '</div>';
}
