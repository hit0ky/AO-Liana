import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOverlayService } from '../src/overlay-service.js';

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
      widgets: ['portal', 'unknown', 'loot', 'portal'],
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
    assert.equal(service.live().zone, '');
    assert.equal(service.live().at, 0);

    const detected = service.setDetected('  Cases-Ugumlos\u0007 ');
    assert.equal(detected.zone, 'Cases-Ugumlos');
    assert.equal(typeof detected.at, 'number');
    assert.deepEqual(service.live(), detected);

    assert.equal(service.setDetected('x'.repeat(80)).zone.length, 60);
    assert.equal(service.setDetected(42).zone, '');
    assert.equal(service.live().zone, '');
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

test('overlay service migrates legacy stored scale for both overlays', () => {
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
    assert.deepEqual(service.get().loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 0.75, scaleY: 0.75 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service sanitizes, persists and signals the loot overlay config', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-loot-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.get().loot, { enabled: false, collapsed: false, corner: 'br', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1, scaleY: 1 });
    service.update({ enabled: true, corner: 'tr' });
    assert.deepEqual(signals, ['show:tr::']);

    const enabled = service.update({ loot: { enabled: true } });
    assert.deepEqual(enabled.loot, { enabled: true, collapsed: false, corner: 'br', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1, scaleY: 1 });
    assert.deepEqual(signals.slice(-2), ['show:tr::', 'loot-show:br']);

    const moved = service.update({ loot: { corner: 'tl', scaleX: 1.257, scaleY: 0.756 } });
    assert.deepEqual(moved.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.26, scaleY: 0.76 });
    assert.deepEqual(signals.slice(-2), ['show:tr::', 'loot-show:tl:sx=1.26:sy=0.76']);

    const sanitized = service.update({ loot: { corner: 'nowhere', scaleX: 'big', enabled: 'yes' } });
    assert.deepEqual(sanitized.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.26, scaleY: 0.76 });
    assert.equal(service.update({ loot: { scaleX: 9 } }).loot.scaleX, 2);
    assert.equal(service.update({ loot: { scaleY: 0.01 } }).loot.scaleY, 0.5);
    assert.equal(service.update({ loot: { scaleY: Number.NaN } }).loot.scaleY, 0.5);
    assert.equal(service.update({ loot: 'bad' }).loot.scaleY, 0.5);
    assert.equal(signals[signals.length - 1], 'loot-show:tl:sx=2:sy=0.5');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.deepEqual(stored.loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 2, scaleY: 0.5 });
    const reloaded = createOverlayService({ configPath });
    assert.deepEqual(reloaded.get().loot, { enabled: true, collapsed: false, corner: 'tl', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 2, scaleY: 0.5 });
    const reloadSignals = [];
    const listening = createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) });
    listening.signal();
    assert.deepEqual(reloadSignals, ['show:tr::', 'loot-show:tl:sx=2:sy=0.5']);

    signals.length = 0;
    const disabled = service.update({ loot: { enabled: false } });
    assert.equal(disabled.loot.enabled, false);
    assert.deepEqual(signals, ['show:tr::', 'loot-hide']);
    const unchanged = service.update({ loot: { corner: 'br' } });
    assert.equal(unchanged.loot.enabled, false);
    assert.deepEqual(signals, ['show:tr::', 'loot-hide', 'show:tr::']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service stores and signals the custom loot overlay position', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-loot-pos-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    service.update({ loot: { enabled: true } });
    assert.deepEqual(signals, ['hide', 'loot-show:br']);

    const placed = service.update({ loot: { x: 320.4, y: -12.6 } });
    assert.deepEqual(placed.loot, { enabled: true, collapsed: false, corner: 'br', x: 320, y: -13, rows: 5, opacity: 0.94, transparent: false, scaleX: 1, scaleY: 1 });
    assert.equal(signals[signals.length - 1], 'loot-show:br:320:-13');

    const scaled = service.update({ loot: { x: 50, y: 60, scaleX: 1.25, scaleY: 0.8 } });
    assert.deepEqual(scaled.loot, { enabled: true, collapsed: false, corner: 'br', x: 50, y: 60, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.25, scaleY: 0.8 });
    assert.equal(signals[signals.length - 1], 'loot-show:br:50:60:sx=1.25:sy=0.8');
    service.setLootEdit(true);
    assert.equal(signals[signals.length - 1], 'loot-show:br:50:60:sx=1.25:sy=0.8:edit');
    service.setLootEdit(false);

    const clamped = service.update({ loot: { x: 1e9, y: -1e9 } });
    assert.equal(clamped.loot.x, 20000);
    assert.equal(clamped.loot.y, -20000);
    assert.equal(signals[signals.length - 1], 'loot-show:br:20000:-20000:sx=1.25:sy=0.8');

    const ignored = service.update({ loot: { x: 'bad', y: null } });
    assert.equal(ignored.loot.x, 20000);
    assert.equal(ignored.loot.y, null);
    assert.equal(signals[signals.length - 1], 'loot-show:br:sx=1.25:sy=0.8');

    const reset = service.update({ loot: { x: null, y: null } });
    assert.deepEqual(reset.loot, { enabled: true, collapsed: false, corner: 'br', x: null, y: null, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.25, scaleY: 0.8 });
    assert.equal(signals[signals.length - 1], 'loot-show:br:sx=1.25:sy=0.8');

    const again = service.update({ loot: { x: 111, y: 222 } });
    assert.deepEqual(again.loot, { enabled: true, collapsed: false, corner: 'br', x: 111, y: 222, rows: 5, opacity: 0.94, transparent: false, scaleX: 1.25, scaleY: 0.8 });
    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.loot.x, 111);
    assert.equal(stored.loot.y, 222);
    const reloaded = createOverlayService({ configPath });
    assert.equal(reloaded.get().loot.x, 111);
    assert.equal(reloaded.get().loot.y, 222);
    const reloadSignals = [];
    const listening = createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) });
    listening.signal();
    assert.deepEqual(reloadSignals, ['hide', 'loot-show:br:111:222:sx=1.25:sy=0.8']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('overlay service exposes loot edit mode as runtime state only', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-edit-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.deepEqual(service.lootEdit(), { active: false });
    assert.deepEqual(service.setLootEdit(true), { active: false });
    assert.deepEqual(signals, []);

    service.update({ loot: { enabled: true, corner: 'bl', scaleX: 1.2, scaleY: 0.9 } });
    assert.deepEqual(signals, ['hide', 'loot-show:bl:sx=1.2:sy=0.9']);
    signals.length = 0;
    assert.deepEqual(service.setLootEdit(true), { active: true });
    assert.deepEqual(signals, ['loot-show:bl:sx=1.2:sy=0.9:edit']);
    assert.deepEqual(service.setLootEdit(true), { active: true });
    assert.deepEqual(signals, ['loot-show:bl:sx=1.2:sy=0.9:edit']);

    service.update({ loot: { scaleX: 1.5 } });
    assert.equal(signals[signals.length - 1], 'loot-show:bl:sx=1.5:sy=0.9:edit');
    assert.equal('editing' in JSON.parse(readFileSync(configPath, 'utf8')), false);

    const reloaded = createOverlayService({ configPath });
    assert.deepEqual(reloaded.lootEdit(), { active: false });

    service.update({ loot: { enabled: false } });
    assert.deepEqual(service.lootEdit(), { active: false });
    assert.equal(signals[signals.length - 1], 'loot-hide');
    assert.deepEqual(service.setLootEdit(true), { active: false });

    service.update({ loot: { enabled: true } });
    assert.deepEqual(service.lootEdit(), { active: false });
    assert.equal(signals[signals.length - 1], 'loot-show:bl:sx=1.5:sy=0.9');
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

test('overlay service sanitizes, persists and signals transparent interface', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-clear-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.equal(service.get().transparent, false);
    assert.equal(service.get().loot.transparent, false);

    const on = service.update({ enabled: true, corner: 'bl', transparent: true });
    assert.equal(on.transparent, true);
    assert.deepEqual(signals, ['show:bl:::transparent']);
    const loot = service.update({ loot: { enabled: true, transparent: true } });
    assert.equal(loot.loot.transparent, true);
    assert.deepEqual(signals.slice(-2), ['show:bl:::transparent', 'loot-show:br:transparent']);
    assert.equal(service.update({ transparent: 'yes' }).transparent, true);
    assert.equal(service.update({ loot: { transparent: 'no' } }).loot.transparent, true);

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.transparent, true);
    assert.equal(stored.loot.transparent, true);
    const reloadSignals = [];
    createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) }).signal();
    assert.deepEqual(reloadSignals, ['show:bl:::transparent', 'loot-show:br:transparent']);

    const off = service.update({ transparent: false, loot: { transparent: false } });
    assert.equal(off.transparent, false);
    assert.equal(off.loot.transparent, false);
    assert.deepEqual(signals.slice(-2), ['show:bl::', 'loot-show:br']);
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

