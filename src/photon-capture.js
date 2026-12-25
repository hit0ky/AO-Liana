// Passive Photon/Protocol18 decoder for Albion Online UDP traffic.
// Wire format facts verified against captured traffic; no game memory or client hooks involved.

export const T = {
  Unknown: 0, Boolean: 2, Byte: 3, Short: 4, Float: 5, Double: 6, String: 7, Null: 8,
  CompressedInt: 9, CompressedLong: 10, Int1: 11, Int1Negative: 12, Int2: 13, Int2Negative: 14,
  Long1: 15, Long1Negative: 16, Long2: 17, Long2Negative: 18, Custom: 19, Dictionary: 20, Hashtable: 21,
  ObjectArray: 23, OperationRequest: 24, OperationResponse: 25, EventData: 26, BooleanFalse: 27,
  BooleanTrue: 28, ShortZero: 29, IntZero: 30, LongZero: 31, FloatZero: 32, DoubleZero: 33, ByteZero: 34,
  Array: 64, BooleanArray: 66, ByteArray: 67, ShortArray: 68, FloatArray: 69, DoubleArray: 70, StringArray: 71,
  CompressedIntArray: 73, CompressedLongArray: 74, CustomTypeArray: 83, DictionaryArray: 84, HashtableArray: 85,
  CustomTypeSlim: 128, CustomTypeSlimMax: 228
};

const MAX_FRAGMENT_PAYLOAD = 16 * 1024 * 1024;
const MAX_FRAGMENT_COUNT = 16384;
const MAX_PENDING_ASSEMBLIES = 256;
const MAX_PENDING_BYTES = 64 * 1024 * 1024;
const FRAGMENT_TIMEOUT_MS = 15000;
const MAX_DEPTH = 24;
const MAX_ELEMENTS = 1_000_000;

const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
function safeBig(v) {
  return v >= MIN_SAFE && v <= MAX_SAFE ? Number(v) : v;
}

class Reader {
  constructor(buf, pos = 0, end = buf.length) {
    this.buf = buf;
    this.pos = pos;
    this.end = end;
  }
  need(n) {
    if (n < 0 || this.pos + n > this.end) throw new Error('Unexpected end of packet');
  }
  u8() {
    this.need(1);
    return this.buf[this.pos++];
  }
  i16() {
    this.need(2);
    const v = this.buf.readInt16LE(this.pos);
    this.pos += 2;
    return v;
  }
  u16() {
    this.need(2);
    const v = this.buf.readUInt16LE(this.pos);
    this.pos += 2;
    return v;
  }
  f32() {
    this.need(4);
    const v = this.buf.readFloatLE(this.pos);
    this.pos += 4;
    return v;
  }
  f64() {
    this.need(8);
    const v = this.buf.readDoubleLE(this.pos);
    this.pos += 8;
    return v;
  }
  bytes(n) {
    this.need(n);
    const b = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }
  copyBytes(n) {
    return Buffer.from(this.bytes(n));
  }
  varint(maxBytes) {
    let value = 0n;
    let shift = 0n;
    for (let i = 0; i < maxBytes; i++) {
      const b = this.u8();
      value |= BigInt(b & 0x7f) << shift;
      if ((b & 0x80) === 0) return value;
      shift += 7n;
    }
    return value;
  }
  varintNumber(maxBytes) {
    let value = 0;
    let factor = 1;
    for (let i = 0; i < maxBytes; i++) {
      const b = this.u8();
      value += (b & 0x7f) * factor;
      if ((b & 0x80) === 0) return value;
      factor *= 128;
    }
    return value;
  }
  compressedInt() {
    const v = this.varintNumber(5);
    return (v & 1) ? -Math.ceil(v / 2) : v / 2;
  }
  compressedLong() {
    const v = this.varint(10);
    return safeBig((v >> 1n) ^ -(v & 1n));
  }
  string() {
    const n = this.varintNumber(5);
    this.need(n);
    const s = this.buf.toString('utf8', this.pos, this.pos + n);
    this.pos += n;
    return s;
  }
  count() {
    const n = this.varintNumber(5);
    if (!Number.isSafeInteger(n) || n < 0 || n > MAX_ELEMENTS) throw new Error('Corrupt collection length');
    return n;
  }
}

