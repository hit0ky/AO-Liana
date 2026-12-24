import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCaptureService, pickAdapter } from '../src/capture-service.js';
import { packet, command, responseBody, requestBody, eventBody, types, record, guidBuffer } from './wire-fixtures.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

class FakeProc extends EventEmitter {
  constructor(cmd, args) {
    super();
    this.cmd = cmd;
    this.args = args;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.stdinText = '';
    this.stdinEnded = false;
    this.killed = false;
    this.stdin = {
      write: chunk => { this.stdinText += String(chunk); },
      end: () => { this.stdinEnded = true; }
    };
  }
  kill() {
    if (this.killed) return;
    this.killed = true;
    queueMicrotask(() => this.emit('close', 0));
  }
}

function harness({ adapters = [], onList, onCapture } = {}) {
  const spawned = [];
  const spawnImpl = (cmd, args) => {
    const proc = new FakeProc(cmd, args);
    spawned.push(proc);
    if (args[0] === '--list') {
      setImmediate(() => {
        if (onList) { onList(proc); return; }
        proc.stdout.write(JSON.stringify({ ok: true, adapters }));
        proc.emit('close', 0);
      });
    } else if (args[0] === '--capture' && onCapture) {
      queueMicrotask(() => onCapture(proc));
    }
    return proc;
  };
  return { spawned, spawnImpl };
}

const wifi = { name: 'wifi', description: 'RZ616 Wi-Fi 6E', up: true, running: true, loopback: false, wireless: true, ipv4: ['192.168.1.10'] };
const lan = { name: 'lan', description: 'Realtek PCIe GbE', up: true, running: true, loopback: false, wireless: false, ipv4: ['192.168.1.20'] };

test('pickAdapter prefers an active wireless adapter and skips unusable ones', () => {
  const list = [
    lan,
    { name: 'wan', description: 'WAN Miniport (IP)', up: true, running: true, loopback: false, wireless: false, ipv4: [] },
    wifi,
    { name: 'virt', description: 'Hyper-V Virtual Ethernet Adapter', up: true, running: true, loopback: false, wireless: false, ipv4: ['10.0.0.1'] },
    { name: 'lo', description: 'Loopback', up: true, running: true, loopback: true, wireless: false, ipv4: ['127.0.0.1'] },
    { name: 'down', description: 'Intel Wi-Fi', up: false, running: true, loopback: false, wireless: true, ipv4: [] }
  ];
  assert.equal(pickAdapter(list).name, 'wifi');
  assert.equal(pickAdapter([lan]).name, 'lan');
  const windivert = { name: 'wd', description: 'WinDivert', up: true, running: true, loopback: false, wireless: false, ipv4: ['10.9.0.1'] };
  assert.equal(pickAdapter([windivert, lan]).name, 'lan');
  assert.equal(pickAdapter([{ name: 'lo', description: 'Loopback', up: true, running: true, loopback: true }]), null);
  assert.equal(pickAdapter([]), null);
  assert.equal(pickAdapter(null), null);
});

test('pickAdapter prefers the default-route adapter, including a VPN tunnel', () => {
  const vpn = { name: 'vpn', description: 'WireGuard Tunnel', up: true, running: true, loopback: false, wireless: false, ipv4: ['10.8.0.2'], defaultRoute: true };
  assert.equal(pickAdapter([wifi, lan, vpn]).name, 'vpn');
  const direct = { ...lan, defaultRoute: true };
  assert.equal(pickAdapter([wifi, direct, vpn]).name, 'lan');
});

