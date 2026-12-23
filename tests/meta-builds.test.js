import test from 'node:test';
import assert from 'node:assert/strict';
import { FILTERS, SLOTS, MAX_BUILDS, normalizeWeapon, itemFamily, isAvalonGear, eventBucket, extractSets, aggregateEvents, buildResults, createMetaBuildsService } from '../src/meta-builds.js';

function gear(main, extra = {}) {
  return {
    MainHand: main ? { Type: main } : undefined,
    OffHand: extra.OffHand ? { Type: extra.OffHand } : undefined,
    Head: extra.Head ? { Type: extra.Head } : undefined,
    Armor: extra.Armor ? { Type: extra.Armor } : undefined,
    Shoes: extra.Shoes ? { Type: extra.Shoes } : undefined,
    Cape: extra.Cape ? { Type: extra.Cape } : undefined
  };
}

function event(id, { time = '2026-12-23T10:00:00Z', group = 1, killer, victim, participants = [], groupMembers = [] } = {}) {
  return { EventId: id, TimeStamp: time, groupMemberCount: group, Killer: killer, Victim: victim, Participants: participants, GroupMembers: groupMembers };
}

function response(data, ok = true, status = 200) {
  return { ok, status, text: async () => typeof data === 'string' ? data : JSON.stringify(data) };
}

