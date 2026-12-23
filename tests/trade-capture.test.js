import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createCaptureService } from '../src/capture-service.js';
import { packet, command, responseBody, eventBody, types, record, guidBuffer } from './wire-fixtures.js';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const wifi = { name: 'wifi', description: 'RZ616 Wi-Fi 6E', up: true, running: true, loopback: false, wireless: true, ipv4: ['192.168.1.10'] };

class FakeProc extends EventEmitter {
  constructor(cmd, args) {
    super();
    this.cmd = cmd;
    this.args = args;
    this.stdout = new PassThrough();
    this.stderr = new PassThrough();
    this.stdin = { write() {}, end() {} };
    this.killed = false;
  }
  kill() {
    if (this.killed) return;
    this.killed = true;
    queueMicrotask(() => this.emit('close', 0));
  }
}

test('capture service forwards completed trades with partner, items and silver', async () => {
  let captureProc = null;
  const spawnImpl = (cmd, args) => {
    const proc = new FakeProc(cmd, args);
    if (args[0] === '--list') {
      setImmediate(() => {
        proc.stdout.write(JSON.stringify({ ok: true, adapters: [wifi] }));
        proc.emit('close', 0);
      });
    } else if (args[0] === '--capture') {
      queueMicrotask(() => {
        captureProc = proc;
        proc.stderr.write(JSON.stringify({ event: 'ready', adapter: 'wifi' }) + '\n');
      });
    }
    return proc;
  };
  const trades = [];
  const service = createCaptureService({
    helperPath: 'fake-helper.exe',
    itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' },
    onTrade: trade => trades.push(trade),
    spawnImpl
  });
  try {
    await service.start('');
    const guid = guidBuffer('aa'.repeat(16));
    const t0 = Date.now();
    const join = command(6, responseBody(2, 0, [
      [0, types.compressedLong, 100],
      [1, types.byteArray, guid],
      [2, types.string, 'Hero']
    ]));
    const invite = command(6, eventBody(175, [
      [0, types.compressedLong, 900],
      [1, types.string, 'Merchant'],
      [2, types.string, 'Traders'],
      [6, types.compressedLong, 9001]
    ]));
    const update = command(6, eventBody(178, [
      [0, types.compressedLong, 9001],
      [1, types.compressedLong, 1],
      [2, types.compressedLong, 25000000],
      [4, types.compressedLong, 100000000],
      [8, types.array, [[types.compressedLong, 1841]]],
      [15, types.array, [[types.compressedLong, 2]]],
      [18, types.array, [[types.compressedLong, 4123]]],
      [25, types.array, [[types.compressedLong, 3]]]
    ]));
    const finish = command(6, eventBody(179, [[0, types.compressedLong, 9001]]));

    captureProc.stdout.write(record(t0, packet([join], { challenge: 11 })));
    captureProc.stdout.write(record(t0 + 1000, packet([invite], { challenge: 11 })));
    captureProc.stdout.write(record(t0 + 2000, packet([update], { challenge: 11 })));
    captureProc.stdout.write(record(t0 + 3000, packet([finish], { challenge: 11 })));
    await delay(30);

    assert.equal(trades.length, 1);
    assert.deepEqual(trades[0], {
      tradeId: '9001',
      ts: t0 + 3000,
      startedAt: t0 + 1000,
      partner: { objectId: '900', name: 'Merchant', guild: 'Traders' },
      outgoing: {
        silver: 2500,
        items: [{ itemIndex: 1841, itemId: 'T4_BAG', quantity: 2 }]
      },
      incoming: {
        silver: 10000,
        items: [{ itemIndex: 4123, itemId: 'T5_SWORD', quantity: 3 }]
      }
    });
    const state = service.state();
    assert.equal(state.status, 'running');
    assert.equal(state.traffic.errors, 0);
    assert.equal(state.identity.name, 'Hero');
  } finally {
    service.destroy();
  }
});
