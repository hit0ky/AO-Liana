import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOverlayService } from './overlay-service.js';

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

test('overlay service sanitizes and persists overlay scale', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ao-overlay-scale-'));
  try {
    const configPath = path.join(dir, 'overlay.json');
    const signals = [];
    const service = createOverlayService({ configPath, onSignal: value => signals.push(value) });
    assert.equal(service.get().scale, 1);
    service.update({ enabled: true, corner: 'tr' });
    assert.equal(signals[signals.length - 1], 'show:tr::');

    const larger = service.update({ scale: 1.257 });
    assert.equal(larger.scale, 1.26);
    assert.equal(signals[signals.length - 1], 'show:tr:::scale=1.26');
    assert.equal(JSON.parse(readFileSync(configPath, 'utf8')).scale, 1.26);

    assert.equal(service.update({ scale: 5 }).scale, 2);
    assert.equal(signals[signals.length - 1], 'show:tr:::scale=2');
    assert.equal(service.update({ scale: 0.1 }).scale, 0.5);
    assert.equal(signals[signals.length - 1], 'show:tr:::scale=0.5');
    assert.equal(service.update({ scale: 'big' }).scale, 0.5);
    assert.equal(service.update({ scale: Number.NaN }).scale, 0.5);

    service.setMove(true);
    assert.equal(signals[signals.length - 1], 'show:tr:::move:scale=0.5');
    service.update({ hidden: true });
    assert.equal(signals[signals.length - 1], 'show:tr:::move:hidden:scale=0.5');
    service.update({ hidden: false, scale: 1 });
    assert.equal(service.update({ scale: 1 }).scale, 1);
    assert.equal(signals[signals.length - 1], 'show:tr:::move');
    assert.equal(createOverlayService({ configPath }).get().scale, 1);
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
