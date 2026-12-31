import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { translate } from '../src/i18n.js';
import {
  REPLAY_FPS, REPLAY_RESOLUTIONS, REPLAY_DURATIONS, REPLAY_HOTKEYS, REPLAY_RATES,
  REPLAY_VOLUME_MIN, REPLAY_VOLUME_MAX, REPLAY_DURATION_LABELS, REPLAY_DEFAULT_SETTINGS,
  REPLAY_CAPTURE_MODES, HOTKEY_MODIFIER_ORDER, REPLAY_HOTKEY_KEYS, REPLAY_HOTKEY_FUNCTION_KEYS,
  normalizeReplayHotkey, replayHotkeyFromEvent, replayHotkeyErrorText,
  normalizeReplaySettings, replayActive, replayStatusInfo, replayClipDuration,
  formatReplayClock, formatReplaySeconds, formatReplayBytes, formatReplayDate,
  replayClipQuality, replayClipUrl, replayLastSavedText, replayBufferText,
  replayStatusBody, replaySettingsBody, replayClipsBody, replayPlayerModalBody,
  replayTrimModalBody, replayTrimCutsHtml, replayTrimCutStatusText, replayDeleteModalBody,
  replayViewBody
} from '../src/replay-view.js';

const app = fs.readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const replayViewSource = fs.readFileSync(new URL('../src/replay-view.js', import.meta.url), 'utf8');

const helpers = {
  esc: value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])),
  I: (name, cls = '') => '<svg data-icon="' + name + '"' + (cls ? ' class="' + cls + '"' : '') + '></svg>'
};

function activeState(overrides = {}) {
  return {
    available: true,
    running: true,
    status: 'running',
    bufferReady: true,
    bufferSeconds: 48.2,
    windowFound: true,
    windowTitle: 'Albion Online',
    encoder: 'h264_nvenc',
    lastSaved: { fileName: 'clip-001.mp4', createdAt: '2026-12-31T12:00:00Z' },
    lastError: '',
    settings: { fps: 60, resolution: 720, durationSec: 60, outputDir: '', audioOutput: 'default', audioInput: 'none', gameVolume: 100, micVolume: 100, hotkey: 'F10', captureMode: 'window' },
    devices: {
      outputs: [{ id: 'spk1', name: 'Speakers', isDefault: true }, { id: 'spk2', name: 'Headphones' }],
      inputs: [{ id: 'mic1', name: 'USB Mic' }]
    },
    clips: [],
    ...overrides
  };
}

function sampleClip(overrides = {}) {
  return {
    id: 'c1',
    fileName: 'fight.mp4',
    sizeBytes: 15728640,
    createdAt: '2026-12-31T10:20:30.000Z',
    durationMs: 45000,
    width: 1280,
    height: 720,
    fps: 60,
    hasAudio: true,
    url: '/api/replay/clips/c1/file',
    ...overrides
  };
}

test('replay presets and defaults match the replay contract', () => {
  assert.deepEqual([...REPLAY_FPS], [120, 60, 30, 15]);
  assert.deepEqual([...REPLAY_RESOLUTIONS], [1080, 720, 480]);
  assert.deepEqual([...REPLAY_DURATIONS], [300, 180, 60, 30]);
  assert.equal(REPLAY_HOTKEYS.length, 12);
  for (let i = 1; i <= 12; i++) assert.equal(REPLAY_HOTKEYS[i - 1], 'F' + i);
  assert.deepEqual([...REPLAY_RATES], [0.5, 1, 1.25, 1.5, 2]);
  assert.equal(REPLAY_VOLUME_MIN, 0);
  assert.equal(REPLAY_VOLUME_MAX, 200);
  assert.deepEqual({ ...REPLAY_DURATION_LABELS }, { 300: '5 минут', 180: '3 минуты', 60: '1 минута', 30: '30 секунд' });
  assert.deepEqual([...REPLAY_CAPTURE_MODES], ['window', 'screen']);
  assert.deepEqual([...HOTKEY_MODIFIER_ORDER], ['Ctrl', 'Alt', 'Shift']);
  assert.equal(REPLAY_HOTKEY_FUNCTION_KEYS.length, 12);
  for (const key of ['F1', 'F12', 'A', 'Z', '0', '9', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Space']) {
    assert.ok(REPLAY_HOTKEY_KEYS.includes(key), key);
  }
  assert.ok(!REPLAY_HOTKEY_KEYS.includes('Escape'));
  assert.ok(!REPLAY_HOTKEY_KEYS.includes('Tab'));
  assert.deepEqual({ ...REPLAY_DEFAULT_SETTINGS }, {
    fps: 60, resolution: 720, durationSec: 60, outputDir: '', audioOutput: 'default', audioInput: 'none', gameVolume: 100, micVolume: 100, hotkey: 'F10', captureMode: 'window', autoStart: false, recordWithoutAlbion: false
  });
});

test('normalizeReplaySettings falls back and clamps out-of-range values', () => {
  assert.deepEqual(normalizeReplaySettings(undefined), { ...REPLAY_DEFAULT_SETTINGS });
  assert.deepEqual(normalizeReplaySettings(null), { ...REPLAY_DEFAULT_SETTINGS });
  assert.deepEqual(normalizeReplaySettings('nope'), { ...REPLAY_DEFAULT_SETTINGS });

  const full = normalizeReplaySettings({
    fps: 120, resolution: 1080, durationSec: 300, outputDir: '  C:\\Clips  ',
    audioOutput: ' spk1 ', audioInput: 'mic1', gameVolume: 150, micVolume: 0, hotkey: 'F1', captureMode: ' Screen ',
    autoStart: true, recordWithoutAlbion: true
  });
  assert.deepEqual(full, {
    fps: 120, resolution: 1080, durationSec: 300, outputDir: 'C:\\Clips',
    audioOutput: 'spk1', audioInput: 'mic1', gameVolume: 150, micVolume: 0, hotkey: 'F1', captureMode: 'screen',
    autoStart: true, recordWithoutAlbion: true
  });

  const invalid = normalizeReplaySettings({
    fps: 999, resolution: 999, durationSec: 45, outputDir: 42,
    audioOutput: '   ', audioInput: '', gameVolume: 300, micVolume: -5, hotkey: 'F13', captureMode: 'monitor',
    autoStart: 'true', recordWithoutAlbion: 1
  });
  assert.equal(invalid.fps, 60);
  assert.equal(invalid.resolution, 720);
  assert.equal(invalid.durationSec, 60);
  assert.equal(invalid.outputDir, '');
  assert.equal(invalid.audioOutput, 'default');
  assert.equal(invalid.audioInput, 'none');
  assert.equal(invalid.gameVolume, 200);
  assert.equal(invalid.micVolume, 0);
  assert.equal(invalid.hotkey, 'F10');
  assert.equal(invalid.captureMode, 'window');
  assert.equal(invalid.autoStart, false);
  assert.equal(invalid.recordWithoutAlbion, false);
  assert.equal(normalizeReplaySettings({ autoStart: true, recordWithoutAlbion: false }).autoStart, true);
  assert.equal(normalizeReplaySettings({ autoStart: true, recordWithoutAlbion: false }).recordWithoutAlbion, false);
  assert.equal(normalizeReplaySettings({ autoStart: false, recordWithoutAlbion: true }).recordWithoutAlbion, true);
  assert.equal(normalizeReplaySettings({ autoStart: 'yes', recordWithoutAlbion: null }).autoStart, false);
  assert.equal(normalizeReplaySettings({ autoStart: 'yes', recordWithoutAlbion: null }).recordWithoutAlbion, false);

  const odd = normalizeReplaySettings({ fps: '30', durationSec: '180', gameVolume: 'abc', micVolume: 99.6, hotkey: 'F5', captureMode: 7 });
  assert.equal(odd.fps, 30);
  assert.equal(odd.durationSec, 180);
  assert.equal(odd.gameVolume, 100);
  assert.equal(odd.micVolume, 100);
  assert.equal(odd.hotkey, 'F5');
  assert.equal(odd.captureMode, 'window');

  assert.equal(normalizeReplaySettings({ hotkey: 'Ctrl+Shift+F10' }).hotkey, 'Ctrl+Shift+F10');
  assert.equal(normalizeReplaySettings({ hotkey: 'shift+ctrl+f10' }).hotkey, 'Ctrl+Shift+F10');
  assert.equal(normalizeReplaySettings({ hotkey: 'Ctrl+A' }).hotkey, 'Ctrl+A');
  assert.equal(normalizeReplaySettings({ hotkey: 'Ctrl+Insert' }).hotkey, 'Ctrl+Insert');
  assert.equal(normalizeReplaySettings({ hotkey: 'Alt+9' }).hotkey, 'Alt+9');
  assert.equal(normalizeReplaySettings({ hotkey: 'A' }).hotkey, 'F10');
  assert.equal(normalizeReplaySettings({ hotkey: 'Ctrl+Meta+F10' }).hotkey, 'F10');
  assert.equal(normalizeReplaySettings({ hotkey: 'Ctrl+Tab' }).hotkey, 'F10');
  assert.equal(normalizeReplaySettings({ hotkey: '' }).hotkey, 'F10');
  assert.equal(normalizeReplaySettings({ captureMode: 'screen' }).captureMode, 'screen');
});

test('hotkey helpers build canonical combos and explain rejected keys', () => {
  assert.equal(normalizeReplayHotkey('F10'), 'F10');
  assert.equal(normalizeReplayHotkey('f10'), 'F10');
  assert.equal(normalizeReplayHotkey('Ctrl+Shift+F10'), 'Ctrl+Shift+F10');
  assert.equal(normalizeReplayHotkey('Shift+Ctrl+F10'), 'Ctrl+Shift+F10');
  assert.equal(normalizeReplayHotkey('ALT+CTRL+SHIFT+1'), 'Ctrl+Alt+Shift+1');
  assert.equal(normalizeReplayHotkey('Control+PageUp'), 'Ctrl+PageUp');
  assert.equal(normalizeReplayHotkey('Space'), '');
  assert.equal(normalizeReplayHotkey('Ctrl+Space'), 'Ctrl+Space');
  assert.equal(normalizeReplayHotkey('Ctrl+Ctrl+F10'), '');
  assert.equal(normalizeReplayHotkey('F10+Ctrl'), '');
  assert.equal(normalizeReplayHotkey('Ctrl+Meta+F10'), '');
  assert.equal(normalizeReplayHotkey('Win+A'), '');
  assert.equal(normalizeReplayHotkey('Ctrl+Escape'), '');
  assert.equal(normalizeReplayHotkey(null), '');

  assert.deepEqual(replayHotkeyFromEvent({ key: 'F10', code: 'F10' }), { ok: true, hotkey: 'F10' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'F10', code: 'F10', ctrlKey: true, shiftKey: true }), { ok: true, hotkey: 'Ctrl+Shift+F10' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'a', code: 'KeyA', ctrlKey: true }), { ok: true, hotkey: 'Ctrl+A' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'A', code: 'KeyA', ctrlKey: true, altKey: true, shiftKey: true }), { ok: true, hotkey: 'Ctrl+Alt+Shift+A' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Insert', code: 'Insert', ctrlKey: true }), { ok: true, hotkey: 'Ctrl+Insert' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'PageDown', code: 'PageDown', altKey: true }), { ok: true, hotkey: 'Alt+PageDown' });
  assert.deepEqual(replayHotkeyFromEvent({ key: ' ', code: 'Space', ctrlKey: true }), { ok: true, hotkey: 'Ctrl+Space' });
  assert.deepEqual(replayHotkeyFromEvent({ key: '1', code: 'Digit1', ctrlKey: true, shiftKey: true }), { ok: true, hotkey: 'Ctrl+Shift+1' });
  assert.deepEqual(replayHotkeyFromEvent({ key: '5', code: 'Numpad5', ctrlKey: true }), { ok: true, hotkey: 'Ctrl+5' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'F10', code: 'F10', altKey: true, ctrlKey: true, shiftKey: true }), { ok: true, hotkey: 'Ctrl+Alt+Shift+F10' });

  assert.deepEqual(replayHotkeyFromEvent({ key: 'a', code: 'KeyA' }), { ok: false, error: 'needs_modifier' });
  assert.deepEqual(replayHotkeyFromEvent({ key: '1', code: 'Digit1' }), { ok: false, error: 'needs_modifier' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Space', code: 'Space' }), { ok: false, error: 'needs_modifier' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Meta', code: 'MetaLeft', metaKey: true }), { ok: false, error: 'win' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'a', code: 'KeyA', ctrlKey: true, metaKey: true }), { ok: false, error: 'win' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'F13', code: 'F13' }), { ok: false, error: 'unsupported' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Tab', code: 'Tab' }), { ok: false, error: 'unsupported' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Enter', code: 'Enter' }), { ok: false, error: 'unsupported' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Control', code: 'ControlLeft', ctrlKey: true }), { ok: false, error: 'pending' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Shift', code: 'ShiftLeft', shiftKey: true }), { ok: false, error: 'pending' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Alt', code: 'AltRight', altKey: true }), { ok: false, error: 'pending' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'Escape', code: 'Escape' }), { ok: false, error: 'cancel' });
  assert.deepEqual(replayHotkeyFromEvent({ key: 'F10', code: 'F10', repeat: true }), { ok: false, error: 'repeat' });
  assert.deepEqual(replayHotkeyFromEvent(null), { ok: false, error: 'unsupported' });

  assert.match(replayHotkeyErrorText('needs_modifier', 'ru'), /^Для обычных клавиш добавьте Ctrl, Alt или Shift$/);
  assert.match(replayHotkeyErrorText('win', 'ru'), /^Win не поддерживается, используйте Ctrl, Alt или Shift$/);
  assert.equal(replayHotkeyErrorText('unsupported', 'ru'), 'Эта клавиша не поддерживается');
  assert.equal(replayHotkeyErrorText('pending', 'ru'), '');
  assert.equal(replayHotkeyErrorText('cancel', 'ru'), '');
  for (const lang of ['en', 'de', 'es']) {
    for (const code of ['win', 'needs_modifier', 'unsupported']) {
      const text = replayHotkeyErrorText(code, lang);
      assert.ok(text, lang + ' ' + code);
      assert.doesNotMatch(text, /[А-Яа-яЁё]/, lang + ' ' + code);
    }
  }
});