test('capture service starts helper, decodes records and exposes loot/dps state', async () => {
  let captureProc = null;
  const { spawned, spawnImpl } = harness({
    adapters: [lan, wifi],
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi', backend: 'npcap' }) + '\n');
    }
  });
  const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: { 1841: 'T4_BAG' }, spawnImpl });
  try {
    const starting = await service.start('');
    assert.equal(starting.status, 'running');
    assert.equal(starting.backend, 'npcap');
    assert.equal(starting.adapter.name, 'wifi');
    assert.equal(starting.adapter.description, 'RZ616 Wi-Fi 6E');
    assert.deepEqual(starting.buffs, []);
    assert.deepEqual(service.buffs(0), []);
    assert.ok(spawned.some(p => p.args[0] === '--list'));
    assert.equal(captureProc.cmd, 'fake-helper.exe');
    assert.deepEqual(captureProc.args, ['--capture', 'wifi']);

    const guid = guidBuffer('aa'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, guid],
      [2, types.string, 'Hero']
    ]));
    const hit = command(6, eventBody(6, [
      [0, types.compressedLong, 900],
      [2, types.double, -250],
      [6, types.compressedLong, 100]
    ]));
    const loot = command(6, eventBody(278, [
      [0, types.compressedLong, 500],
      [1, types.string, 'Chest'],
      [2, types.string, 'Hero'],
      [4, types.compressedLong, 1841],
      [5, types.compressedLong, 2]
    ]));
    const fame = command(6, eventBody(82, [
      [2, types.compressedLong, 10000000],
      [5, types.boolean, true],
      [10, types.compressedLong, 2500000]
    ]));
    const respec = command(6, eventBody(84, [[2, types.compressedLong, 5000000]]));
    const favor = command(6, eventBody(496, [
      [1, types.compressedLong, 90000],
      [4, types.compressedLong, 100000]
    ]));
    captureProc.stdout.write(record(t0, packet([join, hit], { challenge: 5 })));
    captureProc.stdout.write(record(t0 + 1000, packet([loot, fame, respec, favor], { challenge: 5 })));
    await delay(20);

    const live = service.state();
    assert.equal(live.status, 'running');
    assert.equal(live.lastPacketAt, t0 + 1000);
    assert.equal(live.traffic.datagrams, 2);
    assert.equal(live.traffic.events, 5);
    assert.equal(live.traffic.errors, 0);
    assert.equal(live.identity.name, 'Hero');
    assert.equal(live.identity.objectId, '100');
    assert.equal(live.identity.auto, true);
    assert.equal(live.stats.pveFame, 1750);
    assert.equal(live.stats.fameCredits, 500);
    assert.equal(live.stats.might, 9);
    assert.equal(live.stats.favor, 10);
    assert.equal(live.stats.lastAt, t0 + 1000);
    assert.equal(live.loot.totalEvents, 1);
    assert.equal(live.loot.rows[0].itemId, 'T4_BAG');
    assert.equal(live.loot.rows[0].looter, 'Hero');
    assert.equal(live.loot.rows[0].lootedFrom, 'Chest');
    assert.equal(live.loot.totals[0].itemId, 'T4_BAG');
    assert.ok(live.dps.encounter);
    assert.equal(live.dps.encounter.totalDamage, 250);
    assert.equal(live.dps.encounter.rows[0].name, 'Hero');
    assert.equal(live.dps.encounter.rows[0].isLocal, true);

    const resetDps = service.reset('dps');
    assert.equal(resetDps.dps.encounter, null);
    assert.equal(resetDps.loot.totalEvents, 1);
    assert.equal(resetDps.stats.pveFame, 1750);
    const resetLoot = service.reset('loot');
    assert.equal(resetLoot.loot.totalEvents, 0);
    assert.equal(resetLoot.identity.name, 'Hero');
    assert.equal(resetLoot.stats.favor, 10);
    const resetStats = service.reset('stats');
    assert.equal(resetStats.stats.pveFame, 0);
    assert.equal(resetStats.stats.fameCredits, 0);
    assert.equal(resetStats.stats.might, 0);
    assert.equal(resetStats.stats.favor, 0);
    assert.equal(resetStats.identity.name, 'Hero');

    const rebound = service.setIdentity({ name: 'Other', objectId: '400' });
    assert.equal(rebound.identity.name, 'Hero');
    assert.equal(rebound.identity.objectId, '400');
    assert.equal(rebound.identity.auto, true);

    const stopped = service.stop();
    assert.equal(stopped.status, 'stopped');
    assert.match(captureProc.stdinText, /stop/);
    assert.equal(captureProc.stdinEnded, true);
    assert.equal(captureProc.killed, true);
    await delay(10);
  } finally {
    service.destroy();
  }
});

