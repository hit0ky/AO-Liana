import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AlbionTracker, EVENTS, OPS, idKey, guidHex } from '../src/albion-tracker.js';

const ev = (code, params, ts) => ({ kind: 'event', code, params, timestamp: ts });
const resp = (code, params, ts) => ({ kind: 'response', code, returnCode: 0, params, timestamp: ts });
const guid = byte => Buffer.alloc(16, byte);

test('identity helpers normalize ids and guids', () => {
  assert.equal(idKey(123), '123');
  assert.equal(idKey(123n), '123');
  assert.equal(idKey(' 42 '), '42');
  assert.equal(idKey(null), '');
  assert.equal(idKey(9007199254740993n), '9007199254740993');
  assert.equal(guidHex(guid(0xab)), 'ab'.repeat(16));
  assert.equal(guidHex('AB'.repeat(16)), 'ab'.repeat(16));
  assert.equal(guidHex([1, 2, 3]), '');
});

test('join response and NewCharacter establish the local identity', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero', 58: 'GuildX', 79: 'Alli' }, 10));
  let snap = tracker.snapshot({ now: 10 });
  assert.deepEqual(snap.identity, { name: 'Hero', objectId: '100', auto: true, guild: 'GuildX', alliance: 'Alli' });

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 101, 1: 'Hero', 7: heroGuid }, 20));
  snap = tracker.snapshot({ now: 20 });
  assert.equal(snap.identity.objectId, '101');
  assert.equal(snap.identity.name, 'Hero');

  tracker.setIdentity({ name: 'Other' });
  assert.equal(tracker.snapshot({ now: 30 }).identity.name, 'Hero');
  assert.equal(tracker.snapshot({ now: 30 }).identity.auto, true);

  const manual = new AlbionTracker({ now: () => 0 });
  manual.setIdentity({ name: 'Solo' });
  assert.deepEqual(manual.snapshot({ now: 1 }).identity, { name: 'Solo', objectId: '', auto: false, guild: '', alliance: '' });
  manual.setIdentity({ objectId: 555 });
  assert.equal(manual.snapshot({ now: 2 }).identity.objectId, '555');
  assert.equal(manual.snapshot({ now: 2 }).entities, 1);
  manual.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 555 }, 1000));
  const rows = manual.snapshot({ now: 2000 }).dps.encounter.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Solo');
  assert.equal(rows[0].isLocal, true);
});

test('cluster change callback fires on real object id changes but not initial join', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  let changes = 0;
  tracker.onClusterChange = () => { changes++; };
  const heroGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  assert.equal(changes, 0);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 200, 1: heroGuid, 2: 'Hero' }, 20));
  assert.equal(changes, 1);
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Hero', 7: heroGuid }, 30));
  assert.equal(changes, 2);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 300, 1: heroGuid, 2: 'Hero' }, 40));
  assert.equal(changes, 2);
  tracker.onClusterChange = () => { throw new Error('boom'); };
  tracker.handleMessage(resp(OPS.JOIN, { 0: 400, 1: heroGuid, 2: 'Hero' }, 50));
  assert.equal(tracker.snapshot({ now: 60 }).identity.objectId, '400');
});

test('logs item loot, skips silver pickups and resolves container names and item ids', () => {
  const tracker = new AlbionTracker({ itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  tracker.handleMessage(ev(EVENTS.NEW_LOOT, { 0: 500, 3: 'Corpse' }, 10));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 2: 'Hero', 4: 1841, 5: 2 }, 1000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 1: 'Chest', 2: 'Ally', 3: true, 5: 1550115 }, 2000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 2: 'Ally', 3: true, 5: 12000000000 }, 2100));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 502, 1: 'Chest', 2: 'Ally', 4: 9999, 5: 3 }, 3000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 502, 1: 'Chest', 2: 'Ally', 4: 4123, 5: 0 }, 3100));

  const loot = tracker.snapshot({ now: 4000 }).loot;
  assert.equal(loot.totalEvents, 2);
  assert.equal(loot.silver, undefined);
  assert.deepEqual(loot.rows.map(r => r.ts), [3000, 1000]);

  assert.equal(loot.rows[0].looter, 'Ally');
  assert.equal(loot.rows[0].lootedFrom, 'Chest');
  assert.equal(loot.rows[0].itemIndex, 9999);
  assert.equal(loot.rows[0].itemId, '');
  assert.equal(loot.rows[0].quantity, 3);
  assert.equal(loot.rows[0].isSilver, undefined);

  assert.equal(loot.rows[1].lootedFrom, 'Corpse');
  assert.equal(loot.rows[1].itemId, 'T4_BAG');
  assert.equal(loot.rows[1].quantity, 2);

  assert.equal(loot.totals.length, 2);
  assert.equal(loot.totals[0].itemIndex, 9999);
  assert.equal(loot.totals[0].quantity, 3);
  assert.equal(loot.totals[1].itemId, 'T4_BAG');
  assert.equal(loot.totals[1].quantity, 2);
  assert.equal(loot.totals[1].count, 1);

  assert.deepEqual(loot.players.map(player => [player.name, player.events]), [['Ally', 1], ['Hero', 1]]);
  assert.deepEqual(loot.players[0].totals.map(item => [item.itemIndex, item.quantity, item.count]), [[9999, 3, 1]]);
  assert.deepEqual(loot.players[1].totals.map(item => [item.itemId, item.quantity, item.count]), [['T4_BAG', 2, 1]]);
});

test('aggregates damage, healing and damage taken for the encounter', () => {
  const tracker = new AlbionTracker({ now: () => 1000 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 100));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 101));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Enemy', 7: guid(0x33) }, 102));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 103));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 1: 5, 13: 1000, 14: 1000 }, 104));

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 100 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -40, 6: 900 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: 30, 6: 200 }, 1200));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 300 }, 1300));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -60, 6: 900 }, 1400));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -10, 6: 100 }, 1450));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -25, 6: 400 }, 1500));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -75, 6: 200 }, 1600));

  const snap = tracker.snapshot({ now: 2600 });
  const enc = snap.dps.encounter;
  assert.ok(enc);
  assert.equal(enc.active, true);
  assert.equal(enc.elapsedMs, 1600);
  assert.equal(enc.totalDamage, 175);
  assert.equal(enc.totalHealing, 30);
  assert.equal(enc.taken, 100);
  assert.deepEqual(enc.rows.map(r => r.name), ['Hero', 'Ally']);
  assert.equal(enc.rows[0].id, '100');
  assert.equal(enc.rows[0].damage, 100);
  assert.equal(enc.rows[0].healing, 0);
  assert.equal(enc.rows[0].isLocal, true);
  assert.equal(enc.rows[0].isParty, false);
  assert.ok(Math.abs(enc.rows[0].share - 100 / 175) < 1e-9);
  assert.ok(Math.abs(enc.rows[0].dps - 62.5) < 1e-9);
  assert.equal(enc.rows[1].id, '200');
  assert.equal(enc.rows[1].damage, 75);
  assert.equal(enc.rows[1].healing, 30);
  assert.equal(enc.rows[1].isParty, true);
  assert.equal(enc.rows[1].isLocal, false);
  assert.equal(snap.dps.history, undefined);

  const idle = tracker.snapshot({ now: 9601 });
  assert.ok(idle.dps.encounter);
  assert.equal(idle.dps.encounter.active, false);
  assert.equal(idle.dps.encounter.elapsedMs, 600);
  assert.equal(idle.dps.encounter.totalDamage, 175);
  assert.equal(idle.dps.encounter.totalHealing, 30);
  assert.equal(idle.dps.encounter.taken, 100);
  assert.deepEqual(idle.dps.encounter.rows.map(r => r.name), ['Hero', 'Ally']);
});

test('keeps one running meter and pauses combat time across gaps', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 20000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 21000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 100 }, 30000));

  const snap = tracker.snapshot({ now: 30900 });
  assert.ok(snap.dps.encounter);
  assert.equal(snap.dps.encounter.active, true);
  assert.equal(snap.dps.encounter.totalDamage, 120);
  assert.equal(snap.dps.encounter.elapsedMs, 1900);
  assert.deepEqual(snap.dps.encounter.rows.map(r => r.name), ['Hero']);
  assert.equal(snap.dps.history, undefined);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 100 }, 32000));
  const later = tracker.snapshot({ now: 32100 });
  assert.equal(later.dps.encounter.totalDamage, 130);
  assert.equal(later.dps.encounter.elapsedMs, 3100);
  assert.equal(later.dps.encounter.rows.length, 1);
});

test('reads batch HealthUpdates dictionaries', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [guid(0x22)], 9: ['Ally'] }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: guid(0x22) }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATES, {
    0: 900, 2: { 0: -10, 1: -20 }, 6: { 0: 100, 1: 200 }
  }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATES, {
    0: 900, 2: { 0: 0, 1: -5.5 }, 6: { 0: 100, 1: 100 }
  }, 1500));
  const enc = tracker.snapshot({ now: 2000 }).dps.encounter;
  assert.equal(enc.totalDamage, 35.5);
  assert.equal(enc.rows[0].id, '200');
  assert.equal(enc.rows[0].damage, 20);
  assert.equal(enc.rows[1].id, '100');
  assert.equal(enc.rows[1].damage, 15.5);
});

test('tracks party roster and excludes named players outside the party', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const allyGuid = guid(0x22);
  const mateGuid = guid(0x44);
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid, mateGuid]), 9: ['Ally', 'Mate'] }, 10));
  assert.deepEqual(new Set(tracker.snapshot({ now: 10 }).party), new Set(['Ally', 'Mate']));
  assert.equal(tracker.snapshot({ now: 10 }).partyKnown, true);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 1: guid(0x55), 2: 'Newbie' }, 20));
  assert.ok(tracker.snapshot({ now: 20 }).party.includes('Newbie'));

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 1: allyGuid, 2: 'Ally' }, 30));
  let party = tracker.snapshot({ now: 30 }).party;
  assert.ok(!party.includes('Ally'));
  assert.ok(party.includes('Mate'));

  tracker.handleMessage(ev(EVENTS.PARTY_DISBANDED, {}, 40));
  assert.deepEqual(tracker.snapshot({ now: 40 }).party, []);
  assert.equal(tracker.snapshot({ now: 40 }).partyKnown, false);

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 50));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 200 }, 1000));
  assert.equal(tracker.snapshot({ now: 2000 }).dps.encounter, null);

  tracker.setIdentity({ name: 'Hero', objectId: 100 });
  tracker.reset('dps');
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Enemy' }, 60));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 300 }, 4000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 200 }, 4100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 100 }, 4200));
  const solo = tracker.snapshot({ now: 4300 }).dps.encounter;
  assert.equal(solo.totalDamage, 20);
  assert.deepEqual(solo.rows.map(r => r.name), ['Hero']);

  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 4400));
  let fight = tracker.snapshot({ now: 4500 }).dps.encounter;
  assert.equal(fight.totalDamage, 20);
  assert.deepEqual(fight.rows.map(r => r.name), ['Hero']);
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -25, 6: 200 }, 4600));
  fight = tracker.snapshot({ now: 4700 }).dps.encounter;
  assert.equal(fight.totalDamage, 45);
  assert.deepEqual(fight.rows.map(r => r.name), ['Ally', 'Hero']);
  assert.equal(fight.rows.find(r => r.name === 'Ally').isParty, true);
});

