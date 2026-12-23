import test from 'node:test';
import assert from 'node:assert/strict';
import { PhotonDecoder, T } from '../src/photon-capture.js';
import {
  types, varint, bytesOf, typed, eventBody, responseBody, command, packet, splitFragments
} from './wire-fixtures.js';

function dictParamBytes(key, dictBytes) {
  return Buffer.concat([Buffer.from([key, T.Dictionary]), dictBytes]);
}

test('decodes reliable, unreliable and event payloads', () => {
  const decoder = new PhotonDecoder();
  const body = eventBody(3, [
    [0, types.compressedLong, 801147],
    [1, types.byteArray, Buffer.alloc(30, 7)],
    [2, types.string, 'Hero'],
    [3, types.double, -12.5]
  ]);
  const messages = decoder.push(packet([command(6, body)]), 1000);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].kind, 'event');
  assert.equal(messages[0].code, 3);
  assert.equal(messages[0].timestamp, 1000);
  assert.equal(messages[0].params['0'], 801147);
  assert.equal(messages[0].params['1'].length, 30);
  assert.equal(messages[0].params['1'][0], 7);
  assert.equal(messages[0].params['2'], 'Hero');
  assert.equal(messages[0].params['3'], -12.5);
  assert.equal(decoder.stats.packets, 1);
  assert.equal(decoder.stats.events, 1);
  assert.equal(decoder.stats.errors, 0);

  const unreliable = Buffer.concat([Buffer.alloc(4, 0xaa), eventBody(1, [[0, types.compressedLong, 802144], [252, types.byte, 1]])]);
  const more = decoder.push(packet([command(7, unreliable)]), 1001);
  assert.equal(more.length, 1);
  assert.equal(more[0].code, 1);
  assert.equal(more[0].params['0'], 802144);
  assert.equal(more[0].params['252'], 1);
  assert.equal(decoder.stats.events, 2);
});

test('skips encrypted packets, ignores pings and handles CRC flag', () => {
  const decoder = new PhotonDecoder();
  const body = eventBody(3, [[0, types.compressedLong, 1]]);
  assert.deepEqual(decoder.push(packet([command(6, body)], { flags: 1 }), 10), []);
  assert.equal(decoder.stats.encrypted, 1);
  assert.equal(decoder.stats.events, 0);

  const stale = Buffer.alloc(400);
  stale.writeUInt16BE(0xe971, 0);
  stale[2] = 0x2d;
  stale[3] = 0xd5;
  assert.deepEqual(decoder.push(stale, 10), []);
  assert.equal(decoder.stats.encrypted, 2);
  assert.equal(decoder.stats.errors, 0);

  assert.deepEqual(decoder.push(packet([command(11, body)]), 11), []);
  assert.equal(decoder.stats.events, 0);
  assert.equal(decoder.stats.errors, 0);

  const withCrc = decoder.push(packet([command(6, body)], { flags: 0xcc, crc: 0x12345678 }), 12);
  assert.equal(withCrc.length, 1);
  assert.equal(withCrc[0].code, 3);
  assert.equal(decoder.stats.events, 1);
});

test('reassembles fragmented reliable messages regardless of order', () => {
  const decoder = new PhotonDecoder();
  const text = 'x'.repeat(300);
  const stream = eventBody(3, [[0, types.compressedLong, 555], [1, types.string, text]]);
  const parts = splitFragments(stream, 3, 77);
  let messages = [];
  for (const index of [2, 0, 2, 1]) {
    messages = messages.concat(decoder.push(packet([parts[index]], { challenge: 9, peerId: 4 }), 100 + index));
  }
  assert.equal(messages.length, 1);
  assert.equal(messages[0].params['0'], 555);
  assert.equal(messages[0].params['1'], text);
  assert.equal(decoder.stats.fragments, 4);
  assert.equal(decoder.stats.events, 1);
  assert.equal(decoder.fragments.size, 0);
  assert.equal(decoder.pendingBytes, 0);
});

test('drops stale fragment assemblies after the timeout', () => {
  const decoder = new PhotonDecoder();
  const stream = eventBody(3, [[0, types.compressedLong, 42], [1, types.string, 'y'.repeat(120)]]);
  const parts = splitFragments(stream, 2, 5);
  assert.deepEqual(decoder.push(packet([parts[0]], { challenge: 3 }), 1000), []);
  assert.equal(decoder.fragments.size, 1);

  const late = decoder.push(packet([parts[1]], { challenge: 3 }), 20000);
  assert.equal(late.length, 0);
  assert.equal(decoder.stats.fragmentLosses, 1);
  assert.equal(decoder.fragments.size, 1);

  const finished = decoder.push(packet([parts[0]], { challenge: 3 }), 20001);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].params['0'], 42);
});

test('rejects malformed fragment headers without throwing', () => {
  const decoder = new PhotonDecoder();
  const header = Buffer.alloc(20);
  header.writeInt32BE(1, 0);
  header.writeInt32BE(2, 4);
  header.writeInt32BE(0, 8);
  header.writeInt32BE(10, 12);
  header.writeInt32BE(8, 16);
  const payload = Buffer.from([1, 2, 3, 4, 5]);
  assert.deepEqual(decoder.push(packet([command(8, Buffer.concat([header, payload]))]), 5), []);
  assert.equal(decoder.stats.errors, 1);
  assert.equal(decoder.stats.fragmentLosses, 0);
});

