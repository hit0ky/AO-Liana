// Aggregates decoded Albion Online events into a loot log and a live DPS meter.
// Pure logic; timestamps come from the capture stream so it can be unit tested.

export const EVENTS = {
  LEAVE: 1,
  HEALTH_UPDATE: 6,
  HEALTH_UPDATES: 7,
  ACTIVE_SPELL_EFFECTS_UPDATE: 11,
  CAST_START: 14,
  NEW_CHARACTER: 29,
  NEW_EQUIPMENT_ITEM: 30,
  NEW_SIMPLE_ITEM: 32,
  CHAT_SAY: 74,
  UPDATE_FAME: 82,
  UPDATE_RESPEC_POINTS: 84,
  CHARACTER_EQUIPMENT_CHANGED: 90,
  NEW_LOOT: 98,
  ATTACH_ITEM_CONTAINER: 99,
  DETACH_ITEM_CONTAINER: 100,
  NEW_MOB: 123,
  KILLED_PLAYER: 163,
  DIED: 164,
  KNOCKED_DOWN: 165,
  INVITATION_PLAYER_TRADE: 175,
  PLAYER_TRADE_START: 176,
  PLAYER_TRADE_CANCEL: 177,
  PLAYER_TRADE_UPDATE: 178,
  PLAYER_TRADE_FINISHED: 179,
  PLAYER_TRADE_ACCEPT_CHANGE: 180,
  PARTY_JOINED: 230,
  PARTY_DISBANDED: 231,
  PARTY_PLAYER_JOINED: 232,
  PARTY_PLAYER_LEFT: 234,
  PARTY_PLAYER_UPDATED: 238,
  PARTY_ON_CLUSTER_JOINED: 242,
  PARTY_MEMBER_EQUIPMENT: 244,
  OTHER_GRABBED_LOOT: 278,
  NEW_LOOT_CHEST: 392,
  MIGHT_AND_FAVOR: 496
};

export const OPS = { JOIN: 2, INVENTORY_MOVE_ITEM: 30, INVENTORY_MOVE_GIVEN_ITEMS: 39, INVITE_TO_PLAYER_TRADE: 161 };

const ENCOUNTER_GAP_MS = 8000;
const MAX_PENDING_TAKEN_IDS = 128;
const MAX_PENDING_TAKEN_EVENTS = 64;
const MAX_LOOT_ROWS = 5000;
const MAX_SNAPSHOT_LOOT = 200;
const MAX_LOOT_TOTALS = 100;
const MAX_ENTITIES = 4000;
const MAX_CACHED_NAMES = 3000;
const MAX_CACHED_GUIDS = 3000;
const MAX_CACHED_WEAPONS = 3000;
const MAX_LOOT_BODIES = 600;
const MAX_DISCOVERED_LOOT = 1200;
const MAX_RECORDED_LOCAL_LOOT = 1000;
const MAX_DPS_ROWS = 60;
const MAX_BUFFS = 24;
const MAX_PENDING_BUFFS = 8;
const MAX_TRADE_SESSIONS = 32;
const TRADE_FINISHED_TTL_MS = 120000;
const TRADE_STALE_TTL_MS = 600000;
const TRADE_INVITE_TTL_MS = 60000;
const DOTNET_EPOCH_TICKS = 621355968000000000n;

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE = BigInt(Number.MIN_SAFE_INTEGER);

const GUID_TEXT_RE = /^(?:\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?|[0-9a-f]{32})$/i;

function isGuidText(value) {
  return typeof value === 'string' && GUID_TEXT_RE.test(value.trim());
}

function cleanName(value) {
  if (typeof value !== 'string') return '';
  const name = value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 64);
  return !name || name === 'PA' || isGuidText(name) ? '' : name;
}

function isMobName(name) {
  return typeof name === 'string' && (name.startsWith('@') || /^MOB_/i.test(name));
}