test('reads real PartyJoined roster layout and replaces stale members', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const oldGuid = guid(0x22);
  const mateGuid = guid(0x33);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62300, 1: localGuid, 2: 'Triky313' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([oldGuid]), 9: ['OldMate'] }, 20));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    0: 14368, 2: 1, 3: localGuid, 4: Buffer.concat([localGuid, mateGuid]), 5: ['Triky313', 'Bruno313'],
    7: [18, 0], 8: [35, 0], 9: [-1, -1], 10: [true, true], 252: 212
  }, 30));
  const snap = tracker.snapshot({ now: 30 });
  assert.deepEqual(new Set(snap.party), new Set(['Triky313', 'Bruno313']));
  assert.ok(!snap.party.includes('OldMate'));
  assert.equal(snap.partyKnown, true);
  assert.equal(tracker.guidNames.get(mateGuid.toString('hex')), 'Bruno313');
  assert.equal(tracker.local.guid, localGuid.toString('hex'));
});

test('anchors live PartyPlayerJoined members by object id and removes them on leave', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62300, 1: localGuid, 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    3: localGuid, 4: Buffer.concat([localGuid, mateGuid]), 5: ['Local', 'Mitch77']
  }, 20));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 0: 11925, 1: mateGuid, 2: 'Mitch77' }, 30));
  let entity = tracker.entities.get('11925');
  assert.equal(entity.name, 'Mitch77');
  assert.equal(entity.guid, mateGuid.toString('hex'));
  assert.equal(entity.kind, 'player');
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 11925 }, 100));
  let row = tracker.snapshot({ now: 200 }).dps.encounter.rows.find(item => item.id === '11925');
  assert.equal(row.name, 'Mitch77');
  assert.equal(row.isParty, true);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 0: 11925, 1: mateGuid }, 300));
  const snap = tracker.snapshot({ now: 300 });
  assert.ok(!snap.party.includes('Mitch77'));
  assert.equal(snap.partyKnown, true);
  assert.deepEqual(snap.party, ['Local']);
});

test('clears the party roster when the local player leaves', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62300, 1: localGuid, 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    3: localGuid, 4: Buffer.concat([localGuid, mateGuid]), 5: ['Local', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 0: 62300, 1: localGuid }, 30));
  const snap = tracker.snapshot({ now: 30 });
  assert.deepEqual(snap.party, ['Local']);
  assert.equal(snap.partyKnown, false);
});

test('deduplicates party names regardless of case', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    3: guid(0x11), 4: Buffer.concat([guid(0x11), guid(0x22)]), 5: ['Local', 'Mate']
  }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 1: guid(0x33), 2: 'mate' }, 20));
  assert.deepEqual(tracker.snapshot({ now: 20 }).party, ['Local', 'Mate']);
});

test('ignores guid-shaped placeholders in party names without shifting guid mapping', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const ghostGuid = guid(0x22);
  const mateGuid = guid(0x33);
  const updateGuid = guid(0x44);
  const joinGuid = guid(0x55);
  const placeholder = '76846d5f-b367-4007-a220-ac3f20ba2ceb';
  const placeholder2 = 'FD4C3DBD-A410-4FA0-B488-1B1407909E21';
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: localGuid, 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    3: localGuid,
    4: Buffer.concat([localGuid, ghostGuid, mateGuid]),
    5: ['Local', placeholder, 'Ally']
  }, 20));
  let snap = tracker.snapshot({ now: 20 });
  assert.deepEqual(new Set(snap.party), new Set(['Local', 'Ally']));
  assert.ok(!snap.party.includes(placeholder));
  assert.equal(tracker.guidNames.get(ghostGuid.toString('hex')), undefined);
  assert.equal(tracker.guidNames.get(mateGuid.toString('hex')), 'Ally');
  assert.ok(tracker.partyGuids.has(ghostGuid.toString('hex')));

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 0: 200, 1: joinGuid, 2: placeholder2 }, 30));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_UPDATED, { 1: updateGuid, 2: placeholder }, 40));
  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([ghostGuid]), 1: [300], 2: [placeholder]
  }, 50));
  snap = tracker.snapshot({ now: 50 });
  assert.deepEqual(new Set(snap.party), new Set(['Local', 'Ally']));
  assert.ok(!snap.party.some(name => /^[0-9a-f-]{32,36}$/i.test(name)));
  assert.equal(tracker.guidNames.get(joinGuid.toString('hex')), undefined);
  assert.equal(tracker.guidNames.get(updateGuid.toString('hex')), undefined);
  assert.equal(tracker.guidNames.get(ghostGuid.toString('hex')), undefined);
});

test('filters guid-shaped names from the persisted name cache and ignores cached party rosters', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const placeholder = 'c52e90d4-5501-4e28-8ec5-7bb231c06d64';
  const guidKey = guid(0x22).toString('hex');
  tracker.importNames({
    version: 3,
    entities: { 100: { name: placeholder, kind: 'player' }, 200: { name: 'Ally', kind: 'player' } },
    guids: { [guidKey]: placeholder },
    party: { guids: [guidKey], names: [placeholder, 'Ally'] }
  });
  const snap = tracker.snapshot({ now: 1 });
  assert.deepEqual(snap.party, []);
  assert.equal(snap.partyKnown, false);
  assert.equal(tracker.entities.get('100'), undefined);
  assert.equal(tracker.guidNames.get(guidKey), undefined);
  assert.equal(tracker.entityName('200'), 'Ally');
});

test('ignores stale party rosters from legacy cache versions', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const jamalGuid = guid(0x55);
  tracker.importNames({
    version: 1,
    entities: { 200: { name: 'jamal1235', kind: 'player', guid: jamalGuid.toString('hex') } },
    guids: { [jamalGuid.toString('hex')]: 'jamal1235' },
    party: { guids: [jamalGuid.toString('hex')], names: ['jamal1235'] }
  });
  const snap = tracker.snapshot({ now: 1 });
  assert.equal(snap.partyKnown, false);
  assert.deepEqual(snap.party, []);
  assert.equal(tracker.entityName('200'), 'jamal1235');
});

test('learns looter nicknames and party members from OtherGrabbedLoot events', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62882, 1: guid(0x11), 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62882, 2: 'Healer', 3: true, 5: 2084940 }, 1000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62882, 2: 'Rogue', 3: true, 5: 2106000 }, 1000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62882, 2: 'Local', 3: true, 5: 2106000 }, 1000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62759, 1: '@MOB_BOSS', 2: 'Rogue', 4: 2007, 5: 12 }, 2000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62817, 1: '@MOB_BOSS', 2: 'Healer', 4: 2022, 5: 4 }, 2000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 62759, 2: 'Tank', 3: true, 5: 500 }, 2100));
  let snap = tracker.snapshot({ now: 2100 });
  assert.deepEqual(new Set(snap.party), new Set(['Local', 'Healer', 'Rogue', 'Tank']));
  assert.equal(snap.partyKnown, true);
  assert.equal(tracker.entityName('62882'), 'Local');

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -100, 6: 62759 }, 2000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -50, 6: 62817 }, 2000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -30, 6: 62882 }, 2000));
  snap = tracker.snapshot({ now: 3000 });
  assert.deepEqual(snap.dps.encounter.rows.map(r => [r.id, r.name, r.isLocal, r.isParty, r.kind]), [
    ['62759', 'Rogue', false, true, 'player'],
    ['62817', 'Healer', false, true, 'player'],
    ['62882', 'Local', true, false, 'player']
  ]);
});

test('ignores silver splits initiated by players outside the party', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Stranger', 7: guid(0x55) }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'jamal1235', 7: guid(0x66) }, 11));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 300, 2: 'jamal1235', 3: true, 5: 1000 }, 100));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 300, 2: 'OtherMate', 3: true, 5: 500 }, 101));
  let snap = tracker.snapshot({ now: 200 });
  assert.equal(snap.partyKnown, false);
  assert.equal(snap.party.includes('jamal1235'), false);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 200 }, 150));
  snap = tracker.snapshot({ now: 300 });
  assert.equal(snap.dps.encounter, null);
  const ignored = [...tracker.meter.rows.values()].find(item => item.id === '200');
  assert.equal(tracker.meterRowInfo(ignored).isParty, false);
});

test('trusts silver splits initiated by a known party member', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const allyGuid = guid(0x22);
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid]), 9: ['Ally'] }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 11));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 200, 2: 'NewMate', 3: true, 5: 500 }, 100));
  assert.ok(tracker.snapshot({ now: 200 }).party.includes('NewMate'));
});

test('party on cluster join merges member guids and resolves cached nicknames', () => {
  const tracker = new AlbionTracker({ now: () => 1000 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  const leaverGuid = guid(0x33);
  let changes = 0;
  tracker.onNamesChanged = () => { changes++; };
  tracker.importNames({ guids: { [mateGuid.toString('hex')]: 'Mate', [leaverGuid.toString('hex')]: 'Leaver' } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62300, 1: localGuid, 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([mateGuid, localGuid, leaverGuid]), 1: Buffer.from([8, 6, 5]), 2: ['', '', '', '', '', '']
  }, 20));
  let snap = tracker.snapshot({ now: 20 });
  assert.equal(snap.partyKnown, true);
  assert.deepEqual(new Set(snap.party), new Set(['Local', 'Mate', 'Leaver']));

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 62359, 1: 'Mate', 7: mateGuid }, 30));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -40, 6: 62359 }, 100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -60, 6: 62300 }, 100));
  snap = tracker.snapshot({ now: 200 });
  assert.deepEqual(snap.dps.encounter.rows.map(r => [r.name, r.isLocal, r.isParty]), [
    ['Local', true, false],
    ['Mate', false, true]
  ]);

  const before = changes;
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 0: 37427, 1: leaverGuid }, 300));
  snap = tracker.snapshot({ now: 300 });
  assert.ok(!snap.party.includes('Leaver'));
  assert.equal(changes, before + 1);
});

