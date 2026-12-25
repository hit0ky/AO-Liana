import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDesktopSettings,
  normalizeSize,
  DEFAULT_DESKTOP_SETTINGS,
  DESKTOP_VERSION
} from '../src/desktop-settings.js';
import { WINDOW_RESOLUTIONS } from '../src/settings-view.js';

test('desktop settings validate sizes and presets', () => {
  assert.deepEqual(normalizeSize(0, 0), { width: 0, height: 0 });
  assert.deepEqual(normalizeSize(-5, -1), { width: 0, height: 0 });
  assert.equal(normalizeSize(0, 720), null);
  assert.equal(normalizeSize(1280, 0), null);
  assert.equal(normalizeSize('1280', '720'), null);
  assert.equal(normalizeSize(NaN, 720), null);
  assert.deepEqual(normalizeSize(100, 100), { width: 800, height: 560 });
  assert.deepEqual(normalizeSize(9999, 9999), { width: 3840, height: 2160 });
  assert.deepEqual(normalizeSize(1366.4, 768.6), { width: 1366, height: 769 });
  assert.ok(WINDOW_RESOLUTIONS.some(item => item.id === 'auto' && item.width === 0 && item.height === 0));
});

test('desktop settings persist, sanitize and emit signals', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-desktop-'));
  try {
    const configPath = path.join(dir, 'nested', 'desktop.json');
    const signals = [];
    const service = createDesktopSettings({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.get(), { ...DEFAULT_DESKTOP_SETTINGS, version: DESKTOP_VERSION });
    assert.deepEqual(signals, []);

    const enabled = service.update({ autostart: true });
    assert.equal(enabled.autostart, true);
    assert.equal(enabled.width, 0);
    assert.equal(enabled.height, 0);
    assert.deepEqual(signals, ['autostart=1;width=0;height=0;transparent=0']);
    assert.deepEqual(JSON.parse(readFileSync(configPath, 'utf8')), {
      version: DESKTOP_VERSION, autostart: true, width: 0, height: 0, autoCheckUpdates: true, transparent: false
    });

    const preset = service.update({ resolution: '1920x1080' });
    assert.equal(preset.width, 1920);
    assert.equal(preset.height, 1080);
    assert.equal(signals[signals.length - 1], 'autostart=1;width=1920;height=1080;transparent=0');

    assert.equal(service.update({ resolution: 'nope' }).width, 1920);
    assert.equal(service.update({ autostart: 'yes' }).autostart, true);
    assert.equal(service.update({ width: 5000, height: 5000 }).width, 3840);
    assert.equal(service.get().height, 2160);
    assert.equal(service.update({ width: 1000, height: 0 }).height, 2160);
    assert.equal(service.update({ width: 1000 }).width, 3840);

    const auto = service.update({ resolution: 'auto' });
    assert.deepEqual(auto, { version: DESKTOP_VERSION, autostart: true, width: 0, height: 0, autoCheckUpdates: true, transparent: false });

    const off = service.update({ autostart: false, width: 1280, height: 720 });
    assert.deepEqual(off, { version: DESKTOP_VERSION, autostart: false, width: 1280, height: 720, autoCheckUpdates: true, transparent: false });
    assert.equal(signals[signals.length - 1], 'autostart=0;width=1280;height=720;transparent=0');

    const transparent = service.update({ transparent: true });
    assert.equal(transparent.transparent, true);
    assert.equal(signals[signals.length - 1], 'autostart=0;width=1280;height=720;transparent=1');
    assert.equal(service.update({ transparent: 'yes' }).transparent, true);

    const noAutoCheck = service.update({ autoCheckUpdates: false, transparent: false });
    assert.equal(noAutoCheck.autoCheckUpdates, false);
    assert.equal(noAutoCheck.autostart, false);
    assert.equal(noAutoCheck.transparent, false);
    assert.equal(signals[signals.length - 1], 'autostart=0;width=1280;height=720;transparent=0');
    assert.equal(service.update({ autoCheckUpdates: 'yes' }).autoCheckUpdates, false);

    service.uninstall();
    assert.equal(signals[signals.length - 1], 'uninstall');

    const reloaded = createDesktopSettings({ configPath });
    assert.deepEqual(reloaded.get(), noAutoCheck);
    reloaded.signal();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('desktop settings ignore malformed config files', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-desktop-bad-'));
  try {
    const configPath = path.join(dir, 'desktop.json');
    writeFileSync(configPath, '{broken');
    assert.deepEqual(createDesktopSettings({ configPath }).get(), { ...DEFAULT_DESKTOP_SETTINGS, version: DESKTOP_VERSION });
    writeFileSync(configPath, JSON.stringify({ autostart: true, width: 9999, height: 100 }));
    const clamped = createDesktopSettings({ configPath }).get();
    assert.equal(clamped.autostart, true);
    assert.equal(clamped.width, 3840);
    assert.equal(clamped.height, 560);
    assert.deepEqual(createDesktopSettings({}).get(), { ...DEFAULT_DESKTOP_SETTINGS, version: DESKTOP_VERSION });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
