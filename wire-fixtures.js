// Encoders for synthetic Photon/Protocol18 packets used by the capture tests.
export const types = {
  boolean: 2, byte: 3, short: 4, float: 5, double: 6, string: 7, null: 8,
  compressedInt: 9, compressedLong: 10, dictionary: 20,
  array: 64, byteArray: 67, stringArray: 71
};

export function varint(value) {
  let v = BigInt(value);
  if (v < 0n) throw new Error('varint expects a non-negative value');
  const out = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    out.push(b);
  } while (v > 0n);
  return Buffer.from(out);
}

export function zigzag(value) {
  const v = BigInt(value);
  return v >= 0n ? v << 1n : ((-v) << 1n) - 1n;
}

export function i16(value) {
  const b = Buffer.alloc(2);
  b.writeInt16LE(value, 0);
  return b;
}

export function u16le(value) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(value, 0);
  return b;
}

export function bytesOf(type, value) {
  switch (type) {
    case types.boolean: return Buffer.from([value ? 1 : 0]);
    case types.byte: return Buffer.from([Number(value) & 0xff]);
    case types.short: return i16(value);
    case types.float: {
      const b = Buffer.alloc(4);
      b.writeFloatLE(value, 0);
      return b;
    }
    case types.double: {
      const b = Buffer.alloc(8);
      b.writeDoubleLE(value, 0);
      return b;
    }
    case types.string: {
      const b = Buffer.from(String(value), 'utf8');
      return Buffer.concat([varint(b.length), b]);
    }
    case types.null: return Buffer.alloc(0);
    case types.compressedInt:
    case types.compressedLong: return varint(zigzag(value));
    case types.byteArray: {
      const b = Buffer.from(value);
      return Buffer.concat([varint(b.length), b]);
    }
    case types.stringArray:
      return Buffer.concat([varint(value.length), ...value.map(s => bytesOf(types.string, s))]);
    case types.array:
      return Buffer.concat([varint(value.length), ...value.map(item => typed(item[0], item[1]))]);
    default: throw new Error('Unsupported fixture type ' + type);
  }
}

export function typed(type, value) {
  return Buffer.concat([Buffer.from([type]), bytesOf(type, value)]);
}

export function paramTable(entries) {
  return Buffer.concat([
    Buffer.from([entries.length]),
    ...entries.map(([key, type, value]) => Buffer.concat([Buffer.from([key, type]), bytesOf(type, value)]))
  ]);
}

export function eventBody(code, entries) {
  const table = entries.some(([key]) => key === 252) ? entries : [[252, types.compressedLong, code], ...entries];
  return Buffer.concat([Buffer.from([0xf3, 4, code & 0xff]), paramTable(table)]);
}

export function responseBody(code, returnCode, entries) {
  const table = entries.some(([key]) => key === 253) ? entries : [[253, types.compressedLong, code], ...entries];
  return Buffer.concat([Buffer.from([0xf3, 3, code & 0xff]), i16(returnCode), Buffer.from([types.null]), paramTable(table)]);
}

export function requestBody(code, entries) {
  const table = entries.some(([key]) => key === 253) ? entries : [[253, types.compressedLong, code], ...entries];
  return Buffer.concat([Buffer.from([0xf3, 2, code & 0xff]), paramTable(table)]);
}

export function command(type, body, { channel = 0, seq = 1 } = {}) {
  const header = Buffer.alloc(12);
  header[0] = type;
  header[1] = channel;
  header.writeInt32BE(12 + body.length, 4);
  header.writeInt32BE(seq, 8);
  return Buffer.concat([header, body]);
}

export function packet(commands, { peerId = 1, flags = 0, challenge = 7, timestamp = 0, crc = 0 } = {}) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(peerId, 0);
  header[2] = flags;
  header[3] = commands.length;
  header.writeInt32BE(timestamp, 4);
  header.writeInt32BE(challenge, 8);
  const parts = [header];
  if (flags === 0xcc) {
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc, 0);
    parts.push(c);
  }
  parts.push(...commands);
  return Buffer.concat(parts);
}

export function fragmentCommand(stream, { startSequence = 10, index = 0, count = 1, channel = 0 } = {}) {
  const header = Buffer.alloc(20);
  header.writeInt32BE(startSequence, 0);
  header.writeInt32BE(count, 4);
  header.writeInt32BE(index, 8);
  header.writeInt32BE(stream.length, 12);
  header.writeInt32BE(0, 16);
  return command(8, Buffer.concat([header, stream]), { channel, seq: startSequence + index });
}

export function splitFragments(stream, count, startSequence = 21) {
  const size = Math.ceil(stream.length / count);
  const out = [];
  for (let i = 0; i < count; i++) {
    const part = stream.subarray(i * size, Math.min(stream.length, (i + 1) * size));
    const header = Buffer.alloc(20);
    header.writeInt32BE(startSequence, 0);
    header.writeInt32BE(count, 4);
    header.writeInt32BE(i, 8);
    header.writeInt32BE(stream.length, 12);
    header.writeInt32BE(i * size, 16);
    out.push(command(8, Buffer.concat([header, part]), { seq: startSequence + i }));
  }
  return out;
}

export const guidBuffer = hex => Buffer.from(hex, 'hex');

export function record(timestamp, payload, { srcPort = 4535, dstPort = 5056 } = {}) {
  const head = Buffer.alloc(16);
  head.writeUInt32BE(12 + payload.length, 0);
  head.writeBigUInt64BE(BigInt(timestamp), 4);
  head.writeUInt16BE(srcPort, 12);
  head.writeUInt16BE(dstPort, 14);
  return Buffer.concat([head, payload]);
}
