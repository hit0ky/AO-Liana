import { itemNames, normalized, tierLabel } from './item-search.js';
import { translate, cityLabel, localeOf } from './i18n.js';

export const MARKET_CITIES = Object.freeze([
  'Caerleon', 'Bridgewatch', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien', 'Black Market'
]);

export const MARKET_QUALITIES = Object.freeze([
  { value: 1, label: 'Обычное' },
  { value: 2, label: 'Хорошее' },
  { value: 3, label: 'Выдающееся' },
  { value: 4, label: 'Отличное' },
  { value: 5, label: 'Шедевр' }
]);

export const MARKET_PRICE_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const MARKET_ITEM_ID = /^T\d+_[A-Z0-9_]+(?:@[0-4])?$/;
const NON_TRADABLE = /NONTRADABLE|NOTRADABLE/i;

const defaultEsc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

function itemTier(id) {
  const tier = Number(String(id).match(/^T(\d+)/)?.[1]) || 0;
  const enchant = Number(String(id).match(/@([0-4])$/)?.[1]) || 0;
  return { tier, enchant };
}

export function isMarketItemId(id) {
  const value = String(id || '').toUpperCase();
  return MARKET_ITEM_ID.test(value) && !NON_TRADABLE.test(value);
}

export function marketSearchIndex(localized = {}, english = {}) {
  const ids = new Set([
    ...Object.keys(localized && typeof localized === 'object' ? localized : {}),
    ...Object.keys(english && typeof english === 'object' ? english : {})
  ]);
  return [...ids].filter(isMarketItemId).map(id => {
    const pair = itemNames(id, localized, english);
    const en = String(pair[0] || id);
    const ru = String(pair[1] || en);
    return {
      id,
      name: [en, ru],
      search: normalized([en, ru, id, tierLabel(id)].join(' '))
    };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

export function marketItemLabel(entry, language = 'ru') {
  const names = Array.isArray(entry?.name) ? entry.name : [];
  const primary = language === 'ru' ? (names[1] || names[0]) : (names[0] || names[1]);
  return String(primary || entry?.id || '');
}

export function marketItemAltLabel(entry, language = 'ru') {
  const names = Array.isArray(entry?.name) ? entry.name : [];
  const alt = language === 'ru' ? names[0] : (names[1] || names[0]);
  const primary = marketItemLabel(entry, language);
  return alt && alt !== primary ? String(alt) : '';
}

export function marketItemTier(id) {
  return Number(String(id || '').match(/^T(\d+)_/)?.[1]) || 0;
}

export function marketItemBase(id) {
  return String(id || '').replace(/^T\d+_/, '');
}

export function marketTierChoices(index = [], itemId = '') {
  const base = marketItemBase(itemId);
  if (!base) return [];
  const tiers = new Map();
  for (const entry of Array.isArray(index) ? index : []) {
    if (!entry?.id || marketItemBase(entry.id) !== base) continue;
    const tier = marketItemTier(entry.id);
    if (tier > 0 && !tiers.has(tier)) tiers.set(tier, entry.id);
  }
  return [...tiers.entries()].sort((a, b) => a[0] - b[0]).map(([tier, id]) => ({ tier, id }));
}

export function searchMarketItems(query, index = [], limit = 40) {
  const q = normalized(query);
  if (!q) return [];
  const max = Math.max(0, Math.floor(Number(limit) || 0));
  return (Array.isArray(index) ? index : [])
    .filter(entry => entry?.search?.includes(q))
    .map(entry => {
      const names = Array.isArray(entry.name) ? entry.name : [];
      const labels = names.map(normalized);
      const id = normalized(entry.id);
      const score = labels.some(label => label === q) ? 4
        : labels.some(label => label.startsWith(q)) ? 3
          : id.startsWith(q) ? 2 : 1;
      const { tier, enchant } = itemTier(entry.id);
      return { entry, score, tier, enchant };
    })
    .sort((a, b) => b.score - a.score || a.tier - b.tier || a.enchant - b.enchant || a.entry.id.localeCompare(b.entry.id))
    .slice(0, max)
    .map(item => item.entry);
}

export function priceAgeMs(date, now = Date.now()) {
  if (!date) return null;
  const time = Date.parse(String(date));
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Number(now) - time);
}

export function marketAgeLabel(date, language = 'ru', now = Date.now()) {
  const ms = priceAgeMs(date, now);
  if (ms === null) return '';
  if (ms < 60000) return translate('только что', language);
  const minutes = Math.floor(ms / 60000);
  const locale = localeOf(language);
  const relative = (value, unit) => {
    try {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-value, unit);
    } catch {
      return String(value) + ' ' + unit;
    }
  };
  if (minutes < 60) return relative(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative(hours, 'hour');
  const days = Math.floor(hours / 24);
  if (days < 30) return relative(days, 'day');
  const months = Math.floor(days / 30);
  if (months < 12) return relative(months, 'month');
  return relative(Math.floor(days / 365), 'year');
}

export function formatMarketPrice(value, language = 'ru') {
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) return '—';
  return Math.round(price).toLocaleString(localeOf(language));
}

export function marketCityRows(rows, itemId, quality = 1, options = {}) {
  const id = String(itemId || '');
  const wanted = Number(quality) || 1;
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const byCity = new Map(MARKET_CITIES.map(city => [city, { city, sell: 0, sellDate: '', buy: 0, buyDate: '' }]));
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.item_id !== id || Number(row.quality) !== wanted) continue;
    const entry = byCity.get(row.city);
    if (!entry) continue;
    const sell = Number(row.sell_price_min);
    if (Number.isFinite(sell) && sell > 0) {
      entry.sell = sell;
      entry.sellDate = String(row.sell_price_min_date || '');
    }
    const buy = Number(row.buy_price_max);
    if (Number.isFinite(buy) && buy > 0) {
      entry.buy = buy;
      entry.buyDate = String(row.buy_price_max_date || '');
    }
  }
  return MARKET_CITIES.map(city => {
    const entry = byCity.get(city);
    const sellAge = priceAgeMs(entry.sellDate, now);
    const buyAge = priceAgeMs(entry.buyDate, now);
    return {
      ...entry,
      sellAge,
      buyAge,
      sellStale: sellAge !== null && sellAge > MARKET_PRICE_STALE_MS,
      buyStale: buyAge !== null && buyAge > MARKET_PRICE_STALE_MS
    };
  });
}

