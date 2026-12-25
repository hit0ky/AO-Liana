import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { META_SLOTS, META_FILTERS, META_FAVORITES_KEY, MAX_META_FAVORITES, displayName, weaponLabel, weaponAltLabel, weaponIndex, searchWeapons, metaAutocompleteHtml, buildCost, metaResultsHtml, metaBody, favoriteBuildKey, readMetaFavorites, writeMetaFavorites, createMetaFavorite } from '../src/meta-view.js';
import { translate } from '../src/i18n.js';
const readJson = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));

const recipes = [
  { uniquename: 'T4_MAIN_HOLYSTAFF_AVALON', shopcategory: 'weapons' },
  { uniquename: 'T6_MAIN_HOLYSTAFF_AVALON', shopcategory: 'weapons' },
  { uniquename: 'T4_2H_BOW_KEEPER', shopcategory: 'weapons' },
  { uniquename: 'T4_2H_BOW', shopcategory: 'weapons' },
  { uniquename: 'T6_2H_BOW', shopcategory: 'weapons' },
  { uniquename: 'T4_MAIN_SWORD', shopcategory: 'weapons' },
  { uniquename: 'T4_MAIN_SWORD_TOOL', shopcategory: 'weapons' },
  { uniquename: 'T4_MAIN_PICKAXE', shopcategory: 'tools' },
  { uniquename: 'T4_BAG', shopcategory: 'accessories' }
];

const localized = {
  T4_MAIN_HOLYSTAFF_AVALON: ["Adept's Hallowfall", 'Благодатный посох (знаток)'],
  T6_MAIN_HOLYSTAFF_AVALON: ["Master's Hallowfall", 'Благодатный посох (мастер)'],
  T4_2H_BOW_KEEPER: ["Adept's Bow of Badon", 'Лук Бадона (знаток)'],
  T4_2H_BOW: ["Adept's Bow", 'Лук (знаток)'],
  T6_2H_BOW: ["Master's Bow", 'Лук (мастер)'],
  T4_MAIN_SWORD: ["Adept's Broadsword", 'Широкий меч (знаток)']
};

const names = {
  T4_MAIN_SWORD: "Adept's Broadsword"
};

test('weapon labels and display names strip tier noise', () => {
  assert.equal(displayName("Grandmaster's Bow of Badon"), 'Bow of Badon');
  assert.equal(displayName('Благодатный посох (знаток)'), 'Благодатный посох');
  assert.equal(displayName(''), '');
  const entry = { name: ['Hallowfall', 'Благодатный посох'] };
  assert.equal(weaponLabel(entry, 'ru'), 'Благодатный посох');
  assert.equal(weaponLabel(entry, 'en'), 'Hallowfall');
  assert.equal(weaponAltLabel(entry, 'ru'), 'Hallowfall');
  assert.equal(weaponAltLabel(entry, 'en'), 'Благодатный посох');
  assert.equal(weaponLabel(null, 'ru'), '');
});

test('weapon index groups tiers and skips tools', () => {
  const index = weaponIndex(recipes, localized, names);
  assert.deepEqual(index.map(item => item.id).sort(), ['2H_BOW', '2H_BOW_KEEPER', 'MAIN_HOLYSTAFF_AVALON', 'MAIN_SWORD']);
  const hallowfall = index.find(item => item.id === 'MAIN_HOLYSTAFF_AVALON');
  assert.equal(hallowfall.sampleId, 'T4_MAIN_HOLYSTAFF_AVALON');
  assert.deepEqual(hallowfall.name, ['Hallowfall', 'Благодатный посох']);
  const badon = index.find(item => item.id === '2H_BOW_KEEPER');
  assert.deepEqual(badon.name, ['Bow of Badon', 'Лук Бадона']);
  const sword = index.find(item => item.id === 'MAIN_SWORD');
  assert.deepEqual(sword.name, ['Broadsword', 'Широкий меч']);
  assert.equal(searchWeapons('hallow', index).length, 1);
  assert.equal(searchWeapons('бадон', index)[0].id, '2H_BOW_KEEPER');
  assert.equal(searchWeapons('2h_bow', index).length, 2);
  assert.equal(searchWeapons('bow', index)[0].id, '2H_BOW');
  assert.equal(searchWeapons('', index).length, 0);
  assert.equal(searchWeapons('bow', index, 1).length, 1);
});