test('parses typed dictionaries including array and nested dictionary values', () => {
  const decoder = new PhotonDecoder();

  const changes = Buffer.concat([
    Buffer.from([types.compressedLong, types.double]),
    varint(2),
    bytesOf(types.compressedLong, 900), bytesOf(types.double, -100),
    bytesOf(types.compressedLong, 100), bytesOf(types.double, 30)
  ]);
  const causers = Buffer.concat([
    Buffer.from([types.compressedLong, types.compressedLong]),
    varint(2),
    bytesOf(types.compressedLong, 900), bytesOf(types.compressedLong, 100),
    bytesOf(types.compressedLong, 100), bytesOf(types.compressedLong, 200)
  ]);
  const healthUpdates = Buffer.concat([
    Buffer.from([0xf3, 4, 7,
      3,
      0, types.compressedLong]), bytesOf(types.compressedLong, 900),
    dictParamBytes(2, changes),
    dictParamBytes(6, causers)
  ]);
  const decoded = decoder.push(packet([command(6, healthUpdates)]), 50);
  assert.equal(decoded.length, 1);
  assert.equal(decoded[0].code, 7);
  assert.equal(decoded[0].params['0'], 900);
  assert.deepEqual(decoded[0].params['2'], { '900': -100, '100': 30 });
  assert.deepEqual(decoded[0].params['6'], { '900': 100, '100': 200 });

  const arrayDict = Buffer.concat([
    Buffer.from([types.compressedInt, T.Array, types.byte]),
    varint(2),
    bytesOf(types.compressedInt, 1), typed(T.Array, [[types.byte, 2], [types.byte, 3]]),
    bytesOf(types.compressedInt, 2), typed(T.Array, [[types.byte, 4]])
  ]);
  const arrayEvent = Buffer.concat([
    Buffer.from([0xf3, 4, 99, 1, 2, T.Dictionary]), arrayDict
  ]);
  const arrays = decoder.push(packet([command(6, arrayEvent)]), 60);
  assert.equal(arrays.length, 1);
  assert.deepEqual(arrays[0].params['2'], { '1': [2, 3], '2': [4] });

  const inner = Buffer.concat([
    Buffer.from([types.compressedInt, types.compressedLong]),
    varint(1),
    bytesOf(types.compressedInt, 7), bytesOf(types.compressedLong, 42)
  ]);
  const nested = Buffer.concat([
    Buffer.from([types.compressedInt, T.Dictionary, types.compressedInt, types.compressedLong]),
    varint(1),
    bytesOf(types.compressedInt, 5), inner
  ]);
  const nestedEvent = Buffer.concat([
    Buffer.from([0xf3, 4, 99, 1, 4, T.Dictionary]), nested
  ]);
  const nestedDecoded = decoder.push(packet([command(6, nestedEvent)]), 61);
  assert.equal(nestedDecoded.length, 1);
  assert.deepEqual(nestedDecoded[0].params['4'], { '5': { '7': 42 } });
  assert.equal(decoder.stats.errors, 0);
});

test('decodes join operation responses', () => {
  const decoder = new PhotonDecoder();
  const guid = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const body = responseBody(2, 0, [
    [0, types.compressedLong, 4242],
    [1, types.byteArray, guid],
    [2, types.string, 'Hero'],
    [58, types.string, 'Guild'],
    [79, types.string, 'Alliance']
  ]);
  const messages = decoder.push(packet([command(6, body)]), 70);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].kind, 'response');
  assert.equal(messages[0].code, 2);
  assert.equal(messages[0].returnCode, 0);
  assert.equal(messages[0].params['0'], 4242);
  assert.equal(messages[0].params['2'], 'Hero');
  assert.equal(messages[0].params['58'], 'Guild');
  assert.equal(messages[0].params['79'], 'Alliance');
  assert.equal(decoder.stats.responses, 1);
});

test('counts malformed frames as errors without throwing', () => {
  const decoder = new PhotonDecoder();
  assert.deepEqual(decoder.push(Buffer.from([1, 2, 3])), []);
  assert.equal(decoder.stats.errors, 0);

  const badLength = Buffer.from([0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 1, 2]);
  assert.deepEqual(decoder.push(packet([badLength.subarray(12)])), []);
  assert.equal(decoder.stats.errors, 1);

  const unknownType = Buffer.from([0xf3, 4, 3, 1, 0, 250, 1]);
  assert.deepEqual(decoder.push(packet([command(6, unknownType)]), 80), []);
  const badString = Buffer.concat([Buffer.from([0xf3, 4, 3, 1, 0, types.string]), varint(1000), Buffer.from('short')]);
  assert.deepEqual(decoder.push(packet([command(6, badString)])), []);
  assert.equal(decoder.stats.errors, 3);
});