test('capture service emits onLoot only for new loot rows of the local character', async () => {
  let captureProc = null;
  const lootEvents = [];
  const { spawnImpl } = harness({
    adapters: [wifi],
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
    }
  });
  const service = createCaptureService({
    helperPath: 'fake-helper.exe',
    itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' },
    onLoot: row => lootEvents.push(row),
    spawnImpl
  });
  try {
    await service.start('');
    const guid = guidBuffer('cc'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, guid],
      [2, types.string, 'Hero']
    ]));
    const own = command(6, eventBody(278, [
      [0, types.compressedLong, 500],
      [1, types.string, 'Chest'],
      [2, types.string, 'Hero'],
      [4, types.compressedLong, 1841],
      [5, types.compressedLong, 2]
    ]));
    const ally = command(6, eventBody(278, [
      [0, types.compressedLong, 501],
      [1, types.string, 'Chest'],
      [2, types.string, 'Ally'],
      [4, types.compressedLong, 4123],
      [5, types.compressedLong, 1]
    ]));
    const silver = command(6, eventBody(278, [
      [0, types.compressedLong, 502],
      [1, types.string, 'Chest'],
      [2, types.string, 'Hero'],
      [3, types.boolean, true],
      [5, types.compressedLong, 100]
    ]));
    captureProc.stdout.write(record(t0, packet([join], { challenge: 9 })));
    captureProc.stdout.write(record(t0 + 100, packet([own, ally, silver], { challenge: 9 })));
    await delay(20);

    assert.equal(lootEvents.length, 1);
    assert.equal(lootEvents[0].looter, 'Hero');
    assert.equal(lootEvents[0].lootedFrom, 'Chest');
    assert.equal(lootEvents[0].itemId, 'T4_BAG');
    assert.equal(lootEvents[0].itemIndex, 1841);
    assert.equal(lootEvents[0].quantity, 2);
    assert.equal(typeof lootEvents[0].id, 'number');
  } finally {
    service.destroy();
  }
});

test('capture service serves own loot rows through a cursor feed', async () => {
  let captureProc = null;
  const { spawnImpl } = harness({
    adapters: [wifi],
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
    }
  });
  const service = createCaptureService({
    helperPath: 'fake-helper.exe',
    itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' },
    spawnImpl
  });
  try {
    await service.start('');
    const guid = guidBuffer('cc'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, guid],
      [2, types.string, 'Hero']
    ]));
    const loot = (objectId, looter, item, qty) => command(6, eventBody(278, [
      [0, types.compressedLong, objectId],
      [1, types.string, 'Chest'],
      [2, types.string, looter],
      [4, types.compressedLong, item],
      [5, types.compressedLong, qty]
    ]));
    captureProc.stdout.write(record(t0, packet([join], { challenge: 11 })));
    captureProc.stdout.write(record(t0 + 100, packet([loot(500, 'Hero', 1841, 1), loot(500, 'Ally', 4123, 2)], { challenge: 11 })));
    await delay(20);

    let feed = service.lootFeed(0);
    assert.deepEqual(feed.rows.map(r => [r.id, r.itemId, r.looter]), [[1, 'T4_BAG', 'Hero']]);
    assert.equal(feed.cursor, 2);
    assert.equal(feed.more, false);
    assert.equal(typeof feed.at, 'number');
    assert.deepEqual(service.lootFeed(2).rows, []);
    assert.equal(service.lootFeed(2).cursor, 2);

    const bulk = [];
    for (let i = 0; i < 12; i++) bulk.push(loot(501, 'Hero', 4123, i + 2));
    captureProc.stdout.write(record(t0 + 200, packet(bulk, { challenge: 11 })));
    await delay(20);
    feed = service.lootFeed(0);
    assert.equal(feed.rows.length, 12);
    assert.equal(feed.more, true);
    assert.equal(feed.cursor, 13);
    const rest = service.lootFeed(feed.cursor);
    assert.deepEqual(rest.rows.map(r => r.id), [14]);
    assert.equal(rest.more, false);
    assert.equal(rest.cursor, 14);
    const all = service.lootFeed(0, { ownOnly: false });
    assert.equal(all.rows.length, 12);
    assert.equal(all.more, true);
  } finally {
    service.destroy();
  }
});

