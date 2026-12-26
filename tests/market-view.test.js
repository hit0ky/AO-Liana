import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MARKET_CITIES, MARKET_QUALITIES, MARKET_PRICE_STALE_MS, isMarketItemId,
  marketSearchIndex, marketItemLabel, marketItemAltLabel, searchMarketItems,
  marketItemTier, marketItemBase, marketTierChoices,
  priceAgeMs, marketAgeLabel, formatMarketPrice, marketCityRows, marketSummary,
  marketAutocompleteHtml, marketResultsHtml, marketBody
} from '../src/market-view.js';
import { translate } from '../src/i18n.js';

const readJson = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const helpers = {
  esc,
  I: name => '<svg data-icon="' + name + '"></svg>',
  itemImage: id => '<span class="item-frame" data-id="' + esc(id) + '"></span>',
  itemLabel: id => id,
  tierLabel: id => String(id).match(/^T\d+/)?.[0] || '',
  button: (text, icon, action, classes = '') => '<button class="btn ' + classes + '" type="button" data-action="' + action + '">' + esc(text) + '</button>',
  dateTime: value => 'DT:' + value
};

const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);

test('market item ids accept tradable items and reject services', () => {
  assert.equal(isMarketItemId('T4_MAIN_SWORD'), true);
  assert.equal(isMarketItemId('T8_2H_AXE@4'), true);
  assert.equal(isMarketItemId('T1_FISHSAUCE_LEVEL1'), true);
  assert.equal(isMarketItemId('T4_SKILLBOOK_NONTRADABLE'), false);
  assert.equal(isMarketItemId('T4_MAIN_SWORD_NOTRADABLE'), false);
  assert.equal(isMarketItemId('bad id'), false);
  assert.equal(isMarketItemId(''), false);
  assert.equal(isMarketItemId(null), false);
});

test('market search index filters names and searches Russian, English and ids', () => {
  const index = marketSearchIndex({
    T4_MAIN_SWORD: ["Adept's Broadsword", 'Широкий меч (знаток)'],
    'T4_MAIN_SWORD@1': ["Adept's Broadsword", 'Широкий меч (знаток)'],
    T5_MAIN_SWORD: ["Expert's Broadsword", 'Широкий меч (эксперт)'],
    T4_SKILLBOOK_NONTRADABLE: ['Skill book', 'Книга навыков'],
    'T4_WOOD_LEVEL1@1': ["Adept's Wood", 'Древесина (знаток)']
  }, {
    T4_BAG: ["Adept's Bag", 'Сумка (знаток)']
  });
  assert.deepEqual(index.map(item => item.id), ['T4_BAG', 'T4_MAIN_SWORD', 'T4_MAIN_SWORD@1', 'T4_WOOD_LEVEL1@1', 'T5_MAIN_SWORD']);
  const sword = index.find(item => item.id === 'T4_MAIN_SWORD@1');
  assert.deepEqual(sword.name, ["Adept's Broadsword", 'Широкий меч (знаток)']);
  assert.match(sword.search, /t4\.1/);
  assert.equal(marketItemLabel(sword, 'ru'), 'Широкий меч (знаток)');
  assert.equal(marketItemLabel(sword, 'en'), "Adept's Broadsword");
  assert.equal(marketItemAltLabel(sword, 'ru'), "Adept's Broadsword");
  assert.equal(marketItemAltLabel(sword, 'en'), 'Широкий меч (знаток)');
  assert.equal(marketItemLabel(null, 'ru'), '');
  assert.equal(searchMarketItems('широкий меч', index).length, 3);
  assert.equal(searchMarketItems('широкий меч', index)[0].id, 'T4_MAIN_SWORD');
  assert.equal(searchMarketItems('broadsword', index)[0].id, 'T4_MAIN_SWORD');
  assert.equal(searchMarketItems('t4_wood_level1@1', index)[0].id, 'T4_WOOD_LEVEL1@1');
  assert.equal(searchMarketItems('  СУМКА  ', index)[0].id, 'T4_BAG');
  assert.equal(searchMarketItems('', index).length, 0);
  assert.equal(searchMarketItems('меч', index, 1).length, 1);
});