test('stale cached local binding is re-attached by a direct loot event after relaunch', () => {
  const tracker = new AlbionTracker({ now: () => 500 });
  const heroGuid = guid(0x11);
  tracker.importNames({
    version: 1,
    entities: { 62882: { name: 'HiT0ky', kind: 'player', guid: heroGuid.toString('hex') } },
    guids: { [heroGuid.toString('hex')]: 'HiT0ky' }
  });
  tracker.setIdentity({ name: 'HiT0ky' });
  assert.equal(tracker.snapshot({ now: 600 }).identity.objectId, '62882');

  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 951834, 1: '@MOB_BOSS', 2: 'HiT0ky', 4: 2007, 5: 1 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 9000, 2: -70, 6: 951834 }, 2000));
  const snap = tracker.snapshot({ now: 3000 });
  assert.equal(snap.identity.objectId, '951834');
  assert.equal(snap.identity.name, 'HiT0ky');
  assert.equal(snap.identity.auto, true);
  assert.equal(snap.dps.encounter.rows[0].isLocal, true);
  assert.equal(snap.dps.encounter.rows[0].name, 'HiT0ky');
});

test('looter nicknames never override known identity or mobs and ignore split initiators', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 300, 1: 5, 14: 1000 }, 10));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 100, 1: 'Chest', 2: 'Ally', 4: 1841, 5: 1 }, 100));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 300, 1: 'Chest', 2: 'Ally', 4: 1841, 5: 1 }, 110));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 200, 1: 'Chest', 2: 'Ally', 4: 1841, 5: 1 }, 120));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 201, 1: 'Chest', 2: 'Ally', 4: 1841, 5: 1 }, 130));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 201, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 140));
  assert.equal(tracker.entityName('100'), 'Hero');
  assert.equal(tracker.entityName('300'), 'Моб #300');
  assert.equal(tracker.entities.get('300').kind, 'mob');
  assert.equal(tracker.entityName('200'), 'Ally');
  assert.equal(tracker.entityName('201'), '#201');
  assert.equal(tracker.snapshot({ now: 200 }).partyKnown, false);
});

test('marks former party members and excludes them from the party meter', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const allyGuid = guid(0x22);
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid]), 9: ['Ally'] }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 11));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 200 }, 1000));
  assert.equal(tracker.snapshot({ now: 1500 }).dps.encounter.rows[0].isParty, true);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 1: allyGuid }, 1600));
  assert.equal(tracker.snapshot({ now: 1700 }).dps.encounter, null);

  tracker.setIdentity({ name: 'Me', objectId: 400 });
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 200 }, 1800));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -15, 6: 400 }, 2000));
  const rows = tracker.snapshot({ now: 2100 }).dps.encounter.rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Me');
  assert.equal(rows[0].isLocal, true);
  assert.equal(tracker.snapshot({ now: 2100 }).dps.encounter.totalDamage, 15);
});

test('meter keeps only current party rows and prunes former members and their damage taken', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const allyGuid = guid(0x22);
  const mateGuid = guid(0x44);
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid, mateGuid]), 9: ['Ally', 'Mate'] }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 11));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Mate', 7: mateGuid }, 12));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 200 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 300 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 100 }, 1200));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 200, 2: -15, 6: 900 }, 1300));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -10, 6: 900 }, 1400));
  let enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  assert.equal(enc.totalDamage, 90);
  assert.equal(enc.taken, 25);
  assert.deepEqual(enc.rows.map(row => row.name), ['Ally', 'Mate', 'Hero']);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 1: allyGuid }, 1600));
  enc = tracker.snapshot({ now: 1700 }).dps.encounter;
  assert.equal(enc.totalDamage, 50);
  assert.equal(enc.taken, 10);
  assert.deepEqual(enc.rows.map(row => row.name), ['Mate', 'Hero']);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 200 }, 1800));
  assert.equal(tracker.snapshot({ now: 1900 }).dps.encounter.totalDamage, 50);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 1: allyGuid, 2: 'Ally' }, 2000));
  enc = tracker.snapshot({ now: 2100 }).dps.encounter;
  assert.equal(enc.totalDamage, 50);
  assert.equal(enc.rows.some(row => row.name === 'Ally'), false);
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -5, 6: 200 }, 2200));
  enc = tracker.snapshot({ now: 2300 }).dps.encounter;
  assert.equal(enc.rows.find(row => row.name === 'Ally').damage, 5);
  assert.equal(enc.totalDamage, 55);

  tracker.handleMessage(ev(EVENTS.PARTY_DISBANDED, {}, 2400));
  enc = tracker.snapshot({ now: 2500 }).dps.encounter;
  assert.deepEqual(enc.rows.map(row => row.name), ['Hero']);
  assert.equal(enc.totalDamage, 20);
});

test('resolves nicknames from Died and KilledPlayer events and refreshes meter rows', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 9: ['AllyNick', 'MateNick'] }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -80, 6: 48059 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 48047 }, 1100));
  assert.equal(tracker.snapshot({ now: 1500 }).dps.encounter, null);

  tracker.handleMessage(ev(EVENTS.DIED, { 1: 48059, 2: 'AllyNick', 3: 'GuildA', 9: 100, 10: 'Hero', 17: true }, 1200));
  tracker.handleMessage(ev(EVENTS.KILLED_PLAYER, { 0: 100, 1: 48047, 2: 'MateNick' }, 1250));
  let enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  const ally = enc.rows.find(r => r.id === '48059');
  const mate = enc.rows.find(r => r.id === '48047');
  assert.equal(ally.name, 'AllyNick');
  assert.equal(ally.guild, 'GuildA');
  assert.equal(ally.kind, 'player');
  assert.equal(ally.isParty, true);
  assert.equal(mate.name, 'MateNick');
  assert.equal(mate.kind, 'player');
  assert.equal(mate.isParty, true);

  const later = tracker.snapshot({ now: 12000 });
  assert.equal(later.dps.encounter.active, false);
  assert.deepEqual(later.dps.encounter.rows.map(r => r.name), ['AllyNick', 'MateNick']);
});

test('learns nicknames from KnockedDown events and never treats mob names as players', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 9: ['AllyNick'] }, 20));
  tracker.handleMessage(ev(EVENTS.KNOCKED_DOWN, {
    0: 48059, 1: 36250256, 2: 55555, 3: '@MOB_ARCANE_CRYSTALBEETLE_VETERAN_BOSS', 4: 48059, 5: 'AllyNick'
  }, 1000));
  tracker.handleMessage(ev(EVENTS.DIED, {
    1: 49106, 2: '@MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS', 3: '', 9: 100, 10: '@MOB_ARCANE_CRYSTALCOBRA_VETERAN_BOSS', 11: ''
  }, 1010));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -80, 6: 48059 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 49106 }, 1150));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 55555 }, 1180));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -25, 6: 55555 }, 1300));

  const enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  assert.equal(enc.totalDamage, 80);
  assert.deepEqual(enc.rows.map(r => r.name), ['AllyNick']);
  assert.equal(enc.rows[0].kind, 'player');
  assert.equal(enc.rows[0].isParty, true);
  assert.equal(tracker.entities.get('49106').kind, 'mob');
  assert.equal(tracker.entities.get('55555').kind, 'mob');
  assert.equal(tracker.entities.get('100').kind, 'player');
});

test('keeps the meter across cluster changes and merges rows by identity until manual reset', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 100));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: guid(0x22) }, 110));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [guid(0x22)], 9: ['Ally'] }, 120));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -25, 6: 200 }, 2000));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 2100));

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -15, 6: 100 }, 40000));
  let snap = tracker.snapshot({ now: 49000 });
  assert.ok(snap.dps.encounter);
  assert.equal(snap.dps.encounter.active, false);
  assert.equal(snap.dps.encounter.totalDamage, 90);
  assert.equal(snap.dps.encounter.elapsedMs, 1000);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 49500));
  snap = tracker.snapshot({ now: 49500 });
  assert.ok(snap.dps.encounter);
  assert.equal(snap.dps.encounter.totalDamage, 90);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 777, 1: heroGuid, 2: 'Hero' }, 50000));
  snap = tracker.snapshot({ now: 50000 });
  assert.ok(snap.dps.encounter);
  assert.equal(snap.dps.encounter.totalDamage, 90);
  assert.equal(snap.identity.objectId, '777');
  assert.equal(snap.identity.name, 'Hero');
  assert.equal(snap.entities, 1);
  assert.equal(snap.loot.totalEvents, 1);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 777 }, 51000));
  snap = tracker.snapshot({ now: 51500 });
  assert.equal(snap.dps.encounter.totalDamage, 100);
  assert.equal(snap.dps.encounter.rows.length, 2);
  assert.equal(snap.dps.encounter.rows.find(r => r.isLocal).damage, 75);

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 888, 1: 'Hero', 7: heroGuid }, 52000));
  snap = tracker.snapshot({ now: 52000 });
  assert.ok(snap.dps.encounter);
  assert.equal(snap.dps.encounter.totalDamage, 100);
  assert.equal(snap.identity.objectId, '888');
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -5, 6: 888 }, 52500));
  snap = tracker.snapshot({ now: 52600 });
  assert.equal(snap.dps.encounter.totalDamage, 105);
  assert.equal(snap.dps.encounter.rows.length, 2);
  assert.equal(snap.dps.encounter.rows.find(r => r.isLocal).id, '888');
  assert.equal(snap.dps.encounter.rows.find(r => r.isLocal).damage, 80);

  tracker.reset('dps');
  snap = tracker.snapshot({ now: 52700 });
  assert.equal(snap.dps.encounter, null);
  assert.equal(snap.identity.objectId, '888');
});

test('keeps damage taken across cluster changes when local and party ids change', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 40));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 100 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -30, 6: 900 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 200, 2: -20, 6: 900 }, 1200));
  let enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  assert.equal(enc.taken, 50);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 777, 1: heroGuid, 2: 'Hero' }, 2000));
  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([heroGuid, allyGuid]), 1: [777, 301], 2: ['Hero', 'Ally']
  }, 2100));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 2150));
  enc = tracker.snapshot({ now: 2180 }).dps.encounter;
  assert.equal(enc.taken, 50);
  assert.equal(enc.totalDamage, 100);
  assert.equal(enc.rows.find(row => row.isLocal).id, '777');

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 301, 2: -25, 6: 900 }, 2200));
  enc = tracker.snapshot({ now: 2250 }).dps.encounter;
  assert.equal(enc.taken, 75);
});