export function marketSummary(cityRows = []) {
  let cheapestBuy = null;
  let highestSell = null;
  for (const row of Array.isArray(cityRows) ? cityRows : []) {
    if (!row) continue;
    if (row.sell > 0 && (!cheapestBuy || row.sell < cheapestBuy.price)) cheapestBuy = { city: row.city, price: row.sell };
    if (row.buy > 0 && (!highestSell || row.buy > highestSell.price)) highestSell = { city: row.city, price: row.buy };
  }
  return { cheapestBuy, highestSell };
}

export function marketAutocompleteHtml(matches, active, language = 'ru', helpers = {}) {
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const itemImage = helpers.itemImage || (() => '');
  const list = Array.isArray(matches) ? matches : [];
  if (!list.length) return '<div class="empty">' + esc(translate('Ничего не найдено', language)) + '</div>';
  const selected = Number(active) || 0;
  return list.map((entry, index) => {
    const primary = marketItemLabel(entry, language);
    const alt = marketItemAltLabel(entry, language) || entry.id;
    return '<button type="button" class="item-result market-result' + (index === selected ? ' selected' : '') + '" id="market-option-' + index + '" role="option" aria-selected="' + (index === selected) + '" data-pick-market="' + esc(entry.id) + '">' +
      itemImage(entry.id) +
      '<span><b>' + esc(primary) + '</b><small>' + esc(alt) + '</small></span>' +
      '<em>' + esc(tierLabel(entry.id)) + '</em></button>';
  }).join('');
}