test('capture service records local loot from inventory move requests', async () => {
  let captureProc = null;
  const lootEvents = [];
  const { spawnImpl } = harness({
    adapters: [wifi],
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
    }
  });
  const service = createCaptureService({
    helperPath: 'fake-helper.exe',
    itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' },
    onLoot: row => lootEvents.push(row),
    spawnImpl
  });
  try {
    await service.start('');
    const playerGuid = guidBuffer('11'.repeat(16));
    const interactGuid = guidBuffer('44'.repeat(16));
    const containerGuid = guidBuffer('55'.repeat(16));
    const foreignGuid = guidBuffer('66'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, playerGuid],
      [2, types.string, 'Hero'],
      [54, types.byteArray, interactGuid]
    ]));
    const body = command(6, eventBody(98, [
      [0, types.compressedLong, 500],
      [3, types.string, 'Corpse']
    ]));
    const simple = command(6, eventBody(32, [
      [0, types.compressedLong, 900],
      [1, types.compressedLong, 1841],
      [2, types.compressedLong, 3]
    ]));
    const equipment = command(6, eventBody(30, [
      [0, types.compressedLong, 901],
      [1, types.compressedLong, 4123],
      [2, types.compressedLong, 1]
    ]));
    const attach = command(6, eventBody(99, [
      [0, types.compressedLong, 500],
      [1, types.byteArray, containerGuid],
      [3, types.array, [[types.compressedLong, 0], [types.compressedLong, 900], [types.compressedLong, 901]]]
    ]));
    const wrongMove = command(6, requestBody(30, [
      [0, types.compressedLong, 2],
      [1, types.byteArray, containerGuid],
      [3, types.compressedLong, 0],
      [4, types.byteArray, foreignGuid]
    ]));
    const moveOne = command(6, requestBody(30, [
      [0, types.compressedLong, 1],
      [1, types.byteArray, containerGuid],
      [3, types.compressedLong, 0],
      [4, types.byteArray, interactGuid]
    ]));
    captureProc.stdout.write(record(t0, packet([join, body, simple, equipment, attach], { challenge: 21 })));
    captureProc.stdout.write(record(t0 + 100, packet([wrongMove, moveOne], { challenge: 21 })));
    await delay(20);

    assert.equal(lootEvents.length, 1);
    assert.equal(lootEvents[0].looter, 'Hero');
    assert.equal(lootEvents[0].lootedFrom, 'Corpse');
    assert.equal(lootEvents[0].itemId, 'T4_BAG');
    assert.equal(lootEvents[0].quantity, 3);
    assert.deepEqual(service.lootFeed(0).rows.map(r => [r.itemId, r.looter]), [['T4_BAG', 'Hero']]);

    const takeAll = command(6, requestBody(39, [
      [0, types.byteArray, containerGuid],
      [2, types.byteArray, interactGuid],
      [4, types.array, [[types.compressedLong, 900], [types.compressedLong, 901]]],
      [5, types.array, [[types.compressedLong, 3], [types.compressedLong, 1]]]
    ]));
    captureProc.stdout.write(record(t0 + 200, packet([takeAll], { challenge: 21 })));
    await delay(20);

    assert.equal(lootEvents.length, 2);
    assert.equal(lootEvents[1].itemId, 'T5_SWORD');
    assert.equal(lootEvents[1].quantity, 1);
    assert.equal(service.lootFeed(0).rows.length, 2);
  } finally {
    service.destroy();
  }
});

test('capture service deduplicates concurrent start calls', async () => {
  let captureSpawns = 0;
  const { spawnImpl } = harness({
    adapters: [wifi],
    onCapture: proc => {
      captureSpawns++;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
    }
  });
  const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl });
  try {
    const [a, b] = await Promise.all([service.start(''), service.start('')]);
    assert.equal(a.status, 'running');
    assert.equal(b.status, 'running');
    assert.equal(captureSpawns, 1);
  } finally {
    service.destroy();
  }
});

