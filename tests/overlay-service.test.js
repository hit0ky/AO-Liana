import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOverlayService, HIDDEN_REVEAL_MS, OVERLAY_MAX_WINDOWS } from '../src/overlay-service.js';
import { DEFAULT_OVERLAY } from '../src/overlay-view.js';

test('overlay service sanitizes updates and emits show/hide signals', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-'));
  try {
    const configPath = path.join(dir, 'nested', 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(signals, []);
    assert.equal(service.get().enabled, false);
    assert.equal(service.get().configured, false);
    assert.equal('zone' in service.get(), false);

    const updated = service.update({
      enabled: true,
      configured: true,
      corner: 'bl',
      widgets: ['portal', 'unknown', 'portal'],
      zone: 'ignored'
    });
    assert.equal(updated.enabled, true);
    assert.equal(updated.configured, true);
    assert.equal(updated.corner, 'bl');
    assert.deepEqual(updated.widgets, ['portal']);
    assert.equal('zone' in updated, false);
    assert.deepEqual(signals, ['show:main:bl::']);

    const kept = service.update({ corner: 'nowhere', widgets: 'bad' });
    assert.equal(kept.corner, 'bl');
    assert.deepEqual(kept.widgets, ['portal']);

    const collapsed = service.update({ collapsed: true });
    assert.equal(collapsed.collapsed, true);
    assert.equal(service.update({ collapsed: 'yes' }).collapsed, true);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).collapsed, true);
    assert.equal(service.update({ collapsed: false }).collapsed, false);
    assert.equal(signals[signals.length - 1], 'show:main:bl::');
    signals.length = 0;

    const hidden = service.update({ hidden: true });
    assert.equal(hidden.hidden, true);
    assert.equal(service.update({ hidden: 'yes' }).hidden, true);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).hidden, true);
    assert.deepEqual(signals, ['show:main:bl:::hidden', 'show:main:bl:::hidden']);
    assert.equal(service.update({ hidden: false }).hidden, false);
    assert.equal(signals[signals.length - 1], 'show:main:bl::');
    signals.length = 0;

    assert.equal(service.get().buffAlerts, true);
    assert.equal(service.update({ buffAlerts: false }).buffAlerts, false);
    assert.equal(service.update({ buffAlerts: 'no' }).buffAlerts, false);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).buffAlerts, false);
    assert.equal(service.update({ buffAlerts: true }).buffAlerts, true);
    signals.length = 0;

    const placed = service.update({ x: 320.4, y: -12.6 });
    assert.equal(placed.x, 320);
    assert.equal(placed.y, -13);
    assert.deepEqual(signals, ['show:main:bl:320:-13']);

    const clamped = service.update({ x: 'bad', y: 1e9 });
    assert.equal(clamped.x, 320);
    assert.equal(clamped.y, 20000);
    assert.equal(signals[signals.length - 1], 'show:main:bl:320:20000');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.corner, 'bl');
    assert.equal(stored.x, 320);
    assert.equal(stored.y, 20000);
    assert.deepEqual(stored.widgets, ['portal']);
    assert.equal('zone' in stored, false);

    const reset = service.update({ x: null, y: null });
    assert.equal(reset.x, null);
    assert.equal(reset.y, null);
    assert.equal(signals[signals.length - 1], 'show:main:bl::');

    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
    const storedOff = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(storedOff.enabled, false);

    const reloaded = createOverlayService({ configPath });
    assert.deepEqual(reloaded.get(), storedOff);
    assert.equal(reloaded.get().enabled, false);
    assert.equal(reloaded.get().x, null);

    reloaded.signal();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service keeps detected portal zone as runtime state only', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-live-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const service = createOverlayService({ configPath });
    assert.deepEqual(service.live(), { zone: '', at: 0, kind: '' });

    const detected = service.setDetected('  Cases-Ugumlos\u0007 ');
    assert.equal(detected.zone, 'Cases-Ugumlos');
    assert.equal(detected.kind, 'avalon');
    assert.equal(typeof detected.at, 'number');
    assert.deepEqual(service.live(), detected);

    assert.equal(service.setDetected('x'.repeat(80)).zone.length, 60);
    const previous = service.live();
    assert.deepEqual(service.setDetected(42), previous);
    assert.deepEqual(service.setDetected(''), previous);
    assert.equal(service.live().zone, previous.zone);
    assert.equal('zone' in service.get(), false);

    service.update({ enabled: true });
    service.setDetected('Casitos-Alieam');
    const reloaded = createOverlayService({ configPath });
    assert.equal(reloaded.live().zone, '');
    assert.equal(reloaded.get().enabled, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hidden overlay reveals for three seconds when a new portal is detected', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-reveal-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value), revealMs: 150 });
    assert.equal(HIDDEN_REVEAL_MS, 3000);

    service.update({ enabled: true, hidden: true });
    assert.deepEqual(signals, ['show:main:tr:::hidden']);
    signals.length = 0;

    service.setDetected('Zone-A');
    assert.deepEqual(signals, ['show:main:tr::']);
    await new Promise(resolve => setTimeout(resolve, 70));
    service.setDetected('Zone-B');
    assert.deepEqual(signals, ['show:main:tr::']);
    await new Promise(resolve => setTimeout(resolve, 70));
    assert.deepEqual(signals, ['show:main:tr::']);
    await new Promise(resolve => setTimeout(resolve, 130));
    assert.deepEqual(signals, ['show:main:tr::', 'show:main:tr:::hidden']);

    service.setDetected('Zone-C');
    assert.equal(signals[signals.length - 1], 'show:main:tr::');
    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(signals[signals.length - 1], 'hide');

    service.setDetected('Zone-D');
    assert.equal(signals[signals.length - 1], 'hide');
    assert.equal(service.live().zone, 'Zone-D');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service tracks ordinary and avalon kinds for detected zones', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-kind-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const service = createOverlayService({ configPath });
    assert.deepEqual(service.live(), { zone: '', at: 0, kind: '' });

    const ordinary = service.setDetected(' Windgrass Border ', 'ordinary');
    assert.equal(ordinary.zone, 'Windgrass Border');
    assert.equal(ordinary.kind, 'ordinary');
    assert.equal(typeof ordinary.at, 'number');
    assert.ok(ordinary.at > 0);
    assert.deepEqual(service.live(), ordinary);

    const keptOrdinary = service.live();
    assert.deepEqual(service.setDetected('', 'avalon'), keptOrdinary);
    assert.deepEqual(service.setDetected('   ', 'avalon'), keptOrdinary);
    assert.deepEqual(service.setDetected('\u0007', 'avalon'), keptOrdinary);
    assert.deepEqual(service.setDetected(null, 'avalon'), keptOrdinary);
    assert.deepEqual(service.setDetected(42, 'ordinary'), keptOrdinary);
    assert.deepEqual(service.setDetected({ zone: 'X' }, 'ordinary'), keptOrdinary);
    assert.deepEqual(service.live(), keptOrdinary);

    const avalon = service.setDetected('Cases-Ugumlos');
    assert.equal(avalon.zone, 'Cases-Ugumlos');
    assert.equal(avalon.kind, 'avalon');
    assert.equal(typeof avalon.at, 'number');
    assert.deepEqual(service.live(), avalon);

    const keptAvalon = service.live();
    assert.deepEqual(service.setDetected('', 'ordinary'), keptAvalon);
    assert.deepEqual(service.setDetected(0, 'ordinary'), keptAvalon);
    assert.deepEqual(service.live(), keptAvalon);
    assert.equal(service.live().kind, 'avalon');

    assert.equal(service.setDetected('X', 'weird').kind, 'avalon');
    assert.equal(service.setDetected('Y', '').kind, 'avalon');
    assert.equal(service.setDetected('Z', 42).kind, 'avalon');
    assert.equal(service.setDetected('Windgrass Border', 'ordinary').zone, 'Windgrass Border');
    assert.equal(service.setDetected('Windgrass Border', 'ordinary').kind, 'ordinary');
    assert.equal(service.setDetected('x'.repeat(80), 'ordinary').zone.length, 60);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hidden overlay reveals for ordinary zones as well as avalon portals', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-reveal-ordinary-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value), revealMs: 150 });
    service.update({ enabled: true, hidden: true });
    assert.deepEqual(signals, ['show:main:tr:::hidden']);
    signals.length = 0;

    const ordinary = service.setDetected('Windgrass Border', 'ordinary');
    assert.equal(ordinary.zone, 'Windgrass Border');
    assert.equal(ordinary.kind, 'ordinary');
    assert.deepEqual(signals, ['show:main:tr::']);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(signals, ['show:main:tr::', 'show:main:tr:::hidden']);

    service.setDetected('Windgrass Border', 'ordinary');
    assert.deepEqual(signals, ['show:main:tr::', 'show:main:tr:::hidden', 'show:main:tr::']);
    service.update({ enabled: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service keeps move mode as runtime state only', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-move-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.move(), { active: false });
    assert.deepEqual(service.setMove(true), { active: false });
    assert.deepEqual(signals, []);

    service.update({ enabled: true, corner: 'br', x: 100, y: 200 });
    assert.deepEqual(signals, ['show:main:br:100:200']);
    assert.deepEqual(service.setMove(true), { active: true });
    assert.equal(signals[signals.length - 1], 'show:main:br:100:200:move');
    assert.deepEqual(service.setMove(true), { active: true });
    assert.equal(signals.filter(value => value.endsWith(':move')).length, 1);

    service.update({ hidden: true });
    assert.equal(signals[signals.length - 1], 'show:main:br:100:200:move:hidden');
    service.update({ hidden: false });
    assert.equal(signals[signals.length - 1], 'show:main:br:100:200:move');

    const moved = service.update({ x: 140, y: 260 });
    assert.equal(moved.x, 140);
    assert.equal(signals[signals.length - 1], 'show:main:br:140:260:move');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal('moving' in stored, false);
    const reloaded = createOverlayService({ configPath });
    assert.deepEqual(reloaded.move(), { active: false });

    assert.deepEqual(service.setMove(false), { active: false });
    assert.equal(signals[signals.length - 1], 'show:main:br:140:260');

    service.setMove(true);
    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
    assert.deepEqual(service.move(), { active: false });
    service.update({ enabled: true });
    assert.equal(signals[signals.length - 1], 'show:main:br:140:260');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service sanitizes and persists per-axis overlay scale', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-scale-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.equal(service.get().scaleX, 1);
    assert.equal(service.get().scaleY, 1);
    service.update({ enabled: true, corner: 'tr' });
    assert.equal(signals[signals.length - 1], 'show:main:tr::');

    const wider = service.update({ scaleX: 1.257, scaleY: 0.805 });
    assert.equal(wider.scaleX, 1.26);
    assert.equal(wider.scaleY, 0.81);
    assert.equal(signals[signals.length - 1], 'show:main:tr:::sx=1.26:sy=0.81');
    const storedWide = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(storedWide.scaleX, 1.26);
    assert.equal(storedWide.scaleY, 0.81);
    assert.equal('scale' in storedWide, false);

    const legacy = service.update({ scale: 1.5 });
    assert.equal(legacy.scaleX, 1.5);
    assert.equal(legacy.scaleY, 1.5);
    assert.equal('scale' in legacy, false);
    assert.equal(signals[signals.length - 1], 'show:main:tr:::sx=1.5:sy=1.5');

    assert.equal(service.update({ scaleX: 5 }).scaleX, 2);
    assert.equal(signals[signals.length - 1], 'show:main:tr:::sx=2:sy=1.5');
    assert.equal(service.update({ scaleY: 0.1 }).scaleY, 0.5);
    assert.equal(signals[signals.length - 1], 'show:main:tr:::sx=2:sy=0.5');
    assert.equal(service.update({ scaleX: 'big' }).scaleX, 2);
    assert.equal(service.update({ scaleY: Number.NaN }).scaleY, 0.5);

    service.setMove(true);
    assert.equal(signals[signals.length - 1], 'show:main:tr:::move:sx=2:sy=0.5');
    service.update({ hidden: true });
    assert.equal(signals[signals.length - 1], 'show:main:tr:::move:hidden:sx=2:sy=0.5');
    service.update({ hidden: false, scaleX: 1, scaleY: 0.5 });
    assert.equal(signals[signals.length - 1], 'show:main:tr:::move:sx=1:sy=0.5');
    service.update({ scaleY: 1 });
    assert.equal(signals[signals.length - 1], 'show:main:tr:::move');
    const reloaded = createOverlayService({ configPath }).get();
    assert.equal(reloaded.scaleX, 1);
    assert.equal(reloaded.scaleY, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service migrates legacy stored scale and drops removed loot overlay config', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-legacy-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const legacy = {
      enabled: true, corner: 'bl', scale: 1.3,
      loot: { enabled: true, corner: 'tl', scale: 0.75 }
    };
    writeFileSync(configPath, JSON.stringify(legacy));
    const service = createOverlayService({ configPath });
    assert.equal(service.get().scaleX, 1.3);
    assert.equal(service.get().scaleY, 1.3);
    assert.equal('scale' in service.get(), false);
    assert.equal('loot' in service.get(), false);
    assert.equal('lootEdit' in service, false);
    assert.equal('setLootEdit' in service, false);
    const ignored = service.update({ loot: { enabled: true, corner: 'tl', rows: 3, opacity: 0.5 } });
    assert.equal('loot' in ignored, false);
    assert.equal('loot' in JSON.parse(readFileSync(configPath, 'utf8')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service works without persistence and ignores bad stored files', () => {
  const signals = [];
  const service = createOverlayService({ onSignal: value => signals.push(value) });
  service.update({ enabled: true, corner: 'tl' });
  assert.equal(service.get().corner, 'tl');
  assert.deepEqual(signals, ['show:main:tl::']);
  service.update(null);
  assert.equal(service.get().enabled, true);
  service.signal();
  assert.deepEqual(signals, ['show:main:tl::', 'show:main:tl::', 'show:main:tl::']);
});

test('overlay service accepts and persists the buffs widget', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-buffs-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const service = createOverlayService({ configPath });
    const updated = service.update({ widgets: ['portal', 'buffs', 'unknown'] });
    assert.deepEqual(updated.widgets, ['portal', 'buffs']);
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored.widgets, ['portal', 'buffs']);
    assert.deepEqual(createOverlayService({ configPath }).get().widgets, ['portal', 'buffs']);
    const ordered = service.update({ widgets: ['favor', 'pveFame', 'favor', 'nope', 'might'] });
    assert.deepEqual(ordered.widgets, ['favor', 'pveFame', 'might']);
    assert.deepEqual(ordered.windows[0].widgets, ['favor', 'pveFame', 'might']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service sanitizes, persists and signals main overlay opacity', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-opacity-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.equal(service.get().opacity, 0.85);
    service.update({ enabled: true, corner: 'bl' });
    signals.length = 0;

    const dimmed = service.update({ opacity: 0.655 });
    assert.equal(dimmed.opacity, 0.66);
    assert.deepEqual(signals, ['show:main:bl:::opacity=0.66']);
    assert.equal(service.update({ opacity: 'dark' }).opacity, 0.66);
    assert.equal(service.update({ opacity: Number.NaN }).opacity, 0.66);
    assert.equal(service.update({ opacity: 5 }).opacity, 1);
    assert.equal(signals[signals.length - 1], 'show:main:bl:::opacity=1');
    assert.equal(service.update({ opacity: 0.01 }).opacity, 0.2);
    assert.equal(signals[signals.length - 1], 'show:main:bl:::opacity=0.2');

    const stealth = service.update({ hidden: true });
    assert.equal(stealth.hidden, true);
    assert.equal(signals[signals.length - 1], 'show:main:bl:::hidden:opacity=0.2');
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).opacity, 0.2);

    const reloadSignals = [];
    createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) }).signal();
    assert.deepEqual(reloadSignals, ['show:main:bl:::hidden:opacity=0.2']);

    service.update({ hidden: false, opacity: 0.85 });
    assert.equal(signals[signals.length - 1], 'show:main:bl::');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service migrates legacy config without windows into main window', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-migrate-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    writeFileSync(configPath, JSON.stringify({
      enabled: true,
      configured: true,
      buffAlerts: false,
      corner: 'bl',
      widgets: ['portal', 'might'],
      x: 120,
      y: -40,
      opacity: 0.66,
      scaleX: 1.25,
      scaleY: 0.8,
      collapsed: true,
      hidden: true
    }));
    const service = createOverlayService({ configPath });
    const config = service.get();
    assert.equal(OVERLAY_MAX_WINDOWS, 4);
    assert.equal(config.windows.length, 1);
    const main = config.windows[0];
    assert.equal(main.id, 'main');
    assert.equal(main.corner, 'bl');
    assert.deepEqual(main.widgets, ['portal', 'might']);
    assert.equal(main.x, 120);
    assert.equal(main.y, -40);
    assert.equal(main.opacity, 0.66);
    assert.equal(main.scaleX, 1.25);
    assert.equal(main.scaleY, 0.8);
    assert.equal(main.collapsed, true);
    assert.equal(main.hidden, true);
    assert.equal(config.enabled, true);
    assert.equal(config.configured, true);
    assert.equal(config.buffAlerts, false);
    assert.equal(config.corner, 'bl');
    assert.deepEqual(config.widgets, ['portal', 'might']);
    assert.equal(config.x, 120);
    assert.equal(config.scaleX, 1.25);

    const copied = service.get();
    copied.windows[0].widgets.push('buffs');
    copied.windows[0].corner = 'tl';
    copied.widgets.push('favor');
    assert.deepEqual(service.get().windows[0].widgets, ['portal', 'might']);
    assert.equal(service.get().windows[0].corner, 'bl');
    assert.deepEqual(service.get().widgets, ['portal', 'might']);

    writeFileSync(configPath, JSON.stringify({ enabled: true, windows: [{ id: 'w2', corner: 'br', widgets: ['might', 'unknown', 'might'] }] }));
    const repaired = createOverlayService({ configPath }).get();
    assert.deepEqual(repaired.windows.map(window => window.id), ['main', 'w2']);
    assert.equal(repaired.windows[0].corner, 'tr');
    assert.deepEqual(repaired.windows[0].widgets, [...DEFAULT_OVERLAY.widgets]);
    assert.equal(repaired.corner, 'tr');
    assert.equal(repaired.windows[1].corner, 'br');
    assert.deepEqual(repaired.windows[1].widgets, ['might']);

    writeFileSync(configPath, JSON.stringify({ enabled: true, windows: [{ id: 'w2' }, { id: 'BAD' }, { id: 'w2', corner: 'bl' }, { id: 'w3' }, { id: 'w4' }, { id: 'w5' }] }));
    const limited = createOverlayService({ configPath }).get();
    assert.deepEqual(limited.windows.map(window => window.id), ['main', 'w2', 'w3', 'w4']);
    assert.equal(limited.windows[1].corner, 'tr');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service adds and updates secondary windows', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-windows-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    service.update({ enabled: true, corner: 'bl' });
    signals.length = 0;

    const added = service.update({ addWindow: true });
    assert.equal(added.windows.length, 2);
    assert.deepEqual(added.windows[1], { id: 'w2', widgets: [], corner: 'tr', x: null, y: null, opacity: 0.85, scaleX: 1, scaleY: 1, collapsed: false, hidden: false });
    assert.equal(added.windows[0].corner, 'bl');
    assert.equal(added.corner, 'bl');
    assert.deepEqual(signals, ['show:main:bl::', 'show:w2:tr::']);

    service.update({ addWindow: true });
    const four = service.update({ addWindow: true });
    assert.deepEqual(four.windows.map(window => window.id), ['main', 'w2', 'w3', 'w4']);
    signals.length = 0;
    const fifth = service.update({ addWindow: true });
    assert.deepEqual(fifth.windows.map(window => window.id), ['main', 'w2', 'w3', 'w4']);
    assert.deepEqual(signals, ['show:main:bl::', 'show:w2:tr::', 'show:w3:tr::', 'show:w4:tr::']);

    signals.length = 0;
    const patched = service.update({ windowId: 'w2', corner: 'br', x: 10.4, y: 20.6, widgets: ['portal', 'might', 'portal', 'bad'], opacity: 0.5, scaleX: 1.5 });
    assert.equal(patched.corner, 'bl');
    assert.equal(patched.x, null);
    assert.equal(patched.windows[0].corner, 'bl');
    assert.deepEqual(patched.windows[0].widgets, [...DEFAULT_OVERLAY.widgets]);
    const w2 = patched.windows[1];
    assert.equal(w2.corner, 'br');
    assert.equal(w2.x, 10);
    assert.equal(w2.y, 21);
    assert.deepEqual(w2.widgets, ['portal', 'might']);
    assert.equal(w2.opacity, 0.5);
    assert.equal(w2.scaleX, 1.5);
    assert.equal(w2.scaleY, 1);
    assert.deepEqual(signals, ['show:main:bl::', 'show:w2:br:10:21:opacity=0.5:sx=1.5:sy=1', 'show:w3:tr::', 'show:w4:tr::']);

    const beforeUnknown = JSON.stringify(service.get());
    signals.length = 0;
    const unknown = service.update({ windowId: 'w9', corner: 'tl', x: 5, y: 5 });
    assert.equal(JSON.stringify(unknown), beforeUnknown);
    assert.equal(signals.length, 4);
    const globals = service.update({ buffAlerts: false });
    assert.deepEqual(globals.windows, JSON.parse(beforeUnknown).windows);
    assert.equal(globals.buffAlerts, false);

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    const current = service.get();
    assert.deepEqual(stored, current);
    assert.equal(stored.windows.length, 4);
    assert.equal(stored.corner, 'bl');
    assert.equal(stored.windows[1].corner, 'br');
    const reloaded = createOverlayService({ configPath }).get();
    assert.deepEqual(reloaded, current);

    const projected = service.windowConfig('w2');
    assert.equal(projected.windowId, 'w2');
    assert.equal(projected.corner, 'br');
    assert.equal(projected.x, 10);
    assert.equal(projected.y, 21);
    assert.deepEqual(projected.widgets, ['portal', 'might']);
    assert.equal(projected.opacity, 0.5);
    assert.equal(projected.scaleX, 1.5);
    assert.equal(projected.windows.length, 4);
    assert.equal(projected.windows[0].corner, 'bl');
    assert.equal(projected.windows[1].id, 'w2');
    projected.windows[1].widgets.push('buffs');
    projected.widgets.push('favor');
    assert.deepEqual(service.get().windows[1].widgets, ['portal', 'might']);
    assert.deepEqual(service.get().widgets, [...DEFAULT_OVERLAY.widgets]);

    const fallback = service.windowConfig('missing');
    assert.equal(fallback.windowId, 'main');
    assert.equal(fallback.corner, 'bl');
    assert.equal(fallback.windows.length, 4);
    const noArg = service.windowConfig();
    assert.equal(noArg.windowId, 'main');
    assert.equal(noArg.corner, 'bl');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service removes secondary windows and emits close before show signals', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-remove-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    service.update({ enabled: true, corner: 'bl' });
    service.update({ addWindow: true });
    service.update({ addWindow: true });
    service.update({ addWindow: true });
    signals.length = 0;

    const removed = service.update({ removeWindow: 'w2', corner: 'tl', x: 1, y: 2 });
    assert.deepEqual(removed.windows.map(window => window.id), ['main', 'w3', 'w4']);
    assert.equal(removed.windows[0].corner, 'bl');
    assert.equal(removed.x, null);
    assert.deepEqual(signals, ['close:w2', 'show:main:bl::', 'show:w3:tr::', 'show:w4:tr::']);

    signals.length = 0;
    const keptMain = service.update({ removeWindow: 'main' });
    assert.deepEqual(keptMain.windows.map(window => window.id), ['main', 'w3', 'w4']);
    assert.equal(signals.includes('close:main'), false);
    assert.deepEqual(signals, ['show:main:bl::', 'show:w3:tr::', 'show:w4:tr::']);

    const reused = service.update({ addWindow: true });
    assert.deepEqual(reused.windows.map(window => window.id), ['main', 'w3', 'w4', 'w2']);

    service.update({ enabled: false });
    signals.length = 0;
    const removedOff = service.update({ removeWindow: 'w3' });
    assert.deepEqual(removedOff.windows.map(window => window.id), ['main', 'w4', 'w2']);
    assert.deepEqual(signals, ['close:w3', 'hide']);
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored.windows.map(window => window.id), ['main', 'w4', 'w2']);
    assert.equal(stored.enabled, false);

    service.update({ removeWindow: 'w4' });
    signals.length = 0;
    const onlyMain = service.update({ removeWindow: 'w2' });
    assert.deepEqual(onlyMain.windows.map(window => window.id), ['main']);
    assert.deepEqual(onlyMain.windows[0], { id: 'main', widgets: [...DEFAULT_OVERLAY.widgets], corner: 'bl', x: null, y: null, opacity: 0.85, scaleX: 1, scaleY: 1, collapsed: false, hidden: false });
    assert.deepEqual(signals, ['close:w2', 'hide']);
    signals.length = 0;
    const cannotRemoveLast = service.update({ removeWindow: 'main' });
    assert.deepEqual(cannotRemoveLast.windows.map(window => window.id), ['main']);
    assert.deepEqual(signals, ['hide']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service tracks move mode per window', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-move-windows-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.move(), { active: false });
    assert.deepEqual(service.setMove(true), { active: false });
    assert.deepEqual(signals, []);

    service.update({ enabled: true, corner: 'bl' });
    service.update({ addWindow: true });
    signals.length = 0;
    assert.deepEqual(service.move('w2'), { active: false });
    assert.deepEqual(service.setMove(true, 'w2'), { active: true });
    assert.deepEqual(service.move('w2'), { active: true });
    assert.deepEqual(service.move(), { active: false });
    assert.deepEqual(signals, ['show:main:bl::', 'show:w2:tr:::move']);

    signals.length = 0;
    assert.deepEqual(service.setMove(true), { active: true });
    assert.deepEqual(service.move(), { active: true });
    assert.deepEqual(service.move('w2'), { active: true });
    assert.deepEqual(signals, ['show:main:bl:::move', 'show:w2:tr:::move']);

    signals.length = 0;
    assert.deepEqual(service.setMove(false, 'w2'), { active: false });
    assert.deepEqual(signals, ['show:main:bl:::move', 'show:w2:tr::']);

    assert.deepEqual(service.setMove('yes', 'w2'), { active: false });
    assert.equal(signals.length, 2);
    assert.deepEqual(service.setMove(true, 'w2'), { active: true });

    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
    assert.deepEqual(service.move(), { active: false });
    assert.deepEqual(service.move('w2'), { active: false });
    service.update({ enabled: true });
    assert.equal(signals[signals.length - 1], 'show:w2:tr::');
    assert.equal(signals[signals.length - 2], 'show:main:bl::');
    assert.equal('moving' in JSON.parse(readFileSync(configPath, 'utf8')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hidden multi-window overlay reveals every window on portal detection', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-reveal-windows-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value), revealMs: 120 });
    service.update({ enabled: true });
    service.update({ addWindow: true });
    service.update({ hidden: true });
    service.update({ windowId: 'w2', hidden: true });
    assert.equal(signals[signals.length - 2], 'show:main:tr:::hidden');
    assert.equal(signals[signals.length - 1], 'show:w2:tr:::hidden');
    signals.length = 0;

    service.setDetected('Zone-A');
    assert.deepEqual(signals, ['show:main:tr::', 'show:w2:tr::']);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(signals, ['show:main:tr::', 'show:w2:tr::', 'show:main:tr:::hidden', 'show:w2:tr:::hidden']);

    signals.length = 0;
    service.update({ windowId: 'w2', hidden: false });
    assert.deepEqual(signals, ['show:main:tr:::hidden', 'show:w2:tr::']);
    signals.length = 0;
    service.setDetected('Zone-B');
    assert.deepEqual(signals, ['show:main:tr::', 'show:w2:tr::']);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(signals, ['show:main:tr::', 'show:w2:tr::', 'show:main:tr:::hidden', 'show:w2:tr::']);
    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