test('replay status rendering shows availability, window, buffer, hotkey and action states', () => {
  const active = replayStatusBody(activeState(), {}, 'ru', helpers);
  assert.match(active, /class="replay-badge replay-badge-ok" data-replay-badge/);
  assert.match(active, /Откаты включены/);
  assert.match(active, /Окно Albion найдено · Albion Online/);
  assert.match(active, /<b data-replay-buffer>Буфер готов · 48 с<\/b>/);
  assert.match(active, /60 FPS · 720p · 1:00/);
  assert.match(active, /Сохранить последние 60 с:/);
  assert.match(active, /<kbd class="replay-kbd">F10<\/kbd>/);
  assert.match(active, /data-action="replay-toggle" data-replay-toggle>/);
  assert.match(active, /data-icon="pause"/);
  assert.match(active, /Остановить/);
  assert.match(active, /data-action="replay-save-clip" data-replay-save>/);
  assert.match(active, /data-icon="save"/);
  assert.match(active, /data-action="replay-refresh"/);
  assert.match(active, /Последний клип/);
  assert.match(active, /clip-001\.mp4/);
  assert.match(active, /Кодировщик/);
  assert.match(active, /h264_nvenc/);
  assert.doesNotMatch(active, /replay-unavailable/);
  assert.doesNotMatch(active, /replay-error/);

  const inactive = replayStatusBody(activeState({
    running: false, status: 'idle', bufferReady: false, bufferSeconds: 0,
    windowFound: false, windowTitle: '', encoder: '', lastSaved: null,
    settings: { fps: 30, resolution: 1080, durationSec: 30, hotkey: 'F5' }
  }), {}, 'ru', helpers);
  assert.match(inactive, /class="replay-badge replay-badge-idle" data-replay-badge/);
  assert.match(inactive, /Откаты выключены/);
  assert.match(inactive, /Окно Albion не найдено/);
  assert.match(inactive, /<b data-replay-buffer>Буфер не активен<\/b>/);
  assert.match(inactive, /30 FPS · 1080p · 0:30/);
  assert.match(inactive, /Сохранить последние 30 с:/);
  assert.match(inactive, /<kbd class="replay-kbd">F5<\/kbd>/);
  assert.match(inactive, /data-action="replay-toggle" data-replay-toggle>/);
  assert.match(inactive, /data-icon="play"/);
  assert.match(inactive, /Включить откаты/);
  assert.match(inactive, /data-action="replay-save-clip" data-replay-save disabled title="Сначала включите откаты">/);
  assert.doesNotMatch(inactive, /clip-001\.mp4/);
  assert.doesNotMatch(inactive, /Кодировщик/);

  const filling = replayStatusBody(activeState({ bufferReady: false, bufferSeconds: 12.4 }), {}, 'ru', helpers);
  assert.match(filling, /Откаты включены/);
  assert.match(filling, /<b data-replay-buffer>Буфер заполняется · 12 с<\/b>/);

  const screenState = activeState({
    windowFound: true, windowTitle: 'Весь экран',
    settings: { ...activeState().settings, captureMode: 'screen' }
  });
  const screen = replayStatusBody(screenState, {}, 'ru', helpers);
  assert.match(screen, /Откаты включены/);
  assert.match(screen, /<span>Источник записи<\/span><b>Весь экран<\/b>/);
  assert.doesNotMatch(screen, /Окно Albion не найдено/);
  assert.doesNotMatch(screen, /Весь экран · Весь экран/);
  assert.doesNotMatch(screen, /Окно Albion найдено/);

  const screenMissingAlbion = replayStatusBody(activeState({
    windowFound: false, windowTitle: '',
    settings: { ...activeState().settings, captureMode: 'screen' }
  }), {}, 'ru', helpers);
  assert.match(screenMissingAlbion, /<span>Источник записи<\/span><b>Весь экран<\/b>/);
  assert.doesNotMatch(screenMissingAlbion, /Окно Albion не найдено/);
  assert.doesNotMatch(screenMissingAlbion, /Окно Albion/);

  const screenTitled = replayStatusBody(activeState({
    windowFound: true, windowTitle: 'Display 1',
    settings: { ...activeState().settings, captureMode: 'screen' }
  }), {}, 'ru', helpers);
  assert.match(screenTitled, /<b>Весь экран · Display 1<\/b>/);

  const screenEnglish = replayStatusBody(screenState, {}, 'en', helpers);
  assert.match(screenEnglish, /Capture source/);
  assert.match(screenEnglish, /Entire screen/);
  assert.doesNotMatch(screenEnglish, /Albion window not found/);
  assert.doesNotMatch(screenEnglish, /[А-Яа-яЁё]/);

  const windowModeState = activeState({ windowFound: false, windowTitle: '' });
  const windowMode = replayStatusBody(windowModeState, {}, 'ru', helpers);
  assert.match(windowMode, /<span>Окно Albion<\/span><b>Окно Albion не найдено<\/b>/);

  const fallbackScreen = replayStatusBody(activeState({
    windowFound: false, windowTitle: '',
    settings: { ...activeState().settings, recordWithoutAlbion: true }
  }), {}, 'ru', helpers);
  assert.match(fallbackScreen, /<span>Источник записи<\/span><b>Весь экран · Окно Albion не найдено<\/b>/);
  const fallbackScreenEn = replayStatusBody(activeState({
    windowFound: false, windowTitle: '',
    settings: { ...activeState().settings, recordWithoutAlbion: true }
  }), {}, 'en', helpers);
  assert.match(fallbackScreenEn, /<b>Entire screen · Albion window not found<\/b>/);
  assert.doesNotMatch(fallbackScreenEn, /[А-Яа-яЁё]/);
  const fallbackWindowFound = replayStatusBody(activeState({
    windowFound: true, windowTitle: 'Albion Online',
    settings: { ...activeState().settings, recordWithoutAlbion: true }
  }), {}, 'ru', helpers);
  assert.match(fallbackWindowFound, /<span>Окно Albion<\/span><b>Окно Albion найдено · Albion Online<\/b>/);

  const unavailable = replayStatusBody(activeState({
    available: false, reason: 'replay-host.exe не найден', running: false, status: 'idle', bufferReady: false
  }), {}, 'ru', helpers);
  assert.match(unavailable, /class="replay-badge replay-badge-error" data-replay-badge/);
  assert.match(unavailable, /Откаты недоступны/);
  assert.match(unavailable, /class="notice replay-unavailable"/);
  assert.match(unavailable, /replay-host\.exe не найден/);
  assert.match(unavailable, /data-action="replay-toggle" data-replay-toggle disabled>/);
  assert.match(unavailable, /data-action="replay-save-clip" data-replay-save disabled>/);
  assert.match(unavailable, /<b data-replay-buffer>—<\/b>/);
  assert.match(unavailable, /<b>—<\/b>/);

  const coded = replayStatusBody(activeState({
    available: false, reason: 'host_missing', lastError: 'Модуль откатов replay-host.exe не найден'
  }), {}, 'ru', helpers);
  assert.match(coded, /Модуль откатов replay-host.exe не найден/);
  assert.doesNotMatch(coded, /host_missing/);
  assert.doesNotMatch(coded, /replay-error/);
  assert.match(coded, /Откаты недоступны/);

  const codedEn = replayStatusBody(activeState({ available: false, reason: 'host_exited', lastError: 'модуль завершил работу' }), {}, 'en', helpers);
  assert.match(codedEn, /Replay module stopped/);
  assert.doesNotMatch(codedEn, /host_exited/);
  assert.doesNotMatch(codedEn, /[А-Яа-яЁё]/);

  const unknownCode = replayStatusBody(activeState({ available: false, reason: 'weird_code', lastError: 'Custom failure' }), {}, 'en', helpers);
  assert.match(unknownCode, /Custom failure/);
  assert.doesNotMatch(unknownCode, /weird_code/);
  assert.doesNotMatch(unknownCode, /[А-Яа-яЁё]/);

  const disposed = replayStatusBody(activeState({ available: false, reason: 'disposed', lastError: 'Служба откатов остановлена' }), {}, 'de', helpers);
  assert.match(disposed, /Replay-Dienst wurde beendet/);
  assert.doesNotMatch(disposed, /[А-Яа-яЁё]/);

  const failed = replayStatusBody(activeState({ running: false, status: 'error', lastError: 'Encoder crashed' }), {}, 'ru', helpers);
  assert.match(failed, /class="replay-badge replay-badge-error" data-replay-badge/);
  assert.match(failed, /Ошибка откатов/);
  assert.match(failed, /class="notice replay-error"/);
  assert.match(failed, /Encoder crashed/);
  assert.match(failed, /data-action="replay-save-clip" data-replay-save disabled title="Сначала включите откаты">/);

  const busy = replayStatusBody(activeState(), { busy: 'save' }, 'ru', helpers);
  assert.match(busy, /data-action="replay-toggle" data-replay-toggle disabled>/);
  assert.match(busy, /data-action="replay-save-clip" data-replay-save disabled>/);

  const loading = replayStatusBody(activeState(), { loading: true }, 'ru', helpers);
  assert.match(loading, /data-action="replay-toggle" data-replay-toggle disabled>/);
  assert.match(loading, /data-action="replay-save-clip" data-replay-save disabled>/);

  const english = replayStatusBody(activeState(), {}, 'en', helpers);
  assert.match(english, /Replays on/);
  assert.match(english, /Albion window found · Albion Online/);
  assert.match(english, /Save last 60 s:/);
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);
});