test('capture service reports helper errors and missing adapters', async () => {
  const { spawnImpl } = harness({
    adapters: [wifi],
    onCapture: proc => {
      proc.stderr.write(JSON.stringify({ event: 'error', code: 'npcap_missing', message: 'wpcap.dll not found' }) + '\n');
    }
  });
  const failing = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl });
  try {
    const state = await failing.start('wifi');
    assert.equal(state.status, 'error');
    assert.equal(state.error, 'npcap_missing');
    assert.equal(state.errorDetail, 'wpcap.dll not found');
    assert.equal(state.adapter.description, 'RZ616 Wi-Fi 6E');
  } finally {
    failing.destroy();
  }

  const noneHarness = harness({
    adapters: [{ name: 'lo', description: 'Loopback', up: true, running: true, loopback: true, wireless: false, ipv4: ['127.0.0.1'] }]
  });
  const noAdapter = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl: noneHarness.spawnImpl });
  const noState = await noAdapter.start('');
  assert.equal(noState.status, 'error');
  assert.equal(noState.error, 'no_adapter');
  assert.equal(noneHarness.spawned.some(p => p.args[0] === '--capture'), false);

  const listError = harness({
    onList: proc => {
      proc.stdout.write(JSON.stringify({ ok: false, adapters: [], error: 'npcap_missing', message: '' }));
      proc.emit('close', 0);
    }
  });
  const missing = createCaptureService({
    helperPath: 'C:/definitely/missing/helper.exe',
    itemIndex: {},
    spawnImpl: (cmd, args) => {
      if (args[0] === '--list') return listError.spawnImpl(cmd, args);
      return listError.spawnImpl(cmd, args);
    }
  });
  const adapters = await missing.adapters();
  assert.equal(adapters.ok, false);
  assert.equal(adapters.error, 'npcap_missing');
  const failedStart = await missing.start('');
  assert.equal(failedStart.status, 'error');
  assert.equal(failedStart.error, 'npcap_missing');

  const realMissing = createCaptureService({ helperPath: path.join(root, '__missing_capture_host__.exe'), itemIndex: {} });
  const missingList = await realMissing.adapters();
  assert.equal(missingList.ok, false);
  assert.equal(missingList.error, 'helper_missing');
  const missingStart = await realMissing.start('');
  assert.equal(missingStart.status, 'error');
  assert.equal(missingStart.error, 'helper_missing');
});

test('capture service uses an explicitly requested adapter', async () => {
  let captureProc = null;
  const { spawnImpl } = harness({
    adapters: [wifi, lan],
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'lan' }) + '\n');
    }
  });
  const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl });
  try {
    const state = await service.start('lan');
    assert.equal(state.status, 'running');
    assert.deepEqual(state.adapter, { name: 'lan', description: 'Realtek PCIe GbE' });
    assert.deepEqual(captureProc.args, ['--capture', 'lan']);
  } finally {
    service.destroy();
  }
});