function readArrayType(r) {
  let tc = r.u8();
  if (tc === T.Dictionary) {
    readDictionaryType(r);
    return;
  }
  while (tc === T.Array) tc = r.u8();
}

function readDictionaryType(r) {
  const keyType = r.u8();
  let valType = r.u8();
  if (valType === T.Dictionary) readDictionaryType(r);
  else if (valType === T.Array) readArrayType(r);
  if (valType === T.Array) valType = T.Unknown;
  return { keyType, valType };
}

function readDictionaryElements(r, spec, depth) {
  const n = r.count();
  const out = {};
  for (let i = 0; i < n; i++) {
    const key = spec.keyType === T.Unknown ? readTyped(r, depth + 1) : readValue(r, spec.keyType, depth + 1);
    const value = spec.valType === T.Unknown ? readTyped(r, depth + 1) : readValue(r, spec.valType, depth + 1);
    out[String(key)] = value;
  }
  return out;
}

function readDictionary(r, depth) {
  return readDictionaryElements(r, readDictionaryType(r), depth);
}

function readHashtable(r, depth) {
  const n = r.count();
  const out = {};
  for (let i = 0; i < n; i++) {
    const key = readTyped(r, depth + 1);
    const value = readTyped(r, depth + 1);
    out[String(key)] = value;
  }
  return out;
}

function readObjectArray(r, depth) {
  const n = r.count();
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = readTyped(r, depth + 1);
  return out;
}

function readArrayInArray(r, depth) {
  const n = r.count();
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = readTyped(r, depth + 1);
  return out;
}

function readCustom(r, typeCode) {
  const n = r.count();
  return { typeCode, data: r.copyBytes(n) };
}

function readTyped(r, depth) {
  return readValue(r, r.u8(), depth);
}

function readValue(r, type, depth = 0) {
  if (depth > MAX_DEPTH) throw new Error('Protocol nesting too deep');
  if (type >= T.CustomTypeSlim && type <= T.CustomTypeSlimMax) return readCustom(r, type - T.CustomTypeSlim);
  switch (type) {
    case T.Unknown: return readTyped(r, depth + 1);
    case T.Boolean: return r.u8() !== 0;
    case T.Byte: return r.u8();
    case T.Short: return r.i16();
    case T.Float: return r.f32();
    case T.Double: return r.f64();
    case T.String: return r.string();
    case T.Null: return null;
    case T.CompressedInt: return r.compressedInt();
    case T.CompressedLong: return r.compressedLong();
    case T.Int1: return r.u8();
    case T.Int1Negative: return -r.u8();
    case T.Int2: return r.u16();
    case T.Int2Negative: return -r.u16();
    case T.Long1: return r.u8();
    case T.Long1Negative: return -r.u8();
    case T.Long2: return r.u16();
    case T.Long2Negative: return -r.u16();
    case T.Custom: return readCustom(r, r.u8());
    case T.Dictionary: return readDictionary(r, depth);
    case T.Hashtable: return readHashtable(r, depth);
    case T.ObjectArray: return readObjectArray(r, depth);
    case T.OperationRequest: return readOperationRequest(r, depth);
    case T.OperationResponse: return readOperationResponse(r, depth);
    case T.EventData: return readEventData(r, depth);
    case T.BooleanFalse: return false;
    case T.BooleanTrue: return true;
    case T.ShortZero: case T.IntZero: case T.LongZero:
    case T.FloatZero: case T.DoubleZero: case T.ByteZero: return 0;
    case T.Array: return readArrayInArray(r, depth);
    case T.BooleanArray: {
      const n = r.count();
      const out = new Array(n);
      const full = Math.floor(n / 8);
      let index = 0;
      for (let i = 0; i < full; i++) {
        const b = r.u8();
        for (let bit = 0; bit < 8; bit++) out[index++] = ((b >> bit) & 1) === 1;
      }
      if (index < n) {
        const b = r.u8();
        let bit = 0;
        while (index < n) out[index++] = ((b >> bit++) & 1) === 1;
      }
      return out;
    }
    case T.ByteArray: return r.copyBytes(r.count());
    case T.ShortArray: {
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.i16();
      return out;
    }
    case T.FloatArray: {
      const n = r.count();
      r.need(n * 4);
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.f32();
      return out;
    }
    case T.DoubleArray: {
      const n = r.count();
      r.need(n * 8);
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.f64();
      return out;
    }
    case T.StringArray: {
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.string();
      return out;
    }
    case T.CompressedIntArray: {
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.compressedInt();
      return out;
    }
    case T.CompressedLongArray: {
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = r.compressedLong();
      return out;
    }
    case T.CustomTypeArray: {
      const n = r.count();
      const typeCode = r.u8();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = readCustom(r, typeCode);
      return out;
    }
    case T.DictionaryArray: {
      const spec = readDictionaryType(r);
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = readDictionaryElements(r, spec, depth);
      return out;
    }
    case T.HashtableArray: {
      const n = r.count();
      const out = new Array(n);
      for (let i = 0; i < n; i++) out[i] = readHashtable(r, depth);
      return out;
    }
    default:
      throw new Error(`Unsupported protocol type ${type}`);
  }
}

