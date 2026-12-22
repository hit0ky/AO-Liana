import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const MAX_RECENT_TRADES = 20;

const cleanText = (value, max = 64) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max)
  : '';
const idText = value => {
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'number' && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value === 'string') return value.trim().slice(0, 64);
  return '';
};
const positiveInt = value => {
  const n = typeof value === 'bigint' ? Number(value) : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const silverValue = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

function cleanItems(items) {
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const raw of items.slice(0, 200)) {
    if (!raw || typeof raw !== 'object') continue;
    const itemIndex = Math.trunc(positiveInt(raw.itemIndex));
    if (!(itemIndex > 0)) continue;
    const itemId = cleanText(raw.itemId, 100);
    out.push({
      itemIndex,
      itemId: /^[A-Za-z0-9_@.-]{2,100}$/.test(itemId) ? itemId : '',
      quantity: positiveInt(raw.quantity) || 1
    });
  }
  return out;
}

function cleanSide(side) {
  const raw = side && typeof side === 'object' ? side : {};
  return { silver: silverValue(raw.silver), items: cleanItems(raw.items) };
}

function cleanPartner(partner) {
  const raw = partner && typeof partner === 'object' ? partner : {};
  const objectId = idText(raw.objectId);
  return {
    objectId: /^\d{1,20}$/.test(objectId) && !/^0+$/.test(objectId) ? objectId : '',
    name: cleanText(raw.name, 64),
    guild: cleanText(raw.guild, 64)
  };
}

export function sanitizeTrade(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tradeId = idText(raw.tradeId);
  if (!/^\d{1,20}$/.test(tradeId) || /^0+$/.test(tradeId)) return null;
  const ts = positiveInt(raw.ts);
  if (!(ts > 0)) return null;
  return {
    id: tradeId + ':' + ts,
    tradeId,
    ts,
    startedAt: positiveInt(raw.startedAt) || ts,
    partner: cleanPartner(raw.partner),
    outgoing: cleanSide(raw.outgoing),
    incoming: cleanSide(raw.incoming),
    favorite: raw.favorite === true
  };
}

const copyTrade = entry => ({
  id: entry.id,
  tradeId: entry.tradeId,
  ts: entry.ts,
  startedAt: entry.startedAt,
  partner: { ...entry.partner },
  outgoing: { silver: entry.outgoing.silver, items: entry.outgoing.items.map(item => ({ ...item })) },
  incoming: { silver: entry.incoming.silver, items: entry.incoming.items.map(item => ({ ...item })) },
  favorite: entry.favorite
});

const sameSide = (a, b) => a.silver === b.silver && a.items.length === b.items.length &&
  a.items.every((item, index) => item.itemIndex === b.items[index].itemIndex &&
    item.itemId === b.items[index].itemId && item.quantity === b.items[index].quantity);

const sameTradeContent = (a, b) => a.startedAt === b.startedAt &&
  a.partner.objectId === b.partner.objectId && a.partner.name === b.partner.name && a.partner.guild === b.partner.guild &&
  sameSide(a.outgoing, b.outgoing) && sameSide(a.incoming, b.incoming);

const byNewest = (a, b) => b.ts - a.ts || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export function createTradeHistory({ filePath = '', maxRecent = MAX_RECENT_TRADES } = {}) {
  const limit = Number.isFinite(maxRecent) ? Math.max(0, Math.trunc(maxRecent)) : MAX_RECENT_TRADES;
  let entries = [];

  function prune() {
    entries.sort(byNewest);
    const favorites = entries.filter(entry => entry.favorite);
    const recent = entries.filter(entry => !entry.favorite).slice(0, limit);
    entries = favorites.concat(recent);
  }

  function save() {
    if (!filePath) return;
    try {
      mkdirSync(path.dirname(filePath), { recursive: true });
      writeFileSync(filePath, JSON.stringify({ version: 1, entries }, null, 2));
    } catch {}
  }

  if (filePath) {
    try {
      const data = JSON.parse(readFileSync(filePath, 'utf8'));
      const rawEntries = Array.isArray(data) ? data : Array.isArray(data?.entries) ? data.entries : [];
      const seen = new Set();
      for (const raw of rawEntries) {
        const entry = sanitizeTrade(raw);
        if (!entry || seen.has(entry.id)) continue;
        seen.add(entry.id);
        entries.push(entry);
      }
      prune();
    } catch {}
  }

  function list() {
    const sorted = entries.slice().sort(byNewest);
    return {
      limit,
      favorites: sorted.filter(entry => entry.favorite).map(copyTrade),
      recent: sorted.filter(entry => !entry.favorite).slice(0, limit).map(copyTrade)
    };
  }

  function record(raw) {
    const entry = sanitizeTrade(raw);
    if (!entry) return null;
    const index = entries.findIndex(existing => existing.id === entry.id);
    if (index >= 0) {
      const existing = entries[index];
      const next = { ...entry, favorite: existing.favorite };
      if (sameTradeContent(existing, next)) return null;
      entries[index] = next;
      prune();
      save();
      return copyTrade(next);
    }
    entries.push(entry);
    prune();
    save();
    return copyTrade(entry);
  }

  function setFavorite(id, favorite) {
    const key = typeof id === 'string' ? id.trim().slice(0, 80) : '';
    if (!key) return false;
    const entry = entries.find(existing => existing.id === key);
    if (!entry) return false;
    entry.favorite = favorite === true;
    prune();
    save();
    return true;
  }

  return { record, setFavorite, list };
}