test('capture service switches adapters while running and remembers the manual choice', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-adapter-'));
  const preferencePath = path.join(dir, 'capture-adapter.json');
  try {
    const captures = [];
    const { spawnImpl } = harness({
      adapters: [wifi, lan],
      onCapture: proc => {
        captures.push(proc);
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: proc.args[1] }) + '\n');
      }
    });
    const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, preferencePath, spawnImpl });
    try {
      const first = await service.start();
      assert.equal(first.status, 'running');
      assert.equal(first.adapter.name, 'wifi');
      assert.equal(first.preferredAdapter, '');

      const switched = await service.start('lan');
      assert.equal(switched.status, 'running');
      assert.equal(switched.adapter.name, 'lan');
      assert.equal(switched.adapter.description, 'Realtek PCIe GbE');
      assert.equal(switched.preferredAdapter, 'lan');
      assert.equal(captures.length, 2);
      assert.equal(captures[0].killed, true);
      assert.deepEqual(captures[1].args, ['--capture', 'lan']);
      assert.equal(JSON.parse(readFileSync(preferencePath, 'utf8')).adapter, 'lan');

      const normalized = service.setPreferredAdapter(' lan ');
      assert.equal(normalized.preferredAdapter, 'lan');
      assert.equal(normalized.status, 'running');
      assert.equal(normalized.adapter.name, 'lan');
    } finally {
      service.destroy();
    }

    const second = harness({
      adapters: [wifi, lan],
      onCapture: proc => proc.stderr.write(JSON.stringify({ event: 'ready', adapter: proc.args[1] }) + '\n')
    });
    const restored = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, preferencePath, spawnImpl: second.spawnImpl });
    try {
      const state = await restored.start();
      assert.equal(state.status, 'running');
      assert.equal(state.adapter.name, 'lan');
      assert.equal(state.preferredAdapter, 'lan');

      const cleared = restored.setPreferredAdapter('  ');
      assert.equal(cleared.preferredAdapter, '');
      assert.equal(cleared.adapter.name, 'lan');
      assert.equal(JSON.parse(readFileSync(preferencePath, 'utf8')).adapter, '');

      const auto = await restored.start('');
      assert.equal(auto.status, 'running');
      assert.equal(auto.adapter.name, 'wifi');
      assert.equal(auto.preferredAdapter, '');
    } finally {
      restored.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture service selectAdapter restarts a running capture and only stores the choice while stopped', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-adapter-select-'));
  const preferencePath = path.join(dir, 'capture-adapter.json');
  try {
    const captures = [];
    const { spawnImpl } = harness({
      adapters: [wifi, lan],
      onCapture: proc => {
        captures.push(proc);
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: proc.args[1] }) + '\n');
      }
    });
    const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, preferencePath, spawnImpl });
    try {
      const idle = await service.selectAdapter('lan');
      assert.equal(idle.status, 'stopped');
      assert.equal(idle.preferredAdapter, 'lan');
      assert.equal(captures.length, 0);
      assert.equal(JSON.parse(readFileSync(preferencePath, 'utf8')).adapter, 'lan');

      const started = await service.start();
      assert.equal(started.status, 'running');
      assert.equal(started.adapter.name, 'lan');
      assert.equal(captures.length, 1);

      const switched = await service.selectAdapter('wifi');
      assert.equal(switched.status, 'running');
      assert.equal(switched.adapter.name, 'wifi');
      assert.equal(switched.preferredAdapter, 'wifi');
      assert.equal(captures.length, 2);
      assert.equal(captures[0].killed, true);
      assert.deepEqual(captures[1].args, ['--capture', 'wifi']);

      const same = await service.selectAdapter('wifi');
      assert.equal(same.status, 'running');
      assert.equal(same.adapter.name, 'wifi');
      assert.equal(captures.length, 2);

      service.stop();
      const cleared = await service.selectAdapter('  ');
      assert.equal(cleared.status, 'stopped');
      assert.equal(cleared.preferredAdapter, '');
      assert.equal(JSON.parse(readFileSync(preferencePath, 'utf8')).adapter, '');
    } finally {
      service.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture service falls back to automatic selection when the saved adapter is gone', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-adapter-stale-'));
  const preferencePath = path.join(dir, 'capture-adapter.json');
  try {
    writeFileSync(preferencePath, JSON.stringify({ version: 1, adapter: 'gone' }));
    const { spawnImpl } = harness({
      adapters: [wifi, lan],
      onCapture: proc => proc.stderr.write(JSON.stringify({ event: 'ready', adapter: proc.args[1] }) + '\n')
    });
    const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, preferencePath, spawnImpl });
    try {
      const state = await service.start();
      assert.equal(state.status, 'running');
      assert.equal(state.adapter.name, 'wifi');
      assert.equal(state.preferredAdapter, 'gone');
    } finally {
      service.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture service exposes the helper backend for adapters and capture state', async () => {
  let captureProc = null;
  const { spawnImpl } = harness({
    onList: proc => {
      proc.stdout.write(JSON.stringify({ ok: true, adapters: [wifi], error: '', backend: 'npcap', probe: { ok: true, checked: 1, adapter: 'RZ616 Wi-Fi 6E', linktype: 1 } }));
      proc.emit('close', 0);
    },
    onCapture: proc => {
      captureProc = proc;
      proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'RZ616 Wi-Fi 6E', backend: 'npcap' }) + '\n');
    }
  });
  const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl });
  try {
    const adapters = await service.adapters();
    assert.equal(adapters.ok, true);
    assert.equal(adapters.backend, 'npcap');
    assert.deepEqual(adapters.probe, { ok: true, checked: 1, adapter: 'RZ616 Wi-Fi 6E', linktype: 1 });
    const state = await service.start('');
    assert.equal(state.status, 'running');
    assert.equal(state.backend, 'npcap');
    assert.equal(state.adapter.description, 'RZ616 Wi-Fi 6E');
    assert.deepEqual(captureProc.args, ['--capture', 'wifi']);
  } finally {
    service.destroy();
  }
});