function defaultDateTime(value, language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value || '');
  try {
    return date.toLocaleString(localeOf(language), { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return date.toLocaleString();
  }
}

function summaryCard(label, entry, language, t, esc) {
  return '<div class="market-summary-card">' +
    '<span class="eyebrow">' + esc(t(label)) + '</span>' +
    '<b>' + (entry ? esc(formatMarketPrice(entry.price, language)) : '—') + '</b>' +
    '<small>' + (entry ? esc(cityLabel(entry.city, language)) : esc(t('Нет предложений'))) + '</small></div>';
}

function priceCell(row, field, language, best, now, helpers) {
  const esc = helpers.esc || defaultEsc;
  const t = value => translate(value, language);
  const price = field === 'sell' ? row.sell : row.buy;
  const date = field === 'sell' ? row.sellDate : row.buyDate;
  const stale = field === 'sell' ? row.sellStale : row.buyStale;
  if (!(price > 0)) return '<td class="market-price missing"><b>—</b><small></small></td>';
  const age = marketAgeLabel(date, language, now);
  const title = date ? (typeof helpers.dateTime === 'function' ? helpers.dateTime(date) : defaultDateTime(date, language)) : '';
  return '<td class="market-price' + (best ? ' best' : '') + (stale ? ' stale' : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' +
    '<b>' + esc(formatMarketPrice(price, language)) + '</b>' +
    '<small>' + (best ? '<em>' + esc(t('Лучшая цена')) + '</em> ' : '') + (age ? esc(age) : '—') + '</small></td>';
}

export function marketResultsHtml(state = {}, language = 'ru', helpers = {}) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const itemImage = helpers.itemImage || (() => '');
  const item = state.item;
  if (!item) {
    return '<section class="panel market-intro-panel"><div class="market-intro">' +
      '<div class="market-intro-icon">' + I('coins') + '</div>' +
      '<div><b>' + esc(t('Цены на рынке')) + '</b>' +
      '<p class="muted">' + esc(t('Выберите предмет из поиска — покажу цену во всех городах и на Чёрном рынке сразу.')) + '</p></div></div></section>';
  }
  const label = marketItemLabel(item, language);
  const alt = marketItemAltLabel(item, language);
  const quality = Number(state.quality) || 1;
  const currentTier = marketItemTier(item.id);
  const tiers = Array.isArray(state.tiers) ? state.tiers : [];
  const tierHtml = tiers.length > 1
    ? '<div class="market-tier" role="group" aria-label="' + esc(t('Тир')) + '">' +
      '<span class="market-control-label">' + esc(t('Тир')) + '</span>' +
      tiers.map(option => {
        const active = Number(option.tier) === currentTier;
        return '<button type="button" class="market-tier-btn' + (active ? ' active' : '') + '" data-market-tier="' + Number(option.tier) + '" data-market-item="' + esc(option.id) + '" aria-pressed="' + active + '" title="T' + Number(option.tier) + '">T' + Number(option.tier) + '</button>';
      }).join('') +
      '</div>'
    : '';
  const qualityHtml = MARKET_QUALITIES.map(entry => {
    const active = entry.value === quality;
    return '<button type="button" class="market-quality-btn' + (active ? ' active' : '') + '" data-market-quality="' + entry.value + '" aria-pressed="' + active + '" title="' + esc(t(entry.label)) + '">' + esc(t(entry.label)) + '</button>';
  }).join('');
  const header = '<section class="panel market-item-panel"><div class="market-item-head">' +
    '<div class="market-item-identity">' + itemImage(item.id) +
    '<div><div class="eyebrow">' + esc(t('Цена на рынке')) + '</div>' +
    '<h2>' + esc(label) + '</h2>' +
    '<div class="market-item-sub"><span class="pill">' + esc(tierLabel(item.id)) + '</span>' +
    (alt ? '<span class="muted">' + esc(alt) + '</span>' : '') +
    '<span class="muted market-item-id">' + esc(item.id) + '</span></div></div></div>' +
    '<div class="market-controls">' + tierHtml +
    '<div class="market-quality" role="group" aria-label="' + esc(t('Качество предмета')) + '">' + qualityHtml + '</div>' +
    '</div>' +
    '</div></section>';
  if (state.loading) {
    return header + '<section class="panel"><div class="pad"><div class="notice market-loading">' + esc(t('Загружаем цены…')) + '</div></div></section>';
  }
  if (state.error) {
    const retry = typeof helpers.button === 'function'
      ? helpers.button(t('Повторить'), 'refresh', 'market-retry', 'small')
      : '<button class="btn small" type="button" data-action="market-retry">' + esc(t('Повторить')) + '</button>';
    return header + '<section class="panel"><div class="pad stack"><div class="notice market-error">' + esc(t('Не удалось загрузить цены')) + '. ' + esc(t(state.error)) + '</div><div>' + retry + '</div></div></section>';
  }
  const now = Number.isFinite(state.now) ? state.now : Date.now();
  const cityRows = marketCityRows(state.rows, item.id, quality, { now });
  const summary = marketSummary(cityRows);
  const hasData = Boolean(summary.cheapestBuy || summary.highestSell);
  const table = hasData
    ? '<div class="market-summary">' +
        summaryCard('Купить дешевле', summary.cheapestBuy, language, t, esc) +
        summaryCard('Продать дороже', summary.highestSell, language, t, esc) +
      '</div>' +
      '<div class="market-table-wrap"><table class="table market-table"><thead><tr>' +
      '<th>' + esc(t('Город')) + '</th>' +
      '<th>' + esc(t('Продают от')) + '</th>' +
      '<th>' + esc(t('Покупают до')) + '</th>' +
      '</tr></thead><tbody>' +
      cityRows.map(row => '<tr>' +
        '<td class="market-city">' + esc(cityLabel(row.city, language)) + '</td>' +
        priceCell(row, 'sell', language, summary.cheapestBuy?.city === row.city, now, helpers) +
        priceCell(row, 'buy', language, summary.highestSell?.city === row.city, now, helpers) +
        '</tr>').join('') +
      '</tbody></table></div>'
    : '<div class="empty">' + esc(t('Цены не найдены. Возможно, предмет не торгуется на рынке или данные ещё не обновились.')) + '</div>';
  const qualityLabel = MARKET_QUALITIES.find(entry => entry.value === quality)?.label || '';
  return header + '<section class="panel market-prices-panel">' +
    '<div class="panel-head"><div class="panel-title">' + I('coins') + esc(t('Цены по городам')) + '</div>' +
    '<div class="panel-tools"><span class="pill">' + esc(t('Качество предмета')) + ': ' + esc(t(qualityLabel)) + '</span></div></div>' +
    table +
    '<div class="market-note muted">' + esc(t('Цены из Albion Online Data Project. Данные обновляются игроками и могут быть неактуальными.')) + '</div>' +
    '</section>';
}

export function marketBody(state = {}, language = 'ru', helpers = {}) {
  const t = value => translate(value, language);
  const esc = helpers.esc || defaultEsc;
  const I = helpers.I || (() => '');
  const button = helpers.button || ((text, icon, action, classes = '') => '<button class="btn ' + classes + '" type="button" data-action="' + action + '">' + (icon ? I(icon) : '') + esc(text) + '</button>');
  const query = state.item ? marketItemLabel(state.item, language) : String(state.query || '');
  const matches = Array.isArray(state.matches) ? state.matches : [];
  const open = state.open === true;
  const active = Number(state.active) || 0;
  const refresh = state.item ? button(t('Обновить'), 'refresh', 'market-refresh', 'small') : '';
  const searchPanel = '<section class="panel market-search-panel"><div class="panel-head"><div class="panel-title">' + I('search') + esc(t('Поиск предмета')) + '</div></div>' +
    '<div class="panel-body"><form class="market-search-form" data-form="market-search">' +
    '<div class="market-search-row"><div class="market-input-wrap">' +
    '<label class="field market-item-field" for="market-item">' + esc(t('Предмет')) +
    '<input id="market-item" name="item" type="text" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="' + open + '" aria-controls="market-results" placeholder="' + esc(t('Например, палаш или T4_MAIN_SWORD')) + '" value="' + esc(query) + '">' +
    '</label>' +
    '<div class="item-results market-results' + (open ? '' : ' hidden') + '" id="market-results" role="listbox">' +
    marketAutocompleteHtml(matches, active, language, helpers) +
    '</div></div>' +
    '<button class="btn primary market-find-btn" type="submit">' + I('search') + esc(t('Найти')) + '</button>' +
    '</div></form></div></section>';
  const head = '<div class="page-head market-head"><div><div class="eyebrow">' + esc(t('Рынок')) + '</div>' +
    '<h1>' + esc(t('Цены на рынке')) + '</h1>' +
    '<p>' + esc(t('Проверьте цену любого предмета во всех городах и на Чёрном рынке.')) + '</p></div>' +
    (refresh ? '<div class="panel-tools">' + refresh + '</div>' : '') + '</div>';
  return head + '<div class="market-layout">' + searchPanel +
    '<div id="market-output">' + marketResultsHtml(state, language, helpers) + '</div></div>';
}