test('replay settings rendering covers selects, devices, volumes, folder and dirty state', () => {
  const state = activeState({ running: false, status: 'idle' });
  const html = replaySettingsBody(state, null, 'ru', helpers, {});
  assert.match(html, /id="replay-settings-panel"/);
  assert.match(html, /data-replay-setting="fps" aria-label="FPS"><option value="120">120 FPS<\/option><option value="60" selected>60 FPS<\/option><option value="30">30 FPS<\/option><option value="15">15 FPS<\/option><\/select>/);
  assert.match(html, /data-replay-setting="resolution" aria-label="Разрешение"><option value="1080">1080p<\/option><option value="720" selected>720p<\/option><option value="480">480p<\/option><\/select>/);
  assert.match(html, /data-replay-setting="durationSec" aria-label="Длительность отката"><option value="300">5 минут<\/option><option value="180">3 минуты<\/option><option value="60" selected>1 минута<\/option><option value="30">30 секунд<\/option><\/select>/);
  assert.match(html, /data-replay-setting="captureMode" aria-label="Что записывать"><option value="window" selected>Только окно Albion<\/option><option value="screen">Весь экран<\/option><\/select>/);
  assert.match(html, /<span>Что записывать<\/span>/);
  assert.doesNotMatch(html, /data-replay-setting="hotkey"/);
  assert.doesNotMatch(html, /<select[^>]*data-replay-hotkey/);
  assert.match(html, /<span>Горячая клавиша<\/span>/);
  assert.match(html, /<kbd class="replay-kbd replay-hotkey-value" data-replay-hotkey-value>F10<\/kbd>/);
  assert.match(html, /data-action="replay-capture-hotkey" aria-pressed="false">Выбрать<\/button>/);
  assert.match(html, /data-replay-hotkey-hint hidden>Нажмите нужную клавишу или комбинацию\. Esc — отмена\.<\/div>/);
  assert.match(html, /data-replay-hotkey-error role="alert" hidden><\/div>/);
  assert.match(html, /class="field replay-hotkey-field"/);
  assert.match(html, /class="replay-hotkey-control"/);
  assert.match(html, /data-replay-setting="audioOutput" aria-label="Звук игры \(устройство вывода\)"><option value="default" selected>Устройство по умолчанию<\/option><option value="spk1">Speakers \(по умолчанию\)<\/option><option value="spk2">Headphones<\/option><\/select>/);
  assert.match(html, /data-replay-setting="audioInput" aria-label="Микрофон"><option value="none" selected>Без микрофона<\/option><option value="mic1">USB Mic<\/option><\/select>/);
  assert.match(html, /<input type="range" min="0" max="200" step="5" value="100" data-replay-setting="gameVolume" data-replay-range aria-label="Громкость игры">/);
  assert.match(html, /<input type="range" min="0" max="200" step="5" value="100" data-replay-setting="micVolume" data-replay-range aria-label="Громкость микрофона">/);
  assert.match(html, /<output data-replay-volume-out="gameVolume">100%<\/output>/);
  assert.match(html, /<output data-replay-volume-out="micVolume">100%<\/output>/);
  assert.match(html, /<label class="settings-toggle replay-option"><input type="checkbox" data-replay-setting="autoStart"><span><b>Запускать откаты при запуске AO Liana<\/b><small>Откаты включатся автоматически при запуске приложения\.<\/small><\/span><\/label>/);
  assert.match(html, /<label class="settings-toggle replay-option"><input type="checkbox" data-replay-setting="recordWithoutAlbion"><span><b>Работать без открытого Albion<\/b><small>Если окно Albion не найдено, записывать весь экран\.<\/small><\/span><\/label>/);
  assert.match(html, /class="replay-options"/);
  assert.match(html, /data-action="replay-choose-folder" data-replay-folder-action>/);
  assert.match(html, /data-action="replay-open-folder" data-replay-folder-action>/);
  assert.match(html, /Выбрать папку/);
  assert.match(html, /Открыть папку/);
  assert.match(html, /data-replay-dirty hidden>Есть несохранённые изменения<\/span>/);
  assert.match(html, /data-action="replay-save-settings" data-replay-save-settings disabled>/);
  assert.match(html, /Сохранить настройки/);
  assert.doesNotMatch(html, /replay-restart-note/);

  const customDraft = {
    fps: 120, resolution: 1080, durationSec: 300, outputDir: 'C:\\Clips & <b>"x"',
    audioOutput: 'spk2', audioInput: 'mic1', gameVolume: 50, micVolume: 200, hotkey: 'F12', captureMode: 'screen',
    autoStart: true, recordWithoutAlbion: true
  };
  const custom = replaySettingsBody(state, customDraft, 'ru', helpers, { dirty: true });
  assert.match(custom, /<input type="checkbox" data-replay-setting="autoStart" checked>/);
  assert.match(custom, /<input type="checkbox" data-replay-setting="recordWithoutAlbion" checked>/);
  assert.match(custom, /<option value="120" selected>120 FPS<\/option>/);
  assert.match(custom, /<option value="1080" selected>1080p<\/option>/);
  assert.match(custom, /<option value="300" selected>5 минут<\/option>/);
  assert.match(custom, /data-replay-setting="captureMode" aria-label="Что записывать"><option value="window">Только окно Albion<\/option><option value="screen" selected>Весь экран<\/option><\/select>/);
  assert.match(custom, /data-replay-hotkey-value>F12<\/kbd>/);
  assert.match(custom, /<option value="default">Устройство по умолчанию<\/option>/);
  assert.match(custom, /<option value="spk2" selected>Headphones<\/option>/);
  assert.match(custom, /<option value="none">Без микрофона<\/option>/);
  assert.match(custom, /<option value="mic1" selected>USB Mic<\/option>/);
  assert.match(custom, /value="50" data-replay-setting="gameVolume"/);
  assert.match(custom, /value="200" data-replay-setting="micVolume"/);
  assert.match(custom, /<output data-replay-volume-out="gameVolume">50%<\/output>/);
  assert.match(custom, /<output data-replay-volume-out="micVolume">200%<\/output>/);
  assert.match(custom, /value="C:\\Clips &amp; &lt;b&gt;&quot;x&quot;"/);
  assert.doesNotMatch(custom, /value="C:\\Clips & <b>/);
  assert.match(custom, /data-replay-dirty>Есть несохранённые изменения<\/span>/);
  assert.doesNotMatch(custom, /data-replay-dirty hidden>/);
  assert.match(custom, /data-action="replay-save-settings" data-replay-save-settings>/);

  const comboHtml = replaySettingsBody(state, { ...customDraft, hotkey: 'Ctrl+Shift+F10', captureMode: 'window' }, 'ru', helpers, {});
  assert.match(comboHtml, /data-replay-hotkey-value>Ctrl\+Shift\+F10<\/kbd>/);

  const capturing = replaySettingsBody(state, null, 'ru', helpers, { hotkeyCapture: { active: true, error: '' } });
  assert.match(capturing, /class="replay-hotkey-control capturing"/);
  assert.match(capturing, /class="replay-kbd replay-hotkey-value capturing" data-replay-hotkey-value>F10<\/kbd>/);
  assert.match(capturing, /class="btn replay-hotkey-btn capturing" type="button" data-action="replay-capture-hotkey" aria-pressed="true">Нажмите клавишу или комбинацию…<\/button>/);
  assert.match(capturing, /data-replay-hotkey-hint>Нажмите нужную клавишу или комбинацию\. Esc — отмена\.<\/div>/);
  assert.doesNotMatch(capturing, /data-replay-hotkey-hint hidden/);
  assert.match(capturing, /data-replay-hotkey-error role="alert" hidden><\/div>/);

  const needsModifier = replaySettingsBody(state, null, 'ru', helpers, { hotkeyCapture: { active: true, error: 'needs_modifier' } });
  assert.match(needsModifier, /data-replay-hotkey-error role="alert">Для обычных клавиш добавьте Ctrl, Alt или Shift<\/div>/);
  const winError = replaySettingsBody(state, null, 'ru', helpers, { hotkeyCapture: { active: true, error: 'win' } });
  assert.match(winError, /data-replay-hotkey-error role="alert">Win не поддерживается, используйте Ctrl, Alt или Shift<\/div>/);
  const unsupportedError = replaySettingsBody(state, null, 'ru', helpers, { hotkeyCapture: { active: true, error: 'unsupported' } });
  assert.match(unsupportedError, /data-replay-hotkey-error role="alert">Эта клавиша не поддерживается<\/div>/);
  const staleError = replaySettingsBody(state, null, 'ru', helpers, { hotkeyCapture: { active: false, error: 'win' } });
  assert.match(staleError, /data-replay-hotkey-error role="alert" hidden><\/div>/);

  const running = replaySettingsBody(activeState(), null, 'ru', helpers, {});
  assert.match(running, /class="notice replay-restart-note"/);
  assert.match(running, /Изменение источника записи, FPS, разрешения или длительности при включённых откатах перезапустит буфер\./);

  const busy = replaySettingsBody(activeState(), null, 'ru', helpers, { busy: 'settings', dirty: true });
  assert.match(busy, /data-replay-setting="captureMode" aria-label="Что записывать" disabled>/);
  assert.match(busy, /data-replay-setting="fps" aria-label="FPS" disabled>/);
  assert.match(busy, /data-action="replay-capture-hotkey" aria-pressed="false" disabled>Выбрать<\/button>/);
  assert.match(busy, /data-action="replay-choose-folder" data-replay-folder-action disabled>/);
  assert.match(busy, /data-replay-setting="gameVolume" data-replay-range aria-label="Громкость игры" disabled>/);
  assert.match(busy, /<input type="checkbox" data-replay-setting="autoStart" disabled>/);
  assert.match(busy, /<input type="checkbox" data-replay-setting="recordWithoutAlbion" disabled>/);
  assert.match(busy, /data-action="replay-save-settings" data-replay-save-settings disabled>/);

  const capturingBusy = replaySettingsBody(activeState(), null, 'ru', helpers, { busy: 'settings', hotkeyCapture: { active: true, error: '' } });
  assert.match(capturingBusy, /data-action="replay-capture-hotkey" aria-pressed="true">Нажмите клавишу или комбинацию…<\/button>/);

  const unavailable = replaySettingsBody(activeState({ available: false }), null, 'ru', helpers, {});
  assert.match(unavailable, /data-replay-setting="captureMode" aria-label="Что записывать" disabled>/);
  assert.match(unavailable, /data-replay-setting="fps" aria-label="FPS" disabled>/);
  assert.match(unavailable, /data-action="replay-capture-hotkey" aria-pressed="false" disabled>Выбрать<\/button>/);
  assert.match(unavailable, /data-action="replay-open-folder" data-replay-folder-action disabled>/);
  assert.match(unavailable, /<input type="checkbox" data-replay-setting="autoStart" disabled>/);
  assert.match(unavailable, /<input type="checkbox" data-replay-setting="recordWithoutAlbion" disabled>/);

  const noDevices = replaySettingsBody(activeState({ devices: {} }), null, 'ru', helpers, {});
  assert.match(noDevices, /data-replay-setting="audioOutput" aria-label="Звук игры \(устройство вывода\)"><option value="default" selected>Устройство по умолчанию<\/option><\/select>/);
  assert.match(noDevices, /data-replay-setting="audioInput" aria-label="Микрофон"><option value="none" selected>Без микрофона<\/option><\/select>/);

  const withDefaultDevice = replaySettingsBody(activeState({
    devices: { outputs: [{ id: 'default', name: 'System Default', isDefault: true }], inputs: [] }
  }), null, 'ru', helpers, {});
  assert.match(withDefaultDevice, /<option value="default" selected>System Default \(по умолчанию\)<\/option>/);
  assert.doesNotMatch(withDefaultDevice, /Устройство по умолчанию/);

  const englishState = activeState({ running: false, status: 'idle', devices: {} });
  for (const lang of ['en', 'de', 'es']) {
    const localized = replaySettingsBody(englishState, null, lang, helpers, {});
    assert.doesNotMatch(localized, /[А-Яа-яЁё]/, lang);
    const localizedCapturing = replaySettingsBody(englishState, null, lang, helpers, { hotkeyCapture: { active: true, error: 'needs_modifier' } });
    assert.doesNotMatch(localizedCapturing, /[А-Яа-яЁё]/, lang + ' capturing');
  }
  const english = replaySettingsBody(englishState, null, 'en', helpers, {});
  assert.match(english, /Replay settings/);
  assert.match(english, /Save settings/);
  assert.match(english, /No microphone/);
  assert.match(english, /Default device/);
  assert.match(english, /<option value="60" selected>1 minute<\/option>/);
  assert.match(english, /Game volume/);
  assert.match(english, /Microphone volume/);
  assert.match(english, /<span>What to record<\/span>/);
  assert.match(english, /<option value="window" selected>Albion window only<\/option><option value="screen">Entire screen<\/option>/);
  assert.match(english, /<span>Hotkey<\/span>/);
  assert.match(english, /data-replay-hotkey-value>F10<\/kbd>/);
  assert.match(english, /data-action="replay-capture-hotkey" aria-pressed="false">Select<\/button>/);
  assert.match(english, /Press the desired key or combination\. Esc to cancel\./);
  const englishCapturing = replaySettingsBody(englishState, null, 'en', helpers, { hotkeyCapture: { active: true, error: 'win' } });
  assert.match(englishCapturing, />Press a key or combination…<\/button>/);
  assert.match(englishCapturing, /Win is not supported, use Ctrl, Alt or Shift/);
});

test('replay gallery renders clips, empty state, selection, merging and escaping', () => {
  const empty = replayClipsBody([], [], 'ru', helpers, {});
  assert.match(empty, /id="replay-clips-panel"/);
  assert.match(empty, /Клипов пока нет/);
  assert.match(empty, /Нажмите «Сохранить откат» или горячую клавишу, чтобы сохранить клип\./);
  assert.match(empty, /data-action="replay-merge" data-replay-merge disabled>/);
  assert.match(empty, /Склеить выбранные \(0\)/);
  assert.doesNotMatch(empty, /class="replay-clip/);

  const emptyEn = replayClipsBody([], [], 'en', helpers, {});
  assert.match(emptyEn, /No clips yet/);
  assert.match(emptyEn, /Merge selected \(0\)/);
  assert.doesNotMatch(emptyEn, /[А-Яа-яЁё]/);

  const clips = [
    sampleClip(),
    sampleClip({ id: 'c2', fileName: 'short clip.mp4', sizeBytes: 2048, durationMs: 5000, width: 0, height: 0, fps: 0 }),
    sampleClip({ id: 'c3', fileName: 'mute.mp4', hasAudio: false })
  ];
  const html = replayClipsBody(clips, [], 'ru', helpers, {});
  assert.match(html, /<span class="replay-count">3<\/span>/);
  assert.equal((html.match(/class="replay-clip"/g) || []).length, 3);
  assert.match(html, /data-replay-clip="c1"/);
  assert.match(html, /data-replay-clip-check="c1"/);
  assert.match(html, /data-replay-play="c1"/);
  assert.match(html, /data-replay-trim-open="c1"/);
  assert.match(html, /data-replay-delete="c1"/);
  assert.match(html, /fight\.mp4/);
  assert.match(html, /0:45/);
  assert.match(html, /15 МБ/);
  assert.match(html, /1280×720 · 60 FPS/);
  assert.match(html, /short clip\.mp4/);
  assert.match(html, /2 КБ/);
  assert.match(html, /0:05/);
  assert.match(html, /replay-chip-muted/);
  assert.match(html, /Без звука/);
  assert.match(html, /Смотреть/);
  assert.match(html, /Монтаж/);
  assert.match(html, /Удалить/);
  assert.match(html, /data-action="replay-merge" data-replay-merge disabled>/);
  assert.match(html, /Склеить выбранные \(0\)/);

  const selected = replayClipsBody(clips, ['c1', 'c3', 'ghost'], 'ru', helpers, {});
  assert.match(selected, /class="replay-clip selected" data-replay-clip="c1"/);
  assert.match(selected, /data-replay-clip-check="c1" checked/);
  assert.match(selected, /class="replay-clip selected" data-replay-clip="c3"/);
  assert.match(selected, /data-replay-clip-check="c3" checked/);
  assert.match(selected, /class="replay-clip" data-replay-clip="c2"/);
  assert.doesNotMatch(selected, /data-replay-clip-check="c2" checked/);
  assert.match(selected, /data-action="replay-merge" data-replay-merge>/);
  assert.match(selected, /Склеить выбранные \(2\)/);

  const single = replayClipsBody(clips, ['c1', 'ghost'], 'ru', helpers, {});
  assert.match(single, /data-action="replay-merge" data-replay-merge disabled>/);
  assert.match(single, /Склеить выбранные \(1\)/);

  const setSelection = replayClipsBody(clips, new Set(['c1', 'c2']), 'ru', helpers, {});
  assert.match(setSelection, /data-action="replay-merge" data-replay-merge>/);
  assert.match(setSelection, /Склеить выбранные \(2\)/);

  const busy = replayClipsBody(clips, ['c1', 'c2'], 'ru', helpers, { busy: 'merge' });
  assert.match(busy, /data-action="replay-merge" data-replay-merge disabled>/);

  const unsafe = replayClipsBody([sampleClip({ id: 'x1', fileName: '<img src=x onerror=1>' })], [], 'ru', helpers, {});
  assert.doesNotMatch(unsafe, /<img src=x/);
  assert.match(unsafe, /&lt;img src=x onerror=1&gt;/);
  assert.match(unsafe, /title="&lt;img src=x onerror=1&gt;"/);

  const english = replayClipsBody(clips, ['c1'], 'en', helpers, {});
  assert.match(english, /Watch/);
  assert.match(english, /Edit/);
  assert.match(english, /Delete/);
  assert.match(english, /No sound/);
  assert.match(english, /Select clip/);
  assert.match(english, /Merge selected \(1\)/);
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);
});

test('replay view body composes heading, panels, loading and error states', () => {
  const loading = replayViewBody(null, {}, 'ru', helpers);
  assert.match(loading, /<h1>Откаты<\/h1>/);
  assert.match(loading, /Клипы последних секунд боя: сохранить, посмотреть, обрезать и склеить\./);
  assert.match(loading, /Загрузка…/);
  assert.doesNotMatch(loading, /id="replay-settings"/);

  const failed = replayViewBody(null, { error: 'Не удалось загрузить состояние откатов' }, 'ru', helpers);
  assert.match(failed, /Не удалось загрузить состояние откатов/);
  assert.match(failed, /data-action="replay-refresh"/);
  assert.match(failed, /Повторить/);

  const state = activeState({ clips: [sampleClip({ id: 's1', fileName: 'state.mp4' })] });
  const full = replayViewBody(state, {}, 'ru', helpers);
  assert.match(full, /id="replay-status"/);
  assert.match(full, /id="replay-settings"/);
  assert.match(full, /id="replay-gallery"/);
  assert.match(full, /data-replay-clip="s1"/);
  assert.match(full, /state\.mp4/);
  assert.match(full, /class="stack replay-layout"/);

  const custom = replayViewBody(state, {}, 'ru', {
    ...helpers,
    heading: (kicker, title, subtitle) => '<header data-heading="' + kicker + '|' + title + '|' + subtitle + '"></header>'
  });
  assert.match(custom, /<header data-heading="Инструменты\|Откаты\|/);

  const overridden = replayViewBody(state, {
    clips: [sampleClip({ id: 'u1', fileName: 'ui.mp4', durationMs: 1000 })],
    draft: { fps: 120, resolution: 480, durationSec: 180, outputDir: '', audioOutput: 'default', audioInput: 'none', gameVolume: 100, micVolume: 100, hotkey: 'F1', captureMode: 'screen' },
    selected: new Set(['u1']),
    dirty: true,
    busy: '',
    hotkeyCapture: { active: true, error: '' }
  }, 'ru', helpers);
  assert.match(overridden, /data-replay-clip="u1"/);
  assert.doesNotMatch(overridden, /data-replay-clip="s1"/);
  assert.match(overridden, /class="replay-clip selected" data-replay-clip="u1"/);
  assert.match(overridden, /<option value="120" selected>120 FPS<\/option>/);
  assert.match(overridden, /<option value="480" selected>480p<\/option>/);
  assert.match(overridden, /<option value="180" selected>3 минуты<\/option>/);
  assert.match(overridden, /<option value="screen" selected>Весь экран<\/option>/);
  assert.match(overridden, /data-replay-hotkey-value>F1<\/kbd>/);
  assert.match(overridden, /data-action="replay-capture-hotkey" aria-pressed="true"/);
  assert.match(overridden, /data-replay-dirty>Есть несохранённые изменения<\/span>/);

  const english = replayViewBody(state, { clips: [] }, 'en', helpers);
  assert.match(english, /<h1>Replays<\/h1>/);
  assert.match(english, /No clips yet/);
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);
});

test('replay player modal renders video and custom transport controls', () => {
  const clip = sampleClip();
  const html = replayPlayerModalBody(clip, 'ru', helpers);
  assert.match(html, /<video data-replay-video src="\/api\/replay\/clips\/c1\/file" preload="metadata" playsinline><\/video>/);
  assert.doesNotMatch(html, /<video[^>]*\scontrols[\s=>]/);
  assert.match(html, /<div class="replay-player" data-replay-player data-replay-id="c1">/);
  assert.match(html, /data-replay-timeline role="slider" tabindex="0" aria-label="Позиция воспроизведения"/);
  assert.match(html, /data-replay-buffer-bar/);
  assert.match(html, /data-replay-fill/);
  assert.match(html, /data-replay-thumb/);
  assert.match(html, /data-replay-toggle/);
  assert.match(html, /data-icon="play" class="icon replay-icon-play"/);
  assert.match(html, /data-icon="pause" class="icon replay-icon-pause"/);
  assert.match(html, /<b data-replay-current>0:00<\/b> \/ <span data-replay-duration>0:45<\/span>/);
  assert.match(html, /data-replay-mute-btn/);
  assert.match(html, /data-icon="volume" class="icon replay-icon-volume"/);
  assert.match(html, /data-icon="mute" class="icon replay-icon-mute"/);
  assert.match(html, /<input type="range" min="0" max="100" step="1" value="100" data-replay-volume/);
  assert.match(html, /data-replay-rate/);
  assert.match(html, /<option value="0\.5">0\.5x<\/option><option value="1" selected>1x<\/option><option value="1\.25">1\.25x<\/option><option value="1\.5">1\.5x<\/option><option value="2">2x<\/option>/);
  assert.match(html, /data-replay-fullscreen/);
  assert.match(html, /data-replay-trim-open="c1"/);
  assert.match(html, /Монтаж/);
  assert.match(html, /data-action="close"/);
  assert.match(html, /Закрыть/);
  assert.match(html, /data-replay-video-error hidden/);

  const fallback = replayPlayerModalBody({ id: 'clip 7', durationMs: 0 }, 'ru', helpers);
  assert.match(fallback, /src="\/api\/replay\/clips\/clip%207\/file"/);
  assert.match(fallback, /data-replay-duration>0:00<\/span>/);

  const unsafeUrl = replayPlayerModalBody({ id: 'c"1', url: '/api/replay/clips/c1/file?a=1&b="2"', durationMs: 1000 }, 'ru', helpers);
  assert.match(unsafeUrl, /src="\/api\/replay\/clips\/c1\/file\?a=1&amp;b=&quot;2&quot;"/);
  assert.match(unsafeUrl, /data-replay-trim-open="c&quot;1"/);

  const english = replayPlayerModalBody(clip, 'en', helpers);
  assert.match(english, /Play/);
  assert.match(english, /Speed/);
  assert.match(english, /Volume/);
  assert.match(english, /Fullscreen/);
  assert.match(english, /Close/);
  assert.match(english, /Edit/);
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);
});

