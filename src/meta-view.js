import { itemNames, normalized } from './item-search.js';
import { translate, localeOf } from './i18n.js';

export const META_SLOTS = ['MainHand', 'OffHand', 'Head', 'Armor', 'Shoes', 'Cape'];
export const META_FILTERS = [
  { id: 'all', label: 'Все', title: 'Все бои' },
  { id: 'solo', label: 'Соло', title: 'Одиночные бои' },
  { id: 'group', label: 'Группы', title: 'Группы 2–9 игроков' },
  { id: 'zvz', label: 'ZvZ', title: 'Массовые бои 10+' },
  { id: 'avalon', label: 'Авалон', title: 'Сборки с авалонским снаряжением' }
];

const TIER_WORD = /^(?:Beginner's|Novice's|Journeyman's|Adept's|Expert's|Master's|Grandmaster's|Elder's)\s+/i;
const TIER_SUFFIX_RU = /\s*\([^)]*\)\s*$/;

export function displayName(name) {
  return String(name || '').replace(TIER_WORD, '').replace(TIER_SUFFIX_RU, '').trim() || String(name || '');
}

export function weaponLabel(entry, lang = 'ru') {
  const names = entry?.name || ['', ''];
  return lang === 'ru' ? (names[1] || names[0]) : names[0];
}

export function weaponAltLabel(entry, lang = 'ru') {
  const names = entry?.name || ['', ''];
  return lang === 'ru' ? names[0] : (names[1] || names[0]);
}

export function weaponIndex(recipes = [], localized = {}, names = {}) {
  const families = new Map();
  const pattern = /^T(\d+)_((?:MAIN_|2H_)[A-Z0-9_]+)$/;
  const toolFamily = /^(?:2H_TOOL_|MAIN_PICKAXE$)/;
  const add = (id, tier, family) => {
    if (!families.has(family)) families.set(family, { id: family, tiers: new Map(), searchParts: new Set() });
    const entry = families.get(family);
    const pair = itemNames(id, localized, names);
    entry.tiers.set(tier, id);
    entry.searchParts.add(pair[0]);
    entry.searchParts.add(pair[1]);
    entry.searchParts.add(family);
    entry.searchParts.add(family.replace(/_/g, ' '));
  };
  for (const recipe of Array.isArray(recipes) ? recipes : []) {
    const id = recipe?.uniquename || '';
    const match = id.match(pattern);
    if (!match || toolFamily.test(match[2]) || /_TOOL(?:_|$)/.test(id) || String(recipe.shopcategory || '').toLowerCase() === 'tools') continue;
    if (!localized[id] && !localized[id.replace(/@\d+$/, '')] && !names[id]) continue;
    add(id, Number(match[1]), match[2]);
  }
  for (const id of Object.keys(localized && typeof localized === 'object' ? localized : {})) {
    const match = id.match(pattern);
    if (!match || toolFamily.test(match[2]) || /_TOOL(?:_|$)/.test(id)) continue;
    add(id, Number(match[1]), match[2]);
  }
  return [...families.values()].map(entry => {
    const tiers = [...entry.tiers.keys()].sort((a, b) => a - b);
    const tier = entry.tiers.has(4) ? 4 : tiers[tiers.length - 1];
    const sampleId = entry.tiers.get(tier);
    const pair = itemNames(sampleId, localized, names);
    const name = [displayName(pair[0]), displayName(pair[1] || pair[0])];
    return {
      id: entry.id,
      sampleId,
      name,
      search: normalized([...entry.searchParts, ...name].join(' '))
    };
  }).sort((a, b) => a.name[0].localeCompare(b.name[0]));
}

export function searchWeapons(query, index = [], limit = 8) {
  const q = normalized(query);
  if (!q) return [];
  return (Array.isArray(index) ? index : [])
    .filter(entry => entry.search.includes(q))
    .map(entry => {
      const label = normalized(weaponLabel(entry, 'en'));
      const labelRu = normalized(weaponLabel(entry, 'ru'));
      const score = label.startsWith(q) || labelRu.startsWith(q) || entry.id.toLowerCase().startsWith(q) ? 2 : 1;
      return { entry, score };
    })
    .sort((a, b) => b.score - a.score || a.entry.name[0].localeCompare(b.entry.name[0]))
    .slice(0, limit)
    .map(item => item.entry);
}