function readParameterTable(r, depth) {
  const n = r.u8();
  const params = {};
  for (let i = 0; i < n; i++) {
    const key = r.u8();
    const valueType = r.u8();
    params[key] = readValue(r, valueType, depth + 1);
  }
  return params;
}

function readOperationRequest(r, depth) {
  const code = r.u8();
  return { code, params: readParameterTable(r, depth) };
}

function readOperationResponse(r, depth) {
  const code = r.u8();
  const returnCode = r.i16();
  const debugMessage = readTyped(r, depth + 1);
  return { code, returnCode, debugMessage, params: readParameterTable(r, depth) };
}

function readEventData(r, depth) {
  const code = r.u8();
  return { code, params: readParameterTable(r, depth) };
}

// Albion carries the real event/operation code in parameter 252 (events) or 253 (operations).
function resolveCode(params, key, fallback) {
  const value = params[key];
  if (value === undefined || value === null) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export class PhotonDecoder {
  constructor() {
    this.fragments = new Map();
    this.pendingBytes = 0;
    this.stats = { packets: 0, encrypted: 0, fragments: 0, fragmentLosses: 0, errors: 0, events: 0, responses: 0, requests: 0 };
  }

  reset() {
    this.fragments.clear();
    this.pendingBytes = 0;
  }

  expire(now) {
    for (const [key, f] of this.fragments) {
      if (now - f.lastSeen > FRAGMENT_TIMEOUT_MS) this.drop(key, f);
    }
  }

  drop(key, f) {
    if (this.fragments.delete(key)) {
      this.pendingBytes -= f.total;
      this.stats.fragmentLosses++;
    }
  }

  // Decodes one UDP datagram. Returns decoded messages in arrival order.
  push(payload, timestamp = Date.now()) {
    const messages = [];
    this.stats.packets++;
    try {
      if (payload.length < 12) return messages;
      const flags = payload[2];
      const commandCount = payload[3];
      const peerId = payload.readUInt16BE(0);
      const challenge = payload.readInt32BE(8);
      if ((flags & 1) === 1) {
        this.stats.encrypted++;
        return messages;
      }
      let offset = 12;
      if (flags === 0xcc) offset += 4;
      if (this.fragments.size && timestamp - (this.lastExpire || 0) > 1000) {
        this.lastExpire = timestamp;
        this.expire(timestamp);
      }
      for (let i = 0; i < commandCount; i++) {
        if (offset + 12 > payload.length) break;
        const commandStart = offset;
        const commandType = payload[offset];
        const channelId = payload[offset + 1];
        const commandLength = payload.readInt32BE(offset + 4);
        if (commandLength < 12 || commandStart + commandLength > payload.length) {
          this.stats.errors++;
          break;
        }
        const body = payload.subarray(offset + 12, commandStart + commandLength);
        if (commandType === 6) {
          this.handleReliable(body, timestamp, messages);
        } else if (commandType === 7) {
          if (body.length > 4) this.handleReliable(body.subarray(4), timestamp, messages);
        } else if (commandType === 8) {
          this.handleFragment(body, { peerId, challenge, channelId }, timestamp, messages);
        }
        offset = commandStart + commandLength;
      }
    } catch {
      this.stats.errors++;
    }
    return messages;
  }

  handleReliable(body, timestamp, messages) {
    if (body.length < 2) return;
    const messageType = body[1];
    const r = new Reader(body, 2);
    try {
      if (messageType === 4) {
        const event = readEventData(r, 0);
        this.stats.events++;
        messages.push({ kind: 'event', code: resolveCode(event.params, 252, event.code), params: event.params, timestamp });
      } else if (messageType === 3) {
        const response = readOperationResponse(r, 0);
        this.stats.responses++;
        messages.push({ kind: 'response', code: resolveCode(response.params, 253, response.code), returnCode: response.returnCode, params: response.params, timestamp });
      } else if (messageType === 2) {
        const request = readOperationRequest(r, 0);
        this.stats.requests++;
        messages.push({ kind: 'request', code: resolveCode(request.params, 253, request.code), params: request.params, timestamp });
      }
    } catch {
      this.stats.errors++;
    }
  }

  handleFragment(body, keyBase, timestamp, messages) {
    if (body.length <= 20) return;
    const startSequence = body.readInt32BE(0);
    const fragmentCount = body.readInt32BE(4);
    const fragmentNumber = body.readInt32BE(8);
    const totalLength = body.readInt32BE(12);
    const fragmentOffset = body.readInt32BE(16);
    const fragmentLength = body.length - 20;
    if (totalLength <= 0 || totalLength > MAX_FRAGMENT_PAYLOAD || fragmentCount <= 0 || fragmentCount > MAX_FRAGMENT_COUNT ||
        fragmentNumber < 0 || fragmentNumber >= fragmentCount || fragmentOffset < 0 || fragmentOffset > totalLength ||
        fragmentLength <= 0 || fragmentLength > totalLength - fragmentOffset) {
      this.stats.errors++;
      return;
    }
    const key = `${keyBase.peerId}:${keyBase.challenge}:${keyBase.channelId}:${startSequence}`;
    let assembly = this.fragments.get(key);
    if (assembly && (assembly.total !== totalLength || assembly.count !== fragmentCount)) {
      this.drop(key, assembly);
      assembly = null;
    }
    if (!assembly) {
      if (this.fragments.size >= MAX_PENDING_ASSEMBLIES || this.pendingBytes + totalLength > MAX_PENDING_BYTES) {
        this.stats.fragmentLosses++;
        return;
      }
      assembly = { total: totalLength, count: fragmentCount, got: 0, data: Buffer.alloc(totalLength), seen: new Set(), lastSeen: timestamp };
      this.fragments.set(key, assembly);
      this.pendingBytes += totalLength;
    }
    if (!assembly.seen.has(fragmentNumber)) {
      assembly.seen.add(fragmentNumber);
      assembly.got++;
      body.copy(assembly.data, fragmentOffset, 20);
    }
    assembly.lastSeen = timestamp;
    this.stats.fragments++;
    if (assembly.got >= assembly.count) {
      const finished = assembly.data;
      this.fragments.delete(key);
      this.pendingBytes -= assembly.total;
      this.handleReliable(finished, timestamp, messages);
    }
  }
}
