import test from 'node:test';
import assert from 'node:assert/strict';
import { AlbionTracker, EVENTS, OPS } from '../src/albion-tracker.js';

const ev = (code, params, ts) => ({ kind: 'event', code, params, timestamp: ts });
const resp = (code, params, ts) => ({ kind: 'response', code, returnCode: 0, params, timestamp: ts });
const req = (code, params, ts) => ({ kind: 'request', code, params, timestamp: ts });
const guid = byte => Buffer.alloc(16, byte);

test('trade wire codes match the Photon protocol', () => {
  assert.equal(EVENTS.INVITATION_PLAYER_TRADE, 175);
  assert.equal(EVENTS.PLAYER_TRADE_START, 176);
  assert.equal(EVENTS.PLAYER_TRADE_CANCEL, 177);
  assert.equal(EVENTS.PLAYER_TRADE_UPDATE, 178);
  assert.equal(EVENTS.PLAYER_TRADE_FINISHED, 179);
  assert.equal(EVENTS.PLAYER_TRADE_ACCEPT_CHANGE, 180);
  assert.equal(OPS.INVITE_TO_PLAYER_TRADE, 161);
});

test('records partner, silver and items on both sides when a trade finishes', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(1), 2: 'Hero' }, 100));
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Merchant', 2: 'Traders', 6: 7001 }, 1000));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7001,
    1: 1,
    2: 25000000,
    4: 100000000,
    8: [1841, 0, 4123],
    15: [5, 9, 0],
    18: [4123],
    25: [2]
  }, 2000));
  assert.equal(trades.length, 0);
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7001 }, 5000));

  assert.deepEqual(trades, [{
    tradeId: '7001',
    ts: 5000,
    startedAt: 1000,
    partner: { objectId: '900', name: 'Merchant', guild: 'Traders' },
    outgoing: {
      silver: 2500,
      items: [
        { itemIndex: 1841, itemId: 'T4_BAG', quantity: 5 },
        { itemIndex: 4123, itemId: 'T5_SWORD', quantity: 1 }
      ]
    },
    incoming: {
      silver: 10000,
      items: [{ itemIndex: 4123, itemId: 'T5_SWORD', quantity: 2 }]
    }
  }]);
});

test('accepts trade invitations from operation responses and ignores stale revisions', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(resp(OPS.INVITE_TO_PLAYER_TRADE, { 0: 901, 1: 'Buyer', 2: 'GuildB', 6: 7002 }, 100));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7002, 1: 2, 2: 10000000, 4: 0 }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7002, 1: 1, 2: 99000000, 4: 0 }, 300));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7002, 1: 2, 2: 20000000, 4: 50000 }, 400));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7002 }, 500));

  assert.equal(trades.length, 1);
  assert.equal(trades[0].startedAt, 100);
  assert.equal(trades[0].ts, 500);
  assert.deepEqual(trades[0].partner, { objectId: '901', name: 'Buyer', guild: 'GuildB' });
  assert.deepEqual(trades[0].outgoing, { silver: 2000, items: [] });
  assert.deepEqual(trades[0].incoming, { silver: 5, items: [] });
});

test('skips canceled, empty, unfinished and zero-id trades and deduplicates finish events', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'A', 6: 7003 }, 100));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7003, 1: 1, 2: 10000 }, 150));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_CANCEL, { 0: 7003 }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7003 }, 250));

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'A', 6: 7004 }, 300));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7004 }, 350));

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'A', 6: 7005 }, 400));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7005, 1: 1, 2: 0, 4: 0, 8: [], 15: [], 18: [], 25: [] }, 450));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7005 }, 500));

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'A', 6: 0 }, 600));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 0, 1: 1, 2: 10000 }, 650));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 0 }, 700));

  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_CANCEL, { 0: 'bad' }, 710));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {}, 720));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, {}, 730));
  assert.equal(trades.length, 0);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'A', 6: 7006 }, 800));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7006, 1: 1, 2: 10000 }, 850));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7006 }, 900));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7006 }, 950));
  assert.equal(trades.length, 1);
  assert.equal(trades[0].tradeId, '7006');
});

test('resolves partner details from entities and clears a self nickname', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(1), 2: 'Hero' }, 100));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: guid(2), 8: 'GuildA' }, 150));
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 200, 1: '', 2: '', 6: 7007 }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7007,
    1: 1,
    2: 0,
    4: 10000,
    8: new Int32Array([1841]),
    15: new Int32Array([7])
  }, 250));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7007 }, 300));
  assert.deepEqual(trades[0].partner, { objectId: '200', name: 'Ally', guild: 'GuildA' });
  assert.deepEqual(trades[0].outgoing, { silver: 0, items: [{ itemIndex: 1841, itemId: 'T4_BAG', quantity: 7 }] });

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 201, 1: 'hero', 2: 'OtherGuild', 6: 7008 }, 400));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7008, 1: 1, 2: 10000 }, 450));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7008 }, 500));
  assert.equal(trades.length, 2);
  assert.deepEqual(trades[1].partner, { objectId: '201', name: '', guild: 'OtherGuild' });
});

