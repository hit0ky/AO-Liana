import { translate, localeOf } from './i18n.js';
const locale = lang => localeOf(lang);
const numFmt = (value, lang) => Number(value || 0).toLocaleString(locale(lang), { maximumFractionDigits: 0 });
const dateFmt = (ts, lang) => ts
  ? new Date(ts).toLocaleString(locale(lang), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function itemName(id, h) {
  if (!id) return '';
  try { return h.itemLabel?.(id) || id; } catch { return id; }
}

function silverRow(silver, lang, I) {
  if (!(silver > 0)) return '';
  return '<div class="trade-silver">' + I('coins') + '<span>Серебро</span><b>' + numFmt(silver, lang) + '</b></div>';
}

function itemRow(item, lang, h) {
  const { I, itemImage } = h;
  const rawId = typeof item.itemId === 'string' ? item.itemId : '';
  const id = /^[A-Z0-9_@.-]{2,100}$/i.test(rawId) ? rawId : '';
  const icon = id
    ? itemImage(id)
    : '<span class="item-frame trade-item-fallback"><span class="item-fallback">' + I('diamond') + '</span></span>';
  const label = id ? (itemName(id, h) || id) : ('Предмет #' + item.itemIndex);
  return '<div class="trade-item">' + icon + '<span class="trade-item-name">' + esc(label) + '</span>' +
    '<b class="trade-item-qty">×' + numFmt(item.quantity, lang) + '</b></div>';
}

function sideBlock(direction, title, side, lang, h) {
  const items = Array.isArray(side?.items) ? side.items : [];
  const silver = Number(side?.silver || 0);
  const rows = [];
  if (silver > 0) rows.push(silverRow(silver, lang, h.I));
  for (const item of items) rows.push(itemRow(item, lang, h));
  return '<div class="trade-side ' + direction + '">' +
    '<div class="trade-side-title">' + title + '</div>' +
    (rows.length
      ? '<div class="trade-items">' + rows.join('') + '</div>'
      : '<div class="trade-side-empty">Ничего</div>') +
    '</div>';
}

export function tradeCard(trade, lang, h) {
  const { I } = h;
  const partner = trade?.partner && typeof trade.partner === 'object' ? trade.partner : {};
  const partnerName = typeof partner.name === 'string' ? partner.name.trim() : '';
  const displayName = partnerName || (partner.objectId ? '#' + partner.objectId : '');
  const initial = displayName.replace(/^#/, '').trim().charAt(0).toUpperCase() || '?';
  const guild = partner.guild ? '<small>' + esc(partner.guild) + '</small>' : '';
  const favorite = trade?.favorite === true;
  const starTitle = favorite ? 'Убрать из избранного' : 'Добавить в избранное';
  const id = String(trade?.id || ((trade?.tradeId || '') + ':' + (trade?.ts || '')));
  const who = displayName || translate('Партнёр', lang);
  const gaveTitle = esc(who) + ' ' + esc(translate('отдал', lang));
  const receivedTitle = esc(who) + ' ' + esc(translate('получил', lang));
  return '<article class="trade-card' + (favorite ? ' favorite' : '') + '">' +
    '<div class="trade-head">' +
    '<span class="trade-avatar">' + esc(initial) + '</span>' +
    '<div class="trade-partner"><b>' + esc(displayName || 'Неизвестный игрок') + '</b>' + guild + '</div>' +
    '<time class="trade-time">' + esc(dateFmt(trade?.ts, lang)) + '</time>' +
    '<button class="trade-star' + (favorite ? ' active' : '') + '" type="button" data-trade-favorite="' + esc(id) + '" data-favorite="' + (favorite ? 'true' : 'false') + '" title="' + starTitle + '" aria-label="' + starTitle + '">' + I('star') + '</button>' +
    '</div>' +
    '<div class="trade-sides">' +
    sideBlock('incoming', gaveTitle, trade?.incoming, lang, h) +
    sideBlock('outgoing', receivedTitle, trade?.outgoing, lang, h) +
    '</div>' +
    '</article>';
}

function tradePanel(icon, title, trades, emptyText, tools, lang, h) {
  return '<section class="panel trade-panel"><div class="panel-head"><div class="panel-title">' + h.I(icon) + title + '</div>' +
    (tools ? '<div class="panel-tools muted">' + tools + '</div>' : '') + '</div>' +
    (trades.length
      ? '<div class="trade-list">' + trades.map(trade => tradeCard(trade, lang, h)).join('') + '</div>'
      : '<div class="empty">' + emptyText + '</div>') +
    '</section>';
}

function metric(icon, value, label, I) {
  return '<div class="metric"><div class="metric-icon">' + I(icon) + '</div><div><div class="metric-value">' + esc(value) +
    '</div><div class="metric-label">' + label + '</div></div></div>';
}

export function tradeHistoryBody(data, lang, h) {
  const { heading, I } = h;
  const head = heading('trades', 'История трейдов', 'Завершённые трейды: что и сколько партнёр отдал и получил, включая серебро.');
  if (!data || typeof data !== 'object') return head + '<div class="empty">Загрузка…</div>';
  const recent = Array.isArray(data.recent) ? data.recent : [];
  const favorites = Array.isArray(data.favorites) ? data.favorites : [];
  const limit = Number.isFinite(Number(data.limit)) ? Number(data.limit) : 20;
  const total = recent.length + favorites.length;
  return head +
    '<div class="metrics metrics-3">' +
    metric('trade', total, 'Всего трейдов', I) +
    metric('star', favorites.length, 'Избранные', I) +
    metric('clock', recent.length + ' / ' + limit, 'Последние', I) +
    '</div>' +
    '<div class="notice trades-note">История сохраняется локально на компьютере. Избранные трейды не удаляются и показываются отдельным списком.</div>' +
    '<div class="trades-layout">' +
    tradePanel('star', 'Избранные трейды', favorites, 'Избранных трейдов пока нет. Нажмите на звёздочку у трейда, чтобы сохранить его навсегда.', favorites.length ? String(favorites.length) : '', lang, h) +
    tradePanel('clock', 'Последние трейды', recent, 'Завершённых трейдов пока нет. Запустите захват и совершите трейд в Albion Online.', 'до ' + limit, lang, h) +
    '</div>';
}