test('counts damage taken by party members right after a cluster change', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 40));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 1000));

  tracker.handleMessage(resp(OPS.JOIN, { 0: 777, 1: heroGuid, 2: 'Hero' }, 2000));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 2050));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 301, 2: -30, 6: 900 }, 2100));
  let enc = tracker.snapshot({ now: 2150 }).dps.encounter;
  assert.equal(enc.taken, 0);

  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([heroGuid, allyGuid]), 1: [777, 301], 2: ['Hero', 'Ally']
  }, 2200));
  enc = tracker.snapshot({ now: 2250 }).dps.encounter;
  assert.equal(enc.taken, 30);
  assert.equal(tracker.pendingTaken.size, 0);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 301, 2: -20, 6: 900 }, 2300));
  enc = tracker.snapshot({ now: 2350 }).dps.encounter;
  assert.equal(enc.taken, 50);
  enc = tracker.snapshot({ now: 2400 }).dps.encounter;
  assert.equal(enc.taken, 50);
});

test('reused object ids after a cluster change do not merge damage between players', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  const intruderGuid = guid(0x33);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 200 }, 1000));

  tracker.handleMessage(resp(OPS.JOIN, { 0: 777, 1: heroGuid, 2: 'Hero' }, 2000));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 0: 200, 1: intruderGuid, 2: 'Intruder' }, 2050));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 200 }, 2100));
  const enc = tracker.snapshot({ now: 2150 }).dps.encounter;
  const ally = enc.rows.find(row => row.name === 'Ally');
  const intruder = enc.rows.find(row => row.name === 'Intruder');
  assert.ok(ally);
  assert.ok(intruder);
  assert.equal(ally.damage, 50);
  assert.equal(intruder.damage, 40);
  assert.equal(enc.totalDamage, 90);
  assert.equal(enc.rows.length, 2);
});

test('reused object ids in the same cluster do not merge damage between players with different guids', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  const intruderGuid = guid(0x33);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([allyGuid, intruderGuid]), 9: ['Ally', 'Intruder']
  }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 40));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 200 }, 1000));

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Intruder', 7: intruderGuid }, 1050));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 200 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -30, 6: 900 }, 1150));

  const enc = tracker.snapshot({ now: 1200 }).dps.encounter;
  const ally = enc.rows.find(row => row.name === 'Ally');
  const intruder = enc.rows.find(row => row.name === 'Intruder');
  assert.ok(ally);
  assert.ok(intruder);
  assert.equal(ally.damage, 50);
  assert.equal(intruder.damage, 40);
  assert.equal(enc.totalDamage, 90);
  assert.equal(enc.taken, 30);
  assert.equal(enc.rows.length, 2);
});

test('removing a party member drops only their damage and damage taken', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  const mateGuid = guid(0x44);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid, mateGuid]), 9: ['Ally', 'Mate'] }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Mate', 7: mateGuid }, 40));
  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 14: 1000 }, 50));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 200 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 300 }, 1200));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -10, 6: 900 }, 1300));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 200, 2: -20, 6: 900 }, 1400));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 300, 2: -5, 6: 900 }, 1500));
  let enc = tracker.snapshot({ now: 1600 }).dps.encounter;
  assert.equal(enc.totalDamage, 120);
  assert.equal(enc.taken, 35);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_LEFT, { 0: 200, 1: allyGuid }, 1700));
  enc = tracker.snapshot({ now: 1800 }).dps.encounter;
  assert.equal(enc.totalDamage, 80);
  assert.equal(enc.taken, 15);
  assert.deepEqual(enc.rows.map(row => row.name), ['Hero', 'Mate']);
  assert.equal(enc.rows.find(row => row.isLocal).damage, 50);
  assert.equal(enc.rows.find(row => row.name === 'Mate').damage, 30);
});

test('counts self-healing for local and party without double counting', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [allyGuid], 9: ['Ally'] }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid }, 30));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: 40, 6: 100 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 200, 2: 35, 6: 200 }, 1100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: 10, 6: 200 }, 1200));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 100, 2: -10, 6: 100 }, 1300));
  const enc = tracker.snapshot({ now: 1400 }).dps.encounter;
  assert.equal(enc.totalHealing, 85);
  assert.equal(enc.totalDamage, 0);
  assert.equal(enc.taken, 0);
  assert.equal(enc.rows.find(row => row.isLocal).healing, 40);
  assert.equal(enc.rows.find(row => row.name === 'Ally').healing, 45);
});

test('updates earlier entities and meter rows when party or guid names arrive later', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const allyGuid = guid(0x22);
  const mateGuid = guid(0x44);
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'PA', 7: allyGuid }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 210, 1: '', 7: mateGuid }, 11));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 200 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 210 }, 1100));
  assert.equal(tracker.snapshot({ now: 1500 }).dps.encounter, null);

  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid, mateGuid]), 9: ['Ally', 'Mate'] }, 1200));
  let enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  assert.equal(enc, null);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 200 }, 1600));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 210 }, 1700));
  enc = tracker.snapshot({ now: 1800 }).dps.encounter;
  assert.deepEqual(enc.rows.map(r => r.name), ['Ally', 'Mate']);
  assert.equal(enc.rows.every(r => r.isParty), true);
  assert.equal(enc.totalDamage, 50);

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 1: guid(0x55), 2: 'Newbie' }, 1900));
  const snap = tracker.snapshot({ now: 20000 });
  assert.equal(snap.dps.encounter.rows[0].name, 'Ally');
  assert.ok(snap.party.includes('Newbie'));
});

test('binds local character by nickname typed manually and links its guid', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  tracker.setIdentity({ name: 'hit0ky' });
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([heroGuid, allyGuid]), 9: ['Hit0ky', 'Ally'] }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 500, 1: 'Hit0ky', 7: heroGuid }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 600, 1: 'Ally', 7: allyGuid }, 21));
  let snap = tracker.snapshot({ now: 30 });
  assert.equal(snap.identity.objectId, '500');
  assert.equal(snap.identity.name, 'Hit0ky');
  assert.equal(snap.identity.auto, false);

  tracker.handleMessage(ev(EVENTS.NEW_MOB, { 0: 900, 1: 5, 13: 1000, 14: 1000 }, 500));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 600, 2: -25, 6: 500 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 500, 2: -40, 6: 900 }, 1100));
  const enc = tracker.snapshot({ now: 1500 }).dps.encounter;
  assert.equal(enc.rows.length, 1);
  assert.equal(enc.rows[0].isLocal, true);
  assert.equal(enc.rows[0].name, 'Hit0ky');
  assert.equal(enc.rows[0].damage, 25);
  assert.equal(enc.taken, 65);
});

test('exports and imports known nicknames across capture sessions', () => {
  const first = new AlbionTracker({ now: () => 100 });
  const heroGuid = guid(0x11);
  const allyGuid = guid(0x22);
  first.handleMessage(resp(OPS.JOIN, { 0: 100, 1: heroGuid, 2: 'Hero', 58: 'GuildH' }, 5));
  first.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'Ally', 7: allyGuid, 8: 'GuildA' }, 10));
  first.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: Buffer.concat([allyGuid]), 9: ['Ally'] }, 11));
  const cache = JSON.parse(JSON.stringify(first.exportNames()));
  assert.equal(cache.version, 3);
  assert.equal(cache.entities['200'].name, 'Ally');
  assert.equal(cache.entities['200'].guid, allyGuid.toString('hex'));
  assert.equal(cache.guids[allyGuid.toString('hex')], 'Ally');
  assert.equal(cache.party, undefined);
  assert.equal(cache.local.objectId, '100');
  assert.equal(cache.local.autoName, 'Hero');
  assert.equal(cache.local.guid, heroGuid.toString('hex'));

  const second = new AlbionTracker({ now: () => 200 });
  second.importNames(cache);
  const restored = second.snapshot({ now: 250 });
  assert.equal(restored.identity.name, 'Hero');
  assert.equal(restored.identity.objectId, '100');
  assert.equal(restored.identity.auto, true);
  assert.equal(restored.partyKnown, false);
  assert.equal(restored.party.includes('Ally'), false);
  second.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -45, 6: 200 }, 1000));
  assert.equal(second.snapshot({ now: 1500 }).dps.encounter, null);
  second.handleMessage(ev(EVENTS.PARTY_PLAYER_JOINED, { 1: allyGuid, 2: 'Ally' }, 1100));
  second.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 200 }, 1200));
  const row = second.snapshot({ now: 1500 }).dps.encounter.rows[0];
  assert.equal(row.name, 'Ally');
  assert.equal(row.guild, 'GuildA');
  assert.equal(row.kind, 'player');
  assert.equal(row.isParty, true);
  assert.equal(row.damage, 30);
  second.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 100 }, 1201));
  const localRow = second.snapshot({ now: 1500 }).dps.encounter.rows.find(r => r.id === '100');
  assert.equal(localRow.isLocal, true);
  assert.equal(localRow.name, 'Hero');
});

test('tracks equipped weapons from character equipment, casts and party equipment', () => {
  const itemIndex = {
    6847: 'T7_2H_DEMONICSTAFF@4',
    777: 'T8_MAIN_SWORD@1',
    3636: 'T6_ARMOR_PLATE_SET3@2',
    2148: 'T7_OFF_SPIKEDSHIELD_MORGANA@4'
  };
  const tracker = new AlbionTracker({ now: () => 0, itemIndex });
  const heroGuid = guid(0x11);
  const mateGuid = guid(0x22);
  const allyGuid = guid(0x23);
  const mateBGuid = guid(0x24);
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, {
    0: 100, 1: 'Hero', 7: heroGuid, 40: [6847, 2148, 3636, 0, 0, 0, 0, 0, 0, 0]
  }, 10));
  tracker.setIdentity({ name: 'Hero', objectId: 100 });
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 200, 1: 'MateA', 7: allyGuid }, 11));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 201, 1: 'MateB', 7: mateBGuid }, 12));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([allyGuid, mateBGuid, mateGuid]), 9: ['MateA', 'MateB', 'Mate']
  }, 13));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 1000));
  let rows = tracker.snapshot({ now: 1500 }).dps.encounter.rows;
  assert.equal(rows.find(row => row.id === '100').weaponId, 'T7_2H_DEMONICSTAFF@4');

  tracker.handleMessage(ev(EVENTS.CHARACTER_EQUIPMENT_CHANGED, {
    0: 100, 2: [777, 2148, 3636, 0, 0, 0, 0, 0, 0, 0]
  }, 1100));
  rows = tracker.snapshot({ now: 1500 }).dps.encounter.rows;
  assert.equal(rows.find(row => row.id === '100').weaponId, 'T8_MAIN_SWORD@1');

  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 200, 5: 999, 6: 777 }, 1200));
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 200, 5: 998, 6: 3636 }, 1210));
  tracker.handleMessage(ev(EVENTS.CHARACTER_EQUIPMENT_CHANGED, {
    0: 201, 2: [6847, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }, 1220));
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 300, 1: 'Mate', 7: mateGuid }, 1300));
  tracker.handleMessage(ev(EVENTS.PARTY_MEMBER_EQUIPMENT, {
    0: mateGuid, 2: [777, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }, 1400));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -20, 6: 200 }, 1500));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -15, 6: 201 }, 1600));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 300 }, 1700));
  rows = tracker.snapshot({ now: 2000 }).dps.encounter.rows;
  assert.equal(rows.find(row => row.id === '200').weaponId, 'T8_MAIN_SWORD@1');
  assert.equal(rows.find(row => row.id === '201').weaponId, 'T7_2H_DEMONICSTAFF@4');
  assert.equal(rows.find(row => row.id === '300').weaponId, 'T8_MAIN_SWORD@1');

  const cache = JSON.parse(JSON.stringify(tracker.exportNames()));
  assert.equal(cache.weapons[heroGuid.toString('hex')], 777);
  assert.equal(cache.weapons[mateGuid.toString('hex')], 777);
  assert.equal(cache.entities['300'].weapon, 777);
  const restored = new AlbionTracker({ now: () => 0, itemIndex });
  restored.importNames(cache);
  assert.equal(restored.entities.get('300').weaponId, 'T8_MAIN_SWORD@1');
  restored.handleMessage(ev(EVENTS.PARTY_JOINED, { 8: [mateGuid], 9: ['Mate'] }, 50));
  restored.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 500, 1: 'Mate', 7: mateGuid }, 100));
  restored.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 500 }, 200));
  const restoredRow = restored.snapshot({ now: 300 }).dps.encounter.rows.find(row => row.id === '500');
  assert.equal(restoredRow.weaponId, 'T8_MAIN_SWORD@1');
});