test('cluster change drops an unfinished trade session', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(1), 2: 'Hero' }, 100));
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);
  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Merchant', 6: 7010 }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7010, 1: 1, 2: 10000 }, 250));
  tracker.handleMessage(resp(OPS.JOIN, { 0: 101, 1: guid(1), 2: 'Hero' }, 300));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7010 }, 350));
  assert.equal(trades.length, 0);
});

test('records only the final compacted items when an offered item is removed', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Merchant', 2: 'Traders', 6: 7101 }, 100));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7101, 1: 1, 8: [1841, 1841, 1841], 15: [1, 1, 1]
  }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7101, 1: 2, 8: [1841, 1841], 15: [1, 1]
  }, 300));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7101, 1: 1, 8: [1841, 1841, 1841], 15: [1, 1, 1]
  }, 350));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7101 }, 400));

  assert.equal(trades.length, 1);
  assert.deepEqual(trades[0].outgoing.items, [
    { itemIndex: 1841, itemId: 'T4_BAG', quantity: 1 },
    { itemIndex: 1841, itemId: 'T4_BAG', quantity: 1 }
  ]);
});

test('corrects a finished trade when the final update arrives late and keeps the same id', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(1), 2: 'Hero' }, 50));
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Merchant', 6: 7201 }, 100));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7201, 1: 1, 8: [1841, 1841, 1841], 15: [1, 1, 1]
  }, 200));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7201 }, 500));
  assert.equal(trades.length, 1);
  assert.equal(trades[0].ts, 500);
  assert.equal(trades[0].outgoing.items.length, 3);

  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_CANCEL, { 0: 7201 }, 550));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7201, 1: 2, 8: [1841, 1841], 15: [1, 1]
  }, 600));
  assert.equal(trades.length, 2);
  assert.equal(trades[1].ts, 500);
  assert.equal(trades[1].outgoing.items.length, 2);

  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7201, 1: 2, 8: [1841, 1841], 15: [1, 1]
  }, 650));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7201 }, 700));
  assert.equal(trades.length, 2);
});

test('handles finish before update and corrects partner details from a late invitation', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7301 }, 500));
  assert.equal(trades.length, 0);
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, {
    0: 7301, 1: 1, 8: [1841], 15: [2]
  }, 600));
  assert.equal(trades.length, 1);
  assert.equal(trades[0].ts, 500);
  assert.deepEqual(trades[0].partner, { objectId: '', name: '', guild: '' });

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Late', 2: 'GuildL', 6: 7301 }, 700));
  assert.equal(trades.length, 2);
  assert.equal(trades[1].ts, 500);
  assert.deepEqual(trades[1].partner, { objectId: '900', name: 'Late', guild: 'GuildL' });

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 900, 1: 'Late', 2: 'GuildL', 6: 7301 }, 750));
  assert.equal(trades.length, 2);
});

test('uses the outgoing invite target fallback and never stores the local player as partner', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: {} });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(1), 2: 'Hero' }, 10));
  const trades = [];
  tracker.onTrade = trade => trades.push(trade);

  tracker.handleMessage(req(OPS.INVITE_TO_PLAYER_TRADE, { 0: 200 }, 50));
  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 100, 1: 'Hero', 2: 'SelfGuild', 6: 7401 }, 60));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7401, 1: 1, 8: [1841], 15: [1] }, 100));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7401 }, 200));
  assert.equal(trades.length, 1);
  assert.deepEqual(trades[0].partner, { objectId: '200', name: '', guild: '' });

  tracker.handleMessage(ev(EVENTS.INVITATION_PLAYER_TRADE, { 0: 100, 1: 'Hero', 2: 'SelfGuild', 6: 7402 }, 300));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7402, 1: 1, 2: 10000 }, 350));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7402 }, 400));
  assert.equal(trades.length, 2);
  assert.deepEqual(trades[1].partner, { objectId: '', name: '', guild: '' });

  tracker.handleMessage(req(OPS.INVITE_TO_PLAYER_TRADE, { 0: 202 }, 800));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7403, 1: 1, 2: 20000 }, 850));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7403 }, 900));
  assert.equal(trades.length, 3);
  assert.deepEqual(trades[2].partner, { objectId: '202', name: '', guild: '' });

  tracker.handleMessage(req(OPS.INVITE_TO_PLAYER_TRADE, { 0: 203 }, 1000));
  tracker.handleMessage({ kind: 'response', code: OPS.INVITE_TO_PLAYER_TRADE, returnCode: 6441, params: {}, timestamp: 1010 });
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_UPDATE, { 0: 7404, 1: 1, 2: 30000 }, 1050));
  tracker.handleMessage(ev(EVENTS.PLAYER_TRADE_FINISHED, { 0: 7404 }, 1100));
  assert.equal(trades.length, 4);
  assert.deepEqual(trades[3].partner, { objectId: '', name: '', guild: '' });
});
