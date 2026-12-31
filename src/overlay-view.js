import { translate, localeOf } from './i18n.js';

export const OVERLAY_THEMES = ['dark', 'orange', 'light'];
export const DEFAULT_OVERLAY_THEME = 'dark';
export const OVERLAY_WIDGETS = ['pveFame', 'fameCredits', 'might', 'favor', 'buffs', 'portal'];
export const OVERLAY_CORNERS = ['tr', 'tl', 'br', 'bl'];
export const OVERLAY_SCALE_MIN = 0.5;
export const OVERLAY_SCALE_MAX = 2;
export const OVERLAY_OPACITY_MIN = 0.2;
export const OVERLAY_OPACITY_MAX = 1;
export const OVERLAY_OPACITY_DEFAULT = 0.85;
export const DEFAULT_OVERLAY = { enabled: false, configured: false, collapsed: false, hidden: false, buffAlerts: true, corner: 'tr', widgets: ['pveFame', 'fameCredits', 'might', 'favor', 'portal'], x: null, y: null, opacity: OVERLAY_OPACITY_DEFAULT, scaleX: 1, scaleY: 1 };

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
const zoneTypes = { black: 'Чёрная зона', royal: 'Королевская зона', tunnel: 'Туннель', ho: 'Укрытие', breci: 'Brecilien', 'gold port': 'Золотой портал', 'gold portal': 'Золотой портал' };
const worldBiomes = { forest: 'Лес', highland: 'Нагорье', steppe: 'Степь', swamp: 'Болото', mountain: 'Горы', mists: 'Туманы' };

const zoneTones = ['blue', 'yellow', 'red', 'black', 'city', 'city-black'];

function ordinaryZoneHtml(zone, t) {
  const color = String(zone.color || '').toLowerCase();
  const tone = zoneTones.includes(color) ? color : 'neutral';
  const tierNumber = Number(zone.tier);
  const hasTier = zone.tier !== null && zone.tier !== undefined && zone.tier !== '' && Number.isFinite(tierNumber);
  const tier = hasTier ? '<span class="ov-pill">' + esc(t('Тир') + ' ' + tierNumber) + '</span>' : '';
  const name = '<b class="ov-zone-name">' + esc(String(zone.name ?? '').trim()) + '</b>';
  const city = String(zone.city ?? '').trim();
  const cityLine = city ? '<span class="ov-zone-meta"><span class="ov-zone-key">' + esc(t('Ближайший город')) + ':</span><span class="ov-zone-val">' + esc(city) + '</span></span>' : '';
  const biome = worldBiomes[zone.biome] ? '<span class="ov-zone-tag">' + esc(t(worldBiomes[zone.biome])) + '</span>' : '';
  const qualityNumber = Number(zone.quality);
  const hasQuality = zone.quality !== null && zone.quality !== undefined && zone.quality !== '' && Number.isFinite(qualityNumber);
  const qualityLevel = Math.max(0, Math.min(6, Math.round(qualityNumber)));
  const pips = '<span class="ov-zone-pips" aria-hidden="true">' + Array.from({ length: 6 }, (_, index) => '<i' + (index < qualityLevel ? ' class="on"' : '') + '></i>').join('') + '</span>';
  const quality = hasQuality ? '<span class="ov-zone-meta"><span class="ov-zone-key">' + esc(t('Качество зоны')) + ':</span><span class="ov-zone-val">' + esc(qualityNumber) + '</span>' + pips + '</span>' : '';
  let parts;
  if (color === 'blue' || color === 'yellow') parts = [tier, name, cityLine];
  else if (color === 'red') parts = [name, tier, biome];
  else if (color === 'black') parts = [biome, quality, name, tier];
  else if (color === 'city' || color === 'city-black') {
    const mark = '<span class="ov-pill">' + esc(t(color === 'city-black' ? 'Город чёрной зоны' : 'Город')) + '</span>';
    const exit = zone.portal === true ? '<span class="ov-zone-meta ov-zone-exit"><span class="ov-zone-val">' + esc(t('Выход в Дороги Авалона')) + '</span></span>' : '';
    parts = [name, mark, biome, exit];
  } else parts = [name, tier];
  return '<div class="ov-zone ov-zone-card z-' + esc(tone) + '">' + parts.filter(Boolean).join('') + '</div>';
}
const typeLabel = (type, t) => String(type || '').split(',').map(part => {
  const key = part.trim().toLowerCase();
  return zoneTypes[key] ? t(zoneTypes[key]) : part.trim();
}).filter(Boolean).join(' · ') || t('Другая зона');

function block(icon, title, content) {
  return '<section class="ov-block"><div class="ov-block-title">' + I(icon) + '<span>' + esc(title) + '</span></div>' + content + '</section>';
}

const zoneConfusables = {
  а: 'a', ә: 'a', ɑ: 'a', α: 'a',
  в: 'b', β: 'b',
  с: 'c', ϲ: 'c',
  ԁ: 'd',
  е: 'e', ё: 'e', ε: 'e',
  ɡ: 'g',
  н: 'h',
  і: 'i', ї: 'i', ӏ: 'i', ι: 'i',
  ј: 'j',
  к: 'k', κ: 'k',
  м: 'm', μ: 'm',
  о: 'o', ο: 'o',
  р: 'p', ρ: 'p',
  ѕ: 's',
  т: 't', τ: 't',
  ν: 'v',
  х: 'x', χ: 'x',
  у: 'y', ү: 'y', υ: 'y'
};