test('maps aligned party object ids from party on cluster joined and applies updates', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  const otherGuid = guid(0x33);
  const knownGuid = guid(0x44);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 62300, 1: localGuid, 2: 'Local' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([localGuid, mateGuid]), 1: [62300, 62359], 2: ['Local', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -40, 6: 62359 }, 100));
  let snap = tracker.snapshot({ now: 200 });
  assert.equal(snap.dps.encounter.rows[0].name, 'Mate');
  assert.equal(snap.dps.encounter.rows[0].isParty, true);
  assert.ok(snap.party.includes('Mate'));

  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([otherGuid]), 1: [999], 2: ['Other']
  }, 300));
  assert.equal(tracker.entities.get('999'), undefined);

  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 7777, 1: 'Known', 7: knownGuid }, 350));
  tracker.handleMessage(ev(EVENTS.PARTY_ON_CLUSTER_JOINED, {
    0: Buffer.concat([knownGuid, otherGuid]), 1: [7777, 8888], 2: ['Known', 'Other']
  }, 360));
  assert.equal(tracker.entities.get('8888').name, 'Other');
  assert.equal(tracker.entities.get('8888').guid, otherGuid.toString('hex'));

  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_UPDATED, { 0: 1, 1: mateGuid, 2: 'MateRenamed' }, 400));
  snap = tracker.snapshot({ now: 500 });
  assert.equal(snap.dps.encounter.rows.find(row => row.id === '62359').name, 'MateRenamed');
  assert.ok(snap.party.includes('MateRenamed'));
  assert.ok(!snap.party.includes('Mate'));
});

test('accepts live PartyPlayerUpdated layout without renaming unrelated entities', () => {
  const itemIndex = { 7411: 'T4_2H_ARCANESTAFF@4' };
  const tracker = new AlbionTracker({ now: () => 0, itemIndex });
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 761, 5: 999, 6: 7411 }, 100));
  tracker.handleMessage(ev(EVENTS.PARTY_PLAYER_UPDATED, { 0: 'Mate', 1: true, 3: 5 }, 200));
  assert.equal(tracker.entities.get('761').name, '');
  assert.ok(tracker.snapshot({ now: 300 }).party.includes('Mate'));
});

test('resolves an unknown party row by cached weapon match on cast', () => {
  const itemIndex = { 7411: 'T4_2H_ARCANESTAFF@4' };
  const tracker = new AlbionTracker({ now: () => 1000, itemIndex });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  const otherGuid = guid(0x33);
  tracker.importNames({ weapons: { [mateGuid.toString('hex')]: 7411 } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 853, 1: localGuid, 2: 'HiT0ky' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateGuid, otherGuid]), 9: ['HiT0ky', 'IIIAKALPOJIZNI', 'Other']
  }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 761 }, 1000));
  assert.equal(tracker.snapshot({ now: 1100 }).dps.encounter, null);
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 761, 5: 999, 6: 7411 }, 1150));
  let row = tracker.snapshot({ now: 1200 }).dps.encounter.rows[0];
  assert.equal(row.name, 'IIIAKALPOJIZNI');
  assert.equal(row.isParty, true);
  assert.equal(row.kind, 'player');
  assert.equal(row.weaponId, 'T4_2H_ARCANESTAFF@4');
  assert.equal(tracker.entities.get('761').guid, mateGuid.toString('hex'));
  const cache = tracker.exportNames();
  assert.equal(cache.entities['761'].guid, mateGuid.toString('hex'));
  assert.equal(cache.weapons[mateGuid.toString('hex')], 7411);
});

test('resolves an unknown party row when party equipment arrives after a cast', () => {
  const itemIndex = { 7411: 'T4_2H_ARCANESTAFF@4' };
  const tracker = new AlbionTracker({ now: () => 0, itemIndex });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 853, 1: localGuid, 2: 'HiT0ky' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateGuid]), 9: ['HiT0ky', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 761 }, 1000));
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 761, 5: 999, 6: 7411 }, 1100));
  assert.equal(tracker.snapshot({ now: 1150 }).dps.encounter, null);
  const gear = [7411, 201, 202, 203, 204, 205, 206, 207, 208, 209];
  tracker.handleMessage(ev(EVENTS.PARTY_MEMBER_EQUIPMENT, { 0: mateGuid, 2: gear }, 1200));
  let row = tracker.snapshot({ now: 1250 }).dps.encounter.rows[0];
  assert.equal(row.name, 'Mate');
  assert.equal(row.isParty, true);
  assert.equal(row.kind, 'player');
  assert.equal(tracker.entities.get('761').guid, mateGuid.toString('hex'));
  const cache = tracker.exportNames();
  assert.equal(cache.weapons[mateGuid.toString('hex')], 7411);
  assert.deepEqual(cache.gears[mateGuid.toString('hex')], gear);
});

test('distinguishes party members by full equipment when weapons are identical', () => {
  const itemIndex = { 7411: 'T4_2H_ARCANESTAFF@4' };
  const tracker = new AlbionTracker({ now: () => 0, itemIndex });
  const localGuid = guid(0x11);
  const mateAGuid = guid(0x22);
  const mateBGuid = guid(0x33);
  const gearA = [7411, 101, 102, 103, 104, 105, 106, 107, 108, 109];
  const gearB = [7411, 201, 202, 203, 204, 205, 206, 207, 208, 209];
  tracker.handleMessage(resp(OPS.JOIN, { 0: 853, 1: localGuid, 2: 'HiT0ky' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateAGuid, mateBGuid]), 9: ['HiT0ky', 'MateA', 'MateB']
  }, 20));
  tracker.handleMessage(ev(EVENTS.PARTY_MEMBER_EQUIPMENT, { 0: mateAGuid, 2: gearA }, 100));
  tracker.handleMessage(ev(EVENTS.PARTY_MEMBER_EQUIPMENT, { 0: mateBGuid, 2: gearB }, 110));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 701 }, 200));
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 701, 5: 999, 6: 7411 }, 210));
  assert.equal(tracker.snapshot({ now: 300 }).dps.encounter, null);
  assert.equal(tracker.entities.get('701').guid, '');

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 700 }, 500));
  tracker.handleMessage(ev(EVENTS.CHARACTER_EQUIPMENT_CHANGED, { 0: 700, 2: gearA }, 600));
  let row = tracker.snapshot({ now: 700 }).dps.encounter.rows.find(r => r.id === '700');
  assert.equal(row.name, 'MateA');
  assert.equal(row.isParty, true);
  assert.equal(tracker.entities.get('700').guid, mateAGuid.toString('hex'));
  assert.equal(tracker.snapshot({ now: 700 }).dps.encounter.rows.some(r => r.id === '701'), false);

  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 701, 5: 999, 6: 7411 }, 800));
  row = tracker.snapshot({ now: 900 }).dps.encounter.rows.find(r => r.id === '701');
  assert.equal(row.name, 'MateB');
  assert.equal(row.isParty, true);
  assert.equal(tracker.entities.get('701').guid, mateBGuid.toString('hex'));
});

test('maps chat speakers to party members and resolves unknown rows', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: localGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateGuid]), 9: ['Hero', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 48059 }, 1000));
  assert.equal(tracker.snapshot({ now: 1100 }).dps.encounter, null);
  tracker.handleMessage(ev(EVENTS.CHAT_SAY, { 0: 'Mate', 1: 'pull', 4: 48059, 5: mateGuid }, 1200));
  const row = tracker.snapshot({ now: 1300 }).dps.encounter.rows[0];
  assert.equal(row.name, 'Mate');
  assert.equal(row.kind, 'player');
  assert.equal(row.isParty, true);
  assert.equal(tracker.entities.get('48059').guid, mateGuid.toString('hex'));
});

test('authoritative character announcements override heuristic weapon bindings', () => {
  const itemIndex = { 7411: 'T4_2H_ARCANESTAFF@4' };
  const tracker = new AlbionTracker({ now: () => 0, itemIndex });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  const enemyGuid = guid(0x33);
  tracker.importNames({ weapons: { [mateGuid.toString('hex')]: 7411 } });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 853, 1: localGuid, 2: 'HiT0ky' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateGuid]), 9: ['HiT0ky', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.CAST_START, { 0: 761, 5: 999, 6: 7411 }, 100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -100, 6: 761 }, 1000));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -10, 6: 853 }, 1050));
  assert.equal(tracker.entities.get('761').name, 'Mate');
  tracker.handleMessage(ev(EVENTS.NEW_CHARACTER, { 0: 761, 1: 'Enemy', 7: enemyGuid }, 1100));
  const snap = tracker.snapshot({ now: 1200 });
  assert.equal(snap.dps.encounter.rows.length, 2);
  const localRow = snap.dps.encounter.rows.find(row => row.isLocal);
  const mateRow = snap.dps.encounter.rows.find(row => row.name === 'Mate');
  assert.equal(localRow.name, 'HiT0ky');
  assert.equal(localRow.damage, 10);
  assert.ok(mateRow);
  assert.equal(mateRow.damage, 100);
  assert.equal(tracker.entities.get('761').name, 'Enemy');
  assert.equal(tracker.entities.get('761').guid, enemyGuid.toString('hex'));
});

