import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createTradeHistory, sanitizeTrade, MAX_RECENT_TRADES } from '../src/trade-history.js';

const makeTrade = (i, extra = {}) => ({
  tradeId: String(1000 + i),
  ts: 100000 + i * 1000,
  startedAt: 99000 + i * 1000,
  partner: { objectId: String(5000 + i), name: 'Player' + i, guild: 'Guild' + i },
  outgoing: { silver: i * 10, items: [{ itemIndex: 100 + i, itemId: 'T4_BAG', quantity: i + 1 }] },
  incoming: { silver: 0, items: [] },
  ...extra
});

test('keeps only the latest 20 non-favorite trades, newest first', () => {
  assert.equal(MAX_RECENT_TRADES, 20);
  const history = createTradeHistory();
  for (let i = 1; i <= 25; i++) history.record(makeTrade(i));
  const listed = history.list();
  assert.equal(listed.limit, 20);
  assert.equal(listed.favorites.length, 0);
  assert.equal(listed.recent.length, 20);
  assert.deepEqual(listed.recent.map(entry => entry.tradeId), Array.from({ length: 20 }, (_, i) => String(1025 - i)));
  assert.equal(listed.recent[0].id, '1025:125000');
});

test('favorites are kept separately and exempt from the recent limit', () => {
  const history = createTradeHistory({ maxRecent: 3 });
  history.record(makeTrade(1));
  history.record(makeTrade(2));
  history.record(makeTrade(3));
  const first = history.list().recent.find(entry => entry.tradeId === '1001');
  assert.equal(history.setFavorite(first.id, true), true);

  history.record(makeTrade(4));
  history.record(makeTrade(5));
  let listed = history.list();
  assert.deepEqual(listed.favorites.map(entry => entry.tradeId), ['1001']);
  assert.deepEqual(listed.recent.map(entry => entry.tradeId), ['1005', '1004', '1003']);
  assert.equal(listed.favorites[0].favorite, true);

  assert.equal(history.setFavorite(first.id, false), true);
  listed = history.list();
  assert.equal(listed.favorites.length, 0);
  assert.deepEqual(listed.recent.map(entry => entry.tradeId), ['1005', '1004', '1003']);

  const second = listed.recent[1];
  assert.equal(history.setFavorite(second.id, true), true);
  history.record(makeTrade(6));
  listed = history.list();
  assert.deepEqual(listed.favorites.map(entry => entry.tradeId), ['1004']);
  assert.deepEqual(listed.recent.map(entry => entry.tradeId), ['1006', '1005', '1003']);
});

test('recording deduplicates ids and rejects invalid trades', () => {
  const history = createTradeHistory();
  const first = history.record(makeTrade(1));
  assert.ok(first);
  assert.equal(history.record(makeTrade(1)), null);
  assert.equal(history.record(makeTrade(1, { ts: 200000 })).id, '1001:200000');
  assert.equal(history.record(null), null);
  assert.equal(history.record({ ...makeTrade(2), tradeId: '0' }), null);
  assert.equal(history.record({ ...makeTrade(2), tradeId: 'abc' }), null);
  assert.equal(history.record({ ...makeTrade(2), ts: 0 }), null);
  assert.equal(history.list().recent.length, 2);
});

test('corrects an existing trade in place and preserves its favorite state', () => {
  const history = createTradeHistory();
  history.record(makeTrade(1));
  const id = history.list().recent[0].id;
  assert.equal(history.setFavorite(id, true), true);
  assert.equal(history.record(makeTrade(1)), null);

  const corrected = makeTrade(1, {
    partner: { objectId: '5001', name: 'Corrected', guild: 'Guild1' },
    outgoing: { silver: 10, items: [{ itemIndex: 100, itemId: 'T4_BAG', quantity: 1 }] }
  });
  const updated = history.record(corrected);
  assert.ok(updated);
  assert.equal(updated.id, id);
  assert.equal(updated.favorite, true);
  assert.equal(history.record(corrected), null);

  const listed = history.list();
  assert.equal(listed.favorites.length, 1);
  assert.equal(listed.recent.length, 0);
  assert.equal(listed.favorites[0].partner.name, 'Corrected');
  assert.deepEqual(listed.favorites[0].outgoing.items, [{ itemIndex: 100, itemId: 'T4_BAG', quantity: 1 }]);
});