export function normalizeZoneKey(value) {
  let out = '';
  for (const ch of String(value ?? '').normalize('NFKC').toLowerCase()) {
    const mapped = zoneConfusables[ch] || ch;
    if ((mapped >= 'a' && mapped <= 'z') || (mapped >= '0' && mapped <= '9')) out += mapped;
  }
  return out;
}

export function buildZoneKeyIndex(zones) {
  const index = new Map();
  for (const name of Object.keys(zones || {})) {
    const key = normalizeZoneKey(name);
    if (key && !index.has(key)) index.set(key, name);
  }
  return index;
}

export function resolveOverlayZone(zones, index, detectedZone, kind = 'avalon') {
  if (!detectedZone) return null;
  const isOrdinary = kind === 'ordinary';
  const zoneKind = isOrdinary ? 'ordinary' : 'avalon';
  const own = name => typeof name === 'string' && zones && Object.prototype.hasOwnProperty.call(zones, name) ? zones[name] : null;
  const exact = own(detectedZone);
  if (exact) return { kind: zoneKind, name: detectedZone, ...exact };
  const key = normalizeZoneKey(detectedZone);
  const matched = key && index && index.get(key);
  const data = matched ? own(matched) : null;
  if (data) return { kind: zoneKind, name: matched, ...data };
  return { kind: zoneKind, name: detectedZone, missing: true };
}

export function normalizeOverlayTheme(value) {
  return OVERLAY_THEMES.includes(value) ? value : DEFAULT_OVERLAY_THEME;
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

  const statItems = {
    pveFame: ['sword', 'Слава PvE', num(state?.stats?.pveFame)],
    fameCredits: ['spark', 'Свободка', num(state?.stats?.fameCredits)],
    might: ['might', 'Могущество', (state?.stats?.might || 0) < 1000 ? num(state?.stats?.might, 1) : num(state?.stats?.might)],
    favor: ['favor', 'Благосклонность', (state?.stats?.favor || 0) < 1000 ? num(state?.stats?.favor, 1) : num(state?.stats?.favor)]
  };
  const seen = new Set();
  let stats = [];
  const flushStats = () => {
    if (!stats.length) return;
    html.push('<div class="ov-stats">' + stats.map(item => '<div class="ov-stat">' + I(item[0]) + '<div><b>' + item[2] + '</b><span>' + esc(t(item[1])) + '</span></div></div>').join('') + '</div>');
    stats = [];
  };

  for (const id of widgets) {
    if (typeof id !== 'string' || seen.has(id)) continue;
    if (statItems[id]) {
      seen.add(id);
      stats.push(statItems[id]);
      continue;
    }
    if (id === 'buffs') {
      seen.add(id);
      flushStats();
      const buffs = Array.isArray(state?.buffs) ? state.buffs.filter(buff => buff && typeof buff.name === 'string' && buff.name) : [];
      const content = buffs.length
        ? '<div class="ov-buffs">' + buffs.map(buffTile).join('') + '</div>'
        : '<div class="ov-muted">' + esc(t('Нет активных эффектов')) + '</div>';
      html.push(block('buffs', t('Эффекты'), content));
      continue;
    }
    if (id === 'portal') {
      seen.add(id);
      flushStats();
      if (!zone) html.push(block('portal', t('Портал'), '<div class="ov-muted">' + esc(t('Наведите курсор на локацию или портал в игре')) + '</div>'));
      else if (zone.kind === 'ordinary') {
        if (zone.missing) html.push(block('portal', t('Зона'), '<div class="ov-zone"><b>' + esc(zone.name) + '</b></div><div class="ov-muted">' + esc(t('Зона не найдена')) + '</div>'));
        else html.push(block('portal', t('Зона'), ordinaryZoneHtml(zone, t)));
      } else if (zone.missing) html.push(block('portal', t('Портал'), '<div class="ov-zone"><b>' + esc(zone.name) + '</b></div><div class="ov-muted">' + esc(t('Зона не найдена')) + '</div>'));
      else {
        const chestRows = [['Большой золотой', 'Big Gold Chest', 'gold'], ['Малый золотой', 'Small Gold Chest', 'gold'], ['Синий', 'Blue Chest', 'blue'], ['Зелёный', 'Green Chest', 'green']]
          .map(([label, key, color]) => '<div class="ov-chest ' + color + '">' + I('chest') + '<span>' + esc(t(label)) + '</span><b>' + num(zone.chests?.[key] || 0) + '</b></div>').join('');
        html.push(block('portal', t('Портал'),
          '<div class="ov-zone"><b>' + esc(zone.name) + '</b><span class="ov-pill">T' + esc(zone.tier || '—') + ' · ' + esc(typeLabel(zone.type, t)) + '</span></div>' +
          '<div class="ov-chests">' + chestRows + '</div>'));
      }
    }
  }
  flushStats();

  if (html.length === 1) return html[0] + '<div class="ov-empty">' + esc(t('Выберите, что показывать в настройках оверлея.')) + '</div>';
  return html.join('');
}