test('weapon index falls back to the highest available tier', () => {
  const only = { T6_MAIN_HOLYSTAFF_AVALON: localized.T6_MAIN_HOLYSTAFF_AVALON };
  const index = weaponIndex([{ uniquename: 'T6_MAIN_HOLYSTAFF_AVALON', shopcategory: 'weapons' }], only, {});
  assert.equal(index[0].sampleId, 'T6_MAIN_HOLYSTAFF_AVALON');
  assert.deepEqual(index[0].name, ['Hallowfall', 'Благодатный посох']);
});

test('weapon index includes named weapon families absent from the recipe catalog', () => {
  const extraLocalized = {
    T4_2H_SHAPESHIFTER_HELL: ["Adept's Hellspawn Staff", 'Посох порождений Ада (знаток)'],
    T5_2H_SHAPESHIFTER_AVALON: ["Expert's Lightcaller", 'Светоч (эксперт)'],
    T4_2H_BOW_CRYSTAL: ["Adept's Skystrider Bow", 'Лук небесного странника (знаток)'],
    T4_2H_TOOL_PICK: ["Adept's Pickaxe", 'Кирка (знаток)']
  };
  const index = weaponIndex([], extraLocalized, {});
  assert.deepEqual(index.map(item => item.id).sort(), ['2H_BOW_CRYSTAL', '2H_SHAPESHIFTER_AVALON', '2H_SHAPESHIFTER_HELL']);
  assert.equal(searchWeapons('светоч', index)[0].id, '2H_SHAPESHIFTER_AVALON');
  assert.equal(searchWeapons('порождений ада', index)[0].id, '2H_SHAPESHIFTER_HELL');
  assert.equal(searchWeapons('skystrider', index)[0].id, '2H_BOW_CRYSTAL');
  assert.equal(searchWeapons('кирка', index).length, 0);
});

test('real catalog exposes every named weapon family including Lightcaller and Hellspawn Staff', () => {
  const localizedNames = readJson('../src/data/item-names.json');
  const allRecipes = [...readJson('../src/data/recipes-source.json'), ...readJson('../src/data/extra-recipes.json')];
  const english = readJson('../src/data/names-source.json');
  const index = weaponIndex(allRecipes, localizedNames, english);
  const ids = new Set(index.map(item => item.id));
  for (const id of ['2H_SHAPESHIFTER_AVALON', '2H_SHAPESHIFTER_HELL', '2H_BOW_CRYSTAL', 'MAIN_SWORD_CRYSTAL']) {
    assert.ok(ids.has(id), 'missing ' + id);
  }
  assert.equal(index.length, 137);
  assert.equal(searchWeapons('светоч', index, 40)[0].id, '2H_SHAPESHIFTER_AVALON');
  assert.equal(searchWeapons('посох порождений ада', index, 40)[0].id, '2H_SHAPESHIFTER_HELL');
  const staffs = searchWeapons('посох', index, 40);
  assert.ok(staffs.some(item => item.id === '2H_SHAPESHIFTER_HELL'));
  assert.ok(staffs.some(item => item.id === '2H_ARCANESTAFF_CRYSTAL'));
});

test('autocomplete escapes content and marks selection', () => {
  const entry = { id: 'MAIN_TEST', sampleId: 'T4_MAIN_TEST', name: ['<b>', 'Тест'], search: 'test' };
  const html = metaAutocompleteHtml([entry], 0, 'en', {
    esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    itemImage: () => '<img>',
    tierLabel: () => 'T4'
  });
  assert.match(html, /meta-result selected/);
  assert.match(html, /data-pick-meta="MAIN_TEST"/);
  assert.match(html, /&lt;b&gt;/);
  assert.match(html, /<em>T4<\/em>/);
  assert.match(metaAutocompleteHtml([], 0, 'en'), /No matches/);
  assert.equal(metaAutocompleteHtml(null, 0, 'ru'), '<div class="empty">Ничего не найдено</div>');
});