test('weapon normalization and families', () => {
  assert.equal(normalizeWeapon('t4_2h_bow_keeper@2'), '2H_BOW_KEEPER');
  assert.equal(normalizeWeapon('T8_MAIN_HOLYSTAFF_AVALON@4'), 'MAIN_HOLYSTAFF_AVALON');
  assert.equal(normalizeWeapon('  MAIN_SWORD '), 'MAIN_SWORD');
  assert.equal(normalizeWeapon('bad-id'), '');
  assert.equal(normalizeWeapon(''), '');
  assert.equal(itemFamily('T5_2H_DOUBLEBLADEDSTAFF_CRYSTAL@4'), '2H_DOUBLEBLADEDSTAFF_CRYSTAL');
  assert.equal(isAvalonGear('T6_MAIN_HOLYSTAFF_AVALON@1'), true);
  assert.equal(isAvalonGear('T6_MAIN_HOLYSTAFF_AVALON_ARTEFACT'), true);
  assert.equal(isAvalonGear('T6_MAIN_HOLYSTAFF'), false);
  assert.equal(FILTERS.includes('avalon'), true);
  assert.deepEqual(SLOTS, ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape']);
});

test('event buckets approximate group sizes', () => {
  assert.equal(eventBucket({}), 'solo');
  assert.equal(eventBucket({ groupMemberCount: 1 }), 'solo');
  assert.equal(eventBucket({ groupMemberCount: 2 }), 'group');
  assert.equal(eventBucket({ groupMemberCount: 9 }), 'group');
  assert.equal(eventBucket({ groupMemberCount: 10 }), 'zvz');
  assert.equal(eventBucket({ GroupMembers: Array.from({ length: 10 }, () => ({})) }), 'zvz');
  assert.equal(eventBucket(null), 'solo');
});

test('extractSets deduplicates players and requires a main hand', () => {
  const e = event('e1', {
    killer: { Id: 'k1', Equipment: gear('T4_MAIN_SWORD', { OffHand: 'T4_OFF_SHIELD', Cape: 'T4_CAPE' }), AverageItemPower: 900.4 },
    participants: [
      { Id: 'k1', Equipment: gear('T8_MAIN_AXE'), AverageItemPower: 1200 },
      { Name: 'Ally', Equipment: gear('T5_2H_BOW', { Head: 'T4_HEAD_CLOTH' }), AverageItemPower: 1000 },
      { Id: 'no-main', Equipment: gear(null) }
    ],
    groupMembers: [
      { Id: 'k1', Equipment: gear('T4_MAIN_SWORD') },
      { Id: 'g1', Equipment: gear('T4_MAIN_DAGGER'), AverageItemPower: 950 },
      { Id: 'g2', Equipment: gear('T4_MAIN_HOLYSTAFF'), AverageItemPower: 1000 }
    ],
    victim: { Id: 'v1', Equipment: gear('T4_MAIN_FIRESTAFF'), AverageItemPower: 850 }
  });
  const sets = extractSets(e);
  assert.equal(sets.length, 5);
  assert.deepEqual(sets[0].items, { MainHand: 'T4_MAIN_SWORD', OffHand: 'T4_OFF_SHIELD', Head: null, Armor: null, Shoes: null, Cape: 'T4_CAPE' });
  assert.equal(sets[0].ip, 900.4);
  assert.equal(sets[1].items.MainHand, 'T5_2H_BOW');
  assert.equal(sets[2].items.MainHand, 'T4_MAIN_DAGGER');
  assert.equal(sets[3].items.MainHand, 'T4_MAIN_HOLYSTAFF');
  assert.equal(sets[4].items.MainHand, 'T4_MAIN_FIRESTAFF');
  assert.deepEqual(extractSets(null), []);
});

test('full GroupMembers count toward ZvZ builds', () => {
  const groupMembers = [
    { Id: 'k1', Equipment: gear('T4_MAIN_SWORD'), AverageItemPower: 1100 },
    ...Array.from({ length: 10 }, (_, index) => ({
      Id: 'g' + index,
      Equipment: gear('T4_MAIN_DAGGER', { OffHand: 'T4_OFF_TORCH' }),
      AverageItemPower: 1150
    }))
  ];
  const index = aggregateEvents([
    event('zvz-1', { group: 12, killer: groupMembers[0], groupMembers })
  ]);
  const zvz = buildResults(index, 'MAIN_DAGGER', 'zvz');
  assert.equal(zvz.sample.weaponSets, 10);
  assert.equal(zvz.builds.length, 1);
  assert.equal(zvz.builds[0].count, 10);
  assert.equal(zvz.builds[0].items.OffHand, 'T4_OFF_TORCH');
});

test('build results are capped at five best builds per weapon', () => {
  const events = [];
  for (let index = 0; index < 7; index++) {
    for (let repeat = 0; repeat <= 6 - index; repeat++) {
      events.push(event('e' + index + '-' + repeat, {
        killer: { Id: 'p' + index, Equipment: gear('T4_MAIN_SWORD', { Head: 'T4_HEAD_PLATE_' + index }), AverageItemPower: 1000 + index }
      }));
    }
  }
  const index = aggregateEvents(events);
  const defaultLimit = buildResults(index, 'MAIN_SWORD', 'all');
  assert.equal(MAX_BUILDS, 5);
  assert.equal(defaultLimit.builds.length, 5);
  assert.deepEqual(defaultLimit.builds.map(build => build.count), [7, 6, 5, 4, 3]);
  assert.equal(defaultLimit.builds[0].items.Head, 'T4_HEAD_PLATE_0');
  assert.equal(buildResults(index, 'MAIN_SWORD', 'all', { limit: 99 }).builds.length, 5);
  assert.equal(buildResults(index, 'MAIN_SWORD', 'all', { limit: 2 }).builds.length, 2);
});

test('aggregateEvents groups families, filters and top variants', () => {
  const sword = (extra = {}, ip = 900) => ({ Id: 'p' + Math.random(), Equipment: gear('T4_MAIN_SWORD', extra), AverageItemPower: ip });
  const events = [
    event('a', { time: '2026-12-23T09:00:00Z', group: 1, killer: sword({ Head: 'T4_HEAD_PLATE' }, 900), victim: sword({ Head: 'T4_HEAD_PLATE' }, 1000) }),
    event('a', { time: '2026-12-23T09:00:00Z', group: 1, killer: sword() }),
    event('b', { time: '2026-12-23T11:00:00Z', group: 3, killer: sword({ Head: 'T4_HEAD_PLATE_AVALON' }, 1100) }),
    event('c', { time: '2026-12-23T10:00:00Z', group: 12, killer: sword({ Head: 'T8_HEAD_PLATE' }, 1300) }),
    event('d', { group: 2, killer: { Id: 'x', Equipment: gear('T4_MAIN_SWORD', { Head: 'T5_HEAD_PLATE' }), AverageItemPower: 800 } }),
    event('e', { killer: { Id: 'y', Equipment: gear('T6_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } }),
    event('f', { killer: { Id: 'z', Equipment: gear('T8_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } }),
    event('g', { killer: { Id: 'w', Equipment: gear('T7_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } }),
    event('h', { killer: { Id: 'v', Equipment: gear('T4_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } }),
    event('i', { killer: { Id: 'u', Equipment: gear('T5_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } }),
    event('j', { killer: { Id: 't', Equipment: gear('T6_MAIN_SWORD', { Head: 'T4_HEAD_PLATE' }) } })
  ];
  const index = aggregateEvents(events, { fetchedAt: 123 });
  assert.equal(index.events, 10);
  assert.equal(index.fetchedAt, 123);
  assert.equal(index.from, '2026-12-23T09:00:00.000Z');
  assert.equal(index.to, '2026-12-23T11:00:00.000Z');
  assert.equal(index.sets, 11);

  const all = buildResults(index, 'T4_MAIN_SWORD', 'all', { limit: 6 });
  assert.equal(all.weapon, 'MAIN_SWORD');
  assert.equal(all.sample.events, 10);
  assert.equal(all.sample.weaponSets, 11);
  assert.equal(all.builds.length, 2);
  assert.equal(all.builds[0].count, 10);
  assert.ok(Math.abs(all.builds[0].share - 10 / 11) < 1e-9);
  assert.equal(all.builds[0].items.MainHand, 'T4_MAIN_SWORD');
  assert.equal(all.builds[0].items.Head, 'T4_HEAD_PLATE');
  assert.equal(all.builds[0].ip, Math.round((900 + 1000 + 1300 + 800) / 4));
  assert.equal(all.builds[1].count, 1);
  assert.equal(all.builds[1].items.Head, 'T4_HEAD_PLATE_AVALON');

  const solo = buildResults(index, 'main_sword', 'solo', { limit: 1 });
  assert.equal(solo.builds.length, 1);
  assert.equal(solo.builds[0].count, 8);
  assert.equal(solo.sample.weaponSets, 8);

  const group = buildResults(index, 'MAIN_SWORD', 'group');
  assert.equal(group.sample.weaponSets, 2);

  const zvz = buildResults(index, 'MAIN_SWORD', 'zvz');
  assert.equal(zvz.builds[0].count, 1);
  assert.equal(zvz.builds[0].ip, 1300);

  const avalon = buildResults(index, 'MAIN_SWORD', 'avalon');
  assert.equal(avalon.sample.weaponSets, 1);
  assert.match(avalon.builds[0].items.Head, /_AVALON$/);

  const fallback = buildResults(index, 'MAIN_SWORD', 'unknown');
  assert.equal(fallback.filter, 'all');
  assert.equal(buildResults(index, 'MAIN_AXE').builds.length, 0);
  assert.equal(buildResults(index, 'MAIN_SWORD', 'all', { limit: 0 }).builds.length, 0);
});

test('build service fetches sequentially, caches, and serves stale data on failure', async () => {
  const calls = [];
  let page0Fails = false;
  const fetchImpl = async url => {
    calls.push(url);
    if (url.includes('offset=0')) {
      if (page0Fails) throw new Error('network');
      return response([event('1', { group: 1, killer: { Id: 'a', Equipment: gear('T4_MAIN_SWORD') } })]);
    }
    if (url.includes('offset=2')) return response([event('2', { group: 4, killer: { Id: 'b', Equipment: gear('T5_MAIN_SWORD') } })]);
    return response([]);
  };
  let clock = 1000;
  const sleeps = [];
  const service = createMetaBuildsService({
    regions: { eu: { game: 'https://eu.example/api' } },
    fetchImpl, ttlMs: 100, maxPages: 3, pageSize: 2, pageDelayMs: 25, now: () => clock,
    sleep: async ms => { sleeps.push(ms); }
  });

  const first = await service.get({ region: 'eu', weapon: 'T4_MAIN_SWORD', filter: 'all' });
  assert.equal(first.region, 'eu');
  assert.equal(first.stale, false);
  assert.equal(first.sample.events, 2);
  assert.equal(first.builds[0].count, 2);
  assert.equal(calls.length, 3);
  assert.match(calls[0], /\/events\?limit=2&offset=0&cb=1000$/);
  assert.deepEqual(sleeps, [25, 25]);

  const cached = await service.get({ region: 'eu', weapon: 'MAIN_SWORD', filter: 'solo' });
  assert.equal(calls.length, 3);
  assert.equal(cached.stale, false);
  assert.equal(cached.sample.weaponSets, 1);

  clock = 2000;
  page0Fails = true;
  const stale = await service.get({ region: 'eu', weapon: 'MAIN_SWORD' });
  assert.equal(stale.stale, true);
  assert.equal(stale.sample.events, 2);
  assert.equal(calls.length, 4);
});

test('build service dedupes concurrent loads and validates arguments', async () => {
  let resolveFetch;
  let fetches = 0;
  const service = createMetaBuildsService({
    regions: { eu: { game: 'https://eu.example/api' } },
    fetchImpl: url => {
      fetches++;
      if (!url.includes('offset=0')) return Promise.resolve(response([]));
      return new Promise(resolve => { resolveFetch = () => resolve(response([event('1', { killer: { Id: 'a', Equipment: gear('T4_MAIN_SWORD') } })])); });
    },
    pageSize: 51, maxPages: 2, pageDelayMs: 0
  });
  const a = service.get({ region: 'eu', weapon: 'MAIN_SWORD' });
  const b = service.get({ region: 'eu', weapon: 'MAIN_SWORD' });
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(fetches, 1);
  resolveFetch();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.sample.events, rb.sample.events);
  assert.equal(fetches, 2);

  await assert.rejects(service.get({ region: 'eu', weapon: 'bad!' }), error => error.code === 'invalid-weapon');
  await assert.rejects(service.get({ region: 'unknown', weapon: 'MAIN_SWORD' }), error => error.code === 'unknown-region');
});

test('build service rejects invalid upstream responses and empty samples', async () => {
  const make = fetchImpl => createMetaBuildsService({ regions: { eu: { game: 'https://eu.example/api' } }, fetchImpl, maxPages: 1, pageDelayMs: 0 });
  await assert.rejects(make(async () => response('x', false, 503)).get({ region: 'eu', weapon: 'MAIN_SWORD' }), /upstream-status-503/);
  await assert.rejects(make(async () => response('not json')).get({ region: 'eu', weapon: 'MAIN_SWORD' }), /upstream-invalid-json/);
  await assert.rejects(make(async () => response({})).get({ region: 'eu', weapon: 'MAIN_SWORD' }), /upstream-invalid-response/);
  await assert.rejects(make(async () => response([])).get({ region: 'eu', weapon: 'MAIN_SWORD' }), /upstream-empty/);
});