test('repairs cached party entities without guid on import', () => {
  const mateGuid = guid(0x22);
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.importNames({
    entities: { 761: { name: 'IIIAKALPOJIZNI', guid: '', kind: 'player', weapon: 7411, at: 1 } },
    guids: { [mateGuid.toString('hex')]: 'IIIAKALPOJIZNI' },
    weapons: { [mateGuid.toString('hex')]: 7411 },
    party: { guids: [mateGuid.toString('hex')], names: ['IIIAKALPOJIZNI'] }
  });
  const entity = tracker.entities.get('761');
  assert.equal(entity.guid, mateGuid.toString('hex'));
  assert.equal(entity.name, 'IIIAKALPOJIZNI');
});

test('assigns an unknown meter row to a party member by name', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  const localGuid = guid(0x11);
  const mateGuid = guid(0x22);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: localGuid, 2: 'Hero' }, 10));
  tracker.handleMessage(ev(EVENTS.PARTY_JOINED, {
    8: Buffer.concat([localGuid, mateGuid]), 9: ['Hero', 'Mate']
  }, 20));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 48059 }, 1000));
  assert.equal(tracker.snapshot({ now: 1500 }).dps.encounter, null);

  assert.equal(tracker.assignPlayer({ objectId: '48059', name: 'Stranger' }), false);
  assert.equal(tracker.snapshot({ now: 1500 }).dps.encounter, null);
  assert.equal(tracker.assignPlayer({ objectId: '48059', name: 'Mate' }), true);
  let row = tracker.snapshot({ now: 1500 }).dps.encounter.rows[0];
  assert.equal(row.name, 'Mate');
  assert.equal(row.isParty, true);
  assert.equal(row.kind, 'player');
  assert.equal(tracker.entities.get('48059').guid, mateGuid.toString('hex'));
  assert.equal(tracker.assignPlayer({ objectId: '0', name: 'Mate' }), false);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -30, 6: 48060 }, 1100));
  assert.equal(tracker.assignPlayer({ objectId: '48060', name: 'Hero' }), true);
  const snap = tracker.snapshot({ now: 1500 });
  const selfRow = snap.dps.encounter.rows.find(row => row.id === '48060');
  assert.equal(selfRow.name, 'Hero');
  assert.equal(selfRow.isLocal, true);
  assert.equal(snap.identity.objectId, '48060');
});

test('reset scopes clear only the requested data and keep identity', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 100));
  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -50, 6: 100 }, 1000));

  tracker.reset('loot');
  let snap = tracker.snapshot({ now: 1500 });
  assert.equal(snap.loot.totalEvents, 0);
  assert.equal(snap.loot.rows.length, 0);
  assert.equal(snap.loot.totals.length, 0);
  assert.ok(snap.dps.encounter);

  tracker.handleMessage(ev(EVENTS.HEALTH_UPDATE, { 0: 900, 2: -25, 6: 100 }, 1200));
  assert.equal(tracker.snapshot({ now: 1300 }).dps.encounter.totalDamage, 75);
  tracker.reset('dps');
  snap = tracker.snapshot({ now: 1400 });
  assert.equal(snap.dps.encounter, null);
  assert.equal(snap.identity.name, 'Hero');

  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 5000));
  tracker.reset('unknown');
  snap = tracker.snapshot({ now: 6000 });
  assert.equal(snap.loot.totalEvents, 1);

  tracker.reset('all');
  snap = tracker.snapshot({ now: 7000 });
  assert.equal(snap.loot.totalEvents, 0);
  assert.equal(snap.identity.name, 'Hero');
});

test('tracks PvE fame, fame credits, might and favor from live events', () => {
  const tracker = new AlbionTracker({ now: () => 0 });
  assert.deepEqual(tracker.snapshot({ now: 1 }).stats, { pveFame: 0, fameCredits: 0, might: 0, favor: 0, lastAt: 0 });

  tracker.handleMessage(ev(EVENTS.UPDATE_FAME, { 1: 9999990000, 2: 10000000, 5: true, 10: 2500000 }, 100));
  let snap = tracker.snapshot({ now: 100 });
  assert.equal(snap.stats.pveFame, 1750);
  assert.equal(snap.stats.lastAt, 100);

  tracker.handleMessage(ev(EVENTS.UPDATE_FAME, { 2: 0, 10: [10000] }, 200));
  tracker.handleMessage(ev(EVENTS.UPDATE_FAME, { 2: 'bad', 5: false, 10: 10000 }, 210));
  assert.equal(tracker.snapshot({ now: 210 }).stats.pveFame, 1751);
  assert.equal(tracker.snapshot({ now: 210 }).stats.lastAt, 210);

  tracker.handleMessage(ev(EVENTS.UPDATE_RESPEC_POINTS, { 0: [0], 2: 5000000, 3: 1000000 }, 300));
  snap = tracker.snapshot({ now: 300 });
  assert.equal(snap.stats.fameCredits, 500);
  assert.equal(snap.stats.lastAt, 300);

  tracker.handleMessage(ev(EVENTS.MIGHT_AND_FAVOR, { 1: 90000, 2: 0, 3: 0, 4: 100000, 5: 0, 6: 0, 7: 100000 }, 400));
  tracker.handleMessage(ev(EVENTS.MIGHT_AND_FAVOR, { 0: 30000, 3: 60000 }, 500));
  tracker.handleMessage(ev(EVENTS.MIGHT_AND_FAVOR, { 1: 0, 4: 0 }, 600));
  snap = tracker.snapshot({ now: 600 });
  assert.equal(snap.stats.might, 12);
  assert.equal(snap.stats.favor, 16);
  assert.equal(snap.stats.lastAt, 500);

  assert.equal(snap.loot.totalEvents, 0);
  assert.equal(snap.loot.silver, undefined);
});

test('stats trackers use the real wire event codes', () => {
  assert.equal(EVENTS.UPDATE_FAME, 82);
  assert.equal(EVENTS.UPDATE_RESPEC_POINTS, 84);
  assert.equal(EVENTS.MIGHT_AND_FAVOR, 496);

  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.handleMessage(ev(82, { 1: 100000000, 2: 10000000, 5: true, 10: 2500000 }, 100));
  tracker.handleMessage(ev(84, { 0: [0, 50000000], 2: 2000000, 3: 300000 }, 200));
  tracker.handleMessage(ev(496, { 1: 90000, 2: 0, 3: 0, 4: 100000, 5: 0, 6: 0, 7: 100000 }, 300));
  let snap = tracker.snapshot({ now: 300 });
  assert.equal(snap.stats.pveFame, 1750);
  assert.equal(snap.stats.fameCredits, 200);
  assert.equal(snap.stats.might, 9);
  assert.equal(snap.stats.favor, 10);

  tracker.handleMessage(ev(89, { 0: [0, 50000000], 2: 2000000, 3: 300000 }, 400));
  snap = tracker.snapshot({ now: 400 });
  assert.equal(snap.stats.fameCredits, 200);
  assert.equal(snap.stats.lastAt, 300);
});

test('lootSince returns new loot rows for the local character and keeps ids monotonic', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 100));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Ally', 4: 4123, 5: 2 }, 200));
  assert.deepEqual(tracker.lootSince(0).map(r => r.id), [1, 2]);
  assert.deepEqual(tracker.lootSince(0, { ownName: 'Hero' }).map(r => r.id), [1]);
  tracker.setIdentity({ name: 'Hero' });
  assert.deepEqual(tracker.lootSince(0).map(r => r.looter), ['Hero']);
  assert.deepEqual(tracker.lootSince(0, { ownOnly: false }).map(r => r.id), [1, 2]);

  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 1: 'Chest', 2: 'HERO', 4: 4123, 5: 3 }, 300));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 1: 'Chest', 2: 'Ally', 4: 1841, 5: 1 }, 400));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 4 }, 500));
  const newer = tracker.lootSince(2);
  assert.deepEqual(newer.map(r => r.id), [3, 5]);
  assert.equal(newer[0].itemId, 'T5_SWORD');
  assert.equal(newer[1].quantity, 4);
  assert.deepEqual(tracker.lootSince(0, { limit: 1 }).map(r => r.id), [5]);

  tracker.reset('loot');
  assert.deepEqual(tracker.lootSince(0), []);
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 502, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 600));
  const afterReset = tracker.lootSince(0);
  assert.equal(afterReset.length, 1);
  assert.equal(afterReset[0].id, 6);
});

test('lootFeed returns own loot rows oldest-first above a cursor', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  tracker.setIdentity({ name: 'Hero' });
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 100));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Ally', 4: 4123, 5: 2 }, 200));
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 501, 1: 'Chest', 2: 'HERO', 4: 4123, 5: 3 }, 300));
  assert.deepEqual(tracker.lootFeed(0).map(r => r.id), [1, 3]);
  assert.deepEqual(tracker.lootFeed(1).map(r => r.id), [3]);
  assert.deepEqual(tracker.lootFeed(3), []);
  assert.deepEqual(tracker.lootFeed(0, { ownOnly: false }).map(r => r.id), [1, 2, 3]);
  assert.deepEqual(tracker.lootFeed(0, { limit: 1 }).map(r => r.id), [1]);
  assert.equal(tracker.lootFeed(0)[0].itemId, 'T4_BAG');
  assert.equal(tracker.lootFeed(0)[1].quantity, 3);
  tracker.reset('loot');
  assert.deepEqual(tracker.lootFeed(0), []);
});

test('records local loot from container item moves and take-all requests', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  const interact = guid(0x44);
  const container = guid(0x55);
  const foreign = guid(0x66);
  const req = (code, params, ts) => ({ kind: 'request', code, params, timestamp: ts });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero', 54: interact }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_LOOT, { 0: 500, 3: 'Corpse' }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 900, 1: 1841, 2: 3 }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_EQUIPMENT_ITEM, { 0: 901, 1: 4123, 2: 1 }, 31));
  tracker.handleMessage(ev(EVENTS.ATTACH_ITEM_CONTAINER, { 0: 500, 1: container, 3: [0, 0, 900, 901] }, 40));

  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: container, 3: 0, 4: foreign }, 100));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: foreign, 3: 0, 4: interact }, 101));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: container, 3: 0, 4: interact }, 102));
  assert.deepEqual(tracker.lootFeed(0), []);

  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: container, 3: 0, 4: interact }, 110));
  assert.deepEqual(
    tracker.lootFeed(0).map(r => [r.looter, r.lootedFrom, r.objectId, r.itemId, r.quantity]),
    [['Hero', 'Corpse', '500', 'T4_BAG', 3]]
  );

  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: container, 3: 0, 4: interact }, 120));
  assert.equal(tracker.lootFeed(0).length, 1);

  tracker.handleMessage(req(OPS.INVENTORY_MOVE_GIVEN_ITEMS, { 0: container, 2: interact, 4: [900, 901], 5: [3, 1] }, 130));
  const snap = tracker.snapshot({ now: 140 });
  assert.deepEqual(snap.loot.rows.map(r => [r.looter, r.itemId, r.quantity]), [['Hero', 'T5_SWORD', 1], ['Hero', 'T4_BAG', 3]]);
  assert.equal(snap.loot.totalEvents, 2);
  assert.equal(snap.loot.totals.length, 2);
});