export function metaAutocompleteHtml(matches, active, lang, helpers = {}) {
  const esc = helpers.esc || (value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const itemImage = helpers.itemImage || (() => '');
  const tierLabel = helpers.tierLabel || (() => '');
  const list = Array.isArray(matches) ? matches : [];
  if (!list.length) return '<div class="empty">' + esc(translate('Ничего не найдено', lang)) + '</div>';
  return list.map((entry, index) => {
    const primary = weaponLabel(entry, lang);
    const secondary = weaponAltLabel(entry, lang);
    return '<button type="button" class="item-result meta-result ' + (index === active ? 'selected' : '') + '" id="meta-option-' + index + '" role="option" aria-selected="' + (index === active) + '" data-pick-meta="' + esc(entry.id) + '">' +
      itemImage(entry.sampleId) +
      '<span><b>' + esc(primary) + '</b><small>' + esc(secondary) + '</small></span>' +
      '<em>' + esc(tierLabel(entry.sampleId)) + '</em></button>';
  }).join('');
}

export function buildCost(build, prices = {}) {
  let total = 0;
  let missing = 0;
  let priced = 0;
  for (const slot of META_SLOTS) {
    const id = build?.items?.[slot];
    if (!id) continue;
    const price = Number(prices[id + '|1'] ?? prices[id]);
    if (price > 0) {
      total += price;
      priced++;
    } else {
      missing++;
    }
  }
  return { total, missing, priced };
}

function filterLabel(id, lang) {
  const filter = META_FILTERS.find(item => item.id === id) || META_FILTERS[0];
  return translate(filter.label, lang);
}

export function metaResultsHtml(state, lang, helpers = {}) {
  const t = value => translate(value, lang);
  const esc = helpers.esc || (value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const I = helpers.I || (() => '');
  const itemImage = helpers.itemImage || (() => '');
  const itemLabel = helpers.itemLabel || (id => id);
  const tierLabel = helpers.tierLabel || (() => '');
  const number = value => Math.round(Number(value) || 0).toLocaleString(localeOf(lang));

  if (state.loading) {
    return '<section class="panel meta-status"><div class="panel-body meta-loading">' +
      '<span class="update-pill-spin" aria-hidden="true"></span>' +
      '<div><b>' + esc(t('Загружаем последние бои и собираем сборки…')) + '</b>' +
      '<p class="muted">' + esc(t('Это может занять несколько секунд.')) + '</p></div></div></section>';
  }
  if (state.error) {
    return '<section class="panel meta-status"><div class="panel-head"><div class="panel-title">' + I('swords') + esc(t('Не удалось загрузить сборки')) + '</div></div>' +
      '<div class="panel-body"><p class="muted">' + esc(t(state.error)) + '</p>' +
      '<button class="btn" type="button" data-action="meta-retry">' + I('refresh') + esc(t('Повторить')) + '</button></div></section>';
  }
  if (!state.weapon) {
    return '<section class="panel meta-intro"><div class="panel-body">' +
      '<div class="meta-intro-icon">' + I('swords') + '</div>' +
      '<h2>' + esc(t('Быстрый поиск по билдам')) + '</h2>' +
      '<p class="muted">' + esc(t('Введите название оружия — покажем популярные сборки из последних боёв и примерную стоимость сета по ценам AODP.')) + '</p>' +
      '<p class="muted meta-note">' + esc(t('Соло: одиночные бои · Группы: 2–9 игроков · ZvZ: 10+.')) + '</p>' +
      '</div></section>';
  }
  const data = state.data;
  if (!data) return '';
  const builds = Array.isArray(data.builds) ? data.builds : [];
  const sample = data.sample || {};
  const updated = sample.fetchedAt ? new Date(sample.fetchedAt).toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit' }) : '';
  const weaponName = weaponLabel(state.weapon, lang);
  const filterName = filterLabel(data.filter || state.filter, lang);

  const notes = [];
  if ((data.filter || state.filter) === 'avalon') notes.push('Фильтр «Авалон» показывает сборки с авалонским снаряжением: официальный API не передаёт зону боя.');
  notes.push('Соло: одиночные бои · Группы: 2–9 игроков · ZvZ: 10+.');
  notes.push('Цена сета — ориентир по текущим ценам AODP: качество 1, среднее по городам.');
  if (data.stale) notes.unshift('Данные временно из кэша.');

  const summary = '<section class="panel meta-summary"><div class="panel-head">' +
    '<div class="panel-title">' + I('swords') + esc(weaponName) + '<span class="pill">' + esc(filterName) + '</span></div>' +
    '<div class="panel-tools">' + (updated ? '<span class="muted meta-updated">' + esc(t('Обновлено')) + ' · ' + esc(updated) + '</span>' : '') +
    '<button class="btn small" type="button" data-action="meta-refresh" title="' + esc(t('Обновить')) + '">' + I('refresh') + esc(t('Обновить')) + '</button></div></div>' +
    '<div class="panel-body meta-summary-body"><div class="meta-chips">' +
    '<span><b>' + number(sample.events) + '</b> ' + esc(t('Событий в выборке')) + '</span>' +
    '<span><b>' + number(sample.weaponSets) + '</b> ' + esc(t('Сборок с этим оружием')) + '</span>' +
    '</div></div></section>';

  let list;
  if (!builds.length) {
    list = '<section class="panel"><div class="empty">' + esc(t('В последних боях не нашлось сборок с этим оружием. Попробуйте другой фильтр или обновите позже.')) + '</div></section>';
  } else {
    list = '<div class="meta-builds">' + builds.map((build, index) => {
      const cost = buildCost(build, state.priceMap || {});
      let priceHtml;
      if (state.pricesLoading) {
        priceHtml = '<span class="meta-price-loading">' + esc(t('Считаем цены…')) + '</span>';
      } else if (cost.total > 0) {
        priceHtml = '<b>≈ ' + esc(number(cost.total)) + '</b><small>' + esc(t('серебра')) + (cost.missing ? ' · ' + esc(t('Часть предметов без цены')) : '') + '</small>';
      } else {
        priceHtml = '<b>—</b><small>' + esc(t('Нет цен')) + '</small>';
      }
      const items = META_SLOTS.map(slot => {
        const id = build.items?.[slot];
        if (!id) {
          const emptyLabel = slot === 'OffHand' ? t('Без оффхенда') : '—';
          return '<div class="meta-item meta-item-empty"><span class="item-frame"><span class="item-fallback">' + I('diamond') + '</span></span>' +
            '<div><b>' + esc(emptyLabel) + '</b></div></div>';
        }
        const name = itemLabel(id);
        const tier = tierLabel(id);
        return '<div class="meta-item" title="' + esc(name + (tier ? ' · ' + tier : '')) + '">' + itemImage(id) +
          '<div><b>' + esc(name) + '</b>' + (tier ? '<small>' + esc(tier) + '</small>' : '') + '</div></div>';
      }).join('');
      return '<article class="panel meta-build">' +
        '<div class="meta-build-rank">#' + (index + 1) + '</div>' +
        '<div class="meta-build-body"><div class="meta-build-top">' +
        '<div class="meta-build-title"><b>' + esc(t('Сборка')) + ' #' + (index + 1) + '</b>' +
        '<div class="meta-build-stats"><span>' + esc(t('Использований')) + ': <b>' + number(build.count) + '</b></span>' +
        '<span>' + esc(t('Доля')) + ': <b>' + number(Math.round((Number(build.share) || 0) * 100)) + '%</b></span>' +
        (build.ip ? '<span>' + esc(t('Средний IP')) + ': <b>' + number(build.ip) + '</b></span>' : '') +
        '</div></div></div>' +
        '<div class="meta-items">' + items + '</div></div>' +
        '<div class="meta-build-price"><span>' + esc(t('Цена сета')) + '</span>' + priceHtml + '</div>' +
        '</article>';
    }).join('') + '</div>';
  }

  return summary + list +
    '<div class="meta-notes">' + notes.map(note => '<p class="muted meta-note">' + esc(t(note)) + '</p>').join('') + '</div>';
}

export function metaBody(state, lang, helpers = {}) {
  const t = value => translate(value, lang);
  const esc = helpers.esc || (value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const I = helpers.I || (() => '');
  const button = helpers.button || ((text, icon, action, classes = '') => '<button class="btn ' + classes + '" data-action="' + action + '">' + (icon ? I(icon) : '') + esc(text) + '</button>');
  const heading = helpers.heading || ((k, title) => '<div class="page-head"><h1>' + esc(title) + '</h1></div>');
  const query = state.weapon ? weaponLabel(state.weapon, lang) : (state.query || '');
  const matches = Array.isArray(state.matches) ? state.matches : [];
  const resultsOpen = Boolean(state.open);
  return heading('', t('Билды и мета'), '', button(t('Обновить'), 'refresh', 'meta-refresh', 'small')) +
    '<div class="meta-layout">' +
    '<section class="panel meta-search-panel"><div class="panel-head"><div class="panel-title">' + I('swords') + esc(t('Поиск сборок')) + '</div></div>' +
    '<div class="panel-body"><p class="muted meta-lead">' + esc(t('Быстрый поиск сборок по последним убийствам: выберите оружие и фильтр.')) + '</p>' +
    '<form class="meta-search-form" data-form="meta-search">' +
    '<div class="meta-search-row"><div class="meta-input-wrap">' +
    '<label class="field meta-weapon-field" for="meta-weapon">' + esc(t('Оружие')) +
    '<input id="meta-weapon" name="weapon" type="text" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="' + resultsOpen + '" placeholder="' + esc(t('Например, Hallowfall или длинный лук')) + '" value="' + esc(query) + '">' +
    '</label>' +
    '<div class="item-results meta-results' + (resultsOpen ? '' : ' hidden') + '" id="meta-results" role="listbox">' +
    metaAutocompleteHtml(matches, Number(state.active) || 0, lang, helpers) +
    '</div></div>' +
    '<button class="btn primary meta-find-btn" type="submit">' + I('search') + esc(t('Найти')) + '</button>' +
    '</div></form>' +
    '<div class="meta-filters" role="tablist" aria-label="' + esc(t('Фильтр боёв')) + '">' +
    META_FILTERS.map(filter => '<button type="button" role="tab" aria-selected="' + (state.filter === filter.id) + '" class="meta-filter' + (state.filter === filter.id ? ' active' : '') + '" data-meta-filter="' + filter.id + '" title="' + esc(t(filter.title)) + '">' + esc(t(filter.label)) + '</button>').join('') +
    '</div></div></section>' +
    '<div id="meta-output">' + metaResultsHtml(state, lang, helpers) + '</div>' +
    '</div>';
}