function sameName(a, b) {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

export function idKey(value) {
  if (typeof value === 'bigint') return value >= MIN_SAFE && value <= MAX_SAFE ? String(Number(value)) : value.toString();
  if (typeof value === 'number') return Number.isFinite(value) ? String(Math.trunc(value)) : '';
  if (typeof value === 'string') return value.trim();
  return value == null ? '' : String(value);
}

function idList(value) {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return [];
  return Array.from(value, idKey).filter(id => id && id !== '0');
}

// Container slots are positional: empty slots inside the array must keep their index.
function slotList(value) {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return [];
  return Array.from(value, item => idKey(item) || '0');
}

function num(value, fallback = 0) {
  const n = typeof value === 'bigint' ? Number(value) : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const FIX_POINT = 10000;
function fixPoint(value) {
  if (value === null || value === undefined || typeof value === 'object') return 0;
  const n = num(value, NaN);
  return Number.isFinite(n) ? n / FIX_POINT : 0;
}

const roundStat = value => Math.round(Number(value || 0) * 10000) / 10000;
const emptyStats = () => ({ pveFame: 0, fameCredits: 0, might: 0, favor: 0, lastAt: 0 });

function listOfNames(value) {
  if (!value) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.filter(v => typeof v === 'string' && v);
  if (Buffer.isBuffer(value)) return [];
  return [];
}

function parseSpellRegs(reg) {
  if (typeof reg !== 'string' || !reg.length || reg.length % 2) return [];
  const out = [];
  for (let i = 0; i < reg.length; i += 2) {
    const value = Number.parseInt(reg.slice(i, i + 2), 16);
    if (!Number.isFinite(value)) return [];
    out.push(value);
  }
  return out;
}

const listAt = (list, index) => list && typeof list.length === 'number' ? list[index] : undefined;

function tradeKey(value) {
  const key = idKey(value);
  return /^\d{1,20}$/.test(key) && !/^0+$/.test(key) ? key : '';
}

function tradeIntList(params, key) {
  const value = params ? params[key] : undefined;
  if (value == null || typeof value === 'string') return [];
  if (Array.isArray(value)) return value.map(item => num(item, 0));
  if (ArrayBuffer.isView(value) && typeof value.length === 'number') {
    return Array.from(value, item => num(item, 0));
  }
  return [];
}

function tradeSilver(value) {
  const amount = fixPoint(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function buildTradeItems(indexes, quantities, itemIndex) {
  const count = Math.max(indexes.length, quantities.length);
  const items = [];
  for (let i = 0; i < count; i++) {
    const index = Math.trunc(num(indexes[i], 0));
    if (!(index > 0)) continue;
    const quantity = Math.trunc(num(quantities[i], 0));
    items.push({
      itemIndex: index,
      itemId: itemIndex && itemIndex[String(index)] ? String(itemIndex[String(index)]) : '',
      quantity: quantity > 0 ? quantity : 1
    });
  }
  return items;
}

function readBit(bytes, position) {
  const value = Number(listAt(bytes, position >> 3));
  if (!Number.isFinite(value)) return 0;
  return (value >> (position & 7)) & 1;
}

function dotNetTicksToMs(value) {
  if (value == null || value === '') return 0;
  try {
    const ticks = typeof value === 'bigint' ? value : BigInt(typeof value === 'string' ? value.trim() : Math.trunc(Number(value)));
    if (ticks <= DOTNET_EPOCH_TICKS) return 0;
    const ms = Number((ticks - DOTNET_EPOCH_TICKS) / 10000n);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  } catch {
    return 0;
  }
}

export function guidHex(value) {
  if (!value) return '';
  if (typeof value === 'string') {
    const hex = value.replace(/-/g, '').toLowerCase();
    return /^[0-9a-f]{32}$/.test(hex) ? hex : '';
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    if (value.length < 16) return '';
    return Buffer.from(value.subarray(0, 16)).toString('hex');
  }
  if (Array.isArray(value) && value.length >= 16) {
    return Buffer.from(value.slice(0, 16)).toString('hex');
  }
  return '';
}

function guidList(value) {
  if (!value) return [];
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const out = [];
    for (let i = 0; i + 16 <= value.length; i += 16) {
      out.push(Buffer.from(value.subarray(i, i + 16)).toString('hex'));
    }
    return out;
  }
  if (Array.isArray(value)) {
    if (value.length >= 16 && value.every(v => typeof v === 'number')) return [guidHex(value)];
    return value.map(guidHex).filter(Boolean);
  }
  const single = guidHex(value);
  return single ? [single] : [];
}

function firstGuid(value) {
  const direct = guidHex(value);
  if (direct) return direct;
  const listed = guidList(value);
  if (listed.length) return listed[0];
  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = guidHex(item);
      if (nested) return nested;
    }
  }
  return '';
}

function usableItemList(value) {
  if (Array.isArray(value)) return value;
  if (ArrayBuffer.isView(value) && !(value instanceof DataView) && !Buffer.isBuffer(value) && !(value instanceof Uint8Array)) {
    return Array.from(value);
  }
  return null;
}

function equipmentSlots(value) {
  const list = usableItemList(value);
  if (!list || !list.length || list.length > 16) return null;
  const slots = [];
  for (let i = 0; i < 10; i++) slots.push(Math.max(0, Math.trunc(num(list[i], 0))));
  return slots;
}

function objectIdList(value) {
  const list = usableItemList(value);
  if (!list || !list.length || list.length > 64) return null;
  const out = [];
  for (const item of list) {
    if (typeof item === 'bigint') { out.push(Number(item)); continue; }
    if (typeof item !== 'number' || !Number.isFinite(item)) return null;
    const id = Math.trunc(item);
    if (!(id > 0)) return null;
    out.push(id);
  }
  return out;
}

function isWeaponItemId(itemId) {
  return /^T\d+_(MAIN_|2H_)/i.test(String(itemId || ''));
}

function fullGear(slots) {
  if (!Array.isArray(slots) || slots.length !== 10) return false;
  let filled = 0;
  for (const slot of slots) if (slot > 0) filled++;
  return filled >= 6;
}

function gearMatches(a, b) {
  if (!fullGear(a) || !fullGear(b)) return false;
  for (let i = 0; i < 10; i++) if (a[i] !== b[i]) return false;
  return true;
}

export class AlbionTracker {
  constructor({ itemIndex = {}, now = Date.now, spellEffects = null } = {}) {
    this.itemIndex = itemIndex;
    this.now = now;
    this.seq = 0;
    this.spellRegs = parseSpellRegs(spellEffects && spellEffects.reg);
    this.spellBuffs = spellEffects && spellEffects.buffs && typeof spellEffects.buffs === 'object' ? spellEffects.buffs : {};
    this.spellDebuffs = spellEffects && spellEffects.debuffs && typeof spellEffects.debuffs === 'object' ? spellEffects.debuffs : {};
    this.spellLong = spellEffects && spellEffects.long && typeof spellEffects.long === 'object' ? spellEffects.long : {};
    this.activeBuffs = new Map();
    this.buffClusterCarry = false;
    this.pendingBuffs = new Map();
    this.entities = new Map();
    this.guidNames = new Map();
    this.guidWeapons = new Map();
    this.guidGear = new Map();
    this.lootBodies = new Map();
    this.discoveredItems = new Map();
    this.lootContainer = null;
    this.recordedLocalLoot = new Set();
    this.loot = [];
    this.lootTotals = { events: 0, items: new Map(), players: new Map() };
    this.stats = emptyStats();
    this.local = { autoName: '', manualName: '', name: '', objectId: '', guid: '', guild: '', alliance: '', interactGuid: '' };
    this.partyGuids = new Set();
    this.partyNames = new Set();
    this.partyNameKeys = new Set();
    this.partyKeysDirty = true;
    this.partyKeysLocal = '';
    this.lootItemsCache = null;
    this.lootPlayersCache = null;
    this.meter = null;
    this.pendingTaken = new Map();
    this.clusterEpoch = 0;
    this.ignoredParty = new Set();
    this.loadingNames = false;
    this.namesDirty = false;
    this.onNamesChanged = null;
    this.onStatsChanged = null;
    this.tradeSessions = new Map();
    this.pendingTradeInvite = null;
    this.onTrade = null;
    this.onClusterChange = null;
  }

  reset(scope = 'all') {
    if (scope === 'loot' || scope === 'all') {
      this.loot = [];
      this.lootTotals = { events: 0, items: new Map(), players: new Map() };
      this.lootItemsCache = null;
      this.lootPlayersCache = null;
      this.discoveredItems.clear();
      this.lootContainer = null;
      this.recordedLocalLoot.clear();
    }
    if (scope === 'dps' || scope === 'all') {
      this.meter = null;
      this.pendingTaken.clear();
    }
    if (scope === 'stats' || scope === 'all') {
      this.stats = emptyStats();
      this.markStatsChanged();
    }
    if (scope === 'all') {
      this.activeBuffs.clear();
      this.buffClusterCarry = false;
      this.tradeSessions.clear();
      this.pendingTradeInvite = null;
    }
  }

  handleClusterChange(reason = 'cluster') {
    if (reason === 'cluster' && typeof this.onClusterChange === 'function') {
      try { this.onClusterChange(); } catch { }
    }
    this.clusterEpoch++;
    this.pendingTaken.clear();
    if (this.meter) {
      this.reindexMeterRows();
      for (const row of this.meter.rows.values()) this.syncMeterRow(row);
    }
    this.entities.clear();
    this.lootBodies.clear();
    this.discoveredItems.clear();
    this.lootContainer = null;
    this.recordedLocalLoot.clear();
    this.local.interactGuid = '';
    const now = this.now();
    for (const [key, buff] of this.activeBuffs) {
      if (!(buff.endsAt > now)) this.activeBuffs.delete(key);
    }
    this.buffClusterCarry = true;
    this.tradeSessions.clear();
    this.pendingTradeInvite = null;
  }

  markNamesChanged() {
    this.partyKeysDirty = true;
    this.namesDirty = true;
    if (!this.loadingNames && typeof this.onNamesChanged === 'function') this.onNamesChanged();
  }

  markStatsChanged() {
    if (typeof this.onStatsChanged === 'function') this.onStatsChanged();
  }

  rememberGuidWeapon(guid, index) {
    const key = guidHex(guid);
    const slot = Math.trunc(num(index, 0));
    if (!key || slot <= 0) return;
    if (this.guidWeapons.size >= MAX_CACHED_WEAPONS && !this.guidWeapons.has(key)) {
      this.guidWeapons.delete(this.guidWeapons.keys().next().value);
    }
    this.guidWeapons.set(key, { index: slot, itemId: this.itemIndex[String(slot)] || '' });
  }

  rememberGuidGear(guid, rawSlots, rememberWeapon = false) {
    const key = guidHex(guid);
    const slots = equipmentSlots(rawSlots);
    if (!key || !slots || !slots.some(slot => slot > 0)) return false;
    if (this.guidGear.size >= MAX_CACHED_WEAPONS && !this.guidGear.has(key)) {
      this.guidGear.delete(this.guidGear.keys().next().value);
    }
    const previous = this.guidGear.get(key);
    const changed = !previous || previous.some((slot, i) => slot !== slots[i]);
    if (changed) this.guidGear.set(key, slots.slice());
    if (rememberWeapon && slots[0] > 0) this.rememberGuidWeapon(key, slots[0]);
    return changed;
  }

  applyRememberedWeapon(entity) {
    if (!entity || entity.weaponIndex > 0 || !entity.guid) return false;
    const cached = this.guidWeapons.get(entity.guid);
    if (!cached || !(cached.index > 0)) return false;
    entity.weaponIndex = cached.index;
    entity.weaponId = cached.itemId || this.itemIndex[String(cached.index)] || '';
    return true;
  }

  setWeapon(entity, rawIndex) {
    if (!entity) return;
    const previous = entity.weaponIndex;
    const index = Math.max(0, Math.trunc(num(rawIndex, 0)));
    const itemId = index > 0 ? (this.itemIndex[String(index)] || '') : '';
    if (entity.weaponIndex === index && entity.weaponId === itemId) {
      if (index > 0 && entity.guid) this.rememberGuidWeapon(entity.guid, index);
      if (this.tryResolveGuid(entity)) this.markNamesChanged();
      return;
    }
    entity.weaponIndex = index;
    entity.weaponId = itemId;
    if (index > 0 && entity.guid) this.rememberGuidWeapon(entity.guid, index);
    const resolved = this.tryResolveGuid(entity);
    if (index > 0 || previous > 0 || itemId || resolved) this.markNamesChanged();
  }

  setEquipment(key, rawSlots) {
    const slots = equipmentSlots(rawSlots);
    if (!slots) return;
    const entity = this.entities.get(idKey(key)) || this.registerEntity(key, {});
    if (!entity) return;
    if (slots.some(slot => slot > 0)) {
      entity.gearSlots = slots.slice();
      if (entity.guid) this.rememberGuidGear(entity.guid, slots);
    }
    this.setWeapon(entity, slots[0]);
  }

  applyCastWeapon(params) {
    const casterId = idKey(params[0]);
    if (!casterId || casterId === '0') return;
    const index = Math.trunc(num(params[6], 0));
    if (!(index > 0)) return;
    const itemId = this.itemIndex[String(index)] || '';
    if (!isWeaponItemId(itemId)) return;
    const existing = this.entities.get(casterId);
    if (existing?.kind === 'mob') return;
    const entity = existing || this.registerEntity(casterId, {});
    if (!entity) return;
    entity.fromCache = false;
    this.setWeapon(entity, index);
  }

  exportStats() {
    return {
      pveFame: roundStat(this.stats.pveFame),
      fameCredits: roundStat(this.stats.fameCredits),
      might: roundStat(this.stats.might),
      favor: roundStat(this.stats.favor),
      lastAt: Number.isFinite(this.stats.lastAt) ? this.stats.lastAt : 0
    };
  }

  importStats(data) {
    if (!data || typeof data !== 'object') return;
    const value = raw => { const n = num(raw, 0); return n > 0 ? n : 0; };
    this.stats = {
      pveFame: value(data.pveFame),
      fameCredits: value(data.fameCredits),
      might: value(data.might),
      favor: value(data.favor),
      lastAt: value(data.lastAt)
    };
  }

  exportNames() {
    const now = this.now();
    const all = [];
    for (const entity of this.entities.values()) {
      if (!entity.name || (entity.kind !== 'player' && entity.kind !== 'unknown')) continue;
      all.push(entity);
    }
    const kept = all.length > MAX_CACHED_NAMES
      ? all.sort((a, b) => (b.nameAt || 0) - (a.nameAt || 0)).slice(0, MAX_CACHED_NAMES)
      : all;
    const entities = {};
    for (const entity of kept) {
      entities[entity.id] = {
        name: entity.name,
        guid: entity.guid || '',
        guild: entity.guild || '',
        alliance: entity.alliance || '',
        kind: entity.kind === 'player' ? 'player' : 'unknown',
        weapon: entity.weaponIndex || 0,
        at: entity.nameAt || now
      };
    }
    const guids = {};
    const guidEntries = [...this.guidNames.entries()].slice(-MAX_CACHED_GUIDS);
    for (const [guid, name] of guidEntries) guids[guid] = name;
    const weapons = {};
    const weaponEntries = [...this.guidWeapons.entries()].slice(-MAX_CACHED_WEAPONS);
    for (const [guid, weapon] of weaponEntries) {
      if (weapon && weapon.index > 0) weapons[guid] = weapon.index;
    }
    const gears = {};
    const gearEntries = [...this.guidGear.entries()].slice(-MAX_CACHED_WEAPONS);
    for (const [guid, slots] of gearEntries) {
      if (Array.isArray(slots) && slots.some(slot => slot > 0)) gears[guid] = slots.slice();
    }
    let local = null;
    if (this.local.objectId || this.local.autoName || this.local.manualName) {
      local = {
        autoName: this.local.autoName || '',
        manualName: this.local.manualName || '',
        objectId: this.local.objectId || '',
        guid: this.local.guid || '',
        guild: this.local.guild || '',
        alliance: this.local.alliance || ''
      };
    }
    return { version: 3, savedAt: now, entities, guids, weapons, gears, local };
  }

  importNames(data) {
    if (!data || typeof data !== 'object') return;
    this.loadingNames = true;
    try {
      const guids = data.guids && typeof data.guids === 'object' ? data.guids : {};
      for (const [rawGuid, rawName] of Object.entries(guids)) {
        const guid = guidHex(rawGuid);
        const name = cleanName(rawName);
        if (guid && name && !this.guidNames.has(guid)) this.guidNames.set(guid, name);
      }
      const gears = data.gears && typeof data.gears === 'object' ? data.gears : {};
      for (const [rawGuid, rawSlots] of Object.entries(gears)) {
        const guid = guidHex(rawGuid);
        if (guid) this.rememberGuidGear(guid, rawSlots);
      }
      const weapons = data.weapons && typeof data.weapons === 'object' ? data.weapons : {};
      for (const [rawGuid, rawIndex] of Object.entries(weapons)) {
        const guid = guidHex(rawGuid);
        if (guid) this.rememberGuidWeapon(guid, rawIndex);
      }
      const entities = data.entities && typeof data.entities === 'object' ? data.entities : {};
      for (const [id, info] of Object.entries(entities)) {
        if (!info || typeof info !== 'object') continue;
        const name = cleanName(info.name);
        if (!name) continue;
        const entity = this.registerEntity(id, {
          name,
          guid: typeof info.guid === 'string' ? info.guid : '',
          guild: typeof info.guild === 'string' ? info.guild : '',
          alliance: typeof info.alliance === 'string' ? info.alliance : '',
          kind: info.kind === 'player' ? 'player' : 'unknown'
        });
        if (entity && Number.isFinite(info.weapon) && info.weapon > 0) {
          const index = Math.trunc(info.weapon);
          entity.weaponIndex = index;
          entity.weaponId = this.itemIndex[String(index)] || '';
          if (entity.guid) this.rememberGuidWeapon(entity.guid, index);
        }
        if (entity && Number.isFinite(info.at)) entity.nameAt = info.at;
        if (entity) entity.fromCache = true;
      }
      // Party rosters are session-only: restoring cached members would put players
      // from previous sessions into the current-party DPS meter.
      const local = data.local && typeof data.local === 'object' ? data.local : null;
      if (local) {
        this.local.autoName = cleanName(local.autoName);
        this.local.manualName = cleanName(local.manualName);
        this.local.name = this.local.autoName || this.local.manualName;
        const objectId = idKey(local.objectId);
        if (/^\d{1,20}$/.test(objectId)) this.local.objectId = objectId;
        const guid = guidHex(local.guid);
        if (guid) this.local.guid = guid;
        if (typeof local.guild === 'string') this.local.guild = local.guild.trim();
        if (typeof local.alliance === 'string') this.local.alliance = local.alliance.trim();
        if (this.local.objectId) this.refreshLocalEntity();
      }
      this.applyGuidNames();
    } finally {
      this.loadingNames = false;
    }
  }

  setIdentity({ name, objectId } = {}) {
    if (name !== undefined) {
      const clean = cleanName(name);
      this.local.manualName = clean;
      this.local.name = this.local.autoName || clean;
    }
    if (objectId !== undefined) {
      const key = idKey(objectId);
      const changedId = key !== this.local.objectId;
      this.local.objectId = key;
      if (changedId) this.applyPendingBuffs();
      const existing = key ? this.entities.get(key) : null;
      if (existing) {
        if (existing.guid) this.local.guid = existing.guid;
        if (!this.local.guild && existing.guild) this.local.guild = existing.guild;
        if (!this.local.alliance && existing.alliance) this.local.alliance = existing.alliance;
      }
      if (key && this.local.name) this.registerEntity(key, { name: this.local.name, kind: 'player' });
    }
    if (!this.local.objectId && this.local.name) {
      for (const entity of this.entities.values()) {
        if (entity.name && sameName(entity.name, this.local.name)) {
          this.bindLocal(entity, false);
          break;
        }
      }
    }
    this.refreshLocalEntity();
    if (this.meter) this.reindexMeterRows();
    if (this.pendingTaken.size) this.flushPendingTaken();
  }

  refreshLocalEntity() {
    if (!this.local.objectId) return;
    const patch = { kind: 'player' };
    if (this.local.name) patch.name = this.local.name;
    if (this.local.guild) patch.guild = this.local.guild;
    if (this.local.alliance) patch.alliance = this.local.alliance;
    if (this.local.guid) patch.guid = this.local.guid;
    this.registerEntity(this.local.objectId, patch);
  }

  bindLocal(entity, fromGuid = false) {
    if (!entity) return;
    if (!fromGuid && this.local.objectId && this.local.objectId !== entity.id) return;
    const previousId = this.local.objectId;
    const changed = this.local.objectId !== entity.id || (!!entity.guid && this.local.guid !== entity.guid);
    this.local.objectId = entity.id;
    if (previousId !== entity.id) this.applyPendingBuffs();
    if (entity.guid) this.local.guid = entity.guid;
    if (!this.local.guild && entity.guild) this.local.guild = entity.guild;
    if (!this.local.alliance && entity.alliance) this.local.alliance = entity.alliance;
    if (fromGuid && entity.name && !this.local.autoName) this.local.autoName = entity.name;
    this.local.name = this.local.autoName || entity.name || this.local.manualName;
    if (changed) {
      this.refreshLocalEntity();
      this.markNamesChanged();
      if (this.meter) this.reindexMeterRows();
      if (this.pendingTaken.size) this.flushPendingTaken();
    }
  }

  registerEntity(id, patch = {}) {
    const key = idKey(id);
    if (!key || key === '0') return null;
    let entity = this.entities.get(key);
    let created = false;
    if (!entity) {
      if (this.entities.size >= MAX_ENTITIES) {
        const oldest = this.entities.keys().next().value;
        this.entities.delete(oldest);
      }
      entity = {
        id: key, name: '', kind: 'unknown', guild: '', alliance: '', guid: '', hpMax: 0, nameAt: 0,
        weaponIndex: 0, weaponId: '', gearSlots: null, autoGuid: false, cluster: this.clusterEpoch
      };
      this.entities.set(key, entity);
      created = true;
    }
    let nameChanged = false;
    let mappingChanged = false;
    for (const field of ['kind', 'guild', 'alliance']) {
      if (typeof patch[field] !== 'string' || !patch[field].trim()) continue;
      const value = patch[field].trim();
      if (entity[field] !== value) entity[field] = value;
    }
    const patchName = cleanName(patch.name);
    if (patchName && entity.autoGuid && entity.guid) {
      const mapped = this.guidNames.get(entity.guid);
      if (mapped && !sameName(mapped, patchName)) {
        entity.guid = '';
        entity.autoGuid = false;
        mappingChanged = true;
      }
    }
    if (patchName && entity.name !== patchName) {
      entity.name = patchName;
      nameChanged = true;
      if (!this.loadingNames) entity.nameAt = this.now();
    }
    const guid = guidHex(patch.guid);
    if (guid && entity.guid !== guid) {
      entity.guid = guid;
      entity.autoGuid = false;
      mappingChanged = true;
    }
    if (Number.isFinite(patch.hpMax) && patch.hpMax > 0) entity.hpMax = patch.hpMax;
    if (entity.guid) {
      const known = this.guidNames.get(entity.guid);
      if (entity.name) {
        if (known !== entity.name) {
          this.guidNames.set(entity.guid, entity.name);
          mappingChanged = true;
        }
      } else if (known) {
        entity.name = known;
        nameChanged = true;
        if (!this.loadingNames) entity.nameAt = this.now();
      }
      if (entity.weaponIndex > 0) {
        const cachedWeapon = this.guidWeapons.get(entity.guid);
        if (!cachedWeapon || cachedWeapon.index !== entity.weaponIndex) {
          this.rememberGuidWeapon(entity.guid, entity.weaponIndex);
          mappingChanged = true;
        }
      } else if (this.applyRememberedWeapon(entity)) {
        nameChanged = true;
      }
    }
    if (!this.loadingNames && entity.kind !== 'mob' && !entity.guid) {
      if (this.tryResolveGuid(entity)) mappingChanged = true;
    }
    if (nameChanged || mappingChanged) this.markNamesChanged();
    if (this.meter && (created || nameChanged || mappingChanged)) this.syncMeterRowsForEntity(entity);
    if (this.pendingTaken.size) this.flushPendingTaken();
    if (nameChanged && entity.name) {
      if (this.local.guid && entity.guid && entity.guid === this.local.guid) {
        if (this.local.objectId !== entity.id) this.bindLocal(entity, true);
      } else if (!this.local.objectId && sameName(entity.name, this.local.manualName)) {
        this.bindLocal(entity, false);
      }
    }
    return entity;
  }

  entityName(key) {
    if (key && key === this.local.objectId && this.local.name) return this.local.name;
    const entity = this.entities.get(key);
    if (entity?.name) return entity.name;
    if (entity?.kind === 'mob') return `Моб #${key.slice(-5)}`;
    return `#${key}`;
  }

  handleMessage(message) {
    if (!message) return;
    const ts = num(message.timestamp, this.now());
    if (message.kind === 'event') this.handleEvent(message.code, message.params || {}, ts);
    else if (message.kind === 'response') this.handleResponse(message.code, message.returnCode, message.params || {}, ts);
    else if (message.kind === 'request') this.handleRequest(message.code, message.params || {}, ts);
  }

  handleRequest(code, params, ts = this.now()) {
    if (code === OPS.INVITE_TO_PLAYER_TRADE) {
      const targetId = tradeKey(params[0]);
      if (!targetId) return;
      if (this.local.objectId && targetId === this.local.objectId) return;
      this.pendingTradeInvite = { objectId: targetId, at: ts };
      return;
    }
    if (code === OPS.INVENTORY_MOVE_ITEM) { this.handleLocalLootMoveItem(params, ts); return; }
    if (code === OPS.INVENTORY_MOVE_GIVEN_ITEMS) { this.handleLocalLootMoveGivenItems(params, ts); return; }
  }

  handleResponse(code, returnCode, params, ts = this.now()) {
    if (code === OPS.INVITE_TO_PLAYER_TRADE) {
      if (returnCode === 0 || returnCode === undefined) this.handleTradeInvitation(params, ts);
      else this.pendingTradeInvite = null;
      return;
    }
    if (code !== OPS.JOIN || (returnCode !== 0 && returnCode !== undefined)) return;
    const guid = guidHex(params[1]);
    const name = typeof params[2] === 'string' ? params[2].trim() : '';
    const objectId = idKey(params[0]);
    if (objectId && this.local.objectId !== objectId) this.handleClusterChange(this.local.objectId ? 'cluster' : 'initial');
    if (params[54] !== undefined) {
      const interactGuid = guidHex(params[54]);
      if (interactGuid) this.local.interactGuid = interactGuid;
    }
    this.discoveredItems.clear();
    this.lootContainer = null;
    this.recordedLocalLoot.clear();
    if (name) this.local.autoName = name;
    this.local.name = this.local.autoName || this.local.manualName;
    if (objectId) this.local.objectId = objectId;
    if (guid) this.local.guid = guid;
    if (typeof params[58] === 'string') this.local.guild = params[58];
    if (typeof params[79] === 'string') this.local.alliance = params[79];
    if (objectId) {
      this.registerEntity(objectId, {
        name: this.local.name, kind: 'player', guid, guild: this.local.guild, alliance: this.local.alliance
      });
    }
    this.refreshLocalEntity();
    if (objectId) this.applyPendingBuffs();
  }

  handleEvent(code, params, ts) {
    switch (code) {
      case EVENTS.NEW_CHARACTER: {
        const objectId = idKey(params[0]);
        const guid = guidHex(params[7]);
        if (guid && this.local.guid && guid === this.local.guid && objectId && this.local.objectId && objectId !== this.local.objectId) {
          this.handleClusterChange();
        }
        const entity = this.registerEntity(objectId, {
          name: typeof params[1] === 'string' ? params[1] : '',
          kind: 'player',
          guild: typeof params[8] === 'string' ? params[8] : '',
          alliance: typeof params[51] === 'string' ? params[51] : '',
          guid
        });
        if (entity) entity.fromCache = false;
        if (entity && this.local.guid && entity.guid === this.local.guid && this.local.objectId !== entity.id) {
          this.bindLocal(entity, true);
        }
        if (entity) this.setEquipment(entity.id, params[40]);
        break;
      }
      case EVENTS.CHAT_SAY: {
        const guid = guidHex(params[5]);
        const name = cleanName(params[0]) || (guid ? this.guidNames.get(guid) || '' : '');
        const objectId = idKey(params[4]);
        if (!name && !guid) break;
        let changed = false;
        if (guid && name && this.guidNames.get(guid) !== name) {
          this.guidNames.set(guid, name);
          changed = true;
        }
        if (guid && name && !isMobName(name) && this.hasPartyName(name) &&
          !this.partyGuids.has(guid) && guid !== this.local.guid) {
          this.partyGuids.add(guid);
          changed = true;
        }
        if (objectId && objectId !== '0' && name && !isMobName(name)) {
          const existing = this.entities.get(objectId);
          if (!existing || existing.kind !== 'mob') {
            const beforeGuid = existing?.guid || '';
            const entity = this.registerEntity(objectId, { name, guid, kind: 'player' });
            if (entity) entity.fromCache = false;
            if (entity && entity.guid !== beforeGuid) changed = true;
            if (entity) this.bindByGuidOrName(entity);
          }
        }
        if (changed) {
          this.markNamesChanged();
          this.applyGuidNames();
        }
        break;
      }
      case EVENTS.CHARACTER_EQUIPMENT_CHANGED: {
        const targetId = idKey(params[0]);
        if (!targetId || targetId === '0') break;
        const existing = this.entities.get(targetId);
        if (existing?.kind === 'mob') break;
        const entity = existing || this.registerEntity(targetId, { kind: 'player' });
        if (entity) entity.fromCache = false;
        this.setEquipment(targetId, params[2]);
        break;
      }
      case EVENTS.CAST_START: {
        this.applyCastWeapon(params);
        break;
      }
      case EVENTS.NEW_MOB: {
        this.registerEntity(params[0], {
          kind: 'mob',
          hpMax: num(params[14], 0)
        });
        break;
      }
      case EVENTS.DIED: {
        const diedId = idKey(params[1]);
        if (diedId) {
          const diedName = cleanName(params[2]);
          const diedIsMob = isMobName(diedName) || this.entities.get(diedId)?.kind === 'mob';
          const died = this.registerEntity(diedId, {
            name: diedName,
            guild: typeof params[3] === 'string' ? params[3] : '',
            kind: diedIsMob ? 'mob' : 'player'
          });
          if (died && died.kind !== 'mob') this.bindByGuidOrName(died);
        }
        const killerId = idKey(params[9]);
        const killerName = cleanName(params[10]);
        if (killerId && killerId !== diedId && killerName && !/\s/.test(killerName) && !isMobName(killerName)) {
          const existing = this.entities.get(killerId);
          if (!existing || existing.kind !== 'mob') {
            this.registerEntity(killerId, {
              name: killerName,
              guild: typeof params[11] === 'string' ? params[11] : '',
              kind: 'player'
            });
          }
        }
        break;
      }
      case EVENTS.KILLED_PLAYER: {
        const killerId = idKey(params[0]);
        const killedId = idKey(params[1]);
        const killedName = cleanName(params[2]);
        if (killedId && killedName && !isMobName(killedName)) {
          const existing = this.entities.get(killedId);
          if (!existing || existing.kind !== 'mob') this.registerEntity(killedId, { name: killedName, kind: 'player' });
        }
        if (killerId) {
          const existing = this.entities.get(killerId);
          if (existing && existing.kind === 'unknown') this.registerEntity(killerId, { kind: 'player' });
        }
        break;
      }
      case EVENTS.KNOCKED_DOWN: {
        const playerId = idKey(params[4]) || idKey(params[0]);
        const playerName = cleanName(params[5]);
        if (playerId && playerId !== '0' && playerName && !isMobName(playerName)) {
          const existing = this.entities.get(playerId);
          if (!existing || existing.kind !== 'mob') {
            const entity = this.registerEntity(playerId, { name: playerName, kind: 'player' });
            this.bindByGuidOrName(entity);
          }
        }
        const byId = idKey(params[2]);
        const byName = cleanName(params[3]);
        if (byId && byId !== '0' && byId !== playerId && byName) {
          if (isMobName(byName)) {
            this.registerEntity(byId, { kind: 'mob' });
          } else {
            const existing = this.entities.get(byId);
            if (!existing || existing.kind !== 'mob') this.registerEntity(byId, { name: byName, kind: 'player' });
          }
        }
        break;
      }
      case EVENTS.NEW_LOOT: {
        const objectId = idKey(params[0]);
        const body = typeof params[3] === 'string' ? params[3].trim() : '';
        if (objectId && body) this.setLootBody(objectId, body);
        break;
      }
      case EVENTS.NEW_LOOT_CHEST: {
        const objectId = idKey(params[0]);
        const body = typeof params[3] === 'string' ? params[3].trim() : '';
        if (objectId && body) this.setLootBody(objectId, body);
        break;
      }
      case EVENTS.NEW_EQUIPMENT_ITEM:
      case EVENTS.NEW_SIMPLE_ITEM: {
        this.rememberDiscoveredItem(params[0], params[1], params[2]);
        break;
      }
      case EVENTS.ATTACH_ITEM_CONTAINER: {
        const objectId = idKey(params[0]);
        const containerGuid = guidHex(params[1]);
        if (objectId && objectId !== '0' && containerGuid) {
          this.lootContainer = { objectId, containerGuid, slotItemIds: slotList(params[3]) };
        }
        break;
      }
      case EVENTS.DETACH_ITEM_CONTAINER: {
        const containerGuid = guidHex(params[0]);
        if (this.lootContainer && containerGuid && this.lootContainer.containerGuid === containerGuid) {
          this.lootContainer = null;
        }
        break;
      }
      case EVENTS.OTHER_GRABBED_LOOT: {
        this.handleLoot(params, ts);
        break;
      }
      case EVENTS.HEALTH_UPDATE: {
        this.handleHealthUpdate(params, ts);
        break;
      }
      case EVENTS.HEALTH_UPDATES: {
        this.handleHealthUpdates(params, ts);
        break;
      }
      case EVENTS.ACTIVE_SPELL_EFFECTS_UPDATE: {
        this.handleActiveSpellEffects(params, ts);
        break;
      }
      case EVENTS.INVITATION_PLAYER_TRADE: {
        this.handleTradeInvitation(params, ts);
        break;
      }
      case EVENTS.PLAYER_TRADE_CANCEL: {
        this.handleTradeCancel(params, ts);
        break;
      }
      case EVENTS.PLAYER_TRADE_UPDATE: {
        this.handleTradeUpdate(params, ts);
        break;
      }
      case EVENTS.PLAYER_TRADE_FINISHED: {
        this.handleTradeFinished(params, ts);
        break;
      }
      case EVENTS.UPDATE_FAME: {
        this.handleFameGain(params, ts);
        break;
      }
      case EVENTS.UPDATE_RESPEC_POINTS: {
        this.handleRespecGain(params, ts);
        break;
      }
      case EVENTS.MIGHT_AND_FAVOR: {
        this.handleMightAndFavor(params, ts);
        break;
      }
      case EVENTS.PARTY_JOINED: {
        this.handlePartyJoined(params);
        break;
      }
      case EVENTS.PARTY_PLAYER_JOINED: {
        const meterBefore = this.partyMeterState();
        const objectKey = idKey(params[0]);
        const hasObjectId = /^\d{1,20}$/.test(objectKey) && !/^0+$/.test(objectKey);
        const guid = firstGuid(params[1]);
        const name = cleanName(params[2]);
        const playerName = name && !isMobName(name) ? name : '';
        let changed = false;
        if (guid && !this.partyGuids.has(guid)) { this.partyGuids.add(guid); changed = true; }
        if (playerName && !this.partyNames.has(playerName)) { this.partyNames.add(playerName); changed = true; }
        if (guid) {
          const previous = this.guidNames.get(guid);
          if (previous && playerName && !sameName(previous, playerName) && this.removePartyName(previous, guid)) changed = true;
          if (playerName && previous !== playerName) {
            this.guidNames.set(guid, playerName);
            changed = true;
          }
        }
        if (hasObjectId) {
          const existing = this.entities.get(objectKey);
          if (!existing || existing.kind !== 'mob') {
            const entity = this.registerEntity(objectKey, { guid, name: playerName, kind: 'player' });
            if (entity && guid && this.local.guid && guid === this.local.guid && this.local.objectId !== entity.id) {
              this.bindLocal(entity, true);
            }
          }
        }
        if (changed) this.markNamesChanged();
        this.applyGuidNames();
        this.pruneMeterParty(meterBefore, true);
        break;
      }
      case EVENTS.PARTY_PLAYER_LEFT: {
        const objectKey = idKey(params[0]);
        const hasObjectId = /^\d{1,20}$/.test(objectKey) && !/^0+$/.test(objectKey);
        const guid = firstGuid(params[1]);
        const isLocalLeave = (guid && this.local.guid && guid === this.local.guid) ||
          (hasObjectId && this.local.objectId && objectKey === this.local.objectId);
        let changed = false;
        if (isLocalLeave) {
          if (this.partyGuids.size || this.partyNames.size) {
            this.partyGuids.clear();
            this.partyNames.clear();
            changed = true;
          }
        } else {
          const name = (guid && this.guidNames.get(guid)) || cleanName(params[2]);
          if (guid && this.partyGuids.delete(guid)) changed = true;
          if (name && this.removePartyName(name, guid)) changed = true;
          if (typeof params[2] === 'string' && this.removePartyName(cleanName(params[2]), guid)) changed = true;
        }
        if (changed) this.markNamesChanged();
        this.pruneMeterParty();
        break;
      }
      case EVENTS.PARTY_DISBANDED: {
        if (this.partyGuids.size || this.partyNames.size) {
          this.partyGuids.clear();
          this.partyNames.clear();
          this.markNamesChanged();
        }
        this.pruneMeterParty();
        break;
      }
      case EVENTS.PARTY_PLAYER_UPDATED: {
        const legacyGuid = firstGuid(params[1]);
        const legacyName = cleanName(params[2]);
        const guid = legacyGuid;
        const name = legacyName || cleanName(params[0]);
        let changed = false;
        if (guid && !this.partyGuids.has(guid)) { this.partyGuids.add(guid); changed = true; }
        if (name && !isMobName(name)) {
          if (guid) {
            const previous = this.guidNames.get(guid);
            if (previous && !sameName(previous, name) && this.removePartyName(previous, guid)) changed = true;
          }
          if (!this.partyNames.has(name)) { this.partyNames.add(name); changed = true; }
          if (guid && this.guidNames.get(guid) !== name) {
            this.guidNames.set(guid, name);
            changed = true;
          }
          for (const entity of this.entities.values()) {
            if (guid && entity.guid === guid && entity.name !== name && entity.kind !== 'mob') {
              this.registerEntity(entity.id, { name, kind: 'player' });
            }
          }
        }
        if (changed) this.markNamesChanged();
        this.applyGuidNames();
        this.pruneMeterParty();
        break;
      }
      case EVENTS.PARTY_ON_CLUSTER_JOINED: {
        const meterBefore = this.partyMeterState();
        // Sent after JoinResponse with the guids of party members already on the cluster.
        const guids = guidList(params[0]);
        const rawNames = Array.isArray(params[2]) ? params[2] : typeof params[2] === 'string' ? [params[2]] : [];
        const objectIds = objectIdList(params[1]);
        let anchored = false;
        if (objectIds && objectIds.length === guids.length && new Set(objectIds).size === objectIds.length) {
          const localIndex = this.local.guid ? guids.indexOf(this.local.guid) : -1;
          anchored = (localIndex >= 0 && String(objectIds[localIndex]) === this.local.objectId) ||
            guids.some((guid, i) => this.entities.get(String(objectIds[i]))?.guid === guid) ||
            guids.some((guid, i) => {
              const known = this.guidNames.get(guid);
              const incoming = cleanName(rawNames[i]);
              return !!known && !!incoming && sameName(known, incoming);
            });
        }
        let changed = false;
        for (const guid of guids) {
          if (!this.partyGuids.has(guid)) { this.partyGuids.add(guid); changed = true; }
        }
        for (let i = 0; i < guids.length && i < rawNames.length; i++) {
          const name = cleanName(rawNames[i]);
          if (!name || isMobName(name)) continue;
          const previous = this.guidNames.get(guids[i]);
          if (previous && !sameName(previous, name) && this.removePartyName(previous, guids[i])) changed = true;
          if (!this.partyNames.has(name)) { this.partyNames.add(name); changed = true; }
          if (previous !== name) {
            this.guidNames.set(guids[i], name);
            changed = true;
          }
        }
        if (anchored) {
          for (let i = 0; i < guids.length; i++) {
            const guid = guids[i];
            const objectId = String(objectIds[i]);
            const existing = this.entities.get(objectId);
            if (existing && existing.kind === 'mob') continue;
            if (existing && existing.guid && existing.guid !== guid) continue;
            const holder = [...this.entities.values()].find(entity => entity.guid === guid && entity.id !== objectId && entity.kind !== 'mob');
            if (holder) continue;
            const incoming = cleanName(rawNames[i]);
            const name = this.guidNames.get(guid) || incoming;
            const entity = this.registerEntity(objectId, { guid, name, kind: 'player' });
            if (entity && this.local.guid === guid && this.local.objectId !== entity.id) this.bindLocal(entity, true);
          }
        }
        if (changed) this.markNamesChanged();
        this.applyGuidNames();
        this.pruneMeterParty(meterBefore, true);
        break;
      }
      case EVENTS.PARTY_MEMBER_EQUIPMENT: {
        const guid = guidHex(params[0]);
        const slots = equipmentSlots(params[2]);
        if (!guid || !slots) break;
        const index = slots[0];
        const itemId = index > 0 ? (this.itemIndex[String(index)] || '') : '';
        const weapon = isWeaponItemId(itemId);
        const previous = this.guidWeapons.get(guid)?.index || 0;
        let changed = this.rememberGuidGear(guid, slots);
        if (weapon) {
          this.rememberGuidWeapon(guid, index);
          if (previous !== index) changed = true;
        }
        for (const entity of this.entities.values()) {
          if (entity.guid !== guid) continue;
          entity.gearSlots = slots.slice();
          if (weapon) this.setWeapon(entity, index);
        }
        if (changed) this.markNamesChanged();
        this.applyGuidNames();
        break;
      }
    }
  }

  guidBoundToOther(guid, entity) {
    for (const other of this.entities.values()) {
      if (other === entity || other.id === entity.id || other.kind === 'mob' || other.fromCache) continue;
      if (other.guid === guid) return true;
    }
    return false;
  }

  findGuidByName(name) {
    if (!name || this.isSelfName(name)) return '';
    const matches = new Set();
    for (const guid of this.partyGuids) {
      if (guid !== this.local.guid && sameName(this.guidNames.get(guid), name)) matches.add(guid);
    }
    if (!matches.size) {
      for (const [guid, mapped] of this.guidNames) {
        if (guid !== this.local.guid && sameName(mapped, name)) matches.add(guid);
      }
    }
    if (matches.size !== 1) return '';
    return [...matches][0];
  }

  bindAutoGuid(entity, guid) {
    if (!entity || !guid || entity.guid || entity.kind === 'mob') return false;
    if (guid === this.local.guid || this.guidBoundToOther(guid, entity)) return false;
    const knownName = this.guidNames.get(guid) || '';
    if (entity.name && knownName && !sameName(entity.name, knownName)) return false;
    entity.guid = guid;
    entity.autoGuid = true;
    if (entity.kind !== 'player') entity.kind = 'player';
    if (!entity.name && knownName) {
      entity.name = knownName;
      if (!this.loadingNames) entity.nameAt = this.now();
    }
    if (entity.name && !this.guidNames.has(guid)) this.guidNames.set(guid, entity.name);
    if (entity.weaponIndex > 0) this.rememberGuidWeapon(guid, entity.weaponIndex);
    else this.applyRememberedWeapon(entity);
    if (entity.gearSlots) this.rememberGuidGear(guid, entity.gearSlots);
    this.bindByGuidOrName(entity);
    return true;
  }

  tryResolveGuid(entity) {
    if (!entity || entity.guid || entity.kind === 'mob' || entity.id === this.local.objectId) return false;
    if (entity.name) {
      const guid = this.findGuidByName(entity.name);
      if (guid && this.bindAutoGuid(entity, guid)) return true;
    }
    if (entity.gearSlots && fullGear(entity.gearSlots)) {
      const matches = [];
      for (const guid of this.partyGuids) {
        if (guid === this.local.guid || this.guidBoundToOther(guid, entity)) continue;
        const gear = this.guidGear.get(guid);
        const name = this.guidNames.get(guid);
        if (!gear || !name) continue;
        if (entity.name && !sameName(entity.name, name)) continue;
        if (gearMatches(gear, entity.gearSlots)) matches.push(guid);
      }
      if (matches.length === 1 && this.bindAutoGuid(entity, matches[0])) return true;
    }
    if (entity.weaponIndex > 0) {
      const matches = [];
      for (const guid of this.partyGuids) {
        if (guid === this.local.guid || this.guidBoundToOther(guid, entity)) continue;
        const cached = this.guidWeapons.get(guid);
        const name = this.guidNames.get(guid);
        if (!cached || cached.index !== entity.weaponIndex || !name) continue;
        if (entity.name && !sameName(entity.name, name)) continue;
        matches.push(guid);
      }
      if (matches.length === 1 && this.bindAutoGuid(entity, matches[0])) return true;
    }
    return false;
  }

  bindByGuidOrName(entity) {
    if (!entity) return;
    if (this.local.guid && entity.guid && entity.guid === this.local.guid) {
      if (this.local.objectId !== entity.id) this.bindLocal(entity, true);
    } else if (!this.local.objectId && sameName(entity.name, this.local.manualName)) {
      this.bindLocal(entity, false);
    }
  }

  applyGuidNames() {
    let changed = false;
    for (const entity of [...this.entities.values()]) {
      if (entity.kind === 'mob') continue;
      if (!entity.guid && this.tryResolveGuid(entity)) changed = true;
      if (!entity.guid) continue;
      const inParty = this.partyGuids.has(entity.guid);
      if (inParty && entity.kind === 'unknown') {
        entity.kind = 'player';
        changed = true;
      }
      if (!entity.name) {
        const name = this.guidNames.get(entity.guid);
        if (name) {
          entity.name = name;
          entity.nameAt = this.now();
          changed = true;
          this.bindByGuidOrName(entity);
        }
      }
      if (this.applyRememberedWeapon(entity)) {
        entity.weaponId = entity.weaponId || this.itemIndex[String(entity.weaponIndex)] || '';
        changed = true;
      }
    }
    if (changed) {
      this.markNamesChanged();
      if (this.meter) this.reindexMeterRows();
      if (this.pendingTaken.size) this.flushPendingTaken();
    }
  }

  assignPlayer({ objectId, name } = {}) {
    const key = idKey(objectId);
    const clean = cleanName(name);
    if (!/^\d{1,20}$/.test(key) || /^0+$/.test(key) || !clean || isMobName(clean)) return false;
    if (this.isSelfName(clean)) {
      this.setIdentity({ name: clean, objectId: key });
      return true;
    }
    if (!this.hasPartyName(clean)) return false;
    let guid = '';
    for (const [candidate, mapped] of this.guidNames) {
      if (sameName(mapped, clean)) { guid = candidate; break; }
    }
    if (!guid) {
      for (const candidate of this.partyGuids) {
        if (sameName(this.guidNames.get(candidate), clean)) { guid = candidate; break; }
      }
    }
    const existing = this.entities.get(key);
    if (existing?.kind === 'mob') return false;
    const entity = this.registerEntity(key, { name: clean, guid, kind: 'player' });
    if (!entity) return false;
    this.markNamesChanged();
    return true;
  }

  handlePartyJoined(params) {
    const meterBefore = this.partyMeterState();
    const realRoster = params[4] !== undefined || params[5] !== undefined;
    const rawGuids = realRoster ? params[4] : params[8];
    const rawNames = realRoster ? params[5] : params[9];
    const localGuid = realRoster ? firstGuid(params[3]) : '';
    const guids = guidList(rawGuids);
    const rawNameList = listOfNames(rawNames);
    const names = rawNameList.map(cleanName).filter(name => name && !isMobName(name));
    const nextGuids = new Set(guids);
    const nextNames = new Set(names);
    let changed = false;
    for (const guid of [...this.partyGuids]) {
      if (!nextGuids.has(guid)) {
        this.partyGuids.delete(guid);
        changed = true;
      }
    }
    for (const guid of nextGuids) {
      if (!this.partyGuids.has(guid)) {
        this.partyGuids.add(guid);
        changed = true;
      }
    }
    for (const name of [...this.partyNames]) {
      if (!nextNames.has(name) && !sameName(name, this.local.name)) {
        this.partyNames.delete(name);
        changed = true;
      }
    }
    for (const name of nextNames) {
      if (!this.partyNames.has(name)) {
        this.partyNames.add(name);
        changed = true;
      }
    }
    for (let i = 0; i < guids.length && i < rawNameList.length; i++) {
      const name = cleanName(rawNameList[i]);
      if (!name || isMobName(name)) continue;
      if (this.guidNames.get(guids[i]) !== name) {
        this.guidNames.set(guids[i], name);
        changed = true;
      }
    }
    if (localGuid && this.local.guid !== localGuid) {
      this.local.guid = localGuid;
      changed = true;
      const entity = [...this.entities.values()].find(item =>
        item.kind !== 'mob' && (item.guid === localGuid || (this.local.name && sameName(item.name, this.local.name)))
      );
      if (entity && this.local.objectId !== entity.id) this.bindLocal(entity, true);
    }
    if (changed) this.markNamesChanged();
    this.applyGuidNames();
    this.pruneMeterParty(meterBefore, true);
  }

  removePartyName(name, keepGuid = '') {
    if (!name) return false;
    if (sameName(name, this.local.name)) return false;
    for (const guid of this.partyGuids) {
      if (guid !== keepGuid && sameName(this.guidNames.get(guid), name)) return false;
    }
    let removed = false;
    for (const member of [...this.partyNames]) {
      if (sameName(member, name)) {
        this.partyNames.delete(member);
        removed = true;
      }
    }
    return removed;
  }

  setLootBody(objectId, name) {
    if (this.lootBodies.size >= MAX_LOOT_BODIES && !this.lootBodies.has(objectId)) {
      const oldest = this.lootBodies.keys().next().value;
      this.lootBodies.delete(oldest);
    }
    this.lootBodies.set(objectId, name);
  }

  rememberDiscoveredItem(objectId, itemIndex, quantity) {
    const id = idKey(objectId);
    const index = num(itemIndex, 0);
    if (!id || id === '0' || index <= 0) return;
    const qty = Math.max(1, Math.trunc(num(quantity, 1)));
    if (this.discoveredItems.size >= MAX_DISCOVERED_LOOT && !this.discoveredItems.has(id)) {
      this.discoveredItems.delete(this.discoveredItems.keys().next().value);
    }
    this.discoveredItems.set(id, { itemIndex: index, quantity: qty });
  }

  localLootContainer(containerGuid, interactGuid) {
    const container = this.lootContainer;
    if (!container || !this.local.name) return null;
    const cg = guidHex(containerGuid);
    if (!cg || cg !== container.containerGuid) return null;
    const ug = guidHex(interactGuid);
    if (!ug) return null;
    if (this.local.interactGuid && ug !== this.local.interactGuid) return null;
    if (!this.lootBodies.has(container.objectId)) return null;
    if (!this.local.interactGuid) this.local.interactGuid = ug;
    return container;
  }

  handleLocalLootMoveItem(params, ts) {
    const container = this.localLootContainer(params[1], params[4]);
    if (!container) return;
    const slot = Math.trunc(num(params[0], -1));
    if (slot < 0 || slot >= container.slotItemIds.length) return;
    this.recordLocalLootItem(container.slotItemIds[slot], container, ts);
  }

  handleLocalLootMoveGivenItems(params, ts) {
    const container = this.localLootContainer(params[0], params[2]);
    if (!container) return;
    const ids = idList(params[4]);
    const quantities = Array.isArray(params[5]) ? params[5] : [];
    for (let i = 0; i < ids.length; i++) {
      if (!container.slotItemIds.includes(ids[i])) continue;
      this.recordLocalLootItem(ids[i], container, ts, num(quantities[i], 0));
    }
  }

  recordLocalLootItem(itemObjectId, container, ts, fallbackQuantity = 0) {
    const itemKey = idKey(itemObjectId);
    if (!itemKey || itemKey === '0' || this.recordedLocalLoot.has(itemKey)) return;
    const item = this.discoveredItems.get(itemKey);
    if (!item) return;
    const looter = this.local.name;
    if (!looter) return;
    const quantity = item.quantity > 0 ? item.quantity : Math.max(1, Math.trunc(fallbackQuantity));
    if (this.recordedLocalLoot.size >= MAX_RECORDED_LOCAL_LOOT) {
      this.recordedLocalLoot.delete(this.recordedLocalLoot.values().next().value);
    }
    this.recordedLocalLoot.add(itemKey);
    this.discoveredItems.delete(itemKey);
    this.pushLootRow({
      ts,
      looter,
      lootedFrom: this.lootBodies.get(container.objectId) || '',
      objectId: container.objectId,
      itemIndex: item.itemIndex,
      quantity
    });
  }

  pushLootRow({ ts, looter, lootedFrom, objectId, itemIndex, quantity }) {
    if (!quantity) return null;
    const itemId = this.itemIndex[String(itemIndex)] || '';
    const row = {
      id: ++this.seq,
      ts,
      looter,
      lootedFrom,
      objectId,
      itemIndex,
      itemId,
      quantity
    };
    this.loot.push(row);
    if (this.loot.length > MAX_LOOT_ROWS) this.loot.splice(0, this.loot.length - MAX_LOOT_ROWS);
    this.lootTotals.events++;
    const key = itemIndex ? String(itemIndex) : (itemId || 'unknown');
    const total = this.lootTotals.items.get(key) || { itemIndex, itemId, quantity: 0, count: 0 };
    total.quantity += quantity;
    total.count++;
    if (!total.itemId && itemId) total.itemId = itemId;
    this.lootTotals.items.set(key, total);
    const looterName = String(looter || '').trim();
    if (looterName) {
      const playerKey = looterName.toLowerCase();
      let player = this.lootTotals.players.get(playerKey);
      if (!player) { player = { name: looterName, events: 0, items: new Map() }; this.lootTotals.players.set(playerKey, player); }
      player.name = looterName;
      player.events++;
      const playerTotal = player.items.get(key) || { itemIndex, itemId, quantity: 0, count: 0 };
      playerTotal.quantity += quantity;
      playerTotal.count++;
      if (!playerTotal.itemId && itemId) playerTotal.itemId = itemId;
      player.items.set(key, playerTotal);
    }
    this.lootItemsCache = null;
    this.lootPlayersCache = null;
    return row;
  }

  handleLoot(params, ts) {
    const objectId = idKey(params[0]);
    const bodyName = typeof params[1] === 'string' ? params[1].trim() : '';
    const looter = typeof params[2] === 'string' ? params[2].trim() : '';
    const isSilver = params[3] === true || params[3] === 1;
    const itemIndex = num(params[4], 0);
    const quantity = num(params[5], 0);
    if (!quantity) return;
    if (isSilver) {
      // Silver and fame pickups stay out of the loot log; shared silver still reveals party members.
      this.learnPartyFromSilverShare(objectId, looter, isSilver);
      return;
    }
    if (objectId) {
      if (bodyName) this.setLootBody(objectId, bodyName);
      else if (this.lootBodies.has(objectId)) this.setLootBody(objectId, this.lootBodies.get(objectId));
    }
    const lootedFrom = bodyName || (objectId ? this.lootBodies.get(objectId) : '') || '';
    this.learnLooterName(objectId, looter, bodyName);
    this.pushLootRow({ ts, looter, lootedFrom, objectId, itemIndex, quantity });
  }

  lootSince(afterId = 0, { ownOnly = true, ownName = this.local.name, limit = 20 } = {}) {
    const after = Number(afterId);
    const since = Number.isFinite(after) ? after : 0;
    const own = typeof ownName === 'string' ? cleanName(ownName) : '';
    const cap = Number.isFinite(limit) ? Math.max(1, Math.trunc(limit)) : 20;
    const rows = [];
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const row = this.loot[i];
      if (row.id <= since) break;
      if (ownOnly && own && !sameName(row.looter, own)) continue;
      rows.push(row);
      if (rows.length >= cap) break;
    }
    rows.reverse();
    return rows.map(row => ({ ...row }));
  }

  // Cursor-friendly loot query: oldest-first rows with id above afterId.
  lootFeed(afterId = 0, { ownOnly = true, ownName = this.local.name, limit = 12 } = {}) {
    const after = Number(afterId);
    const since = Number.isFinite(after) ? Math.max(0, Math.trunc(after)) : 0;
    const own = typeof ownName === 'string' ? cleanName(ownName) : '';
    const cap = Number.isFinite(limit) ? Math.max(1, Math.min(50, Math.trunc(limit))) : 12;
    const rows = [];
    let lo = 0, hi = this.loot.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.loot[mid].id <= since) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < this.loot.length; i++) {
      const row = this.loot[i];
      if (ownOnly && own && !sameName(row.looter, own)) continue;
      rows.push({ ...row });
      if (rows.length >= cap) break;
    }
    return rows;
  }

  // OtherGrabbedLoot carries the looter's character ObjectId only for direct loot events
  // (shared silver splits report the initiator instead), so it is only a weak name source.
  learnLooterName(objectId, looter, bodyName) {
    if (!objectId || objectId === '0' || !bodyName) return;
    const name = cleanName(looter);
    if (!name || isMobName(name)) return;
    const existing = this.entities.get(objectId);
    if (existing && existing.kind === 'mob') return;
    if (sameName(name, this.local.name) || sameName(name, this.local.manualName)) {
      // Only a stale cached binding (from an earlier cluster) may be re-attached by a loot event.
      if (this.local.objectId === objectId) return;
      const bound = this.local.objectId ? this.entities.get(this.local.objectId) : null;
      if (!this.local.objectId || (bound && bound.fromCache)) {
        if (existing && existing.name && !sameName(existing.name, name)) return;
        if (existing && existing.guid && this.local.guid && existing.guid !== this.local.guid) return;
        const self = this.registerEntity(objectId, { name, kind: 'player', guid: this.local.guid });
        if (self && this.local.objectId !== self.id) this.bindLocal(self, true);
        return;
      }
    }
    if (existing && existing.name) return;
    if (this.local.objectId && objectId === this.local.objectId) return;
    for (const entity of this.entities.values()) {
      if (!entity.fromCache && entity.id !== objectId && entity.name && sameName(entity.name, name)) return;
    }
    const entity = this.registerEntity(objectId, { name, kind: 'player' });
    this.bindByGuidOrName(entity);
  }

  // Nearby parties' silver splits are broadcast too, so only trust events initiated
  // by the local player or a currently known party member.
  learnPartyFromSilverShare(objectId, looter, isSilver) {
    if (!isSilver || !objectId || objectId === '0') return;
    const name = cleanName(looter);
    if (!name || isMobName(name) || sameName(name, this.local.name)) return;
    if (!this.isLocalOrParty(objectId)) return;
    let changed = false;
    if (!this.partyNames.has(name)) {
      this.partyNames.add(name);
      changed = true;
    }
    for (const [guid, mapped] of this.guidNames) {
      if (sameName(mapped, name) && !this.partyGuids.has(guid)) {
        this.partyGuids.add(guid);
        changed = true;
        break;
      }
    }
    if (changed) {
      this.markNamesChanged();
      this.applyGuidNames();
    }
  }

  handleHealthUpdate(params, ts) {
    const affected = idKey(params[0]);
    const change = num(params[2], 0);
    if (!affected || !change) return;
    this.applyHealth({ affected, causer: idKey(params[6]), change, ts });
  }

  handleHealthUpdates(params, ts) {
    const affected = idKey(params[0]);
    if (!affected) return;
    const changes = params[2] && typeof params[2] === 'object' ? params[2] : {};
    const causers = params[6] && typeof params[6] === 'object' ? params[6] : {};
    const keys = new Set([...Object.keys(changes), ...Object.keys(causers)]);
    for (const index of keys) {
      const change = num(changes[index], 0);
      if (!change) continue;
      this.applyHealth({ affected, causer: idKey(causers[index]), change, ts });
    }
  }

  applyHealth({ affected, causer, change, ts }) {
    const self = affected === causer;
    const isHeal = change > 0;
    if (self && !isHeal) return;
    const amount = Math.abs(change);
    if (!amount || !Number.isFinite(amount)) return;
    const dealtByTracked = this.isTrackedPlayer(causer);
    const dealtByParty = this.isLocalOrParty(causer);
    const takenByParty = !isHeal && !self && this.isLocalOrParty(affected);
    const pendingTaken = !isHeal && !self && !takenByParty && !dealtByParty &&
      this.partyKnown() && this.isPendingPartyCandidate(affected);
    if (pendingTaken) this.queuePendingTaken(affected, amount, ts);
    if (!dealtByTracked && !takenByParty) return;
    if (!this.meter) {
      this.meter = {
        startedAt: ts,
        lastAt: 0,
        combatMs: 0,
        rows: new Map(),
        taken: 0,
        takenBy: new Map()
      };
    }
    const meter = this.meter;
    const relevant = dealtByParty || takenByParty;
    if (relevant) this.advanceMeterTime(meter, ts);
    if (!meter.takenBy) meter.takenBy = new Map();
    if (!isHeal) {
      if (dealtByTracked) {
        const row = this.meterRow(meter, causer);
        row.damage += amount;
        row.lastAt = Math.max(row.lastAt, ts);
      }
      if (takenByParty) {
        const key = this.meterKeyForId(affected) || 'id:' + affected;
        meter.takenBy.set(key, (meter.takenBy.get(key) || 0) + amount);
        meter.taken += amount;
      }
    } else if (dealtByTracked) {
      const row = this.meterRow(meter, causer);
      row.healing += amount;
      row.lastAt = Math.max(row.lastAt, ts);
    }
  }

  advanceMeterTime(meter, ts) {
    if (!meter || !Number.isFinite(ts)) return;
    if (!meter.lastAt) {
      meter.startedAt = ts;
      meter.lastAt = ts;
      return;
    }
    if (ts > meter.lastAt) {
      const gap = ts - meter.lastAt;
      if (gap <= ENCOUNTER_GAP_MS) meter.combatMs += gap;
      meter.lastAt = ts;
    }
    if (ts < meter.startedAt) meter.startedAt = ts;
  }

  isPendingPartyCandidate(id) {
    if (!id || id === '0') return false;
    const entity = this.entities.get(id);
    if (!entity) return true;
    if (entity.kind === 'mob' || isMobName(entity.name)) return false;
    return !entity.guid && !entity.name;
  }

  isPendingResolvedNonParty(id) {
    const entity = this.entities.get(id);
    if (!entity) return false;
    if (entity.kind === 'mob' || isMobName(entity.name)) return true;
    return !!(entity.guid || entity.name);
  }

  queuePendingTaken(id, amount, ts) {
    if (!this.pendingTaken) this.pendingTaken = new Map();
    let entry = this.pendingTaken.get(id);
    if (!entry) {
      if (this.pendingTaken.size >= MAX_PENDING_TAKEN_IDS) {
        const oldest = this.pendingTaken.keys().next().value;
        this.pendingTaken.delete(oldest);
      }
      entry = { amount: 0, events: [] };
      this.pendingTaken.set(id, entry);
    }
    entry.amount += amount;
    if (entry.events.length < MAX_PENDING_TAKEN_EVENTS) entry.events.push({ amount, ts });
    else {
      const last = entry.events[entry.events.length - 1];
      if (last) {
        last.amount += amount;
        last.ts = Math.max(last.ts, ts);
      }
    }
  }

  flushPendingTaken() {
    if (!this.pendingTaken || !this.pendingTaken.size) return;
    for (const [id, entry] of [...this.pendingTaken]) {
      if (this.isLocalOrParty(id)) {
        this.pendingTaken.delete(id);
        if (!this.meter) {
          this.meter = {
            startedAt: 0,
            lastAt: 0,
            combatMs: 0,
            rows: new Map(),
            taken: 0,
            takenBy: new Map()
          };
        }
        const meter = this.meter;
        if (!meter.takenBy) meter.takenBy = new Map();
        const events = entry.events.slice().sort((a, b) => a.ts - b.ts);
        for (const item of events) this.advanceMeterTime(meter, item.ts);
        const key = this.meterKeyForId(id) || 'id:' + id;
        meter.takenBy.set(key, (meter.takenBy.get(key) || 0) + entry.amount);
        meter.taken += entry.amount;
      } else if (this.isPendingResolvedNonParty(id)) {
        this.pendingTaken.delete(id);
      }
    }
  }

  partyMeterState() {
    if (!this.meter) return null;
    const state = new Map();
    for (const row of this.meter.rows.values()) {
      const info = this.meterRowInfo(row);
      state.set(row, info.isLocal || info.isParty);
    }
    return state;
  }

  meterStableKeyActive(key) {
    if (!key) return false;
    if (key === 'local') return !!(this.local.objectId || this.local.name || this.local.guid);
    if (key.startsWith('guid:')) {
      const guid = key.slice(5);
      if (this.local.guid && guid === this.local.guid) return true;
      return this.partyGuids.has(guid);
    }
    if (key.startsWith('name:')) {
      const name = key.slice(5);
      if (this.local.name && sameName(this.local.name, name)) return true;
      return this.hasPartyName(name);
    }
    if (key.startsWith('id:')) {
      const id = key.slice(3);
      if (this.isLocalOrParty(id)) return true;
      return this.isPendingPartyCandidate(id) && this.partyKnown();
    }
    return this.isLocalOrParty(key);
  }

  pruneMeterParty(before = null, resetNewParty = false) {
    this.flushPendingTaken();
    const meter = this.meter;
    if (!meter) return;
    this.reindexMeterRows();
    for (const [key, row] of [...meter.rows]) {
      const info = this.meterRowInfo(row);
      if (!info.isLocal && !info.isParty) { meter.rows.delete(key); continue; }
      // Damage dealt before a player joined the party must not appear in the current-party meter.
      if (resetNewParty && info.isParty && !info.isLocal && before && before.get(row) === false) meter.rows.delete(key);
    }
    if (meter.takenBy && meter.takenBy.size) {
      let taken = 0;
      for (const [key, amount] of [...meter.takenBy]) {
        if (this.meterStableKeyActive(key)) taken += amount;
        else meter.takenBy.delete(key);
      }
      meter.taken = taken;
    }
    if (!meter.rows.size && !meter.taken) this.meter = null;
  }

  meterKeyForId(id) {
    if (!id) return '';
    if (this.local.objectId && id === this.local.objectId) return 'local';
    const entity = this.entities.get(id);
    if (entity) {
      if (entity.guid) {
        if (this.local.guid && entity.guid === this.local.guid) return 'local';
        return 'guid:' + entity.guid;
      }
      if (entity.name && !isMobName(entity.name)) {
        if (this.local.name && sameName(entity.name, this.local.name)) return 'local';
        return 'name:' + entity.name.toLowerCase();
      }
    }
    return 'id:' + id;
  }

  meterKeyForRow(row) {
    if (!row) return '';
    if (row.key === 'local') return 'local';
    let guid = row.guid || '';
    if (!guid && typeof row.key === 'string' && row.key.startsWith('guid:')) guid = row.key.slice(5);
    if (guid) {
      if (this.local.guid && guid === this.local.guid) return 'local';
      return 'guid:' + guid;
    }
    let name = row.name || '';
    if (!name && typeof row.key === 'string' && row.key.startsWith('name:')) name = row.key.slice(5);
    if (name && !isMobName(name)) {
      if (this.local.name && sameName(name, this.local.name)) return 'local';
      const knownGuid = this.findGuidByName(name);
      if (knownGuid) return 'guid:' + knownGuid;
      return 'name:' + name.toLowerCase();
    }
    const id = row.id || '';
    if (id && this.local.objectId && id === this.local.objectId) return 'local';
    if (id) return 'id:' + id;
    return row.key || '';
  }

  entityMatchesMeterRow(entity, row) {
    if (!entity || !row || entity.kind === 'mob') return false;
    const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
    const entityGuid = entity.guid || '';
    if (rowGuid && entityGuid) return rowGuid === entityGuid;
    if (rowGuid && !entityGuid) {
      return row.cluster === entity.cluster && row.id === entity.id &&
        !!row.name && !!entity.name && sameName(row.name, entity.name);
    }
    if (!rowGuid && entityGuid) {
      if (row.name && entity.name) return sameName(row.name, entity.name);
      return row.cluster === entity.cluster && row.id === entity.id;
    }
    if (row.name && entity.name) return sameName(row.name, entity.name);
    return row.cluster === entity.cluster && row.id === entity.id;
  }

  meterRowEntity(row) {
    if (!row || !row.id) return null;
    const entity = this.entities.get(row.id);
    if (!entity) return null;
    return this.entityMatchesMeterRow(entity, row) ? entity : null;
  }

  applyEntityToMeterRow(row, entity) {
    if (!row || !entity) return;
    if (entity.guid) row.guid = entity.guid;
    if (entity.name) row.name = entity.name;
    if (entity.guild) row.guild = entity.guild;
    if (entity.weaponId) row.weaponId = entity.weaponId;
    if (entity.kind && entity.kind !== 'unknown') row.kind = entity.kind;
    row.id = entity.id;
    row.cluster = entity.cluster;
  }

  meterRowIsLocalIdentity(row) {
    if (!row) return false;
    if (row.key === 'local') return true;
    const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
    if (rowGuid && this.local.guid && rowGuid === this.local.guid) return true;
    const rowName = row.name || '';
    if (rowName && this.local.name && sameName(rowName, this.local.name) &&
      (!rowGuid || !this.local.guid || rowGuid === this.local.guid)) return true;
    if (!rowGuid && !rowName && this.local.objectId && row.id === this.local.objectId) return true;
    return false;
  }

  syncMeterRow(row) {
    if (!row) return row;
    if (this.meterRowIsLocalIdentity(row)) {
      if (this.local.objectId) row.id = this.local.objectId;
      else if (!row.id) row.id = 'local';
      if (this.local.name) row.name = this.local.name;
      if (this.local.guid) row.guid = this.local.guid;
      row.kind = 'player';
      const entity = this.local.objectId ? this.entities.get(this.local.objectId) : null;
      if (entity && entity.kind !== 'mob') {
        if (entity.guild) row.guild = entity.guild;
        if (entity.weaponId) row.weaponId = entity.weaponId;
        row.cluster = entity.cluster;
      }
      return row;
    }
    const entity = this.meterRowEntity(row);
    if (entity) this.applyEntityToMeterRow(row, entity);
    return row;
  }

  storeMeterRow(meter, key, row) {
    row.key = key;
    const existing = meter.rows.get(key);
    if (existing && existing !== row) {
      existing.damage += row.damage;
      existing.healing += row.healing;
      if (row.lastAt > existing.lastAt) existing.lastAt = row.lastAt;
      for (const field of ['id', 'name', 'guid', 'guild', 'weaponId', 'kind']) {
        if (!existing[field] && row[field]) existing[field] = row[field];
      }
      if (row.cluster > (existing.cluster || 0)) existing.cluster = row.cluster;
      return existing;
    }
    meter.rows.set(key, row);
    return row;
  }

  meterRowCanAdopt(row, id, entity, key) {
    if (!row || row.key === 'local') return false;
    if (key === 'local') {
      const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
      const rowName = row.name || '';
      if (rowGuid && this.local.guid && rowGuid !== this.local.guid) return false;
      if (rowName && this.local.name && !sameName(rowName, this.local.name)) return false;
      if (rowGuid && this.local.guid && rowGuid === this.local.guid) return true;
      if (rowName && this.local.name && sameName(rowName, this.local.name)) return true;
      return !rowGuid && !rowName && row.id === id;
    }
    if (!entity || entity.kind === 'mob') {
      return row.id === id && !row.guid && !row.name && row.cluster === this.clusterEpoch;
    }
    if (entity.guid) {
      const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
      if (rowGuid) return rowGuid === entity.guid;
      if (row.name && entity.name) return sameName(row.name, entity.name);
      if (row.name) return false;
      return row.cluster === entity.cluster && row.id === entity.id;
    }
    if (row.guid) {
      return row.cluster === entity.cluster && row.id === entity.id &&
        (!row.name || !entity.name || sameName(row.name, entity.name));
    }
    if (row.name && entity.name) return sameName(row.name, entity.name);
    if (row.name || entity.name) return row.cluster === entity.cluster && row.id === entity.id;
    return row.cluster === entity.cluster && row.id === entity.id;
  }

  meterRow(meter, id) {
    const key = this.meterKeyForId(id) || 'id:' + id;
    const entity = this.entities.get(id);
    let row = meter.rows.get(key);
    if (!row) {
      const candidates = [];
      const add = candidate => { if (candidate && candidate !== key && !candidates.includes(candidate)) candidates.push(candidate); };
      add('id:' + id);
      if (entity) {
        if (entity.name && !isMobName(entity.name)) add('name:' + entity.name.toLowerCase());
        if (entity.guid) add('guid:' + entity.guid);
      }
      if (key === 'local') {
        if (this.local.guid) add('guid:' + this.local.guid);
        if (this.local.name) add('name:' + this.local.name.toLowerCase());
      }
      for (const oldKey of candidates) {
        const candidate = meter.rows.get(oldKey);
        if (!candidate) continue;
        if (!this.meterRowCanAdopt(candidate, id, entity, key)) continue;
        meter.rows.delete(oldKey);
        row = this.storeMeterRow(meter, key, candidate);
        break;
      }
    }
    if (!row) {
      row = {
        key, id, damage: 0, healing: 0, lastAt: 0, name: '', guid: '', guild: '',
        weaponId: '', kind: '', cluster: this.clusterEpoch
      };
      meter.rows.set(key, row);
    }
    row.key = key;
    row.id = id;
    if (entity && entity.kind !== 'mob') row.cluster = entity.cluster;
    return this.syncMeterRow(row);
  }

  rowSlotMatchesEntity(row, entity) {
    if (!row || !entity) return false;
    if (row.cluster !== entity.cluster || row.id !== entity.id) return false;
    const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
    const entityGuid = entity.guid || '';
    if (rowGuid && entityGuid) return rowGuid === entityGuid;
    const rowName = row.name || '';
    const entityName = entity.name || '';
    if (rowName && entityName && !sameName(rowName, entityName)) return false;
    return true;
  }

  syncMeterRowsForEntity(entity) {
    const meter = this.meter;
    if (!meter || !meter.rows.size || !entity || entity.kind === 'mob') return;
    const guid = entity.guid || '';
    const name = entity.name || '';
    for (const [oldKey, row] of [...meter.rows]) {
      if (meter.rows.get(oldKey) !== row) continue;
      const sameSlot = row.cluster === entity.cluster && row.id === entity.id;
      const rowGuid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
      let match = false;
      if (sameSlot) {
        match = this.rowSlotMatchesEntity(row, entity);
      } else if (guid && rowGuid) {
        match = guid === rowGuid;
      } else if (guid && !rowGuid) {
        match = !!row.name && !!name && sameName(row.name, name);
      } else if (!guid && !rowGuid) {
        match = !!row.name && !!name && sameName(row.name, name);
      }
      if (!match) continue;
      this.applyEntityToMeterRow(row, entity);
      const newKey = this.meterKeyForRow(row);
      if (newKey && newKey !== oldKey) {
        meter.rows.delete(oldKey);
        this.storeMeterRow(meter, newKey, row);
      } else {
        row.key = oldKey;
      }
    }
  }

  reindexMeterRows() {
    const meter = this.meter;
    if (!meter || !meter.rows.size) return;
    for (const [oldKey, row] of [...meter.rows]) {
      if (meter.rows.get(oldKey) !== row) continue;
      const entity = this.entities.get(row.id);
      if (entity && this.entityMatchesMeterRow(entity, row)) this.applyEntityToMeterRow(row, entity);
      else if (row.key === 'local' || this.meterRowIsLocalIdentity(row)) this.syncMeterRow(row);
      const newKey = this.meterKeyForRow(row);
      if (newKey && newKey !== oldKey) {
        meter.rows.delete(oldKey);
        this.storeMeterRow(meter, newKey, row);
      } else {
        row.key = oldKey;
      }
    }
  }

  meterRowInfo(row) {
    this.syncMeterRow(row);
    const guid = row.guid || (typeof row.key === 'string' && row.key.startsWith('guid:') ? row.key.slice(5) : '');
    const name = row.name || (guid ? this.guidNames.get(guid) || '' : '');
    if (!row.name && name) row.name = name;
    const isLocal = this.meterRowIsLocalIdentity(row);
    const isParty = !isLocal && (
      (!!guid && this.partyGuids.has(guid)) ||
      (!!name && this.hasPartyName(name))
    );
    return { isLocal, isParty, guid, name };
  }

  partyMemberNames() {
    const names = new Set();
    const seen = new Set();
    const add = value => {
      if (!value || isGuidText(value)) return;
      const key = value.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      names.add(value);
    };
    add(this.local.name);
    for (const name of this.partyNames) add(name);
    for (const guid of this.partyGuids) add(this.guidNames.get(guid));
    return names;
  }

  partyKnown() {
    return this.partyGuids.size > 0 || this.partyNames.size > 0;
  }

  partyKeySet() {
    const localKey = this.local.name ? this.local.name.toLowerCase() : '';
    if (!this.partyKeysDirty && this.partyKeysLocal === localKey) return this.partyNameKeys;
    const keys = new Set();
    if (localKey) keys.add(localKey);
    for (const member of this.partyNames) if (member) keys.add(member.toLowerCase());
    for (const guid of this.partyGuids) {
      const mapped = this.guidNames.get(guid);
      if (mapped) keys.add(mapped.toLowerCase());
    }
    this.partyNameKeys = keys;
    this.partyKeysLocal = localKey;
    this.partyKeysDirty = false;
    return keys;
  }

  hasPartyName(name) {
    if (!name) return false;
    return this.partyKeySet().has(name.toLowerCase());
  }

  isLocalOrParty(key) {
    if (!key) return false;
    if (this.local.objectId && key === this.local.objectId) return true;
    const entity = this.entities.get(key);
    if (!entity) return false;
    if (this.local.guid && entity.guid && entity.guid === this.local.guid) return true;
    if (entity.guid && this.partyGuids.has(entity.guid)) return true;
    if (entity.name && this.hasPartyName(entity.name)) return true;
    return false;
  }

  isTrackedPlayer(key) {
    if (!key || key === '0') return false;
    const entity = this.entities.get(key);
    if (entity?.kind === 'mob' || isMobName(entity?.name)) return false;
    return true;
  }

  formatRows(rows, durationMs) {
    const seconds = Math.max(1, durationMs / 1000);
    const groups = new Map();
    for (const row of rows) {
      if (row.damage <= 0 && row.healing <= 0) continue;
      const info = this.meterRowInfo(row);
      if (!info.isLocal && !info.isParty) continue;
      const key = info.isLocal ? 'local' : info.guid ? 'guid:' + info.guid : info.name ? 'name:' + info.name.toLowerCase() : 'id:' + row.id;
      let item = groups.get(key);
      if (!item) {
        item = {
          id: row.id, name: '', guid: '', kind: 'player', guild: '', weaponId: '',
          isLocal: info.isLocal, isParty: info.isParty, damage: 0, healing: 0, lastAt: -Infinity
        };
        groups.set(key, item);
      }
      item.damage += row.damage;
      item.healing += row.healing;
      if (row.lastAt >= item.lastAt) {
        item.lastAt = row.lastAt;
        item.id = row.id;
        item.isLocal = info.isLocal;
        item.isParty = info.isParty;
        if (info.name) item.name = info.name;
        if (info.guid) item.guid = info.guid;
        const entity = this.meterRowEntity(row);
        item.entity = entity || null;
        if (entity?.guild || row.guild) item.guild = entity?.guild || row.guild;
        if (entity?.weaponId || row.weaponId) item.weaponId = entity?.weaponId || row.weaponId;
        if (entity?.kind || row.kind) item.kind = entity?.kind || row.kind;
      }
    }
    const list = [...groups.values()];
    const totalDamage = list.reduce((sum, item) => sum + item.damage, 0);
    const totalHealing = list.reduce((sum, item) => sum + item.healing, 0);
    const output = list.map(item => {
      const entity = item.entity || null;
      const guid = entity?.guid || item.guid || '';
      const name = entity?.name || item.name || (guid ? this.guidNames.get(guid) || '' : '') ||
        (item.isLocal ? this.local.name : '') || `#${item.id}`;
      return {
        id: item.id,
        name,
        kind: entity?.kind || item.kind || 'player',
        guild: entity?.guild || item.guild || '',
        weaponId: entity?.weaponId || item.weaponId || '',
        isLocal: item.isLocal,
        isParty: item.isParty,
        damage: item.damage,
        healing: item.healing,
        dps: item.damage / seconds,
        hps: item.healing / seconds,
        share: totalDamage ? item.damage / totalDamage : 0
      };
    });
    output.sort((a, b) => b.damage - a.damage || b.healing - a.healing);
    return { rows: output.slice(0, MAX_DPS_ROWS), totalDamage, totalHealing };
  }

  handleFameGain(params, ts) {
    const base = fixPoint(params[2]);
    const premium = params[5] === true || num(params[5], 0) === 1;
    const satchel = fixPoint(params[10]);
    const gained = base * (premium ? 1.5 : 1) + satchel;
    if (!(gained > 0)) return;
    this.stats.pveFame += gained;
    this.stats.lastAt = ts;
    this.markStatsChanged();
  }

  handleRespecGain(params, ts) {
    const gained = fixPoint(params[2]);
    if (!(gained > 0)) return;
    this.stats.fameCredits += gained;
    this.stats.lastAt = ts;
    this.markStatsChanged();
  }

  handleMightAndFavor(params, ts) {
    const might = params[1] !== undefined ? fixPoint(params[1]) : fixPoint(params[0]);
    const favor = params[4] !== undefined ? fixPoint(params[4]) : fixPoint(params[3]);
    if (!(might > 0) && !(favor > 0)) return;
    if (might > 0) this.stats.might += might;
    if (favor > 0) this.stats.favor += favor;
    this.stats.lastAt = ts;
    this.markStatsChanged();
  }

  pruneTradeSessions(ts) {
    if (!Number.isFinite(ts)) return;
    for (const [key, session] of this.tradeSessions) {
      const finishedAt = session.finishedAt || 0;
      if (finishedAt > 0) {
        if (ts - finishedAt > TRADE_FINISHED_TTL_MS) this.tradeSessions.delete(key);
      } else if (session.updatedAt > 0 && ts - session.updatedAt > TRADE_STALE_TTL_MS) {
        this.tradeSessions.delete(key);
      }
    }
  }

  tradeSession(tradeId, ts) {
    this.pruneTradeSessions(ts);
    let session = this.tradeSessions.get(tradeId);
    if (!session) {
      if (this.tradeSessions.size >= MAX_TRADE_SESSIONS) {
        let victim = '';
        for (const [key, value] of this.tradeSessions) {
          if (value.finishedAt > 0) { victim = key; break; }
        }
        if (!victim) victim = this.tradeSessions.keys().next().value;
        if (victim !== undefined) this.tradeSessions.delete(victim);
      }
      session = {
        tradeId,
        partner: { objectId: '', name: '', guild: '' },
        startedAt: ts,
        updatedAt: ts,
        revision: null,
        hasUpdate: false,
        finishedAt: 0,
        lastSignature: '',
        localSilver: 0,
        partnerSilver: 0,
        localItems: [],
        partnerItems: []
      };
      this.tradeSessions.set(tradeId, session);
    }
    return session;
  }

  isSelfName(name) {
    return sameName(name, this.local.name) || sameName(name, this.local.autoName) || sameName(name, this.local.manualName);
  }

  assignTradePartner(session, rawId, rawName, rawGuild, ts, usePending = false) {
    const selfId = this.local.objectId;
    const rawKey = tradeKey(rawId);
    const rawIsSelf = !!rawKey && !!selfId && rawKey === selfId;
    const partnerId = rawIsSelf ? '' : rawKey;
    const name = rawIsSelf ? '' : cleanName(rawName);
    const guild = rawIsSelf ? '' : cleanName(rawGuild);
    if (partnerId) {
      if (session.partner.objectId !== partnerId) {
        session.partner = { objectId: partnerId, name: '', guild: '' };
      }
      if (name && !this.isSelfName(name)) session.partner.name = name;
      if (guild) session.partner.guild = guild;
      if (!(session.finishedAt > 0)) this.pendingTradeInvite = null;
      return;
    }
    if (usePending && !session.partner.objectId) {
      const pending = this.pendingTradeInvite;
      if (pending && pending.objectId && pending.objectId !== selfId && ts >= pending.at && ts - pending.at <= TRADE_INVITE_TTL_MS) {
        session.partner.objectId = pending.objectId;
        if (!(session.finishedAt > 0)) this.pendingTradeInvite = null;
        return;
      }
    }
    if (!rawIsSelf && !(name && this.isSelfName(name))) {
      if (name && !session.partner.name) session.partner.name = name;
      if (guild && !session.partner.guild) session.partner.guild = guild;
    }
  }

  handleTradeInvitation(params, ts) {
    const tradeId = tradeKey(params[6]);
    if (!tradeId) return;
    const session = this.tradeSession(tradeId, ts);
    this.assignTradePartner(session, params[0], params[1], params[2], ts, true);
    if (!session.hasUpdate && ts < session.startedAt) session.startedAt = ts;
    this.maybeEmitTrade(session);
  }

  handleTradeUpdate(params, ts) {
    const tradeId = tradeKey(params[0]);
    if (!tradeId) return;
    this.pruneTradeSessions(ts);
    const existed = this.tradeSessions.has(tradeId);
    const session = this.tradeSession(tradeId, ts);
    if (!existed) this.assignTradePartner(session, '', '', '', ts, true);
    const revision = Math.trunc(num(params[1], 0));
    if (session.revision !== null && revision < session.revision) return;
    session.revision = revision;
    session.hasUpdate = true;
    session.updatedAt = ts;
    session.localSilver = tradeSilver(params[2]);
    session.partnerSilver = tradeSilver(params[4]);
    session.localItems = buildTradeItems(tradeIntList(params, 8), tradeIntList(params, 15), this.itemIndex);
    session.partnerItems = buildTradeItems(tradeIntList(params, 18), tradeIntList(params, 25), this.itemIndex);
    this.maybeEmitTrade(session);
  }

  resolveTradePartner(session) {
    let partner = {
      objectId: session.partner.objectId || '',
      name: session.partner.name || '',
      guild: session.partner.guild || ''
    };
    if (partner.objectId && this.local.objectId && partner.objectId === this.local.objectId) {
      partner = { objectId: '', name: '', guild: '' };
    }
    if (partner.objectId) {
      const entity = this.entities.get(partner.objectId);
      if (!partner.name && entity?.name) partner.name = entity.name;
      if (!partner.guild && entity?.guild) partner.guild = entity.guild;
    }
    if (this.isSelfName(partner.name)) partner.name = '';
    return partner;
  }

  maybeEmitTrade(session) {
    if (!session || !(session.finishedAt > 0) || !session.hasUpdate) return;
    const outgoingItems = session.localItems.map(item => ({ ...item }));
    const incomingItems = session.partnerItems.map(item => ({ ...item }));
    if (!outgoingItems.length && !incomingItems.length && !session.localSilver && !session.partnerSilver) return;
    const trade = {
      tradeId: session.tradeId,
      ts: session.finishedAt,
      startedAt: session.startedAt || session.finishedAt,
      partner: this.resolveTradePartner(session),
      outgoing: { silver: session.localSilver, items: outgoingItems },
      incoming: { silver: session.partnerSilver, items: incomingItems }
    };
    const signature = JSON.stringify([trade.ts, trade.startedAt, trade.partner, trade.outgoing, trade.incoming]);
    if (signature === session.lastSignature) return;
    session.lastSignature = signature;
    if (typeof this.onTrade === 'function') {
      try { this.onTrade(trade); } catch {}
    }
  }

  handleTradeCancel(params, ts = this.now()) {
    const tradeId = tradeKey(params[0]);
    if (!tradeId) return;
    const session = this.tradeSessions.get(tradeId);
    if (session && session.finishedAt > 0) return;
    this.tradeSessions.delete(tradeId);
  }

  handleTradeFinished(params, ts) {
    const tradeId = tradeKey(params[0]);
    if (!tradeId) return;
    this.pruneTradeSessions(ts);
    const existed = this.tradeSessions.has(tradeId);
    const session = this.tradeSession(tradeId, ts);
    if (!existed) this.assignTradePartner(session, '', '', '', ts, true);
    if (!(session.finishedAt > 0)) session.finishedAt = ts;
    this.maybeEmitTrade(session);
  }

  handleActiveSpellEffects(params, ts) {
    const unit = idKey(params?.[0]);
    if (!unit || unit === '0') return;
    if (!this.local.objectId) {
      if (this.pendingBuffs.size >= MAX_PENDING_BUFFS) {
        this.pendingBuffs.delete(this.pendingBuffs.keys().next().value);
      }
      this.pendingBuffs.set(unit, { params, ts });
      return;
    }
    if (unit !== this.local.objectId) return;
    this.applyActiveSpellEffects(unit, params, ts);
  }

  applyPendingBuffs() {
    const unit = this.local.objectId;
    if (!unit) return;
    const pending = this.pendingBuffs.get(unit);
    if (!pending) return;
    this.pendingBuffs.delete(unit);
    this.applyActiveSpellEffects(unit, pending.params, pending.ts);
  }

  applyActiveSpellEffects(unit, params, rawTs) {
    const ts = num(rawTs, this.now());
    const ids = params?.[1];
    const count = ids && typeof ids.length === 'number' ? ids.length : 0;
    if (!count) {
      this.activeBuffs.clear();
      this.buffClusterCarry = false;
      return;
    }
    if (!this.spellRegs.length) return;
    const bits = params[7];
    if (bits == null || typeof bits.length !== 'number') return;
    const durations = params[8];
    const stacks = params[5];
    const starts = params[4];
    const casterBits = params[9];
    const casters = params[10];
    const next = new Map();
    let bitPos = 0;
    let durationIndex = 0;
    let casterIndex = 0;
    for (let i = 0; i < count; i++) {
      const spellId = Math.trunc(num(listAt(ids, i), -1));
      if (spellId < 0 || spellId >= this.spellRegs.length) return;
      const slots = this.spellRegs[spellId];
      const longMs = Math.trunc(num(this.spellLong[String(spellId)], 0));
      let durationMs = 0;
      for (let slot = 0; slot < slots; slot++) {
        const value = readBit(bits, bitPos) | (readBit(bits, bitPos + 1) << 1) | (readBit(bits, bitPos + 2) << 2);
        bitPos += 3;
        if (value & 2) {
          const rawDuration = Math.trunc(num(listAt(durations, durationIndex), 0));
          durationIndex++;
          const duration = rawDuration > 0 ? rawDuration : Math.max(0, longMs);
          if ((value & 1) && duration > durationMs) durationMs = duration;
        }
      }
      let casterKey = 'self';
      if (readBit(casterBits, i)) {
        const explicitCaster = idKey(listAt(casters, casterIndex)) || '0';
        casterKey = explicitCaster === unit ? 'self' : explicitCaster;
        casterIndex++;
      }
      const buffName = this.spellBuffs[String(spellId)];
      const name = buffName || this.spellDebuffs[String(spellId)];
      if (!name || !(durationMs > 0)) continue;
      const rawStart = listAt(starts, i);
      const rawStartKey = idKey(rawStart);
      const startKey = rawStartKey && rawStartKey !== '0' ? rawStartKey : '';
      const key = spellId + '|' + startKey + '|' + casterKey;
      const existing = this.activeBuffs.get(key);
      let prior = existing && existing.endsAt > ts ? existing : null;
      if (!prior && this.activeBuffs.size) {
        for (const buff of this.activeBuffs.values()) {
          if (buff.id === spellId && buff.casterKey === casterKey && buff.durationMs === durationMs && buff.endsAt > ts) {
            if (!prior || buff.endsAt > prior.endsAt) prior = buff;
          }
        }
      }
      const startMs = dotNetTicksToMs(rawStart);
      const serverStart = startMs > 0 && startMs <= ts + 60000 ? startMs : 0;
      let startedAt = serverStart;
      if (!startedAt) {
        if (this.buffClusterCarry && prior) startedAt = prior.startedAt;
        else if (startKey && existing && existing.endsAt > ts) startedAt = existing.startedAt;
        else startedAt = ts;
      }
      const endsAt = startedAt + durationMs;
      if (!(endsAt > ts)) continue;
      const stackCount = Math.max(1, Math.trunc(num(listAt(stacks, i), 1)) || 1);
      next.set(key, {
        id: spellId, name, kind: buffName ? 'buff' : 'debuff', stacks: stackCount,
        durationMs, startedAt, endsAt, casterKey
      });
    }
    this.activeBuffs = next;
    this.buffClusterCarry = false;
  }

  buffs(now = this.now()) {
    const bySpell = new Map();
    for (const buff of this.activeBuffs.values()) {
      if (!(buff.endsAt > now)) continue;
      const current = bySpell.get(buff.id);
      if (!current ||
        buff.endsAt > current.endsAt ||
        (buff.endsAt === current.endsAt && buff.startedAt > current.startedAt) ||
        (buff.endsAt === current.endsAt && buff.startedAt === current.startedAt && buff.stacks > current.stacks)) {
        bySpell.set(buff.id, buff);
      }
    }
    let bestFood = null;
    for (const buff of bySpell.values()) {
      if (!/^FOOD_/i.test(buff.name)) continue;
      if (!bestFood ||
        buff.startedAt > bestFood.startedAt ||
        (buff.startedAt === bestFood.startedAt && buff.endsAt > bestFood.endsAt)) {
        bestFood = buff;
      }
    }
    return [...bySpell.values()]
      .filter(buff => !/^FOOD_/i.test(buff.name) || buff === bestFood)
      .sort((a, b) => a.endsAt - b.endsAt || a.id - b.id)
      .slice(0, MAX_BUFFS)
      .map(buff => ({
        id: buff.id,
        name: buff.name,
        kind: buff.kind,
        stacks: buff.stacks,
        durationMs: buff.durationMs,
        remainingMs: Math.max(0, buff.endsAt - now),
        endsAt: buff.endsAt,
        startedAt: buff.startedAt
      }));
  }

  summary(now = this.now()) {
    return {
      identity: {
        name: this.local.name,
        objectId: this.local.objectId,
        auto: !!this.local.autoName,
        guild: this.local.guild,
        alliance: this.local.alliance
      },
      buffs: this.buffs(now),
      stats: this.exportStats()
    };
  }

  snapshot({ now = this.now() } = {}) {
    if (!this.lootItemsCache) {
      this.lootItemsCache = [...this.lootTotals.items.values()]
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, MAX_LOOT_TOTALS);
    }
    if (!this.lootPlayersCache) {
      this.lootPlayersCache = [...this.lootTotals.players.values()].map(player => ({
        name: player.name,
        events: player.events,
        totals: [...player.items.values()]
          .sort((a, b) => b.quantity - a.quantity)
          .slice(0, MAX_LOOT_TOTALS)
          .map(item => ({ ...item }))
      })).sort((a, b) => b.events - a.events || a.name.localeCompare(b.name));
    }
    const lootItems = this.lootItemsCache;
    const snapshot = {
      loot: {
        rows: this.loot.slice(-MAX_SNAPSHOT_LOOT).reverse(),
        totalEvents: this.lootTotals.events,
        totals: lootItems.map(item => ({ ...item })),
        players: this.lootPlayersCache.map(player => ({ ...player, totals: player.totals.map(item => ({ ...item })) }))
      },
      dps: {
        encounter: null
      },
      identity: {
        name: this.local.name,
        objectId: this.local.objectId,
        auto: !!this.local.autoName,
        guild: this.local.guild,
        alliance: this.local.alliance
      },
      party: [...this.partyMemberNames()],
      partyKnown: this.partyKnown(),
      buffs: this.buffs(now),
      stats: {
        pveFame: roundStat(this.stats.pveFame),
        fameCredits: roundStat(this.stats.fameCredits),
        might: roundStat(this.stats.might),
        favor: roundStat(this.stats.favor),
        lastAt: this.stats.lastAt
      },
      entities: this.entities.size
    };
    if (this.pendingTaken.size) this.flushPendingTaken();
    if (this.meter) this.reindexMeterRows();
    if (this.meter) {
      const meter = this.meter;
      const live = meter.lastAt > 0 && now - meter.lastAt <= ENCOUNTER_GAP_MS;
      const elapsedMs = Math.max(0, meter.combatMs + (live && now > meter.lastAt ? now - meter.lastAt : 0));
      const formatted = this.formatRows(meter.rows.values(), elapsedMs);
      if (formatted.rows.length) {
        snapshot.dps.encounter = {
          active: live,
          startedAt: meter.startedAt,
          lastAt: meter.lastAt,
          elapsedMs,
          totalDamage: formatted.totalDamage,
          totalHealing: formatted.totalHealing,
          taken: meter.taken,
          rows: formatted.rows
        };
      }
    }
    return snapshot;
  }
}