test('replay trim modal renders range, audio cuts and validation controls', () => {
  const clip = sampleClip({ durationMs: 30000 });
  const baseTrim = { clipId: 'c1', startSec: 0, endSec: 30, muteAudio: false, cuts: [], pendingStart: null };
  const html = replayTrimModalBody(clip, baseTrim, 'ru', helpers);
  assert.match(html, /data-replay-trim-panel/);
  assert.match(html, /data-replay-video src="\/api\/replay\/clips\/c1\/file"/);
  assert.match(html, /min="0" max="30" step="0\.1" value="0" data-replay-bound="start"/);
  assert.match(html, /min="0" max="30" step="0\.1" value="30" data-replay-bound="end"/);
  assert.equal((html.match(/data-replay-trim-pick="start"/g) || []).length, 1);
  assert.equal((html.match(/data-replay-trim-pick="end"/g) || []).length, 1);
  assert.equal((html.match(/Взять текущее время/g) || []).length, 2);
  assert.match(html, /data-replay-trim-length>30 с<\/b>/);
  assert.match(html, /data-replay-mute>/);
  assert.doesNotMatch(html, /data-replay-mute checked>/);
  assert.match(html, /data-replay-cut-start/);
  assert.match(html, /data-replay-cut-end disabled>/);
  assert.match(html, /Начать вырезку с текущего/);
  assert.match(html, /Закончить вырезку текущим/);
  assert.match(html, /Вырезок звука нет/);
  assert.match(html, /data-replay-cut-status><\/div>/);
  assert.match(html, /data-replay-trim-error hidden/);
  assert.match(html, /data-action="close"/);
  assert.match(html, /Отмена/);
  assert.match(html, /type="submit" data-replay-trim-submit/);
  assert.match(html, /Обрезать и сохранить копию/);

  const filled = replayTrimModalBody(clip, {
    clipId: 'c1', startSec: 2, endSec: 12, muteAudio: true,
    cuts: [{ startSec: 3, endSec: 5 }, { startSec: 8, endSec: 9 }], pendingStart: 5.2
  }, 'ru', helpers);
  assert.match(filled, /value="2" data-replay-bound="start"/);
  assert.match(filled, /value="12" data-replay-bound="end"/);
  assert.match(filled, /data-replay-trim-length>10 с<\/b>/);
  assert.match(filled, /data-replay-mute checked>/);
  assert.match(filled, /data-replay-cut-end>/);
  assert.match(filled, /data-replay-cut="0"/);
  assert.match(filled, /data-replay-cut="1"/);
  assert.match(filled, /data-replay-cut-remove="0"/);
  assert.match(filled, /data-replay-cut-remove="1"/);
  assert.ok(filled.includes(formatReplaySeconds(3, 'ru')));
  assert.ok(filled.includes(formatReplaySeconds(5, 'ru')));
  assert.ok(filled.includes(formatReplaySeconds(9, 'ru')));
  assert.match(filled, /Начало вырезки:/);
  assert.ok(filled.includes(formatReplaySeconds(5.2, 'ru')));
  assert.doesNotMatch(filled, /Вырезок звука нет/);

  const clamped = replayTrimModalBody(clip, { clipId: 'c1', startSec: -10, endSec: 999, muteAudio: false, cuts: [] }, 'ru', helpers);
  assert.match(clamped, /value="0" data-replay-bound="start"/);
  assert.match(clamped, /value="30" data-replay-bound="end"/);
  assert.match(clamped, /data-replay-cut-end disabled>/);

  const zeroPending = replayTrimModalBody(clip, { clipId: 'c1', startSec: 0, endSec: 30, cuts: [], pendingStart: 0 }, 'ru', helpers);
  assert.match(zeroPending, /data-replay-cut-end>/);
  assert.match(zeroPending, /Начало вырезки:/);

  const english = replayTrimModalBody(clip, { ...baseTrim, cuts: [{ startSec: 3, endSec: 5 }], pendingStart: 1 }, 'en', helpers);
  assert.match(english, /Trim and save copy/);
  assert.match(english, /Use current time/);
  assert.match(english, /Mute all audio/);
  assert.match(english, /Start cut at current time/);
  assert.match(english, /End cut at current time/);
  assert.match(english, /Delete cut/);
  assert.ok(english.includes(translate('Начало вырезки:', 'en')));
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);

  assert.match(replayTrimCutsHtml({ cuts: null }, 'ru', helpers), /Вырезок звука нет/);
  assert.equal(replayTrimCutStatusText({ pendingStart: null }, 'ru'), '');
  assert.equal(replayTrimCutStatusText({}, 'ru'), '');
  assert.match(replayTrimCutStatusText({ pendingStart: 2 }, 'en'), /^Cut start: 2 s/);
  assert.doesNotMatch(replayTrimCutStatusText({ pendingStart: 2 }, 'en'), /[А-Яа-яЁё]/);
});