test('overlay service sanitizes, persists and signals loot rows, opacity and collapsed modes', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-loot-modes-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    service.update({ loot: { enabled: true, corner: 'bl' } });
    assert.deepEqual(signals, ['hide', 'loot-show:bl']);
    signals.length = 0;

    const limited = service.update({ loot: { rows: 3, opacity: 0.656 } });
    assert.equal(limited.loot.rows, 3);
    assert.equal(limited.loot.opacity, 0.66);
    assert.equal(limited.loot.collapsed, false);
    assert.equal('hidden' in limited.loot, false);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:rows=3:opacity=0.66');
    const invalid = service.update({ loot: { rows: 'many', opacity: 'yes', collapsed: 'yes' } });
    assert.equal(invalid.loot.rows, 3);
    assert.equal(invalid.loot.opacity, 0.66);
    assert.equal(invalid.loot.collapsed, false);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:rows=3:opacity=0.66');
    assert.equal(service.update({ loot: { rows: 9, opacity: 5 } }).loot.rows, 5);
    assert.equal(service.update({ loot: { rows: 0, opacity: 0.01 } }).loot.rows, 1);
    assert.equal(service.update({ loot: { opacity: 0.01 } }).loot.opacity, 0.2);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:rows=1:opacity=0.2');
    assert.equal(service.update({ loot: { opacity: Number.NaN } }).loot.opacity, 0.2);
    const legacyHidden = service.update({ loot: { hidden: true } });
    assert.equal('hidden' in legacyHidden.loot, false);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:rows=1:opacity=0.2');

    const collapsed = service.update({ loot: { collapsed: true, rows: 3, opacity: 0.94 } });
    assert.equal(collapsed.loot.collapsed, true);
    assert.equal(collapsed.loot.rows, 3);
    assert.equal(collapsed.loot.opacity, 0.94);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:collapsed:rows=3');

    service.update({ loot: { scaleX: 1.2, scaleY: 0.9 } });
    assert.equal(signals[signals.length - 1], 'loot-show:bl:sx=1.2:sy=0.9:collapsed:rows=3');
    service.setLootEdit(true);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:sx=1.2:sy=0.9:collapsed:rows=3:edit');

    const stored = JSON.parse(readFileSync(configPath, 'utf8'));
    assert.equal(stored.loot.rows, 3);
    assert.equal(stored.loot.opacity, 0.94);
    assert.equal(stored.loot.collapsed, true);
    assert.equal('hidden' in stored.loot, false);
    const reloaded = createOverlayService({ configPath });
    assert.equal(reloaded.get().loot.rows, 3);
    assert.equal(reloaded.get().loot.opacity, 0.94);
    assert.equal(reloaded.get().loot.collapsed, true);
    assert.deepEqual(reloaded.lootEdit(), { active: false });
    const reloadSignals = [];
    const listening = createOverlayService({ configPath, onSignal: value => reloadSignals.push(value) });
    listening.signal();
    assert.deepEqual(reloadSignals, ['hide', 'loot-show:bl:sx=1.2:sy=0.9:collapsed:rows=3']);

    const shown = service.update({ loot: { collapsed: false, rows: 5, opacity: 0.65 } });
    assert.equal(shown.loot.collapsed, false);
    assert.equal(shown.loot.rows, 5);
    assert.equal(shown.loot.opacity, 0.65);
    assert.equal(signals[signals.length - 1], 'loot-show:bl:sx=1.2:sy=0.9:opacity=0.65:edit');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
