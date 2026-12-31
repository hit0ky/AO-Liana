import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_REPLAY_SETTINGS,
  REPLAY_CAPTURE_MODES,
  sanitizeReplaySettings,
  sanitizeReplayHotkey,
  resolveOutputDir,
  createReplaySettings
} from '../src/replay-settings.js';

test('replay settings expose defaults and sanitize invalid input', () => {
  assert.deepEqual({ ...DEFAULT_REPLAY_SETTINGS }, {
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
  assert.equal(Object.isFrozen(DEFAULT_REPLAY_SETTINGS), true);
  assert.equal(Object.isFrozen(REPLAY_CAPTURE_MODES), true);
  assert.deepEqual([...REPLAY_CAPTURE_MODES], ['window', 'screen']);
  assert.deepEqual(sanitizeReplaySettings(null), { ...DEFAULT_REPLAY_SETTINGS });
  assert.deepEqual(sanitizeReplaySettings([]), { ...DEFAULT_REPLAY_SETTINGS });
  assert.deepEqual(sanitizeReplaySettings('bad'), { ...DEFAULT_REPLAY_SETTINGS });

  assert.equal(sanitizeReplaySettings({ fps: 15 }).fps, 15);
  assert.equal(sanitizeReplaySettings({ fps: 30 }).fps, 30);
  assert.equal(sanitizeReplaySettings({ fps: 120 }).fps, 120);
  assert.equal(sanitizeReplaySettings({ fps: 120 }).resolution, 720);
  assert.equal(sanitizeReplaySettings({ fps: '30' }).fps, 30);
  assert.equal(sanitizeReplaySettings({ fps: 25 }).fps, 60);
  assert.equal(sanitizeReplaySettings({ fps: 'fast' }).fps, 60);

  assert.equal(sanitizeReplaySettings({ resolution: 480 }).resolution, 480);
  assert.equal(sanitizeReplaySettings({ resolution: 1080 }).resolution, 1080);
  assert.equal(sanitizeReplaySettings({ resolution: 2160 }).resolution, 720);
  assert.equal(sanitizeReplaySettings({ resolution: '720' }).resolution, 720);

  assert.equal(sanitizeReplaySettings({ durationSec: 30 }).durationSec, 30);
  assert.equal(sanitizeReplaySettings({ durationSec: 300 }).durationSec, 300);
  assert.equal(sanitizeReplaySettings({ durationSec: 600 }).durationSec, 60);

  assert.equal(sanitizeReplaySettings({ gameVolume: 500 }).gameVolume, 200);
  assert.equal(sanitizeReplaySettings({ gameVolume: -10 }).gameVolume, 0);
  assert.equal(sanitizeReplaySettings({ gameVolume: 33.6 }).gameVolume, 34);
  assert.equal(sanitizeReplaySettings({ gameVolume: 'loud' }).gameVolume, 100);
  assert.equal(sanitizeReplaySettings({ micVolume: '55' }).micVolume, 55);
  assert.equal(sanitizeReplaySettings({ micVolume: 250 }).micVolume, 200);

  assert.equal(sanitizeReplaySettings({ hotkey: 'f3' }).hotkey, 'F3');
  assert.equal(sanitizeReplaySettings({ hotkey: ' F12 ' }).hotkey, 'F12');
  assert.equal(sanitizeReplaySettings({ hotkey: 'F13' }).hotkey, 'F10');
  assert.equal(sanitizeReplaySettings({ hotkey: 'F0' }).hotkey, 'F10');
  assert.equal(sanitizeReplaySettings({ hotkey: 'Space' }).hotkey, 'F10');
  assert.equal(sanitizeReplaySettings({ hotkey: 5 }).hotkey, 'F10');
});

test('replay settings sanitize hotkey combinations', () => {
  assert.equal(sanitizeReplayHotkey('f3'), 'F3');
  assert.equal(sanitizeReplayHotkey(' F12 '), 'F12');
  assert.equal(sanitizeReplayHotkey('ctrl+shift+f10'), 'Ctrl+Shift+F10');
  assert.equal(sanitizeReplayHotkey('CTRL + F10'), 'Ctrl+F10');
  assert.equal(sanitizeReplayHotkey(' alt + a '), 'Alt+A');
  assert.equal(sanitizeReplayHotkey('Ctrl+Insert'), 'Ctrl+Insert');
  assert.equal(sanitizeReplayHotkey('Ctrl+Shift+1'), 'Ctrl+Shift+1');
  assert.equal(sanitizeReplayHotkey('shift+ctrl+f1'), 'Ctrl+Shift+F1');
  assert.equal(sanitizeReplayHotkey('Control+F2'), 'Ctrl+F2');
  assert.equal(sanitizeReplayHotkey('ctrl+alt+shift+pageup'), 'Ctrl+Alt+Shift+PageUp');
  assert.equal(sanitizeReplayHotkey('Alt+Delete'), 'Alt+Delete');
  assert.equal(sanitizeReplayHotkey('Ctrl+Space'), 'Ctrl+Space');
  assert.equal(sanitizeReplayHotkey('Alt+Home'), 'Alt+Home');
  assert.equal(sanitizeReplayHotkey('Shift+End'), 'Shift+End');
  assert.equal(sanitizeReplayHotkey('Ctrl+PageDown'), 'Ctrl+PageDown');
  assert.equal(sanitizeReplayHotkey('Alt+0'), 'Alt+0');

  const fallbackCases = [
    'space', 'a', '0', 'Insert', 'F13', 'F0', 'F01', 'Escape', 'Tab', 'Enter', 'Win+F10', 'Meta+F10',
    'Ctrl+Ctrl+F10', 'Ctrl+Shift+Ctrl+F10', 'Ctrl+F10+Alt', 'Ctrl+', '+F10', 'Ctrl++F10', 'Ctrl+F10+',
    'Ctrl+F13', 'Ctrl+Win+F10', 'Ctrl+Alt+Shift', 'Ctrl+Alt+Shift+1+2', '', '   ', 'Ctrl+F10 ' + 'x'.repeat(60),
    'Ctrl+A B', 'Ctrl+Ж', 'x'.repeat(100)
  ];
  for (const value of fallbackCases) {
    assert.equal(sanitizeReplayHotkey(value), 'F10', JSON.stringify(value));
    assert.equal(sanitizeReplaySettings({ hotkey: value }).hotkey, 'F10', JSON.stringify(value));
  }
  for (const bad of [5, null, undefined, {}, [], true, NaN]) {
    assert.equal(sanitizeReplayHotkey(bad), 'F10', String(bad));
    assert.equal(sanitizeReplaySettings({ hotkey: bad }).hotkey, 'F10', String(bad));
  }

  assert.equal(sanitizeReplayHotkey('ctrl+shift+f10', 'Alt+A'), 'Ctrl+Shift+F10');
  assert.equal(sanitizeReplayHotkey('Escape', 'Alt+A'), 'Alt+A');
  assert.equal(sanitizeReplayHotkey('Escape', 'bad'), 'F10');
  assert.equal(sanitizeReplayHotkey('Escape', 42), 'F10');
  assert.equal(sanitizeReplaySettings({ hotkey: 'Win+F10' }, { hotkey: 'Ctrl+Shift+F5' }).hotkey, 'Ctrl+Shift+F5');
});

test('replay settings sanitize capture mode', () => {
  assert.equal(sanitizeReplaySettings({}).captureMode, 'window');
  assert.equal(sanitizeReplaySettings({ captureMode: 'window' }).captureMode, 'window');
  assert.equal(sanitizeReplaySettings({ captureMode: 'screen' }).captureMode, 'screen');
  assert.equal(sanitizeReplaySettings({ captureMode: ' Screen ' }).captureMode, 'screen');
  assert.equal(sanitizeReplaySettings({ captureMode: 'WINDOW' }).captureMode, 'window');
  for (const bad of ['desktop', '', '   ', 'monitor', 'all', 'full', 1, 0, null, true, {}, []]) {
    assert.equal(sanitizeReplaySettings({ captureMode: bad }).captureMode, 'window', String(bad));
    assert.equal(sanitizeReplaySettings({ captureMode: bad }, { captureMode: 'screen' }).captureMode, 'screen', String(bad));
  }
  assert.equal(sanitizeReplaySettings({ fps: 30 }, { captureMode: 'screen' }).captureMode, 'screen');
  assert.equal(sanitizeReplaySettings({ hotkey: 'Ctrl+F1' }, { captureMode: 'screen', hotkey: 'Alt+A' }).captureMode, 'screen');
  assert.equal(sanitizeReplaySettings({}, { captureMode: 'desktop' }).captureMode, 'window');
});

test('replay settings sanitize paths and device identifiers', () => {
  assert.equal(sanitizeReplaySettings({ outputDir: '  C:\\Clips  ' }).outputDir, 'C:\\Clips');
  assert.equal(sanitizeReplaySettings({ outputDir: '' }).outputDir, '');
  assert.equal(sanitizeReplaySettings({ outputDir: '   ' }).outputDir, '');
  assert.equal(sanitizeReplaySettings({ outputDir: 'a\u0000b' }).outputDir, 'ab');
  assert.equal(sanitizeReplaySettings({ outputDir: 'x'.repeat(401) }).outputDir, '');
  assert.equal(sanitizeReplaySettings({ outputDir: 'bad<name' }).outputDir, '');
  assert.equal(sanitizeReplaySettings({ outputDir: 'bad|name' }).outputDir, '');
  assert.equal(sanitizeReplaySettings({ outputDir: 42 }).outputDir, '');

  assert.equal(sanitizeReplaySettings({ audioOutput: 'Speakers' }).audioOutput, 'Speakers');
  assert.equal(sanitizeReplaySettings({ audioOutput: '  ' }).audioOutput, 'default');
  assert.equal(sanitizeReplaySettings({ audioOutput: 5 }).audioOutput, 'default');
  assert.equal(sanitizeReplaySettings({ audioOutput: 'x'.repeat(201) }).audioOutput, 'default');
  assert.equal(sanitizeReplaySettings({ audioInput: 'Mic USB' }).audioInput, 'Mic USB');
  assert.equal(sanitizeReplaySettings({ audioInput: '' }).audioInput, 'none');
  assert.equal(sanitizeReplaySettings({ audioInput: null }).audioInput, 'none');

  const current = { fps: 30, resolution: 1080, durationSec: 180, outputDir: 'D:\\Replays', audioOutput: 'speakers', audioInput: 'mic', gameVolume: 40, micVolume: 60, hotkey: 'F4', captureMode: 'screen', autoStart: true, recordWithoutAlbion: true };
  const patched = sanitizeReplaySettings({ fps: 120, resolution: 'bad', gameVolume: 9999, hotkey: 'F11' }, current);
  assert.deepEqual(patched, {
    fps: 120,
    resolution: 1080,
    durationSec: 180,
    outputDir: 'D:\\Replays',
    audioOutput: 'speakers',
    audioInput: 'mic',
    gameVolume: 200,
    micVolume: 60,
    hotkey: 'F11',
    captureMode: 'screen',
    autoStart: true,
    recordWithoutAlbion: true
  });
  const partial = sanitizeReplaySettings({ fps: 60, captureMode: 'screen' }, current);
  assert.equal(partial.hotkey, 'F4');
  assert.equal(partial.captureMode, 'screen');
  const keptHotkey = sanitizeReplaySettings({ captureMode: 'window' }, current);
  assert.equal(keptHotkey.hotkey, 'F4');
  assert.equal(keptHotkey.captureMode, 'window');
  const badHotkeyKeepsBase = sanitizeReplaySettings({ hotkey: 'Escape' }, current);
  assert.equal(badHotkeyKeepsBase.hotkey, 'F4');
  const invalidBase = sanitizeReplaySettings({}, { fps: 999, resolution: 123, hotkey: 'F99', gameVolume: 'x', captureMode: 'desktop' });
  assert.deepEqual(invalidBase, { ...DEFAULT_REPLAY_SETTINGS });
});

test('resolveOutputDir expands the default folder and resolves custom paths', () => {
  assert.equal(resolveOutputDir({ ...DEFAULT_REPLAY_SETTINGS }), path.join(os.homedir(), 'Videos', 'AO Liana Replays'));
  assert.equal(resolveOutputDir({ ...DEFAULT_REPLAY_SETTINGS }, { home: path.join('C:', 'Users', 'Tester') }), path.join('C:', 'Users', 'Tester', 'Videos', 'AO Liana Replays'));
  const custom = resolveOutputDir({ ...DEFAULT_REPLAY_SETTINGS, outputDir: path.join(os.tmpdir(), 'ao-clips') });
  assert.equal(custom, path.resolve(path.join(os.tmpdir(), 'ao-clips')));
  assert.equal(resolveOutputDir({ ...DEFAULT_REPLAY_SETTINGS, outputDir: 'replays-relative' }), path.resolve('replays-relative'));
  assert.equal(resolveOutputDir(null), path.join(os.homedir(), 'Videos', 'AO Liana Replays'));
});

test('replay settings persist partial updates atomically and survive reload', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-settings-'));
  try {
    const configPath = path.join(dir, 'nested', 'replay.json');
    const signals = [];
    const settings = createReplaySettings({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(settings.get(), { ...DEFAULT_REPLAY_SETTINGS });
    assert.deepEqual(signals, []);

    const updated = settings.update({ fps: 30, gameVolume: 50 });
    assert.equal(updated.fps, 30);
    assert.equal(updated.gameVolume, 50);
    assert.equal(updated.resolution, 720);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), updated);
    assert.deepEqual(signals[signals.length - 1], updated);

    const patched = settings.update({ hotkey: 'f4', outputDir: path.join(dir, 'clips'), micVolume: 900 });
    assert.equal(patched.fps, 30);
    assert.equal(patched.gameVolume, 50);
    assert.equal(patched.hotkey, 'F4');
    assert.equal(patched.micVolume, 200);
    assert.equal(patched.outputDir, path.join(dir, 'clips'));
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), patched);

    const ignored = settings.update([]);
    assert.deepEqual(ignored, patched);
    assert.deepEqual(settings.update(null), patched);
    const badField = settings.update({ fps: 999, hotkey: 'bad' });
    assert.equal(badField.fps, 30);
    assert.equal(badField.hotkey, 'F4');
    assert.deepEqual(settings.update({}), badField);

    const combined = settings.update({ hotkey: 'ctrl+shift+f10', captureMode: 'screen' });
    assert.equal(combined.hotkey, 'Ctrl+Shift+F10');
    assert.equal(combined.captureMode, 'screen');
    assert.equal(combined.fps, 30);
    const partialCombined = settings.update({ gameVolume: 55 });
    assert.equal(partialCombined.hotkey, 'Ctrl+Shift+F10');
    assert.equal(partialCombined.captureMode, 'screen');
    const badMode = settings.update({ captureMode: 'desktop', hotkey: 'a' });
    assert.equal(badMode.captureMode, 'screen');
    assert.equal(badMode.hotkey, 'Ctrl+Shift+F10');
    const badField2 = badMode;

    const reloaded = createReplaySettings({ configPath });
    assert.deepEqual(reloaded.get(), badField2);

    const cleared = settings.update({ outputDir: '' });
    assert.equal(cleared.outputDir, '');
    assert.equal(cleared.fps, 30);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), cleared);

    const memoryOnly = createReplaySettings({});
    assert.equal(memoryOnly.update({ durationSec: 180 }).durationSec, 180);
    assert.equal(memoryOnly.get().durationSec, 180);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay settings ignore malformed stored config and sanitize loaded values', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-settings-bad-'));
  try {
    const configPath = path.join(dir, 'replay.json');
    writeFileSync(configPath, '{broken');
    assert.deepEqual(createReplaySettings({ configPath }).get(), { ...DEFAULT_REPLAY_SETTINGS });

    writeFileSync(configPath, JSON.stringify({
      fps: 120,
      resolution: 1080,
      durationSec: 180,
      outputDir: path.join(dir, 'videos'),
      audioOutput: 'speakers',
      audioInput: 'mic',
      gameVolume: 999,
      micVolume: -3,
      hotkey: 'alt + shift + pagedown',
      captureMode: 'screen'
    }));
    assert.deepEqual(createReplaySettings({ configPath }).get(), {
      fps: 120,
      resolution: 1080,
      durationSec: 180,
      outputDir: path.join(dir, 'videos'),
      audioOutput: 'speakers',
      audioInput: 'mic',
      gameVolume: 200,
      micVolume: 0,
      hotkey: 'Alt+Shift+PageDown',
      captureMode: 'screen',
      autoStart: false,
      recordWithoutAlbion: false
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replay settings sanitize autoStart and recordWithoutAlbion flags', () => {
  assert.equal(DEFAULT_REPLAY_SETTINGS.autoStart, false);
  assert.equal(DEFAULT_REPLAY_SETTINGS.recordWithoutAlbion, false);
  assert.equal(sanitizeReplaySettings({}).autoStart, false);
  assert.equal(sanitizeReplaySettings({}).recordWithoutAlbion, false);
  assert.equal(sanitizeReplaySettings({ autoStart: true }).autoStart, true);
  assert.equal(sanitizeReplaySettings({ autoStart: false }).autoStart, false);
  assert.equal(sanitizeReplaySettings({ recordWithoutAlbion: true }).recordWithoutAlbion, true);
  assert.equal(sanitizeReplaySettings({ recordWithoutAlbion: false }).recordWithoutAlbion, false);
  for (const bad of ['true', 'false', 1, 0, null, {}, [], Number.NaN]) {
    assert.equal(sanitizeReplaySettings({ autoStart: bad }).autoStart, false, 'autoStart ' + String(bad));
    assert.equal(sanitizeReplaySettings({ autoStart: bad }, { autoStart: true }).autoStart, true, 'autoStart base ' + String(bad));
    assert.equal(sanitizeReplaySettings({ recordWithoutAlbion: bad }).recordWithoutAlbion, false, 'recordWithoutAlbion ' + String(bad));
    assert.equal(sanitizeReplaySettings({ recordWithoutAlbion: bad }, { recordWithoutAlbion: true }).recordWithoutAlbion, true, 'recordWithoutAlbion base ' + String(bad));
  }
  const base = { fps: 30, autoStart: true, recordWithoutAlbion: true };
  const partial = sanitizeReplaySettings({ fps: 60 }, base);
  assert.equal(partial.fps, 60);
  assert.equal(partial.autoStart, true);
  assert.equal(partial.recordWithoutAlbion, true);
  const toggled = sanitizeReplaySettings({ autoStart: false }, base);
  assert.equal(toggled.autoStart, false);
  assert.equal(toggled.recordWithoutAlbion, true);
  const junk = sanitizeReplaySettings({ autoStart: 'yes', recordWithoutAlbion: 1 }, base);
  assert.equal(junk.autoStart, true);
  assert.equal(junk.recordWithoutAlbion, true);
});

test('replay settings persist boolean flags in JSON across reloads', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-replay-settings-flags-'));
  try {
    const configPath = path.join(dir, 'replay.json');
    const settings = createReplaySettings({ configPath });
    const updated = settings.update({ autoStart: true, recordWithoutAlbion: true });
    assert.equal(updated.autoStart, true);
    assert.equal(updated.recordWithoutAlbion, true);
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.autoStart, true);
    assert.equal(stored.recordWithoutAlbion, true);
    const reloaded = createReplaySettings({ configPath });
    assert.equal(reloaded.get().autoStart, true);
    assert.equal(reloaded.get().recordWithoutAlbion, true);

    const partial = reloaded.update({ fps: 30 });
    assert.equal(partial.autoStart, true);
    assert.equal(partial.recordWithoutAlbion, true);
    assert.equal(partial.fps, 30);

    const off = reloaded.update({ autoStart: false });
    assert.equal(off.autoStart, false);
    assert.equal(off.recordWithoutAlbion, true);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).autoStart, false);

    const junk = reloaded.update({ autoStart: 'on', recordWithoutAlbion: 'off' });
    assert.equal(junk.autoStart, false);
    assert.equal(junk.recordWithoutAlbion, true);
    assert.equal(createReplaySettings({ configPath }).get().recordWithoutAlbion, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