test('replay delete modal renders confirmation with escaped name', () => {
  const html = replayDeleteModalBody({ fileName: '<b>fight</b>.mp4' }, 'ru', helpers);
  assert.match(html, /class="stack replay-confirm"/);
  assert.match(html, /Удалить клип/);
  assert.doesNotMatch(html, /<b>fight<\/b>\.mp4<\/b>/);
  assert.match(html, /&lt;b&gt;fight&lt;\/b&gt;\.mp4/);
  assert.match(html, /Файл будет удалён с диска\. Отменить это действие нельзя\./);
  assert.match(html, /data-action="close"/);
  assert.match(html, /class="btn danger" type="submit">Удалить<\/button>/);

  const fallback = replayDeleteModalBody({}, 'ru', helpers);
  assert.match(fallback, /Удалить клип/);
  assert.match(fallback, /<b>Клип<\/b>\?/);

  const english = replayDeleteModalBody({ fileName: 'fight.mp4' }, 'en', helpers);
  assert.match(english, /Delete clip/);
  assert.match(english, /fight\.mp4/);
  assert.match(english, /Delete/);
  assert.doesNotMatch(english, /[А-Яа-яЁё]/);
});

test('replay formatters render clock, bytes, seconds, quality, dates and buffer text', () => {
  assert.equal(formatReplayClock(0), '0:00');
  assert.equal(formatReplayClock(5.9), '0:05');
  assert.equal(formatReplayClock(65), '1:05');
  assert.equal(formatReplayClock(600), '10:00');
  assert.equal(formatReplayClock(3600), '1:00:00');
  assert.equal(formatReplayClock(3661), '1:01:01');
  assert.equal(formatReplayClock(-5), '0:00');
  assert.equal(formatReplayClock('abc'), '0:00');
  assert.equal(formatReplayClock(undefined), '0:00');

  assert.equal(formatReplayBytes(0, 'ru'), '0 Б');
  assert.equal(formatReplayBytes(512, 'ru'), '512 Б');
  assert.equal(formatReplayBytes(1023, 'ru'), '1023 Б');
  assert.equal(formatReplayBytes(1024, 'ru'), '1 КБ');
  assert.equal(formatReplayBytes(2048, 'ru'), '2 КБ');
  assert.equal(formatReplayBytes(1048576, 'ru'), '1 МБ');
  assert.equal(formatReplayBytes(15728640, 'ru'), '15 МБ');
  assert.equal(formatReplayBytes('abc', 'ru'), '0 Б');
  assert.equal(formatReplayBytes(512, 'en'), '512 B');
  assert.equal(formatReplayBytes(2048, 'en'), '2 KB');
  assert.equal(formatReplayBytes(15728640, 'en'), '15 MB');
  assert.equal(formatReplayBytes(15728640, 'de'), '15 MB');
  assert.equal(formatReplayBytes(15728640, 'es'), '15 MB');

  assert.equal(formatReplaySeconds(12, 'ru'), '12 с');
  assert.equal(formatReplaySeconds(12, 'en'), '12 s');
  assert.equal(formatReplaySeconds(12, 'de'), '12 s');
  assert.equal(formatReplaySeconds(12, 'es'), '12 s');
  assert.equal(formatReplaySeconds(5.5, 'en'), '5.5 s');
  assert.match(formatReplaySeconds(5.5, 'ru'), /^5[,.]5 с$/);
  assert.equal(formatReplaySeconds(-3, 'ru'), '0 с');
  assert.equal(formatReplaySeconds('abc', 'ru'), '0 с');

  assert.equal(formatReplayDate('', 'ru'), '');
  assert.equal(formatReplayDate(null, 'ru'), '');
  assert.equal(formatReplayDate(undefined, 'ru'), '');
  assert.equal(formatReplayDate('not a date', 'ru'), '');
  const date = formatReplayDate('2026-12-31T10:20:30.000Z', 'ru');
  assert.ok(date.includes('2026'));
  assert.doesNotMatch(formatReplayDate('2026-12-31T10:20:30.000Z', 'en'), /[А-Яа-яЁё]/);
  assert.ok(formatReplayDate(Date.parse('2026-12-31T10:20:30.000Z'), 'ru').includes('2026'));

  assert.equal(replayClipDuration({ durationMs: 45000 }), 45);
  assert.equal(replayClipDuration({ durationMs: -5 }), 0);
  assert.equal(replayClipDuration({ durationMs: 'abc' }), 0);
  assert.equal(replayClipDuration(null), 0);

  assert.equal(replayClipQuality({ width: 1280, height: 720, fps: 60 }), '1280×720 · 60 FPS');
  assert.equal(replayClipQuality({ width: 1280, height: 720 }), '1280×720');
  assert.equal(replayClipQuality({ fps: 30 }), '30 FPS');
  assert.equal(replayClipQuality({}), '');

  assert.equal(replayClipUrl({ id: 'c1', url: '  /api/x  ' }), '/api/x');
  assert.equal(replayClipUrl({ id: 'clip 7' }), '/api/replay/clips/clip%207/file');
  assert.equal(replayClipUrl({}), '/api/replay/clips//file');

  assert.equal(replayLastSavedText(null, 'ru'), '');
  assert.equal(replayLastSavedText('', 'ru'), '');
  assert.equal(replayLastSavedText('2026-12-31T10:20:30.000Z', 'ru'), formatReplayDate('2026-12-31T10:20:30.000Z', 'ru'));
  const savedObject = replayLastSavedText({ fileName: 'clip.mp4', createdAt: '2026-12-31T10:20:30.000Z' }, 'ru');
  assert.ok(savedObject.startsWith('clip.mp4 · '));
  assert.ok(savedObject.includes(formatReplayDate('2026-12-31T10:20:30.000Z', 'ru')));
  assert.equal(replayLastSavedText({ fileName: 'only.mp4' }, 'ru'), 'only.mp4');
  assert.equal(replayLastSavedText(Date.parse('2026-12-31T10:20:30.000Z'), 'ru'), formatReplayDate(Date.parse('2026-12-31T10:20:30.000Z'), 'ru'));

  assert.equal(replayBufferText({ available: false }, 'ru'), '—');
  assert.equal(replayBufferText({ available: true, running: false, status: 'idle' }, 'ru'), 'Буфер не активен');
  assert.equal(replayBufferText({ available: true, running: true, bufferReady: true, bufferSeconds: 48.6 }, 'ru'), 'Буфер готов · 49 с');
  assert.equal(replayBufferText({ available: true, running: true, bufferReady: false, bufferSeconds: 12.4 }, 'ru'), 'Буфер заполняется · 12 с');
  assert.equal(replayBufferText({ available: true, status: 'starting', bufferReady: false, bufferSeconds: 0 }, 'ru'), 'Буфер заполняется · 0 с');
  assert.equal(replayBufferText({ available: true, running: true, bufferReady: true }, 'en'), 'Buffer ready · 0 s');
  assert.equal(replayBufferText({ available: true, running: true, bufferReady: true, bufferSeconds: 10 }, 'de'), 'Puffer bereit · 10 s');
  assert.equal(replayBufferText({ available: true, running: true, bufferReady: true, bufferSeconds: 10 }, 'es'), 'Búfer listo · 10 s');

  assert.equal(replayActive({ running: true }), true);
  assert.equal(replayActive({ status: 'running' }), true);
  assert.equal(replayActive({ status: 'starting' }), true);
  assert.equal(replayActive({ running: false, status: 'idle' }), false);
  assert.equal(replayActive({ running: false, status: 'error' }), false);
  assert.equal(replayActive(null), false);

  const unavailable = replayStatusInfo({ available: false });
  assert.equal(unavailable.tone, 'error');
  assert.equal(unavailable.label, 'Откаты недоступны');
  const errored = replayStatusInfo({ available: true, status: 'error' });
  assert.equal(errored.tone, 'error');
  assert.equal(errored.label, 'Ошибка откатов');
  const lastErrored = replayStatusInfo({ available: true, running: true, lastError: 'boom' });
  assert.equal(lastErrored.tone, 'error');
  assert.equal(lastErrored.active, true);
  const on = replayStatusInfo({ available: true, running: true });
  assert.equal(on.tone, 'ok');
  assert.equal(on.label, 'Откаты включены');
  assert.equal(on.active, true);
  const starting = replayStatusInfo({ available: true, status: 'starting' });
  assert.equal(starting.tone, 'ok');
  assert.equal(starting.active, true);
  const off = replayStatusInfo({ available: true, running: false, status: 'idle' });
  assert.equal(off.tone, 'idle');
  assert.equal(off.label, 'Откаты выключены');
  assert.equal(off.active, false);
});

