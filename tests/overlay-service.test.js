import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOverlayService, HIDDEN_REVEAL_MS } from '../src/overlay-service.js';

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
    assert.deepEqual(signals, ['show:bl::']);

    const kept = service.update({ corner: 'nowhere', widgets: 'bad' });
    assert.equal(kept.corner, 'bl');
    assert.deepEqual(kept.widgets, ['portal']);

    const collapsed = service.update({ collapsed: true });
    assert.equal(collapsed.collapsed, true);
    assert.equal(service.update({ collapsed: 'yes' }).collapsed, true);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).collapsed, true);
    assert.equal(service.update({ collapsed: false }).collapsed, false);
    assert.equal(signals[signals.length - 1], 'show:bl::');
    signals.length = 0;

    const hidden = service.update({ hidden: true });
    assert.equal(hidden.hidden, true);
    assert.equal(service.update({ hidden: 'yes' }).hidden, true);
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).hidden, true);
    assert.deepEqual(signals, ['show:bl:::hidden', 'show:bl:::hidden']);
    assert.equal(service.update({ hidden: false }).hidden, false);
    assert.equal(signals[signals.length - 1], 'show:bl::');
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
    assert.deepEqual(signals, ['show:bl:320:-13']);

    const clamped = service.update({ x: 'bad', y: 1e9 });
    assert.equal(clamped.x, 320);
    assert.equal(clamped.y, 20000);
    assert.equal(signals[signals.length - 1], 'show:bl:320:20000');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.corner, 'bl');
    assert.equal(stored.x, 320);
    assert.equal(stored.y, 20000);
    assert.deepEqual(stored.widgets, ['portal']);
    assert.equal('zone' in stored, false);

    const reset = service.update({ x: null, y: null });
    assert.equal(reset.x, null);
    assert.equal(reset.y, null);
    assert.equal(signals[signals.length - 1], 'show:bl::');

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
    assert.deepEqual(signals, ['show:tr:::hidden']);
    signals.length = 0;

    service.setDetected('Zone-A');
    assert.deepEqual(signals, ['show:tr::']);
    await new Promise(resolve => setTimeout(resolve, 70));
    service.setDetected('Zone-B');
    assert.deepEqual(signals, ['show:tr::']);
    await new Promise(resolve => setTimeout(resolve, 70));
    assert.deepEqual(signals, ['show:tr::']);
    await new Promise(resolve => setTimeout(resolve, 130));
    assert.deepEqual(signals, ['show:tr::', 'show:tr:::hidden']);

    service.setDetected('Zone-C');
    assert.equal(signals[signals.length - 1], 'show:tr::');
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
    assert.deepEqual(signals, ['show:tr:::hidden']);
    signals.length = 0;

    const ordinary = service.setDetected('Windgrass Border', 'ordinary');
    assert.equal(ordinary.zone, 'Windgrass Border');
    assert.equal(ordinary.kind, 'ordinary');
    assert.deepEqual(signals, ['show:tr::']);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.deepEqual(signals, ['show:tr::', 'show:tr:::hidden']);

    service.setDetected('Windgrass Border', 'ordinary');
    assert.deepEqual(signals, ['show:tr::', 'show:tr:::hidden', 'show:tr::']);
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
    assert.deepEqual(signals, ['show:br:100:200']);
    assert.deepEqual(service.setMove(true), { active: true });
    assert.equal(signals[signals.length - 1], 'show:br:100:200:move');
    assert.deepEqual(service.setMove(true), { active: true });
    assert.equal(signals.filter(value => value.endsWith(':move')).length, 1);

    service.update({ hidden: true });
    assert.equal(signals[signals.length - 1], 'show:br:100:200:move:hidden');
    service.update({ hidden: false });
    assert.equal(signals[signals.length - 1], 'show:br:100:200:move');

    const moved = service.update({ x: 140, y: 260 });
    assert.equal(moved.x, 140);
    assert.equal(signals[signals.length - 1], 'show:br:140:260:move');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal('moving' in stored, false);
    const reloaded = createOverlayService({ configPath });
    assert.deepEqual(reloaded.move(), { active: false });

    assert.deepEqual(service.setMove(false), { active: false });
    assert.equal(signals[signals.length - 1], 'show:br:140:260');

    service.setMove(true);
    service.update({ enabled: false });
    assert.equal(signals[signals.length - 1], 'hide');
    assert.deepEqual(service.move(), { active: false });
    service.update({ enabled: true });
    assert.equal(signals[signals.length - 1], 'show:br:140:260');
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
    assert.equal(signals[signals.length - 1], 'show:tr::');

    const wider = service.update({ scaleX: 1.257, scaleY: 0.805 });
    assert.equal(wider.scaleX, 1.26);
    assert.equal(wider.scaleY, 0.81);
    assert.equal(signals[signals.length - 1], 'show:tr:::sx=1.26:sy=0.81');
    const storedWide = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(storedWide.scaleX, 1.26);
    assert.equal(storedWide.scaleY, 0.81);
    assert.equal('scale' in storedWide, false);

    const legacy = service.update({ scale: 1.5 });
    assert.equal(legacy.scaleX, 1.5);
    assert.equal(legacy.scaleY, 1.5);
    assert.equal('scale' in legacy, false);
    assert.equal(signals[signals.length - 1], 'show:tr:::sx=1.5:sy=1.5');

    assert.equal(service.update({ scaleX: 5 }).scaleX, 2);
    assert.equal(signals[signals.length - 1], 'show:tr:::sx=2:sy=1.5');
    assert.equal(service.update({ scaleY: 0.1 }).scaleY, 0.5);
    assert.equal(signals[signals.length - 1], 'show:tr:::sx=2:sy=0.5');
    assert.equal(service.update({ scaleX: 'big' }).scaleX, 2);
    assert.equal(service.update({ scaleY: Number.NaN }).scaleY, 0.5);

    service.setMove(true);
    assert.equal(signals[signals.length - 1], 'show:tr:::move:sx=2:sy=0.5');
    service.update({ hidden: true });
    assert.equal(signals[signals.length - 1], 'show:tr:::move:hidden:sx=2:sy=0.5');
    service.update({ hidden: false, scaleX: 1, scaleY: 0.5 });
    assert.equal(signals[signals.length - 1], 'show:tr:::move:sx=1:sy=0.5');
    service.update({ scaleY: 1 });
    assert.equal(signals[signals.length - 1], 'show:tr:::move');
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
  assert.deepEqual(signals, ['show:tl::']);
  service.update(null);
  assert.equal(service.get().enabled, true);
  service.signal();
  assert.deepEqual(signals, ['show:tl::', 'show:tl::', 'show:tl::']);
});