test('buildCost sums quality 1 prices and reports missing items', () => {
  const build = {
    items: {
      MainHand: 'T4_MAIN_SWORD', OffHand: null, Head: 'T4_HEAD_PLATE',
      Armor: 'T4_ARMOR_PLATE', Shoes: 'T4_SHOES_PLATE', Cape: 'T4_CAPE'
    }
  };
  const prices = {
    'T4_MAIN_SWORD|1': 1000,
    'T4_HEAD_PLATE|1': 200.4,
    'T4_ARMOR_PLATE|1': 500,
    'T4_SHOES_PLATE': 300,
    'T4_CAPE|2': 9999
  };
  assert.deepEqual(buildCost(build, prices), { total: 2000.4, missing: 1, priced: 4 });
  assert.deepEqual(buildCost(null, prices), { total: 0, missing: 0, priced: 0 });
});

test('results render loading, error, intro and empty states with translation', () => {
  const loading = metaResultsHtml({ loading: true }, 'en');
  assert.match(loading, /Loading recent fights/);
  const error = metaResultsHtml({ error: 'Не удалось загрузить сборки' }, 'en');
  assert.match(error, /Could not load builds/);
  assert.match(error, /data-action="meta-retry"/);
  const intro = metaResultsHtml({ weapon: null, filter: 'all' }, 'en');
  assert.match(intro, /Quick build search/);
  const empty = metaResultsHtml({
    weapon: { id: 'MAIN_SWORD', name: ['Sword', 'Меч'] }, filter: 'all',
    data: { filter: 'all', sample: { events: 5, weaponSets: 0, fetchedAt: '2026-12-23T10:00:00Z' }, builds: [] }
  }, 'en');
  assert.match(empty, /Sword/);
  assert.match(empty, /No builds with this weapon/);
  assert.match(empty, /Solo: single fights/);
});

test('results render builds, items, price estimates and escape user data', () => {
  const build = {
    count: 12, share: 0.5, ip: 1100,
    items: {
      MainHand: 'T4_MAIN_HOLYSTAFF_AVALON', OffHand: null, Head: 'T4_HEAD_CLOTH',
      Armor: 'T4_ARMOR_CLOTH', Shoes: 'T4_SHOES_CLOTH', Cape: 'T4_CAPE'
    }
  };
  const state = {
    weapon: { id: 'MAIN_HOLYSTAFF_AVALON', name: ['Hallowfall', 'Благодатный посох'] },
    filter: 'avalon',
    priceMap: { 'T4_MAIN_HOLYSTAFF_AVALON|1': 1000, 'T4_HEAD_CLOTH|1': 500, 'T4_ARMOR_CLOTH|1': 700, 'T4_SHOES_CLOTH|1': 300, 'T4_CAPE|1': 200 },
    data: {
      filter: 'avalon', stale: true,
      sample: { events: 120, weaponSets: 24, fetchedAt: '2026-12-23T10:05:00Z' },
      builds: [build, { count: 1, share: 0.5, ip: null, items: { MainHand: 'T4_MAIN_HOLYSTAFF_AVALON', OffHand: 'T4_OFF_BOOK', Head: '<img src=x>', Armor: null, Shoes: null, Cape: null } }]
    }
  };
  const helpers = {
    esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    I: name => '<svg data-icon="' + name + '"></svg>',
    itemImage: id => '<span class="item-frame" data-id="' + String(id).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) + '"></span>',
    itemLabel: id => id === 'T4_MAIN_HOLYSTAFF_AVALON' ? 'Hallowfall' : id,
    tierLabel: id => id.startsWith('T4_') ? 'T4' : 'T6'
  };
  const html = metaResultsHtml(state, 'en', helpers);
  assert.match(html, /Hallowfall/);
  assert.match(html, /Avalon/);
  assert.match(html, /Events in sample/);
  assert.match(html, /Builds with this weapon/);
  assert.match(html, /≈ 2,700/);
  assert.match(html, /Showing temporarily cached data/);
  assert.match(html, /The “Avalon” filter shows builds/);
  assert.match(html, /data-id="T4_MAIN_HOLYSTAFF_AVALON"/);
  assert.match(html, /No off-hand/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img src=x>/);
  assert.match(html, /Some items have no price/);

  const loadingPrices = metaResultsHtml({ ...state, pricesLoading: true }, 'en', helpers);
  assert.match(loadingPrices, /Calculating prices/);
  const noPrices = metaResultsHtml({ ...state, priceMap: {} }, 'en', helpers);
  assert.match(noPrices, /No prices/);
});