test('replay strings are translated into all supported locales', () => {
  const start = app.indexOf('function replayClip(');
  const end = app.indexOf('async function pollOverlayView()');
  assert.ok(start !== -1 && end > start);
  const replayApp = app.slice(start, end);
  const pattern = /'([^'\n]*[А-Яа-яЁё][^'\n]*)'/g;
  const keys = new Set();
  for (const source of [replayViewSource, replayApp]) {
    for (const match of source.matchAll(pattern)) keys.add(match[1]);
  }
  assert.ok(keys.size > 60, 'expected replay string literals, got ' + keys.size);
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key, 'ru keeps ' + key);
    for (const lang of ['en', 'de', 'es']) {
      const value = translate(key, lang);
      assert.notEqual(value, key, lang + ' translates ' + key);
      assert.doesNotMatch(value, /[А-Яа-яЁё]/, lang + ' has no Cyrillic in ' + key + ': ' + value);
    }
  }
  assert.equal(translate('Откаты', 'en'), 'Replays');
  assert.equal(translate('Откаты', 'de'), 'Replays');
  assert.equal(translate('Откаты', 'es'), 'Repeticiones');
  assert.equal(translate('Без микрофона', 'de'), 'Kein Mikrofon');
  assert.equal(translate('Обрезать и сохранить копию', 'es'), 'Recortar y guardar copia');
  const captureKeys = [
    'Что записывать', 'Только окно Albion', 'Весь экран', 'Источник записи', 'Выбрать',
    'Нажмите клавишу или комбинацию…', 'Нажмите нужную клавишу или комбинацию. Esc — отмена.',
    'Для обычных клавиш добавьте Ctrl, Alt или Shift', 'Win не поддерживается, используйте Ctrl, Alt или Shift',
    'Эта клавиша не поддерживается',
    'Изменение источника записи, FPS, разрешения или длительности при включённых откатах перезапустит буфер.'
  ];
  for (const key of captureKeys) {
    assert.equal(translate(key, 'ru'), key);
    for (const lang of ['en', 'de', 'es']) {
      const value = translate(key, lang);
      assert.ok(value && value !== key, lang + ' misses ' + key);
      assert.doesNotMatch(value, /[А-Яа-яЁё]/, lang + ' has Cyrillic in ' + key);
    }
  }
  assert.equal(translate('Что записывать', 'en'), 'What to record');
  assert.equal(translate('Только окно Albion', 'en'), 'Albion window only');
  assert.equal(translate('Весь экран', 'en'), 'Entire screen');
  assert.equal(translate('Источник записи', 'en'), 'Capture source');
  assert.equal(translate('Выбрать', 'en'), 'Select');
  assert.equal(translate('Весь экран', 'de'), 'Ganzer Bildschirm');
  assert.equal(translate('Весь экран', 'es'), 'Toda la pantalla');
});

