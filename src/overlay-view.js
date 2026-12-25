import { translate, localeOf } from './i18n.js';

export const OVERLAY_WIDGETS = ['pveFame', 'fameCredits', 'might', 'favor', 'buffs', 'portal'];
export const OVERLAY_CORNERS = ['tr', 'tl', 'br', 'bl'];
export const OVERLAY_SCALE_MIN = 0.5;
export const OVERLAY_SCALE_MAX = 2;
export const OVERLAY_OPACITY_MIN = 0.2;
export const OVERLAY_OPACITY_MAX = 1;
export const OVERLAY_OPACITY_DEFAULT = 0.85;
export const LOOT_OPACITY_DEFAULT = 0.94;
export const LOOT_ROWS_MIN = 1;
export const LOOT_ROWS_MAX = 5;
export const LOOT_ROWS_DEFAULT = 5;
export const DEFAULT_LOOT_OVERLAY = { enabled: false, collapsed: false, corner: 'br', x: null, y: null, rows: LOOT_ROWS_DEFAULT, opacity: LOOT_OPACITY_DEFAULT, transparent: false, scaleX: 1, scaleY: 1 };
export const DEFAULT_OVERLAY = { enabled: false, configured: false, collapsed: false, hidden: false, buffAlerts: true, corner: 'tr', widgets: ['pveFame', 'fameCredits', 'might', 'favor', 'portal'], x: null, y: null, opacity: OVERLAY_OPACITY_DEFAULT, transparent: false, scaleX: 1, scaleY: 1, loot: { ...DEFAULT_LOOT_OVERLAY } };

const icons = {
  sword: '<path d="M21 3 10 14 M21 3l-1 5-7 7-3-3 7-7z M6 13l5 5 M4 20l4-4"/>',
  spark: '<path d="M11 2c.8 4.7 3.3 7.2 8 8-4.7.8-7.2 3.3-8 8-.8-4.7-3.3-7.2-8-8 4.7-.8 7.2-3.3 8-8z M19 15c.4 2 1 2.6 3 3-2 .4-2.6 1-3 3-.4-2-1-2.6-3-3 2-.4 2.6-1 3-3z"/>',
  might: '<path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 8l1.3 2.7 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3-2.2-2.1 3-.4z"/>',
  favor: '<path d="M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10z"/>',
  chest: '<path d="M3 10V7l3-3h12l3 3v3 M3 10h18v10H3z M3 13h18 M10 11h4v5h-4z"/>',
  portal: '<path d="M12 2 21 7v10l-9 5-9-5V7z M12 6l5 3v6l-5 3-5-3V9z M12 9v6"/>',
  buffs: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.4 1.8 M9 3h6"/>',
  collapse: '<path d="m6 15 6-6 6 6"/>',
  expand: '<path d="m6 9 6 6 6-6"/>'
};
const I = name => '<svg class="ov-ico" viewBox="0 0 24 24" aria-hidden="true">' + (icons[name] || '') + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const zoneTypes = { black: 'Чёрная зона', royal: 'Королевская зона', tunnel: 'Туннель', ho: 'Укрытие', breci: 'Брецилен', 'gold port': 'Золотой портал', 'gold portal': 'Золотой портал' };
const typeLabel = (type, t) => String(type || '').split(',').map(part => {
  const key = part.trim().toLowerCase();
  return zoneTypes[key] ? t(zoneTypes[key]) : part.trim();
}).filter(Boolean).join(' · ') || t('Другая зона');

function block(icon, title, content) {
  return '<section class="ov-block"><div class="ov-block-title">' + I(icon) + '<span>' + esc(title) + '</span></div>' + content + '</section>';
}

