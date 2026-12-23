import test from 'node:test';
import assert from 'node:assert/strict';
import { tradeHistoryBody } from '../src/trade-view.js';

const normalize = html => html.replace(/[\u00a0\u202f]/g, ' ');
const h = {
  heading: (key, title) => '<div class="page-head"><h1>' + title + '</h1></div>',
  I: name => '<svg class="icon" data-icon="' + name + '"></svg>',
  itemImage: id => '<span class="item-frame" data-image="' + id + '"></span>',
  itemLabel: id => ({ T4_BAG: 'Сумка', BAD: '<b>Bad</b>' }[id] || id)
};
const sample = {
  limit: 20,
  favorites: [{
    id: '7001:5000',
    tradeId: '7001',
    ts: 1730000000000,
    favorite: true,
    partner: { objectId: '900', name: '<script>alert(1)</script>', guild: 'G&G' },
    outgoing: {
      silver: 2500,
      items: [
        { itemIndex: 1841, itemId: 'T4_BAG', quantity: 5 },
        { itemIndex: 42, itemId: '<img>', quantity: 1 }
      ]
    },
    incoming: { silver: 0, items: [{ itemIndex: 1842, itemId: 'BAD', quantity: 3 }] }
  }],
  recent: [
    {
      id: '7002:4000', tradeId: '7002', ts: 1730000001000, favorite: false,
      partner: { objectId: '555', name: '', guild: '' },
      outgoing: { silver: 0, items: [] },
      incoming: { silver: 0, items: [] }
    },
    {
      id: '7003:3000', tradeId: '7003', ts: 1730000002000, favorite: false,
      partner: { objectId: '', name: '', guild: '' },
      outgoing: { silver: 0, items: [{ itemIndex: 9, itemId: '', quantity: 1 }] },
      incoming: { silver: 10000, items: [] }
    }
  ]
};

test('renders trade history metrics, local-storage note and separate lists', () => {
  const html = normalize(tradeHistoryBody(sample, 'ru', h));
  assert.match(html, /<h1>История трейдов<\/h1>/);
  assert.match(html, /class="metric-value">3</);
  assert.match(html, /class="metric-value">1</);
  assert.match(html, /class="metric-value">2 \/ 20</);
  assert.match(html, /История сохраняется локально на компьютере/);
  assert.match(html, /Избранные трейды/);
  assert.match(html, /Последние трейды/);
  assert.match(html, /class="panel-tools muted">до 20</);
  assert.ok(html.indexOf('Избранные трейды') < html.indexOf('Последние трейды'));
  assert.ok(html.indexOf('Избранные трейды') < html.indexOf('7002:4000'));
  assert.ok(html.indexOf('Последние трейды') < html.indexOf('7002:4000'));
  assert.equal((html.match(/class="trade-card/g) || []).length, 3);
  assert.equal((html.match(/data-trade-favorite=/g) || []).length, 3);
});

test('renders both sides with items, quantities, silver and empty states', () => {
  const html = normalize(tradeHistoryBody(sample, 'ru', h));
  assert.match(html, /class="trade-card favorite"/);
  assert.match(html, /data-trade-favorite="7001:5000" data-favorite="true" title="Убрать из избранного"/);
  assert.match(html, /class="trade-star active"[^>]*>.*?<\/svg><\/button>/);
  assert.match(html, /trade-star"[^>]*data-trade-favorite="7002:4000" data-favorite="false" title="Добавить в избранное"/);
  assert.match(html, /trade-sides"><div class="trade-side incoming"><div class="trade-side-title">&lt;script&gt;alert\(1\)&lt;\/script&gt; отдал<\/div>/);
  assert.match(html, /<div class="trade-side outgoing"><div class="trade-side-title">&lt;script&gt;alert\(1\)&lt;\/script&gt; получил<\/div>/);
  assert.ok(html.indexOf('&lt;script&gt;alert(1)&lt;/script&gt; отдал') < html.indexOf('&lt;script&gt;alert(1)&lt;/script&gt; получил'));
  assert.match(html, /#555 отдал/);
  assert.match(html, /Партнёр отдал/);
  assert.match(html, /Партнёр получил/);
  assert.equal(html.includes('Вы отдали'), false);
  assert.equal(html.includes('Вы получили'), false);
  assert.match(html, /trade-side incoming/);
  assert.match(html, /trade-side outgoing/);
  assert.match(html, /trade-silver[^>]*><svg[^>]*><\/svg><span>Серебро<\/span><b>2 500<\/b>/);
  assert.match(html, /Сумка/);
  assert.match(html, /class="trade-item-qty">×5</);
  assert.match(html, /Предмет #42/);
  assert.match(html, /data-icon="diamond"/);
  assert.match(html, /&lt;b&gt;Bad&lt;\/b&gt;/);
  assert.match(html, /10 000/);
  assert.match(html, /Ничего/);
  assert.match(html, /#555/);
  assert.match(html, /Неизвестный игрок/);
  assert.match(html, /Предмет #9/);
});

test('escapes partner, guild, item names and favorite ids', () => {
  const html = tradeHistoryBody(sample, 'ru', h);
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /G&amp;G/);
  assert.equal(html.includes('>G&G<'), false);
  assert.equal(html.includes('<img>'), false);
  assert.equal(html.includes('<b>Bad</b>'), false);

  const escapedId = tradeHistoryBody({
    limit: 20,
    favorites: [],
    recent: [{
      id: 'x" onmouseover="1',
      ts: 1,
      favorite: false,
      partner: { name: 'A' },
      outgoing: { items: [] },
      incoming: { items: [] }
    }]
  }, 'ru', h);
  assert.match(escapedId, /data-trade-favorite="x&quot; onmouseover=&quot;1"/);
  assert.equal(escapedId.includes('onmouseover="1"'), false);
});

test('shows empty states and loading while data is unavailable', () => {
  const empty = normalize(tradeHistoryBody({ limit: 20, favorites: [], recent: [] }, 'ru', h));
  assert.match(empty, /Избранных трейдов пока нет/);
  assert.match(empty, /Завершённых трейдов пока нет/);
  assert.match(empty, /class="metric-value">0</);
  assert.equal(empty.includes('trade-card'), false);

  const loading = tradeHistoryBody(null, 'ru', h);
  assert.match(loading, /История трейдов/);
  assert.match(loading, /Загрузка…/);
  assert.equal(loading.includes('metrics'), false);

  const customLimit = tradeHistoryBody({ limit: 5, favorites: [], recent: [] }, 'ru', h);
  assert.match(customLimit, /до 5/);
  assert.match(customLimit, /0 \/ 5/);
});

test('formats numbers and partner labels for English locale', () => {
  const html = tradeHistoryBody(sample, 'en', h);
  assert.match(html, /<b>2,500<\/b>/);
  assert.match(html, /<b>10,000<\/b>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; gave/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; received/);
  assert.match(html, /#555 gave/);
  assert.match(html, /Partner gave/);
  assert.match(html, /Partner received/);
  assert.equal(html.includes(' отдал'), false);
  assert.equal(html.includes(' получил'), false);
});