test('meta favorites normalize, persist and drop invalid entries', () => {
  const storage = {
    data: new Map(),
    getItem(key) { return this.data.has(key) ? this.data.get(key) : null; },
    setItem(key, value) { this.data.set(key, String(value)); }
  };
  const build = {
    count: 12, share: 0.5, ip: 1100,
    items: {
      MainHand: 'T4_MAIN_HOLYSTAFF_AVALON', OffHand: null, Head: 'T4_HEAD_CLOTH',
      Armor: 'T4_ARMOR_CLOTH', Shoes: 'T4_SHOES_CLOTH', Cape: 'T4_CAPE'
    }
  };
  const favorite = createMetaFavorite({
    weapon: 'T6_MAIN_HOLYSTAFF_AVALON', weaponNames: ['Hallowfall', 'Благодатный посох'],
    filter: 'avalon', build, savedAt: 123
  });
  assert.equal(favorite.key, favoriteBuildKey('MAIN_HOLYSTAFF_AVALON', build));
  assert.equal(favorite.weapon, 'MAIN_HOLYSTAFF_AVALON');
  assert.deepEqual(favorite.weaponNames, ['Hallowfall', 'Благодатный посох']);
  assert.equal(favorite.filter, 'avalon');
  assert.equal(favorite.count, 12);
  assert.equal(favorite.savedAt, 123);
  assert.equal(createMetaFavorite({ weapon: 'MAIN_SWORD', build: { items: { MainHand: 'T4_MAIN_SWORD' } } }).items.OffHand, null);
  assert.equal(createMetaFavorite({ weapon: 'MAIN_SWORD', build: { items: {} } }), null);
  assert.equal(writeMetaFavorites(storage, [favorite, favorite, { garbage: true }]), true);
  const restored = readMetaFavorites(storage);
  assert.equal(restored.length, 1);
  assert.equal(restored[0].items.Head, 'T4_HEAD_CLOTH');
  assert.equal(writeMetaFavorites(storage, [favorite, { ...favorite, items: { ...favorite.items, Head: '<script>' } }]), true);
  const sanitized = readMetaFavorites(storage);
  assert.equal(sanitized.length, 2);
  assert.ok(sanitized.some(item => item.items.Head === 'T4_HEAD_CLOTH'));
  assert.ok(sanitized.some(item => item.items.Head === null));
  assert.equal(readMetaFavorites({ getItem() { return '{broken'; } }).length, 0);
  const many = Array.from({ length: MAX_META_FAVORITES + 5 }, (_, index) => ({ ...favorite, key: 'k' + index }));
  assert.equal(writeMetaFavorites(storage, many), true);
  assert.equal(JSON.parse(storage.getItem(META_FAVORITES_KEY)).length, MAX_META_FAVORITES);
});