test('replay wiring in app.js covers nav, icons, handlers, API, polling and teardown', () => {
  assert.match(app, /import \{[^}]*replayViewBody[^}]*\} from '\.\/replay-view\.js';/);
  for (const name of ['replayStatusBody', 'replaySettingsBody', 'replayClipsBody', 'replayPlayerModalBody', 'replayTrimModalBody', 'replayDeleteModalBody', 'replayTrimCutsHtml', 'replayTrimCutStatusText', 'replayBufferText', 'replayActive', 'replayClipDuration', 'normalizeReplaySettings', 'normalizeReplayHotkey', 'replayHotkeyFromEvent', 'replayHotkeyErrorText', 'formatReplayClock', 'formatReplaySeconds']) {
    assert.ok(app.slice(app.indexOf("from './replay-view.js'") - 800, app.indexOf("from './replay-view.js'")).includes(name), name);
  }

  const navStart = app.indexOf('function navGroups(){');
  const navEnd = app.indexOf('function navMarkup');
  assert.ok(navStart !== -1 && navEnd > navStart);
  const nav = app.slice(navStart, navEnd);
  assert.ok(nav.includes("id:'tools'"));
  assert.ok(nav.includes("['replay','film','Откаты','Откаты']"));
  assert.ok(nav.includes("['macros','script','Скрипты','Скрипты']"));
  assert.ok(nav.includes("['overlay','overlay','Оверлей','Оверлей']"));
  for (const view of ['map', 'routes', 'craft', 'market', 'split', 'trades', 'loot', 'dps', 'builds', 'stats']) {
    assert.ok(nav.includes("['" + view + "'"), view);
  }

  for (const icon of ['film', 'pause', 'volume', 'mute', 'scissors', 'save', 'folder']) {
    assert.match(app, new RegExp('\\n  ' + icon + ":'[^']+'"), icon);
  }

  for (const fn of [
    'function renderReplay()', 'async function ensureReplay(', 'async function pollReplay()',
    'function replayToggle()', 'async function replaySaveClip()', 'async function replaySaveSettings()',
    'async function replayChooseFolder()', 'async function replayOpenFolder()', 'function syncReplayMergeButton()',
    'function toggleReplayClip(', 'async function replayMerge()', 'function openReplayDelete(',
    'async function submitReplayDelete()', 'function replayPlayerDestroy()', 'function mountReplayPlayer(',
    'function openReplayPlayer(', 'function openReplayTrim(', 'async function submitReplayTrim()',
    'function replayHotkeyCaptureActive()', 'function syncReplayHotkeyUi()', 'function startReplayHotkeyCapture()',
    'function stopReplayHotkeyCapture()', 'function replayHotkeyKeydown(e)'
  ]) {
    assert.ok(app.includes(fn), fn);
  }

  assert.ok(app.includes("else if(view==='replay')renderReplay();"));
  for (const action of ['replay-toggle', 'replay-save-clip', 'replay-refresh', 'replay-save-settings', 'replay-choose-folder', 'replay-open-folder', 'replay-merge', 'replay-capture-hotkey']) {
    assert.ok(app.includes("if(action==='" + action + "')"), action);
  }

  assert.ok(app.includes("if(action==='replay-capture-hotkey'){startReplayHotkeyCapture();return;}"));
  assert.ok(app.includes("document.addEventListener('keydown',replayHotkeyKeydown,true)"));
  assert.ok(app.includes("document.removeEventListener('keydown',replayHotkeyKeydown,true)"));
  const keydownStart = app.indexOf('function replayHotkeyKeydown(e){');
  const keydownEnd = app.indexOf('function syncReplaySettingsState(){', keydownStart);
  assert.ok(keydownStart !== -1 && keydownEnd > keydownStart);
  const keydownBody = app.slice(keydownStart, keydownEnd);
  assert.ok(keydownBody.includes('e.preventDefault()'));
  assert.ok(keydownBody.includes('e.stopPropagation()'));
  assert.ok(keydownBody.includes('replayHotkeyFromEvent(e)'));
  assert.ok(keydownBody.includes("result.error==='cancel'"));
  assert.ok(keydownBody.includes("result.error==='repeat'"));
  assert.ok(keydownBody.includes("result.error==='pending'"));
  assert.ok(keydownBody.includes("updateReplayDraft('hotkey',result.hotkey)"));
  assert.ok(app.includes('hotkeyCapture:replayState.hotkeyCapture'));
  assert.ok(app.includes("replayState.hotkeyCapture={active:true,error:''}"));
  assert.ok(app.includes("replayState.hotkeyCapture={active:false,error:''}"));
  assert.ok(app.includes("if(key==='captureMode')"));
  assert.ok(app.includes("if(key==='hotkey')"));
  assert.ok(app.includes("if(view!=='replay'&&replayHotkeyCaptureActive())stopReplayHotkeyCapture();"));
  assert.ok(app.includes("if(targetView!=='replay'&&replayHotkeyCaptureActive())stopReplayHotkeyCapture();"));
  assert.ok(app.includes('if(document.hidden){stopReplayHotkeyCapture();stopLivePolling();return;}'));
  assert.ok(app.includes('function replaySaveSettings()') && app.slice(app.indexOf('async function replaySaveSettings()'), app.indexOf('async function replaySaveSettings()') + 400).includes('stopReplayHotkeyCapture();'));
  assert.ok(app.includes('&&!replayHotkeyCaptureActive()){'));
  assert.ok(app.includes("panel.querySelector('[data-action=\"replay-capture-hotkey\"]')"));
  assert.ok(app.includes("panel.querySelector('[data-replay-hotkey-hint]')"));
  assert.ok(app.includes("panel.querySelector('[data-replay-hotkey-error]')"));
  assert.ok(app.includes("panel.querySelector('[data-replay-hotkey-value]')"));
  assert.ok(replayViewSource.includes('event.repeat === true'));
  assert.ok(replayViewSource.includes("data-action=\"replay-capture-hotkey\""));
  assert.ok(replayViewSource.includes('data-replay-hotkey-value'));
  assert.ok(replayViewSource.includes('data-replay-hotkey-hint'));
  assert.ok(replayViewSource.includes('data-replay-hotkey-error'));
  assert.ok(replayViewSource.includes('data-replay-setting="captureMode"'));
  assert.ok(replayViewSource.includes("checkRow('autoStart', 'Запускать откаты при запуске AO Liana'"));
  assert.ok(replayViewSource.includes("checkRow('recordWithoutAlbion', 'Работать без открытого Albion'"));
  assert.ok(app.includes("t.dataset.replaySetting!==undefined){updateReplayDraft(t.dataset.replaySetting,t.type==='checkbox'?t.checked:t.value);return;}"));
  assert.ok(app.includes("if(key==='autoStart'||key==='recordWithoutAlbion')"));
  assert.ok(app.includes("replayState.draft=normalizeReplaySettings({...replayState.draft,[key]:value===true});"));
  assert.ok(app.includes("if(view==='replay'){void ensureReplay(true);}"));

  for (const attr of ['data-replay-play', 'data-replay-trim-open', 'data-replay-delete', 'data-replay-trim-pick', 'data-replay-cut-start', 'data-replay-cut-end', 'data-replay-cut-remove']) {
    assert.ok(app.includes("closest('[" + attr + "]')"), attr);
  }
  for (const attr of ['replaySetting', 'replayBound', 'replayClipCheck', 'replayMute']) {
    assert.ok(app.includes('t.dataset.' + attr + '!==undefined'), attr);
  }
  assert.ok(app.includes("f.dataset.form==='replay-trim'"));
  assert.ok(app.includes("f.dataset.form==='replay-delete'"));

  for (const endpoint of ['/api/replay/state', '/api/replay/start', '/api/replay/stop', '/api/replay/save', '/api/replay/settings', '/api/replay/choose-folder', '/api/replay/open-folder', '/api/replay/clips/merge']) {
    assert.ok(app.includes(endpoint), endpoint);
  }
  assert.ok(app.includes('async function apiDelete(url)'));
  assert.ok(app.includes("apiDelete('/api/replay/clips/'"));
  assert.ok(app.includes("'/trim'"));
  assert.ok(app.includes('audioCuts'));
  assert.ok(app.includes('muteAudio:trim.muteAudio===true'));

  assert.ok(app.includes('function replayPlayerDestroy()'));
  assert.equal((app.match(/replayPlayerDestroy\(\);/g) || []).length >= 4, true);
  assert.ok(app.includes('requestFullscreen'));
  assert.ok(app.includes('setPointerCapture'));
  assert.ok(app.includes('playbackRate'));
  assert.ok(app.includes('player.video?.pause()'));
  assert.ok(app.includes("player.video.removeAttribute('src')"));

  assert.ok(app.includes('const routePoll={},overlayViewPoll={},clickerPoll={},replayPoll={};'));
  assert.ok(app.includes('function startReplayPolling(){startAdaptivePolling(replayPoll,'));
  assert.ok(app.includes(',()=>1600);'));
  assert.ok(app.includes("if(!hidden&&view==='replay')startReplayPolling();else stopAdaptivePolling(replayPoll);"));
  assert.ok(app.includes('stopAdaptivePolling(replayPoll);'));
  assert.ok(app.includes("else if(view==='replay')void pollReplay();"));
  assert.ok(app.includes("if(document.hidden||view!=='replay'||replayState.polling||replayState.busy)return;"));

  assert.ok(app.includes('if(sig!==replayStatusSig)'));
  assert.ok(app.includes('if(sig!==replayGallerySig)'));
  assert.ok(app.includes('!replayState.settingsDirty'));
  assert.ok(app.includes('settingsEl.contains(document.activeElement)'));
  assert.ok(app.includes('[data-replay-buffer]'));

  assert.ok(replayViewSource.includes('preload="metadata"'));
  assert.ok(replayViewSource.includes('playsinline'));
  assert.ok(replayViewSource.includes('role="slider"'));
  assert.ok(replayViewSource.includes('data-replay-video-error'));
});