test('overlay service accepts and persists the buffs widget', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-buffs-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const service = createOverlayService({ configPath });
    const updated = service.update({ widgets: ['portal', 'buffs', 'unknown'] });
    assert.deepEqual(updated.widgets, ['buffs', 'portal']);
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored.widgets, ['buffs', 'portal']);
    assert.deepEqual(createOverlayService({ configPath }).get().widgets, ['buffs', 'portal']);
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
    assert.deepEqual(signals, ['show:bl:::opacity=0.66']);
    assert.equal(service.update({ opacity: 'dark' }).opacity, 0.66);
    assert.equal(service.update({ opacity: Number.NaN }).opacity, 0.66);
    assert.equal(service.update({ opacity: 5 }).opacity, 1);
    assert.equal(signals[signals.length - 1], 'show:bl:::opacity=1');
    assert.equal(service.update({ opacity: 0.01 }).opacity, 0.2);
    assert.equal(signals[signals.length - 1], 'show:bl:::opacity=0.2');

    const stealth = service.update({ hidden: true });
    assert.equal(stealth.hidden, true);
    assert.equal(signals[signals.length - 1], 'show:bl:::hidden:opacity=0.2');
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).opacity, 0.2);

    const reloadSignals = [];
    createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) }).signal();
    assert.deepEqual(reloadSignals, ['show:bl:::hidden:opacity=0.2']);

    service.update({ hidden: false, opacity: 0.85 });
    assert.equal(signals[signals.length - 1], 'show:bl::');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
