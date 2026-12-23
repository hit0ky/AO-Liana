import test from 'node:test';
import assert from 'node:assert/strict';
import { killDetailHtml } from '../src/kill-view.js';

const h = {
  I: name => '<svg class="icon" data-icon="' + name + '"></svg>',
  itemImage: id => '<span class="item-frame" data-image="' + id + '"></span>',
  itemLabel: id => ({ T4_BAG: 'Сумка', BAD: '<b>Bad</b>' }[id] || id),
  tierLabel: id => ({ 'T4_BAG': 'T4', 'T7_POTION_STONESKIN@1': 'T7.1' }[id] || ''),
  qualityLabel: quality => ({ 2: 'Хорошее', 4: 'Отличное' }[quality] || '')
};

test('kill detail renders loading state', () => {
  const html = killDetailHtml({ status: 'loading' }, 'ru', h);
  assert.match(html, /Загрузка информации с KillBoard#1…/);
  assert.match(html, /data-icon="clock"/);
});

test('kill detail renders waiting message with minutes and retry button', () => {
  const html = killDetailHtml({ status: 'pending', retryMinutes: 7 }, 'ru', h);
  assert.match(html, /В данный момент информация ещё не обновлена\. Подождите <b>7<\/b>/);
  assert.match(html, /мин\./);
  assert.match(html, /data-kill-retry/);
  assert.match(html, /Проверить снова/);
});

test('kill detail renders error state with retry button', () => {
  const html = killDetailHtml({ status: 'error' }, 'ru', h);
  assert.match(html, /Не удалось загрузить информацию с KillBoard#1\./);
  assert.match(html, /data-kill-retry/);
  assert.match(html, /Повторить/);
});

test('kill detail renders inventory stacks safely with quality, tier and source link', () => {
  const html = killDetailHtml({
    status: 'ready',
    killboardUrl: 'https://killboard-1.com/eu/event/475966169',
    victim: {
      name: '<img src=x>',
      inventory: [
        { Type: 'T4_BAG', Count: 2, Quality: 1 },
        { Type: 'T7_POTION_STONESKIN@1', Count: 6, Quality: 4 },
        { Type: 'BAD', Count: 1, Quality: 2 },
        { Type: '<img>', Count: 9, Quality: 1 }
      ]
    }
  }, 'ru', h);
  assert.match(html, /Инвентарь жертвы/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /Позиций: 3/);
  assert.match(html, /data-image="T4_BAG"/);
  assert.match(html, /title="Сумка · T4"/);
  assert.match(html, /class="kill-inventory-qty">2</);
  assert.match(html, /T7\.1 · Отличное/);
  assert.match(html, /class="kill-inventory-qty">6</);
  assert.match(html, /&lt;b&gt;Bad&lt;\/b&gt;/);
  assert.match(html, /Хорошее/);
  assert.doesNotMatch(html, /data-image="&lt;img&gt;"/);
  assert.match(html, /href="https:\/\/killboard-1\.com\/eu\/event\/475966169"/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /Открыть на KillBoard#1/);
});

test('kill detail renders empty inventory and rejects non-killboard links', () => {
  const html = killDetailHtml({
    status: 'ready',
    killboardUrl: 'javascript:alert(1)',
    victim: { name: 'Tester', inventory: [] }
  }, 'ru', h);
  assert.match(html, /Инвентарь жертвы пуст\./);
  assert.match(html, /Позиций: 0/);
  assert.doesNotMatch(html, /kill-source-link/);
  assert.doesNotMatch(html, /javascript:/);
});
