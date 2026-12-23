import test from 'node:test';
import assert from 'node:assert/strict';
import { createKillDetailService, inventoryItems, parseEventTemplate } from '../src/kill-detail.js';

const regions = {
  eu: { game: 'https://gameinfo-ams.albiononline.com/api/gameinfo' },
  west: { game: 'https://gameinfo.albiononline.com/api/gameinfo' },
  east: { game: 'https://gameinfo-sgp.albiononline.com/api/gameinfo' }
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function textResponse(body, status = 200) {
  return new Response(body, { status, headers: { 'Content-Type': 'text/html' } });
}

test('inventoryItems keeps stacks, drops empty slots and clamps values', () => {
  const items = inventoryItems([
    null,
    { Type: 'T4_BAG', Count: 2, Quality: 1 },
    { Type: 'UNIQUE_MOUNT_BEAR_KEEPER_ADC', Count: 0, Quality: 9 },
    { Type: 'bad type', Count: 1, Quality: 1 },
    { Count: 3 }
  ]);
  assert.deepEqual(items, [
    { Type: 'T4_BAG', Count: 2, Quality: 1 },
    { Type: 'UNIQUE_MOUNT_BEAR_KEEPER_ADC', Count: 1, Quality: 5 }
  ]);
  assert.deepEqual(inventoryItems({ a: { Type: 'T7_POTION_STONESKIN@1', Count: 6, Quality: 0 } }), [
    { Type: 'T7_POTION_STONESKIN@1', Count: 6, Quality: 0 }
  ]);
});

test('parseEventTemplate detects indexed events and rejects missing ones', () => {
  const html = '<a href="/eu/event/475966169" class="events-list__event-short ">card</a>';
  assert.equal(parseEventTemplate(html, 'eu', '475966169'), true);
  assert.equal(parseEventTemplate(html, 'us', '475966169'), false);
  assert.equal(parseEventTemplate('{"error":"Not Found"}', 'eu', '999'), false);
  assert.equal(parseEventTemplate('', 'eu', '1'), false);
  assert.equal(parseEventTemplate(null, 'eu', '1'), false);
});

test('detail returns pending without caching until KillBoard#1 indexes the event', async () => {
  const calls = [];
  const service = createKillDetailService({
    regions,
    waitMinutes: 5,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return jsonResponse({ error: 'Not Found' });
    }
  });
  const first = await service.detail('eu', '123456789');
  const second = await service.detail('eu', '123456789');
  assert.deepEqual(first, {
    status: 'pending',
    eventId: 123456789,
    retryMinutes: 5,
    killboardUrl: 'https://killboard-1.com/eu/event/123456789'
  });
  assert.deepEqual(second, first);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /^https:\/\/killboard-1\.com\/eu\/api\/getEventTemplate$/);
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].options.body), { eventId: 123456789 });
});

test('detail loads ready event inventory after KillBoard#1 confirms indexing and caches it', async () => {
  const calls = [];
  let time = 1000;
  const service = createKillDetailService({
    regions,
    cacheTtl: 500,
    now: () => time,
    fetchImpl: async url => {
      calls.push(url);
      if (url.includes('/api/getEventTemplate')) {
        return textResponse('<a href="/us/event/777" class="events-list__event-short ">card</a>');
      }
      return jsonResponse({
        Victim: {
          Name: 'Alcohol',
          Inventory: [null, { Type: 'T4_2H_MACE@1', Count: 1, Quality: 4 }, { Type: 'T7_POTION_STONESKIN@1', Count: 6, Quality: 0 }]
        }
      });
    }
  });
  const result = await service.detail('west', '777');
  assert.equal(result.status, 'ready');
  assert.equal(result.killboardUrl, 'https://killboard-1.com/us/event/777');
  assert.equal(result.victim.name, 'Alcohol');
  assert.deepEqual(result.victim.inventory, [
    { Type: 'T4_2H_MACE@1', Count: 1, Quality: 4 },
    { Type: 'T7_POTION_STONESKIN@1', Count: 6, Quality: 0 }
  ]);
  assert.match(calls[0], /\/us\/api\/getEventTemplate$/);
  assert.equal(calls[1], 'https://gameinfo.albiononline.com/api/gameinfo/events/777');
  const cached = await service.detail('west', '777');
  assert.deepEqual(cached, result);
  assert.equal(calls.length, 2);
  time += 600;
  await service.detail('west', '777');
  assert.equal(calls.length, 4);
});

test('detail deduplicates concurrent requests and maps east to as region', async () => {
  let templateCalls = 0;
  let resolveTemplate;
  const service = createKillDetailService({
    regions,
    fetchImpl: async url => {
      if (url.includes('/api/getEventTemplate')) {
        templateCalls++;
        return new Promise(resolve => { resolveTemplate = resolve; });
      }
      return jsonResponse({ Victim: { Name: 'East', Inventory: [] } });
    }
  });
  const pending = [service.detail('east', '888'), service.detail('east', '888')];
  await new Promise(resolve => setTimeout(resolve, 0));
  resolveTemplate(textResponse('<a href="/as/event/888" class="events-list__event-short">card</a>'));
  const [a, b] = await Promise.all(pending);
  assert.equal(templateCalls, 1);
  assert.equal(a.status, 'ready');
  assert.equal(a.killboardUrl, 'https://killboard-1.com/as/event/888');
  assert.deepEqual(a.victim.inventory, []);
  assert.deepEqual(b, a);
});

test('detail rejects invalid IDs and does not cache upstream failures', async () => {
  let templateStatus = 500;
  const service = createKillDetailService({
    regions,
    fetchImpl: async () => new Response('error', { status: templateStatus })
  });
  await assert.rejects(() => service.detail('eu', 'abc'), /Некорректный ID/);
  await assert.rejects(() => service.detail('eu', '123'), /KillBoard#1 вернул 500/);
  templateStatus = 200;
  const calls = [];
  service.clear();
  const service2 = createKillDetailService({
    regions,
    fetchImpl: async url => {
      calls.push(url);
      if (url.includes('/api/getEventTemplate')) return textResponse('<a href="/eu/event/9" class="events-list__event-short">card</a>');
      return new Response('fail', { status: 503 });
    }
  });
  await assert.rejects(() => service2.detail('eu', '9'), /Игровой API вернул 503/);
  await assert.rejects(() => service2.detail('eu', '9'), /Игровой API вернул 503/);
  assert.equal(calls.length, 4);
});