test('capture service propagates functional Npcap probe failures', async () => {
  const failure = { ok: false, checked: 2, code: 'npcap_driver_not_running', adapter: 'RZ616 Wi-Fi 6E', linktype: 1 };
  const { spawnImpl } = harness({
    onList: proc => {
      proc.stdout.write(JSON.stringify({ ok: false, adapters: [wifi], error: 'npcap_driver_not_running', message: 'NPF service is not running', backend: '', probe: failure }));
      proc.emit('close', 0);
    }
  });
  const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, spawnImpl });
  try {
    const adapters = await service.adapters();
    assert.equal(adapters.ok, false);
    assert.equal(adapters.error, 'npcap_driver_not_running');
    assert.equal(adapters.message, 'NPF service is not running');
    assert.deepEqual(adapters.probe, failure);
    assert.equal(adapters.recommended, '');
    assert.equal(adapters.adapters.length, 1);
  } finally {
    service.destroy();
  }
});

test('capture service persists learned nicknames and restores them after restart', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-names-'));
  const cachePath = path.join(dir, 'capture-names.json');
  try {
    let firstProc = null;
    const first = harness({
      adapters: [wifi],
      onCapture: proc => {
        firstProc = proc;
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
      }
    });
    const service = createCaptureService({
      helperPath: 'fake-helper.exe', itemIndex: {}, namesCachePath: cachePath, namesSaveDelay: 10, spawnImpl: first.spawnImpl
    });
    await service.start('');
    const localGuid = guidBuffer('aa'.repeat(16));
    const allyGuid = guidBuffer('bb'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, localGuid],
      [2, types.string, 'Hero']
    ]));
    const party = command(6, eventBody(230, [
      [8, types.byteArray, Buffer.concat([allyGuid])],
      [9, types.stringArray, ['Ally']]
    ]));
    const newChar = command(6, eventBody(29, [
      [0, types.compressedLong, 200],
      [1, types.string, 'Ally'],
      [7, types.byteArray, allyGuid],
      [8, types.string, 'GuildA']
    ]));
    firstProc.stdout.write(record(t0, packet([join, party, newChar], { challenge: 7 })));
    await delay(60);
    service.destroy();
    const saved = JSON.parse(readFileSync(cachePath, 'utf8'));
    assert.equal(saved.entities['200'].name, 'Ally');
    assert.equal(saved.entities['200'].guild, 'GuildA');

    let secondProc = null;
    const second = harness({
      adapters: [wifi],
      onCapture: proc => {
        secondProc = proc;
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
      }
    });
    const restored = createCaptureService({
      helperPath: 'fake-helper.exe', itemIndex: {}, namesCachePath: cachePath, namesSaveDelay: 10, spawnImpl: second.spawnImpl
    });
    try {
      await restored.start('');
      const hit = command(6, eventBody(6, [
        [0, types.compressedLong, 900],
        [2, types.double, -70],
        [6, types.compressedLong, 200]
      ]));
      secondProc.stdout.write(record(t0 + 5000, packet([hit], { challenge: 8 })));
      await delay(20);
      const live = restored.state();
      assert.equal(live.dps.encounter.rows[0].name, 'Ally');
      assert.equal(live.dps.encounter.rows[0].guild, 'GuildA');
      assert.equal(live.dps.encounter.rows[0].kind, 'player');
    } finally {
      restored.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture service freezes and persists stats and tracking time across restarts', async () => {
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-stats-'));
  const statsPath = path.join(dir, 'capture-stats.json');
  try {
    let firstProc = null;
    const first = harness({
      adapters: [wifi],
      onCapture: proc => {
        firstProc = proc;
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
      }
    });
    const service = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, statsPath, statsSaveDelay: 10, spawnImpl: first.spawnImpl });
    assert.equal(service.state().trackingMs, 0);
    await service.start('');
    const t0 = Date.now();
    const fame = command(6, eventBody(82, [[2, types.compressedLong, 10000000], [5, types.boolean, true], [10, types.compressedLong, 2500000]]));
    const respec = command(6, eventBody(84, [[2, types.compressedLong, 5000000]]));
    const favor = command(6, eventBody(496, [[1, types.compressedLong, 90000], [4, types.compressedLong, 100000]]));
    firstProc.stdout.write(record(t0, packet([fame, respec, favor], { challenge: 5 })));
    await delay(80);
    const live = service.state();
    assert.ok(live.trackingMs >= 50, 'tracking time grows while capture runs');
    assert.equal(live.stats.pveFame, 1750);
    assert.equal(live.stats.fameCredits, 500);
    assert.equal(live.stats.might, 9);
    assert.equal(live.stats.favor, 10);
    const stopped = service.stop();
    const frozen = stopped.trackingMs;
    assert.ok(frozen >= 50);
    const saved = JSON.parse(readFileSync(statsPath, 'utf8'));
    assert.equal(saved.trackedMs, frozen);
    assert.equal(saved.stats.pveFame, 1750);
    await delay(80);
    assert.equal(service.state().trackingMs, frozen, 'tracking time is frozen while stopped');
    service.destroy();

    const second = harness({
      adapters: [wifi],
      onCapture: proc => proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n')
    });
    const restored = createCaptureService({ helperPath: 'fake-helper.exe', itemIndex: {}, statsPath, statsSaveDelay: 10, spawnImpl: second.spawnImpl });
    try {
      const idle = restored.state();
      assert.equal(idle.status, 'stopped');
      assert.equal(idle.trackingMs, frozen, 'restart keeps the frozen time without counting downtime');
      assert.equal(idle.stats.pveFame, 1750);
      assert.equal(idle.stats.fameCredits, 500);
      assert.equal(idle.stats.might, 9);
      assert.equal(idle.stats.favor, 10);
      await restored.start('');
      await delay(80);
      const resumed = restored.state();
      assert.ok(resumed.trackingMs >= frozen + 50, 'tracking resumes after restart');
      assert.ok(resumed.trackingMs < frozen + 1500, 'downtime is not added to tracking time');
      const resetTracking = restored.reset('tracking');
      assert.ok(resetTracking.trackingMs < 100, 'tracking reset clears tracking time');
      assert.equal(resetTracking.stats.pveFame, 1750);
      assert.equal(resetTracking.stats.fameCredits, 500);
      assert.equal(resetTracking.stats.might, 9);
      assert.equal(resetTracking.stats.favor, 10);
      assert.deepEqual(resetTracking.loot, resumed.loot);
      await delay(80);
      assert.ok(restored.state().trackingMs >= 50, 'tracking keeps counting after manual reset');
      const reset = restored.reset('stats');
      assert.equal(reset.stats.pveFame, 0);
      assert.equal(reset.stats.might, 0);
      assert.ok(reset.trackingMs < 100, 'stats reset clears tracking time');
      const cleared = JSON.parse(readFileSync(statsPath, 'utf8'));
      assert.equal(cleared.stats.pveFame, 0);
      assert.ok(cleared.trackedMs < 100);
    } finally {
      restored.destroy();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