test('real item data exposes gear, resources and enchanted items for market lookup', () => {
  const localized = readJson('../src/data/item-names.json');
  const english = readJson('../src/data/names-source.json');
  const index = marketSearchIndex(localized, english);
  assert.ok(index.length > 9000);
  const ids = new Set(index.map(item => item.id));
  for (const id of ['T4_MAIN_SWORD@1', 'T8_2H_AXE@4', 'T4_WOOD_LEVEL1@1', 'T6_HEAD_PLATE_SET1@2']) {
    assert.ok(ids.has(id), 'missing ' + id);
  }
  assert.ok(!ids.has('T4_SKILLBOOK_NONTRADABLE'));
  assert.equal(index.filter(item => isMarketItemId(item.id)).length, index.length);
  assert.equal(searchMarketItems('T4_MAIN_SWORD@1', index, 1)[0].id, 'T4_MAIN_SWORD@1');
  assert.ok(searchMarketItems('палаш', index, 40).some(item => item.id === 'T4_MAIN_SWORD@1'));
});

test('city rows fill all eight markets and filter by item and quality', () => {
  const rows = [
    { item_id: 'T4_MAIN_SWORD', city: 'Caerleon', quality: 1, sell_price_min: 800, sell_price_min_date: new Date(NOW - 10 * 60000).toISOString(), buy_price_max: 500, buy_price_max_date: new Date(NOW - 10 * 60000).toISOString() },
    { item_id: 'T4_MAIN_SWORD', city: 'Lymhurst', quality: 1, sell_price_min: 700, sell_price_min_date: '', buy_price_max: 0, buy_price_max_date: '' },
    { item_id: 'T4_MAIN_SWORD', city: 'Bridgewatch', quality: 2, sell_price_min: 100, sell_price_min_date: '', buy_price_max: 90, buy_price_max_date: '' },
    { item_id: 'T4_MAIN_SWORD', city: 'Unknown', quality: 1, sell_price_min: 50, sell_price_min_date: '', buy_price_max: 40, buy_price_max_date: '' },
    { item_id: 'T5_MAIN_SWORD', city: 'Martlock', quality: 1, sell_price_min: 60, sell_price_min_date: '', buy_price_max: 55, buy_price_max_date: '' },
    { item_id: 'T4_MAIN_SWORD', city: 'Black Market', quality: 1, sell_price_min: 900, sell_price_min_date: new Date(NOW - MARKET_PRICE_STALE_MS - 1000).toISOString(), buy_price_max: 0, buy_price_max_date: '' }
  ];
  const cityRows = marketCityRows(rows, 'T4_MAIN_SWORD', 1, { now: NOW });
  assert.deepEqual(cityRows.map(row => row.city), MARKET_CITIES);
  assert.equal(cityRows.length, 8);
  const caerleon = cityRows.find(row => row.city === 'Caerleon');
  assert.equal(caerleon.sell, 800);
  assert.equal(caerleon.buy, 500);
  assert.equal(caerleon.sellStale, false);
  assert.equal(caerleon.buyStale, false);
  const thetford = cityRows.find(row => row.city === 'Thetford');
  assert.equal(thetford.sell, 0);
  assert.equal(thetford.buy, 0);
  assert.equal(thetford.sellStale, false);
  assert.equal(thetford.sellAge, null);
  const black = cityRows.find(row => row.city === 'Black Market');
  assert.equal(black.sell, 900);
  assert.equal(black.sellStale, true);
  assert.equal(black.sellAge > MARKET_PRICE_STALE_MS, true);
  const qualityTwo = marketCityRows(rows, 'T4_MAIN_SWORD', 2, { now: NOW });
  assert.equal(qualityTwo.find(row => row.city === 'Bridgewatch').sell, 100);
  assert.equal(qualityTwo.find(row => row.city === 'Caerleon').sell, 0);
});