test('persists trades and favorites locally and restores them after restart', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-trades-'));
  const filePath = path.join(dir, 'trade-history.json');
  try {
    const history = createTradeHistory({ filePath });
    history.record(makeTrade(1));
    history.record(makeTrade(2));
    history.record(makeTrade(3));
    const favorite = history.list().recent.find(entry => entry.tradeId === '1002');
    history.setFavorite(favorite.id, true);

    const stored = JSON.parse(readFileSync(filePath, 'utf8'));
    assert.equal(stored.version, 1);
    assert.equal(stored.entries.length, 3);
    assert.equal(stored.entries.find(entry => entry.tradeId === '1002').favorite, true);

    const restored = createTradeHistory({ filePath });
    const listed = restored.list();
    assert.deepEqual(listed.favorites.map(entry => entry.tradeId), ['1002']);
    assert.deepEqual(listed.recent.map(entry => entry.tradeId), ['1003', '1001']);
    assert.equal(listed.favorites[0].partner.name, 'Player2');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizes loaded data, tolerates corrupt files and returns isolated copies', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'ao-liana-trades-'));
  const filePath = path.join(dir, 'trade-history.json');
  try {
    writeFileSync(filePath, '{oops');
    assert.deepEqual(createTradeHistory({ filePath }).list(), { limit: 20, favorites: [], recent: [] });

    const valid = {
      tradeId: '9001',
      ts: 5000,
      partner: { objectId: '777', name: '  Bad\u0000Name  ', guild: '  Guild\u0007 ' },
      outgoing: {
        silver: -50,
        items: [
          { itemIndex: 1841, itemId: 'T4_BAG', quantity: 0 },
          { itemIndex: 0, itemId: 'T5_SWORD', quantity: 4 },
          { itemIndex: 1842, itemId: '<script>', quantity: 3 }
        ]
      },
      incoming: { silver: '120', items: 'nope' },
      favorite: true
    };
    writeFileSync(filePath, JSON.stringify({ version: 1, entries: [valid, valid, { tradeId: 'bad' }] }));
    const history = createTradeHistory({ filePath });
    const listed = history.list();
    assert.equal(listed.favorites.length, 1);
    assert.equal(listed.recent.length, 0);
    const entry = listed.favorites[0];
    assert.equal(entry.id, '9001:5000');
    assert.deepEqual(entry.partner, { objectId: '777', name: 'BadName', guild: 'Guild' });
    assert.equal(entry.outgoing.silver, 0);
    assert.deepEqual(entry.outgoing.items, [
      { itemIndex: 1841, itemId: 'T4_BAG', quantity: 1 },
      { itemIndex: 1842, itemId: '', quantity: 3 }
    ]);
    assert.deepEqual(entry.incoming, { silver: 120, items: [] });

    entry.partner.name = 'Changed';
    entry.outgoing.items[0].quantity = 999;
    const fresh = history.list().favorites[0];
    assert.equal(fresh.partner.name, 'BadName');
    assert.equal(fresh.outgoing.items[0].quantity, 1);

    const recorded = history.record(makeTrade(5));
    recorded.partner.name = 'Mutated';
    assert.equal(history.list().recent[0].partner.name, 'Player5');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeTrade validates identifiers and partner ids', () => {
  const trade = sanitizeTrade(makeTrade(1, {
    partner: { objectId: 'not-a-number', name: 'A', guild: 'B' },
    incoming: { silver: 12.6, items: [{ itemIndex: 5, itemId: 't4_bag', quantity: 2.4 }] },
    favorite: 'yes'
  }));
  assert.equal(trade.partner.objectId, '');
  assert.equal(trade.identity, undefined);
  assert.equal(trade.incoming.silver, 13);
  assert.equal(trade.incoming.items[0].quantity, 2);
  assert.equal(trade.incoming.items[0].itemId, 't4_bag');
  assert.equal(trade.favorite, false);
  assert.equal(sanitizeTrade({ ...makeTrade(1), tradeId: 0n }), null);
});