test('local loot uses chest bodies, positional slots, detach and cluster resets', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG', 4123: 'T5_SWORD' } });
  const interact = guid(0x44);
  const container = guid(0x55);
  const req = (code, params, ts) => ({ kind: 'request', code, params, timestamp: ts });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero', 54: interact }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_LOOT_CHEST, { 0: 700, 3: 'TREASURE_SOLO_UNCOMMON' }, 20));
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 91, 1: 1841, 2: 2 }, 30));
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 92, 1: 4123, 2: 1 }, 31));
  tracker.handleMessage(ev(EVENTS.ATTACH_ITEM_CONTAINER, { 0: 700, 1: container, 3: Buffer.from([0, 91, 92]) }, 40));

  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 1, 1: container, 3: 0, 4: interact }, 50));
  let feed = tracker.lootFeed(0);
  assert.deepEqual(feed.map(r => [r.looter, r.lootedFrom, r.itemId, r.quantity]), [['Hero', 'TREASURE_SOLO_UNCOMMON', 'T4_BAG', 2]]);

  tracker.handleMessage(ev(EVENTS.DETACH_ITEM_CONTAINER, { 0: container }, 60));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: container, 3: 0, 4: interact }, 70));
  assert.equal(tracker.lootFeed(0).length, 1);

  tracker.handleMessage(ev(EVENTS.ATTACH_ITEM_CONTAINER, { 0: 700, 1: container, 3: Buffer.from([0, 0, 92]) }, 80));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 2, 1: container, 3: 0, 4: interact }, 90));
  assert.deepEqual(tracker.lootFeed(0).map(r => r.itemId), ['T4_BAG', 'T5_SWORD']);

  const nextContainer = guid(0x77);
  const nextInteract = guid(0x88);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 101, 1: guid(0x12), 2: 'Hero', 54: nextInteract }, 100));
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 93, 1: 1841, 2: 1 }, 110));
  tracker.handleMessage(ev(EVENTS.ATTACH_ITEM_CONTAINER, { 0: 701, 1: nextContainer, 3: [93] }, 120));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: nextContainer, 3: 0, 4: interact }, 130));
  assert.equal(tracker.lootFeed(0).length, 2);
  tracker.handleMessage(ev(EVENTS.NEW_LOOT, { 0: 701, 3: 'Chest' }, 140));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: nextContainer, 3: 0, 4: nextInteract }, 150));
  feed = tracker.lootFeed(0);
  assert.deepEqual(feed.map(r => r.lootedFrom), ['TREASURE_SOLO_UNCOMMON', 'TREASURE_SOLO_UNCOMMON', 'Chest']);
  assert.deepEqual(tracker.lootFeed(0, { limit: 2 }).map(r => r.itemId), ['T4_BAG', 'T5_SWORD']);

  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 94, 1: 1841, 2: 1 }, 160));
  tracker.reset('loot');
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 94, 1: 1841, 2: 1 }, 170));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: nextContainer, 3: 0, 4: nextInteract }, 180));
  assert.deepEqual(tracker.lootFeed(0), []);
});

test('local loot works without a join response and requires an interact guid', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  tracker.setIdentity({ name: 'Hero' });
  const container = guid(0x55);
  const interact = guid(0x44);
  const req = (code, params, ts) => ({ kind: 'request', code, params, timestamp: ts });
  tracker.handleMessage(ev(EVENTS.NEW_LOOT, { 0: 500, 3: 'Corpse' }, 10));
  tracker.handleMessage(ev(EVENTS.NEW_SIMPLE_ITEM, { 0: 900, 1: 1841, 2: 1 }, 20));
  tracker.handleMessage(ev(EVENTS.ATTACH_ITEM_CONTAINER, { 0: 500, 1: container, 3: [900] }, 30));
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: container, 3: 0 }, 40));
  assert.deepEqual(tracker.lootFeed(0), []);
  tracker.handleMessage(req(OPS.INVENTORY_MOVE_ITEM, { 0: 0, 1: container, 3: 0, 4: interact }, 50));
  assert.deepEqual(tracker.lootFeed(0).map(r => [r.looter, r.itemId]), [['Hero', 'T4_BAG']]);
});

test('stats reset scope clears only player stats unless scope is all', () => {
  const tracker = new AlbionTracker({ now: () => 0, itemIndex: { 1841: 'T4_BAG' } });
  tracker.setIdentity({ name: 'Hero', objectId: '100' });
  tracker.handleMessage(ev(EVENTS.OTHER_GRABBED_LOOT, { 0: 500, 1: 'Chest', 2: 'Hero', 4: 1841, 5: 1 }, 100));
  tracker.handleMessage(ev(EVENTS.UPDATE_FAME, { 2: 1000000 }, 200));
  tracker.handleMessage(ev(EVENTS.UPDATE_RESPEC_POINTS, { 2: 200000 }, 300));
  tracker.handleMessage(ev(EVENTS.MIGHT_AND_FAVOR, { 1: 10000, 4: 20000 }, 400));

  tracker.reset('stats');
  let snap = tracker.snapshot({ now: 500 });
  assert.deepEqual(snap.stats, { pveFame: 0, fameCredits: 0, might: 0, favor: 0, lastAt: 0 });
  assert.equal(snap.loot.totalEvents, 1);
  assert.equal(snap.identity.name, 'Hero');

  tracker.handleMessage(ev(EVENTS.UPDATE_FAME, { 2: 1000000 }, 600));
  tracker.reset('all');
  snap = tracker.snapshot({ now: 700 });
  assert.equal(snap.stats.pveFame, 0);
  assert.equal(snap.loot.totalEvents, 0);
});

const spellData = JSON.parse(readFileSync(new URL('../src/data/spell-effects.json', import.meta.url), 'utf8'));

function packTriplets(values) {
  const bytes = Buffer.alloc(Math.ceil(values.length * 3 / 8));
  let bit = 0;
  for (const value of values) {
    for (let k = 0; k < 3; k++) {
      if ((value >> k) & 1) bytes[bit >> 3] |= 1 << (bit & 7);
      bit++;
    }
  }
  return bytes;
}

test('parses ActiveSpellEffectsUpdate triples into visible local buff timers', () => {
  assert.equal(EVENTS.ACTIVE_SPELL_EFFECTS_UPDATE, 11);
  assert.equal(packTriplets([3, 3, 3, 3, 3, 3, 3, 1, 3]).toString('hex'), 'dbb62d03');
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero' }, 10));
  tracker.handleMessage(ev(11, {
    0: 100,
    1: [1032, 549, 3],
    2: [], 3: [],
    4: [1000, 1001, 1002],
    5: Buffer.from([1, 1, 1]),
    7: Buffer.from('dbb62d03', 'hex'),
    8: [60000, 60000, 60000, 60000, 60000, 60000, 60000, 15000],
    9: Buffer.from([0]),
    10: []
  }, 100000));

  let snap = tracker.snapshot({ now: 100000 });
  assert.deepEqual(snap.buffs, [
    { id: 3, name: 'PASSIVE_AA_STACK', kind: 'buff', stacks: 1, durationMs: 15000, remainingMs: 15000, endsAt: 115000, startedAt: 100000 },
    { id: 1032, name: 'SPAWN_BUFFIMMUNITY', kind: 'buff', stacks: 1, durationMs: 60000, remainingMs: 60000, endsAt: 160000, startedAt: 100000 }
  ]);
  assert.equal(tracker.snapshot({ now: 110000 }).buffs[0].remainingMs, 5000);
  assert.deepEqual(tracker.snapshot({ now: 160000 }).buffs, []);

  tracker.handleMessage(ev(11, {
    0: 100,
    1: [1032, 3],
    2: [], 3: [],
    4: [1000, 1002],
    5: Buffer.from([2, 1]),
    7: packTriplets([3, 3, 3, 3, 3, 3, 3, 3]),
    8: [60000, 60000, 60000, 60000, 60000, 60000, 60000, 15000],
    9: Buffer.from([0])
  }, 130000));
  snap = tracker.snapshot({ now: 130000 });
  assert.deepEqual(snap.buffs, [
    { id: 3, name: 'PASSIVE_AA_STACK', kind: 'buff', stacks: 1, durationMs: 15000, remainingMs: 15000, endsAt: 145000, startedAt: 130000 },
    { id: 1032, name: 'SPAWN_BUFFIMMUNITY', kind: 'buff', stacks: 2, durationMs: 60000, remainingMs: 30000, endsAt: 160000, startedAt: 100000 }
  ]);

  tracker.handleMessage(ev(11, { 0: 100 }, 135000));
  assert.deepEqual(tracker.snapshot({ now: 135000 }).buffs, []);
});