test('results render favorite star buttons and favorites-only view', () => {
  const build = {
    count: 12, share: 0.5, ip: 1100,
    items: {
      MainHand: 'T4_MAIN_HOLYSTAFF_AVALON', OffHand: null, Head: 'T4_HEAD_CLOTH',
      Armor: 'T4_ARMOR_CLOTH', Shoes: 'T4_SHOES_CLOTH', Cape: 'T4_CAPE'
    }
  };
  const favorite = createMetaFavorite({
    weapon: 'MAIN_HOLYSTAFF_AVALON', weaponNames: ['Hallowfall', 'Благодатный посох'],
    filter: 'avalon', build
  });
  const helpers = {
    esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    I: name => '<svg data-icon="' + name + '"></svg>',
    itemImage: id => '<span class="item-frame" data-id="' + id + '"></span>',
    itemLabel: id => id,
    tierLabel: () => 'T4'
  };
  const regular = metaResultsHtml({
    weapon: { id: 'MAIN_HOLYSTAFF_AVALON', name: ['Hallowfall', 'Благодатный посох'] },
    filter: 'avalon', favorites: [favorite], priceMap: {},
    data: { weapon: 'MAIN_HOLYSTAFF_AVALON', filter: 'avalon', sample: { events: 1, weaponSets: 1 }, builds: [build] }
  }, 'en', helpers);
  assert.match(regular, /data-meta-favorite="/);
  assert.match(regular, /meta-star active/);
  assert.match(regular, /aria-pressed="true"/);
  assert.match(regular, /Add to favorites|Remove from favorites/);

  const only = metaResultsHtml({ favoritesOnly: true, favorites: [favorite], priceMap: {} }, 'en', helpers);
  assert.match(only, /Favorite builds/);
  assert.match(only, /Hallowfall/);
  assert.match(only, /Avalon/);
  assert.match(only, /meta-star active/);
  assert.match(only, /data-action="meta-refresh"/);

  const empty = metaResultsHtml({ favoritesOnly: true, favorites: [] }, 'en');
  assert.match(empty, /No favorite builds yet/);
});

test('meta body renders search form, filters and output', () => {
  const html = metaBody({
    query: 'Hallowfall', matches: [{ id: 'MAIN_HOLYSTAFF_AVALON', sampleId: 'T4_MAIN_HOLYSTAFF_AVALON', name: ['Hallowfall', 'Благодатный посох'] }],
    active: 0, open: true, filter: 'solo', weapon: null
  }, 'en', {
    esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    I: () => '', itemImage: () => '', itemLabel: id => id, tierLabel: () => ''
  });
  assert.match(html, /Builds &amp; meta/);
  assert.match(html, /Build search/);
  assert.match(html, /data-form="meta-search"/);
  assert.match(html, /id="meta-weapon" name="weapon"/);
  assert.match(html, /value="Hallowfall"/);
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /role="listbox"/);
  assert.match(html, /data-meta-filter="solo"/);
  assert.match(html, /class="meta-filter active"[^>]*data-meta-filter="solo"/);
  assert.match(html, /data-meta-favorites="1"/);
  assert.match(html, /meta-filter-favorite/);
  assert.match(html, /id="meta-output"/);
  const favoriteBuild = { count: 2, share: 1, ip: 900, items: { MainHand: 'T4_MAIN_SWORD', OffHand: null, Head: null, Armor: null, Shoes: null, Cape: null } };
  const favoritesHtml = metaBody({
    query: '', matches: [], active: 0, open: false, filter: 'all', weapon: null,
    favoritesOnly: true, favorites: [createMetaFavorite({ weapon: 'MAIN_SWORD', weaponNames: ['Sword', 'Меч'], filter: 'all', build: favoriteBuild })]
  }, 'en', {
    esc: value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    I: () => '', itemImage: () => '', itemLabel: id => id, tierLabel: () => ''
  });
  assert.match(favoritesHtml, /class="meta-filter meta-filter-favorite active"[^>]*data-meta-favorites="1"/);
  assert.match(favoritesHtml, /meta-filter-count">1/);
  assert.match(favoritesHtml, /aria-selected="false" class="meta-filter" data-meta-filter="all"/);
  assert.equal(META_SLOTS.length, 6);
  assert.deepEqual(META_FILTERS.map(item => item.id), ['all', 'solo', 'group', 'zvz', 'avalon']);
});

test('meta UI strings are translated in every language', () => {
  const keys = [
    'Все бои', 'Соло', 'Одиночные бои', 'Группы', 'Группы 2–9 игроков', 'Массовые бои 10+', 'Авалон',
    'Сборки с авалонским снаряжением', 'Быстрый поиск по билдам', 'Загружаем последние бои и собираем сборки…',
    'Это может занять несколько секунд.', 'Не удалось загрузить сборки', 'Считаем цены…', 'Часть предметов без цены',
    'Нет цен', 'Без оффхенда', 'Сборка', 'Использований', 'Доля', 'Средний IP', 'Цена сета', 'Поиск сборок',
    'Оружие', 'Фильтр боёв', 'Событий в выборке', 'Сборок с этим оружием', 'Обновить', 'Билды и мета', 'Оружие не найдено',
    'Избранное', 'Избранные сборки', 'Сборка добавлена в избранное', 'Сборка убрана из избранного',
    'Избранных сборок пока нет — нажмите на звёздочку у сборки, чтобы сохранить её.'
  ];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
});