test('replay styles cover layout, player, trim, themes and responsive breakpoints', () => {
  for (const selector of [
    '.replay-layout', '.replay-badge', '.replay-badge-ok', '.replay-badge-error', '.replay-badge-idle',
    '.replay-meta-grid', '.replay-kbd', '.replay-restart-note', '.replay-settings-grid', '.replay-audio-grid',
    '.replay-folder-row', '.replay-volume-row', '.replay-clip.selected', '.replay-chip-muted', '.replay-empty',
    '.modal.replay-modal', '.modal.replay-trim-modal', '.modal.replay-confirm-modal', '.replay-player',
    '.replay-stage video', '.replay-timeline', '.replay-timeline-fill', '.replay-timeline-thumb',
    '.replay-controls', '.replay-player.playing .replay-play-toggle .replay-icon-pause',
    '.replay-player.muted .replay-mute .replay-icon-mute', '.replay-player-actions', '.replay-trim-panel',
    '.replay-trim-range', '.replay-trim-bound', '.replay-trim-mute', '.replay-cuts', '.replay-cut',
    '.replay-cut-range', '.replay-cut-status', '.replay-hint', '.replay-confirm',
    '.replay-hotkey-field', '.replay-hotkey-control', '.replay-hotkey-value', '.replay-hotkey-btn',
    '.replay-hotkey-hint', '.replay-hotkey-error', '.replay-options', '.replay-option', '.replay-restart-note .icon'
  ]) {
    assert.ok(css.includes(selector + '{') || css.includes(selector + ',') || css.includes(selector + ' '), selector);
  }
  assert.match(css, /\.replay-restart-note\{display:flex;align-items:flex-start;gap:8px;/);
  assert.match(css, /\.replay-restart-note \.icon\{width:16px;height:16px;flex:none;color:currentColor/);
  assert.match(css, /\.replay-restart-note>span\{flex:1 1 auto;min-width:0;overflow-wrap:anywhere\}/);
  assert.match(css, /html\.app-transparent #app \.replay-clip/);
  assert.match(css, /html\.app-transparent #modal-root \.replay-trim-mute/);
  assert.match(css, /@media\(max-width:800px\)\{/);
  assert.match(css, /@media\(max-width:560px\)\{/);
  assert.doesNotMatch(css, /radial-gradient/i);
  const blockStart = css.indexOf('.replay-layout{');
  const blockEnd = css.indexOf('@media(prefers-reduced-motion:reduce){', blockStart);
  assert.ok(blockStart !== -1 && blockEnd > blockStart);
  const block = css.slice(blockStart, blockEnd);
  assert.ok(block.includes('var(--accent)'));
  assert.ok(block.includes('var(--accent-grad)'));
  assert.ok(block.includes('var(--line)'));
  assert.ok(block.includes('var(--muted)'));
  assert.ok(block.includes('var(--panel)'));
  assert.ok(block.includes('var(--green)'));
  assert.ok(block.includes('var(--red)'));
});