test('market summary finds cheapest offer and highest buy order', () => {
  const summary = marketSummary([
    { city: 'Caerleon', sell: 800, buy: 300 },
    { city: 'Lymhurst', sell: 700, buy: 900 },
    { city: 'Martlock', sell: 0, buy: 0 },
    { city: 'Bridgewatch', sell: 700, buy: 100 }
  ]);
  assert.deepEqual(summary.cheapestBuy, { city: 'Lymhurst', price: 700 });
  assert.deepEqual(summary.highestSell, { city: 'Lymhurst', price: 900 });
  assert.deepEqual(marketSummary([]), { cheapestBuy: null, highestSell: null });
});

test('price formatting and relative age labels handle stale and empty values', () => {
  assert.equal(priceAgeMs('', NOW), null);
  assert.equal(priceAgeMs('not-a-date', NOW), null);
  assert.equal(priceAgeMs(new Date(NOW - 5000).toISOString(), NOW), 5000);
  assert.equal(marketAgeLabel(new Date(NOW - 5000).toISOString(), 'ru', NOW), 'только что');
  assert.equal(marketAgeLabel(new Date(NOW - 2 * 3600000).toISOString(), 'en', NOW), '2 hours ago');
  assert.equal(marketAgeLabel('', 'ru', NOW), '');
  assert.equal(formatMarketPrice(0, 'ru'), '—');
  assert.equal(formatMarketPrice(-5, 'ru'), '—');
  assert.equal(formatMarketPrice('bad', 'ru'), '—');
  assert.equal(formatMarketPrice(12000, 'en'), '12,000');
  assert.equal(formatMarketPrice(800, 'ru'), '800');
});

test('market autocomplete escapes names and marks active option', () => {
  const entries = [
    { id: 'T4_MAIN_SWORD', name: ['<b>Broadsword</b>', 'Меч'], search: 'меч' },
    { id: 'T5_MAIN_SWORD', name: ['Expert Broadsword', 'Меч эксперта'], search: 'меч' }
  ];
  const html = marketAutocompleteHtml(entries, 1, 'ru', helpers);
  assert.match(html, /id="market-option-0"/);
  assert.match(html, /id="market-option-1"/);
  assert.match(html, /market-result selected" id="market-option-1"/);
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /data-pick-market="T4_MAIN_SWORD"/);
  assert.match(html, /&lt;b&gt;Broadsword&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Broadsword<\/b>/);
  assert.match(html, /T4/);
  assert.match(marketAutocompleteHtml([], 0, 'en'), /No matches/);
});

test('market results render intro, loading and error states', () => {
  const intro = marketResultsHtml({ item: null }, 'ru', helpers);
  assert.match(intro, /Выберите предмет из поиска/);
  const item = { id: 'T4_MAIN_SWORD', name: ['Broadsword', 'Меч'] };
  const loading = marketResultsHtml({ item, loading: true }, 'en', helpers);
  assert.match(loading, /Loading prices/);
  assert.match(loading, /data-market-quality="1"/);
  assert.match(loading, /market-quality-btn active/);
  const error = marketResultsHtml({ item, error: 'Сеть недоступна' }, 'en', helpers);
  assert.match(error, /Could not load prices/);
  assert.match(error, /data-action="market-retry"/);
});