export function formatBuffTime(ms) {
  const total = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  if (total >= 86400) {
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    return days + 'd ' + hours + 'h';
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0 ? hours + ':' + String(minutes).padStart(2, '0') + ':' + seconds : minutes + ':' + seconds;
}

function buffTile(buff) {
  const hasRemaining = buff.remainingMs !== undefined && buff.remainingMs !== null && Number.isFinite(Number(buff.remainingMs));
  const duration = Math.max(0, Number(buff.durationMs || (hasRemaining ? buff.remainingMs : 0)) || 0);
  const remaining = Math.max(0, hasRemaining ? Number(buff.remainingMs) : duration);
  const expired = hasRemaining && remaining <= 0;
  const warn = !expired && remaining > 0 && remaining <= 10000;
  const percent = duration > 0 ? Math.max(0, Math.min(100, Math.round(remaining / duration * 100))) : 0;
  const stacks = Math.max(1, Math.trunc(Number(buff.stacks) || 1));
  const name = typeof buff.name === 'string' ? buff.name : '';
  const initial = name.replace(/^[^A-Za-z0-9]+/, '').slice(0, 1).toUpperCase() || '?';
  const endsAt = Number(buff.endsAt);
  const ends = Number.isFinite(endsAt) && endsAt > 0 ? Math.round(endsAt) : 0;
  const debuff = buff.kind === 'debuff';
  const image = name ? '<img src="/spell-image/' + encodeURIComponent(name) + '" alt="" decoding="async">' : '';
  return '<div class="ov-buff' + (debuff ? ' debuff' : '') + (warn ? ' warn' : '') + (expired ? ' expired' : '') + '" data-buff-id="' + esc(buff.id) + '" data-buff-ends="' + ends + '" data-buff-dur="' + Math.round(duration) + '">' +
    '<span class="ov-buff-icon">' + image + '<i>' + esc(initial) + '</i>' + (stacks > 1 ? '<em>×' + stacks + '</em>' : '') + '</span>' +
    '<span class="ov-buff-time">' + esc(formatBuffTime(remaining)) + '</span>' +
    '<span class="ov-buff-bar"><i style="width:' + percent + '%"></i></span></div>';
}

export function overlayBody(state, config, zone, lang = 'ru') {
  const t = text => translate(text, lang);
  const locale = localeOf(lang);
  const num = (value, digits = 0) => Number(value || 0).toLocaleString(locale, { maximumFractionDigits: digits });
  const widgets = Array.isArray(config?.widgets) ? config.widgets : [];
  const running = state?.status === 'running';
  const statusText = running ? 'Захват активен' : state?.status === 'starting' ? 'Запуск захвата…' : 'Захват остановлен';
  const toggle = (collapsed, label, icon) => '<button class="ov-btn" type="button" data-ov-toggle="' + (collapsed ? '1' : '0') + '" title="' + esc(t(label)) + '" aria-label="' + esc(t(label)) + '">' + I(icon) + '</button>';
  const move = '<button class="ov-btn ov-move-btn" type="button" data-ov-move="1" title="' + esc(t('Переместить оверлей')) + '" aria-label="' + esc(t('Переместить оверлей')) + '"><svg class="ov-ico ov-ico-dot" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/></svg></button>';
  const stateDot = '<span class="ov-state' + (running ? ' on' : '') + '"><i></i></span>';
  if (config?.collapsed) {
    return '<div class="ov-strip"><span class="ov-brand">AO Liana</span>' + stateDot + move + toggle(true, 'Развернуть оверлей', 'expand') + '</div>';
  }
  const html = ['<div class="ov-top"><span class="ov-brand">AO Liana</span><span class="ov-right"><span class="ov-state' + (running ? ' on' : '') + '"><i></i>' + esc(t(statusText)) + '</span>' + move + toggle(false, 'Свернуть оверлей', 'collapse') + '</span></div>'];

  const stats = [
    ['pveFame', 'sword', 'Слава PvE', num(state?.stats?.pveFame)],
    ['fameCredits', 'spark', 'Свободка', num(state?.stats?.fameCredits)],
    ['might', 'might', 'Могущество', (state?.stats?.might || 0) < 1000 ? num(state?.stats?.might, 1) : num(state?.stats?.might)],
    ['favor', 'favor', 'Благосклонность', (state?.stats?.favor || 0) < 1000 ? num(state?.stats?.favor, 1) : num(state?.stats?.favor)]
  ].filter(item => widgets.includes(item[0]));
  if (stats.length) {
    html.push('<div class="ov-stats">' + stats.map(item => '<div class="ov-stat">' + I(item[1]) + '<div><b>' + item[3] + '</b><span>' + esc(t(item[2])) + '</span></div></div>').join('') + '</div>');
  }

  if (widgets.includes('buffs')) {
    const buffs = Array.isArray(state?.buffs) ? state.buffs.filter(buff => buff && typeof buff.name === 'string' && buff.name) : [];
    const content = buffs.length
      ? '<div class="ov-buffs">' + buffs.map(buffTile).join('') + '</div>'
      : '<div class="ov-muted">' + esc(t('Нет активных эффектов')) + '</div>';
    html.push(block('buffs', t('Эффекты'), content));
  }

  if (widgets.includes('portal')) {
    if (!zone) html.push(block('portal', t('Портал'), '<div class="ov-muted">' + esc(t('Наведите курсор на портал в игре')) + '</div>'));
    else if (zone.missing) html.push(block('portal', t('Портал'), '<div class="ov-zone"><b>' + esc(zone.name) + '</b></div><div class="ov-muted">' + esc(t('Зона не найдена')) + '</div>'));
    else {
      const chestRows = [['Большой золотой', 'Big Gold Chest', 'gold'], ['Малый золотой', 'Small Gold Chest', 'gold'], ['Синий', 'Blue Chest', 'blue'], ['Зелёный', 'Green Chest', 'green']]
        .map(([label, key, color]) => '<div class="ov-chest ' + color + '">' + I('chest') + '<span>' + esc(t(label)) + '</span><b>' + num(zone.chests?.[key] || 0) + '</b></div>').join('');
      html.push(block('portal', t('Портал'),
        '<div class="ov-zone"><b>' + esc(zone.name) + '</b><span class="ov-pill">T' + esc(zone.tier || '—') + ' · ' + esc(typeLabel(zone.type, t)) + '</span></div>' +
        '<div class="ov-chests">' + chestRows + '</div>'));
    }
  }

  if (html.length === 1) return html[0] + '<div class="ov-empty">' + esc(t('Выберите, что показывать в настройках оверлея.')) + '</div>';
  return html.join('');
}