test('buff updates handle casters, pending events, invalid entries and cluster changes', () => {
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  tracker.handleMessage(ev(11, {
    0: 100,
    1: [4081, 3],
    2: [], 3: [],
    4: [10, 11],
    5: Buffer.from([4, 1]),
    7: packTriplets([3, 3]),
    8: [20000, 15000],
    9: Buffer.from([1]),
    10: [777]
  }, 50000));
  assert.deepEqual(tracker.snapshot({ now: 50000 }).buffs, []);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero' }, 51000));
  let snap = tracker.snapshot({ now: 52000 });
  assert.deepEqual(snap.buffs, [
    { id: 3, name: 'PASSIVE_AA_STACK', kind: 'buff', stacks: 1, durationMs: 15000, remainingMs: 13000, endsAt: 65000, startedAt: 50000 },
    { id: 4081, name: 'SPRINT', kind: 'buff', stacks: 4, durationMs: 20000, remainingMs: 18000, endsAt: 70000, startedAt: 50000 }
  ]);

  tracker.handleMessage(ev(11, {
    0: 999, 1: [4081], 7: packTriplets([3]), 8: [60000], 5: Buffer.from([1])
  }, 53000));
  tracker.handleMessage(ev(11, {
    0: 100, 1: [99999], 7: packTriplets([3]), 8: [60000], 5: Buffer.from([1])
  }, 53000));
  tracker.handleMessage(ev(11, { 0: 100, 1: [4081], 8: [60000] }, 53000));
  snap = tracker.snapshot({ now: 53000 });
  assert.equal(snap.buffs.length, 2);
  assert.equal(snap.buffs[1].endsAt, 70000);

  tracker.handleMessage(ev(11, {
    0: 100,
    1: [4081, 3],
    2: [], 3: [],
    4: [20, 21],
    5: Buffer.from([1, 1]),
    7: packTriplets([3, 3]),
    8: [10000, 12000],
    9: Buffer.from([2]),
    10: [888]
  }, 60000));
  snap = tracker.snapshot({ now: 60000 });
  assert.deepEqual(snap.buffs, [
    { id: 4081, name: 'SPRINT', kind: 'buff', stacks: 1, durationMs: 10000, remainingMs: 10000, endsAt: 70000, startedAt: 60000 },
    { id: 3, name: 'PASSIVE_AA_STACK', kind: 'buff', stacks: 1, durationMs: 12000, remainingMs: 12000, endsAt: 72000, startedAt: 60000 }
  ]);

  tracker.handleMessage(ev(11, {
    0: 100,
    1: [4081, 4081],
    2: [], 3: [],
    4: [1, 2],
    5: Buffer.from([1, 1]),
    7: packTriplets([3, 3]),
    8: [5000, 20000],
    9: Buffer.from([0])
  }, 100000));
  assert.deepEqual(tracker.snapshot({ now: 100000 }).buffs.map(buff => [buff.id, buff.remainingMs]), [[4081, 20000]]);

  tracker.reset('stats');
  assert.equal(tracker.snapshot({ now: 100000 }).buffs.length, 1);
  tracker.handleMessage(resp(OPS.JOIN, { 0: 101, 1: guid(0x11), 2: 'Hero' }, 110000));
  snap = tracker.snapshot({ now: 110000 });
  assert.deepEqual(snap.buffs.map(buff => [buff.id, buff.startedAt, buff.remainingMs]), [[4081, 100000, 10000]]);

  tracker.handleMessage(ev(11, {
    0: 101, 1: [4081], 7: packTriplets([3]), 8: [10000], 5: Buffer.from([1])
  }, 115000));
  assert.equal(tracker.snapshot({ now: 115000 }).buffs.length, 1);
  tracker.reset('all');
  assert.deepEqual(tracker.snapshot({ now: 115000 }).buffs, []);
});

test('preserves buff timers across cluster re-entry when starts are omitted', () => {
  const ticks = ms => BigInt(ms) * 10000n + 621355968000000000n;
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  const food = (unit, extra, ts) => ev(11, {
    0: unit,
    1: [4273],
    2: [], 3: [],
    5: Buffer.from([1]),
    7: packTriplets([3, 3, 3]),
    8: [1800000, 1800000, 1800000],
    9: Buffer.from([0]),
    10: [],
    ...extra
  }, ts);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero' }, 10));
  tracker.handleMessage(food(100, { 4: [ticks(100000)] }, 105000));
  assert.equal(tracker.snapshot({ now: 105000 }).buffs[0].remainingMs, 1795000);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 200, 1: guid(0x11), 2: 'Hero' }, 200000));
  let snap = tracker.snapshot({ now: 200000 });
  assert.deepEqual(snap.buffs.map(buff => [buff.id, buff.startedAt, buff.remainingMs]), [[4273, 100000, 1700000]]);

  tracker.handleMessage(food(200, {}, 300000));
  snap = tracker.snapshot({ now: 300000 });
  assert.deepEqual(snap.buffs.map(buff => [buff.id, buff.startedAt, buff.remainingMs]), [[4273, 100000, 1600000]]);

  tracker.handleMessage(food(200, { 4: [ticks(400000)] }, 400000));
  snap = tracker.snapshot({ now: 400000 });
  assert.deepEqual(snap.buffs.map(buff => [buff.id, buff.startedAt, buff.remainingMs]), [[4273, 400000, 1800000]]);
});

test('reapplying food or other buffs refreshes timers and replaces old food', () => {
  const ticks = ms => BigInt(ms) * 10000n + 621355968000000000n;
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  const food = (unit, ts, startTicks) => ev(11, {
    0: unit,
    1: [4273],
    2: [], 3: [],
    ...(startTicks ? { 4: [startTicks] } : {}),
    5: Buffer.from([1]),
    7: packTriplets([3, 3, 3]),
    8: [1800000, 1800000, 1800000],
    9: Buffer.from([0]),
    10: []
  }, ts);
  const view = now => tracker.snapshot({ now }).buffs.map(buff => [buff.id, buff.startedAt, buff.remainingMs]);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero' }, 10));
  tracker.handleMessage(food(100, 100000, ticks(100000)));
  assert.deepEqual(view(105000), [[4273, 100000, 1795000]]);

  tracker.handleMessage(food(100, 200000, ticks(200000)));
  assert.deepEqual(view(205000), [[4273, 200000, 1795000]]);

  tracker.handleMessage(resp(OPS.JOIN, { 0: 200, 1: guid(0x11), 2: 'Hero' }, 250000));
  tracker.handleMessage(food(200, 300000));
  assert.deepEqual(view(300000), [[4273, 200000, 1700000]]);

  tracker.handleMessage(food(200, 400000));
  assert.deepEqual(view(400000), [[4273, 400000, 1800000]]);

  tracker.handleMessage(ev(11, {
    0: 200,
    1: [4273, 4211],
    2: [], 3: [],
    4: [ticks(400000), ticks(500000)],
    5: Buffer.from([1, 1]),
    7: packTriplets([3, 3, 3, 3, 3]),
    8: [1800000, 1800000, 1800000, 1200000, 1200000],
    9: Buffer.from([0]),
    10: []
  }, 500000));
  assert.deepEqual(view(500000), [[4211, 500000, 1200000]]);

  const fame = (ts, startTicks) => ev(11, {
    0: 200,
    1: [834],
    2: [], 3: [],
    ...(startTicks ? { 4: [startTicks] } : {}),
    5: Buffer.from([1]),
    7: packTriplets([3]),
    8: [3600000],
    9: Buffer.from([0]),
    10: []
  }, ts);
  tracker.handleMessage(fame(600000, ticks(600000)));
  assert.deepEqual(view(600000), [[834, 600000, 3600000]]);
  tracker.handleMessage(fame(700000));
  assert.deepEqual(view(700000), [[834, 700000, 3600000]]);
  tracker.handleMessage(fame(800000, ticks(800000)));
  assert.deepEqual(view(800000), [[834, 800000, 3600000]]);
});

test('decodes live slot layout, start ticks and overflowed long buff timers', () => {
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 37546, 1: guid(0x11), 2: 'Hero' }, 10));
  const ts = 1798052571153;
  tracker.handleMessage(ev(11, {
    0: 37546,
    1: [3947, 4036, 3970, 4273, 2469, 548, 81],
    2: [], 3: [],
    4: ['639336493697480438', '639336493702540128', '639336493699121727', '639336487059831325', '639298301803340077', '639324344676322703', '639336493710969663'].map(BigInt),
    5: Buffer.from('06010101010101', 'hex'),
    7: Buffer.from('dbb66dd8b60c', 'hex'),
    8: [5000, 5000, 5000, 5000, 5000, 7000, 7000, 7000, 1800000, 1800000, -2147483648, -2147483648, 3000],
    9: Buffer.from('23', 'hex'),
    10: [37886, 37886, 0]
  }, ts));
  const buffs = tracker.snapshot({ now: ts }).buffs;
  assert.deepEqual(buffs.map(buff => [buff.id, buff.name, buff.durationMs, buff.startedAt, buff.remainingMs]), [
    [3947, 'MAGICCIRCLE_EFFECT', 5000, 1798052569748, 3595],
    [4036, 'ENERGYFIELD_EFFECT', 5000, 1798052570254, 4101],
    [3970, 'ROYAL_BANNER', 7000, 1798052569912, 5759],
    [4273, 'FOOD_BUFF_CASTSPEED_CDR_P6', 1800000, 1798051905983, 1134830],
    [2469, 'T8_GVGSEASONREWARD_FAMEBUFF_SHORT_SPELL', 5184000000, 1794233380334, 1364809181]
  ]);
  const longBuff = buffs.find(buff => buff.id === 2469);
  assert.ok(longBuff.durationMs > 2147483647);
  assert.ok(longBuff.remainingMs > 15 * 24 * 60 * 60 * 1000);
});

test('tracks temporary debuffs and ignores infinite mount states', () => {
  const tracker = new AlbionTracker({ now: () => 0, spellEffects: spellData });
  tracker.handleMessage(resp(OPS.JOIN, { 0: 100, 1: guid(0x11), 2: 'Hero' }, 10));
  tracker.handleMessage(ev(11, {
    0: 100,
    1: [2944, 1544, 1238],
    2: [], 3: [],
    4: [1000, 1001, 1002],
    5: Buffer.from([1, 1, 1]),
    7: packTriplets([3, 3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    8: [8000, 12000, 60000],
    9: Buffer.from([0]),
    10: []
  }, 100000));

  const buffs = tracker.snapshot({ now: 100000 }).buffs;
  assert.deepEqual(buffs.map(buff => [buff.id, buff.name, buff.kind, buff.durationMs]), [
    [2944, 'RENDINGCOMBO_ROOT', 'debuff', 8000],
    [1544, 'MOUNTSPELL_BATTLESPIDER_POISON_EFFECT', 'debuff', 12000]
  ]);
  assert.equal(buffs.some(buff => buff.id === 1238), false);
  assert.equal(buffs.some(buff => buff.name === 'T8_MOUNT_HORSE_MOUNTED'), false);
});

test('stats can be exported, imported and notify on change', () => {
  let changes = 0;
  const tracker = new AlbionTracker({ now: () => 0 });
  tracker.onStatsChanged = () => { changes++; };
  tracker.handleMessage(ev(82, { 2: 10000000, 5: true, 10: 2500000 }, 100));
  tracker.handleMessage(ev(84, { 2: 5000000 }, 200));
  tracker.handleMessage(ev(496, { 1: 90000, 4: 100000 }, 300));
  assert.equal(changes, 3);
  const exported = tracker.exportStats();
  assert.deepEqual(exported, { pveFame: 1750, fameCredits: 500, might: 9, favor: 10, lastAt: 300 });
  const restored = new AlbionTracker({ now: () => 0 });
  restored.importStats(exported);
  assert.deepEqual(restored.exportStats(), exported);
  assert.equal(restored.snapshot({ now: 400 }).stats.pveFame, 1750);
  restored.importStats({ pveFame: -5, fameCredits: 'x', might: null, favor: 3.5 });
  assert.deepEqual(restored.exportStats(), { pveFame: 0, fameCredits: 0, might: 0, favor: 3.5, lastAt: 0 });
  assert.equal(changes, 3);
  tracker.reset('stats');
  assert.equal(changes, 4);
});