test('market results render city prices, best offers and stale markers', () => {
  const item = { id: 'T4_MAIN_SWORD', name: ['<Broadsword>', 'Меч'] };
  const state = {
    item,
    quality: 1,
    now: NOW,
    rows: [
      { item_id: 'T4_MAIN_SWORD', city: 'Caerleon', quality: 1, sell_price_min: 800, sell_price_min_date: new Date(NOW - 60000).toISOString(), buy_price_max: 300, buy_price_max_date: new Date(NOW - 60000).toISOString() },
      { item_id: 'T4_MAIN_SWORD', city: 'Lymhurst', quality: 1, sell_price_min: 700, sell_price_min_date: new Date(NOW - 2 * 3600000).toISOString(), buy_price_max: 900, buy_price_max_date: new Date(NOW - 10 * 86400000).toISOString() },
      { item_id: 'T4_MAIN_SWORD', city: 'Black Market', quality: 1, sell_price_min: 0, sell_price_min_date: '', buy_price_max: 0, buy_price_max_date: '' }
    ]
  };
  const html = marketResultsHtml(state, 'ru', helpers);
  assert.match(html, /&lt;Broadsword&gt;/);
  assert.doesNotMatch(html, /<Broadsword>/);
  assert.match(html, /Цены по городам/);
  assert.match(html, /Купить дешевле/);
  assert.match(html, /Продать дороже/);
  assert.match(html, /Чёрный рынок/);
  assert.equal((html.match(/class="market-city"/g) || []).length, 8);
  assert.match(html, /market-price best[^>]*title="DT:/);
  assert.match(html, /<b>700<\/b>/);
  assert.match(html, /<b>900<\/b>/);
  assert.match(html, /Лучшая цена/);
  assert.match(html, /market-price[^"]*stale/);
  assert.match(html, /Albion Online Data Project/);
  const empty = marketResultsHtml({ item, quality: 1, now: NOW, rows: [] }, 'en', helpers);
  assert.match(empty, /No prices found/);
  const en = marketResultsHtml(state, 'en', helpers);
  assert.match(en, /Prices by city/);
  assert.match(en, /Buy cheaper/);
  assert.match(en, /Best price/);
  assert.match(en, /Sell higher/);
  const quality = marketResultsHtml({ ...state, quality: 2 }, 'ru', helpers);
  assert.match(quality, /data-market-quality="2" aria-pressed="true"/);
  assert.match(quality, /Качество предмета: Хорошее/);
});

test('tier choices list available tiers for the same base item and enchant', () => {
  assert.equal(marketItemTier('T4_MAIN_SWORD@1'), 4);
  assert.equal(marketItemTier('bad'), 0);
  assert.equal(marketItemBase('T8_2H_AXE@4'), '2H_AXE@4');
  const index = [
    { id: 'T5_MAIN_SWORD' }, { id: 'T4_MAIN_SWORD' }, { id: 'T8_MAIN_SWORD' },
    { id: 'T4_MAIN_SWORD@1' }, { id: 'T6_MAIN_SWORD@1' }, { id: 'T4_MAIN_AXE' },
    { id: 'T4_MAIN_SWORD_NONTRADABLE' }
  ];
  assert.deepEqual(marketTierChoices(index, 'T4_MAIN_SWORD'), [
    { tier: 4, id: 'T4_MAIN_SWORD' }, { tier: 5, id: 'T5_MAIN_SWORD' }, { tier: 8, id: 'T8_MAIN_SWORD' }
  ]);
  assert.deepEqual(marketTierChoices(index, 'T4_MAIN_SWORD@1'), [
    { tier: 4, id: 'T4_MAIN_SWORD@1' }, { tier: 6, id: 'T6_MAIN_SWORD@1' }
  ]);
  assert.deepEqual(marketTierChoices(index, 'T4_UNKNOWN'), []);
  assert.deepEqual(marketTierChoices(null, 'T4_MAIN_SWORD'), []);
  const realLocalized = readJson('../src/data/item-names.json');
  const realEnglish = readJson('../src/data/names-source.json');
  const realIndex = marketSearchIndex(realLocalized, realEnglish);
  assert.deepEqual(marketTierChoices(realIndex, 'T4_MAIN_CURSEDSTAFF_AVALON').map(option => option.tier), [4, 5, 6, 7, 8]);
  assert.deepEqual(marketTierChoices(realIndex, 'T4_WOOD_LEVEL1@1').map(option => option.id), [
    'T4_WOOD_LEVEL1@1', 'T5_WOOD_LEVEL1@1', 'T6_WOOD_LEVEL1@1', 'T7_WOOD_LEVEL1@1', 'T8_WOOD_LEVEL1@1'
  ]);
});

test('market results render tier selector with active tier', () => {
  const item = { id: 'T5_MAIN_SWORD', name: ['Expert Broadsword', 'Меч эксперта'] };
  const tiers = [4, 5, 6].map(tier => ({ tier, id: 'T' + tier + '_MAIN_SWORD' }));
  const html = marketResultsHtml({ item, quality: 1, tiers, now: NOW, rows: [] }, 'ru', helpers);
  assert.match(html, /class="market-tier" role="group" aria-label="Тир"/);
  assert.match(html, /class="market-control-label">Тир</);
  assert.equal((html.match(/data-market-tier="/g) || []).length, 3);
  assert.match(html, /class="market-tier-btn active" data-market-tier="5" data-market-item="T5_MAIN_SWORD" aria-pressed="true"/);
  assert.match(html, /class="market-tier-btn" data-market-tier="4" data-market-item="T4_MAIN_SWORD" aria-pressed="false"/);
  const en = marketResultsHtml({ item, quality: 1, tiers, now: NOW, rows: [] }, 'en', helpers);
  assert.match(en, /aria-label="Tier"/);
  const single = marketResultsHtml({ item, quality: 1, tiers: [{ tier: 5, id: 'T5_MAIN_SWORD' }], now: NOW, rows: [] }, 'ru', helpers);
  assert.equal(single.includes('data-market-tier'), false);
  const noTiers = marketResultsHtml({ item, quality: 1, now: NOW, rows: [] }, 'ru', helpers);
  assert.equal(noTiers.includes('market-tier'), false);
});

test('market body renders search form, dropdown state and output', () => {
  const entry = { id: 'T4_MAIN_SWORD', name: ['Broadsword', 'Меч'] };
  const html = marketBody({
    query: 'меч', item: null, matches: [entry], active: 0, open: true, quality: 1, rows: []
  }, 'en', helpers);
  assert.match(html, /Market prices/);
  assert.match(html, /data-form="market-search"/);
  assert.match(html, /id="market-item" name="item"/);
  assert.match(html, /placeholder="For example, broadsword or T4_MAIN_SWORD"/);
  assert.match(html, /value="меч"/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /id="market-results" role="listbox"/);
  assert.match(html, /data-pick-market="T4_MAIN_SWORD"/);
  assert.match(html, /id="market-output"/);
  assert.doesNotMatch(html, /data-action="market-refresh"/);
  const selected = marketBody({
    query: 'Broadsword', item: entry, matches: [], active: 0, open: false, quality: 1, rows: []
  }, 'en', helpers);
  assert.match(selected, /value="Broadsword"/);
  assert.match(selected, /aria-expanded="false"/);
  assert.match(selected, /market-results hidden/);
  assert.match(selected, /data-action="market-refresh"/);
  assert.equal(MARKET_QUALITIES.length, 5);
  assert.equal(MARKET_CITIES.length, 8);
});

test('market UI strings are translated in every language', () => {
  const keys = [
    'Цены на рынке', 'Проверьте цену любого предмета во всех городах и на Чёрном рынке.',
    'Поиск предмета', 'Например, палаш или T4_MAIN_SWORD',
    'Выберите предмет из поиска — покажу цену во всех городах и на Чёрном рынке сразу.',
    'Цена на рынке', 'Не удалось загрузить цены', 'Цены по городам', 'Купить дешевле',
    'Продать дороже', 'Нет предложений', 'Продают от', 'Покупают до', 'Лучшая цена',
    'Цены не найдены. Возможно, предмет не торгуется на рынке или данные ещё не обновились.',
    'Цены из Albion Online Data Project. Данные обновляются игроками и могут быть неактуальными.',
    'только что', 'Предмет не найден'
  ];
  for (const key of keys) {
    for (const language of ['en', 'de', 'es']) {
      assert.notEqual(translate(key, language), key, language + ': ' + key);
    }
  }
});
