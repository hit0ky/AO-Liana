import { translate, localeOf } from './i18n.js';

export const ROUTE_TIMER_WARN_MS = 5 * 60 * 1000;
export const ROUTE_ZONE_ZONES_LABEL = 'Порталов';
const CHESTS = [
  ['Big Gold Chest', 'Большой золотой'],
  ['Small Gold Chest', 'Малый золотой'],
  ['Blue Chest', 'Синий'],
  ['Green Chest', 'Зелёный']
];

const escDefault = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function localDateKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

export function checksToday(checks, now = Date.now()) {
  const key = localDateKey(now);
  const grouped = new Map();
  for (const check of Array.isArray(checks) ? checks : []) {
    if (!check || typeof check.zone !== 'string' || !check.zone || !Number.isFinite(Number(check.at))) continue;
    if (localDateKey(check.at) !== key) continue;
    const item = grouped.get(check.zone) || { zone: check.zone, at: 0, count: 0, manual: false, detected: false, routeId: '' };
    item.count++;
    if (Number(check.at) >= item.at) {
      item.at = Number(check.at);
      item.routeId = check.routeId || '';
    }
    if (check.source === 'detected') item.detected = true;
    else item.manual = true;
    grouped.set(check.zone, item);
  }
  return [...grouped.values()].sort((a, b) => b.at - a.at);
}

export function historyRoutes(checks, trail, now = Date.now()) {
  const key = localDateKey(now);
  const groups = new Map();
  const list = (Array.isArray(checks) ? checks : [])
    .filter(check => check && typeof check.zone === 'string' && check.zone && Number.isFinite(Number(check.at)) && localDateKey(check.at) === key)
    .map(check => ({
      zone: check.zone,
      at: Number(check.at),
      source: check.source === 'detected' ? 'detected' : 'manual',
      routeId: typeof check.routeId === 'string' ? check.routeId : '',
      tripId: typeof check.tripId === 'string' && check.tripId ? check.tripId : '',
      from: typeof check.from === 'string' ? check.from : '',
      to: typeof check.to === 'string' ? check.to : '',
      exitAt: Number(check.exitAt) > 0 ? Number(check.exitAt) : 0,
      closesAt: Number(check.closesAt) > 0 ? Number(check.closesAt) : 0,
      exitClosesAt: Number(check.exitClosesAt) > 0 ? Number(check.exitClosesAt) : 0
    }))
    .sort((a, b) => a.at - b.at);
  for (const check of list) {
    const id = check.tripId || 'legacy';
    let group = groups.get(id);
    if (!group) { group = { id, stops: [] }; groups.set(id, group); }
    group.stops.push(check);
  }
  const trailEntry = value => ({
    zone: typeof value?.zone === 'string' ? value.zone : '',
    at: Number(value?.at) > 0 ? Number(value.at) : 0
  });
  const entrance = trailEntry(trail?.entrance);
  const exit = trailEntry(trail?.exit);
  const journeys = [];
  for (const group of groups.values()) {
    const stops = group.stops;
    let from = '';
    let fromAt = 0;
    let to = '';
    let exitAt = 0;
    let exitClosesAt = 0;
    for (const stop of stops) {
      if (!from && stop.from) { from = stop.from; fromAt = stop.at; }
      if (stop.to) to = stop.to;
      if (stop.exitAt > exitAt) exitAt = stop.exitAt;
      if (stop.exitClosesAt) exitClosesAt = stop.exitClosesAt;
    }
    if (group.id === 'legacy') {
      if (!from && entrance.zone && entrance.at && localDateKey(entrance.at) === key) { from = entrance.zone; fromAt = entrance.at; }
      if (!to && exit.zone && exit.at && localDateKey(exit.at) === key) { to = exit.zone; exitAt = exit.at; }
    }
    const startedAt = stops[0].at;
    const lastStopAt = stops[stops.length - 1].at;
    const endedAt = exitAt || lastStopAt;
    const closes = stops.map(stop => stop.closesAt).filter(value => value > 0).sort((a, b) => a - b);
    const future = closes.filter(value => value > now);
    const closesAt = future.length ? future[0] : (closes.length ? closes[closes.length - 1] : 0);
    journeys.push({
      id: group.id,
      from, fromAt, to, exitAt, exitClosesAt,
      startedAt, endedAt, open: !to && !exitAt,
      stops, closesAt,
      manual: stops.some(stop => stop.source === 'manual'),
      detected: stops.some(stop => stop.source === 'detected'),
      lastAt: Math.max(endedAt, lastStopAt)
    });
  }
  journeys.sort((a, b) => b.lastAt - a.lastAt);
  return journeys;
}

function closingWhenLabel(at, lang, now) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '—';
  const time = timeLabel(at, lang);
  return localDateKey(at) === localDateKey(now) ? time : date.toLocaleDateString(localeOf(lang)) + ' ' + time;
}

function historyCountdownHtml(closesAt, now, t, esc) {
  if (!closesAt) return '';
  const view = routeTimerView({ minutes: 1, startedAt: closesAt - 60000, endsAt: closesAt }, now);
  const classes = view.overdue ? ' overdue' : view.warning ? ' warning' : '';
  return '<span class="route-history-closing"><span class="route-history-closing-label">' + esc(t('До закрытия')) + '</span>' +
    '<b class="route-history-countdown' + classes + '" data-route-history-timer data-ends-at="' + esc(closesAt) + '">' + esc(view.text) + '</b></span>';
}

export function historyDetailHtml(journey, lang, helpers = {}) {
  const t = value => translate(value, lang);
  const esc = helpers.esc || escDefault;
  const I = helpers.I || (() => '');
  const zoneDetails = helpers.zoneDetails || (() => null);
  const now = helpers.now || Date.now();
  const stops = Array.isArray(journey?.stops) ? journey.stops : [];
  if (!stops.length) return '<div class="empty">' + esc(t('Сегодня порталы ещё не проверялись.')) + '</div>';
  const open = journey.open === true;
  const from = journey.from || t('Вход не определён');
  const to = journey.to || (open ? t('В пути') : t('Выход не определён'));
  const summary = '<div class="route-history-detail-head">' +
    '<div class="route-history-route"><span class="route-history-from">' + esc(from) + '</span><span class="route-history-arrow">→</span><span class="route-history-to">' + esc(to) + '</span></div>' +
    '<div class="route-history-tags"><span class="pill' + (open ? ' route-history-open' : '') + '">' + esc(open ? t('В пути') : t('Пройден')) + '</span>' +
    (journey.manual ? '<span class="pill">' + esc(t('Вручную')) + '</span>' : '') + '</div></div>';
  const meta = '<div class="route-history-detail-meta">' +
    '<div><span>' + esc(t('Начало')) + '</span><b>' + esc(timeLabel(journey.startedAt, lang)) + '</b></div>' +
    '<div><span>' + esc(t('Конец')) + '</span><b>' + esc(journey.exitAt ? timeLabel(journey.exitAt, lang) : (open ? t('В пути') : '—')) + '</b></div>' +
    '<div><span>' + esc(t('Порталы по пути')) + '</span><b>' + stops.length + '</b></div>' +
    '</div>';
  const stopRows = stops.map((stop, index) => {
    const info = zoneDetails(stop.zone) || {};
    const tags = (stop.source === 'manual' ? '<span class="pill">' + esc(t('Вручную')) + '</span>' : '') +
      (stop.source === 'detected' ? '<span class="pill">' + esc(t('Пройден')) + '</span>' : '');
    const closing = stop.closesAt
      ? '<div class="route-history-detail-closing"><span>' + esc(t('Закрытие портала')) + ' · ' + esc(closingWhenLabel(stop.closesAt, lang, now)) + '</span>' + historyCountdownHtml(stop.closesAt, now, t, esc) + '</div>'
      : '<div class="route-history-detail-closing muted"><span>' + esc(t('Время закрытия не распознано')) + '</span></div>';
    return '<article class="route-history-detail-stop">' +
      '<div class="route-stop-index">' + (index + 1) + '</div>' +
      '<div class="route-history-detail-stop-main"><div class="route-history-detail-stop-head"><b>' + esc(stop.zone) + '</b>' +
      (info.tier ? '<span class="pill">T' + esc(info.tier) + (info.type ? ' · ' + esc(info.type) : '') + '</span>' : '') +
      '<small>' + esc(timeLabel(stop.at, lang)) + '</small></div>' + closing + '</div>' +
      '<div class="route-history-tags">' + tags + '</div></article>';
  }).join('');
  const exitClosing = journey.exitClosesAt
    ? '<div class="route-history-detail-exit"><span>' + esc(t('Портал выхода')) + ' · ' + esc(closingWhenLabel(journey.exitClosesAt, lang, now)) + '</span>' + historyCountdownHtml(journey.exitClosesAt, now, t, esc) + '</div>'
    : '';
  return summary + meta + (exitClosing ? '<div class="route-history-detail-exits">' + exitClosing + '</div>' : '') +
    '<div class="route-history-detail-stops">' + stopRows + '</div>' +
    '<div class="modal-actions">' +
    '<button class="btn" type="button" data-action="close">' + esc(t('Закрыть')) + '</button>' +
    '<button class="btn primary" type="button" data-history-save="' + esc(journey.id) + '">' + I('plus') + esc(t('Сохранить маршрут')) + '</button>' +
    '</div>';
}

export function formatRouteCountdown(ms) {
  const total = Math.max(0, Math.ceil(Number(ms) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = value => String(value).padStart(2, '0');
  return hours > 0 ? hours + ':' + pad(minutes) + ':' + pad(seconds) : pad(minutes) + ':' + pad(seconds);
}

export function routeTimerView(timer, now = Date.now()) {
  const endsAt = Number(timer?.endsAt);
  if (!Number.isFinite(endsAt) || endsAt <= 0) {
    return { active: false, remaining: 0, text: '', overdue: false, warning: false, duration: 0 };
  }
  const remaining = endsAt - now;
  const duration = Math.max(0, endsAt - (Number(timer?.startedAt) || 0)) || Math.max(0, Number(timer?.minutes) || 0) * 60000;
  return {
    active: true,
    remaining,
    text: formatRouteCountdown(remaining),
    overdue: remaining <= 0,
    warning: remaining > 0 && remaining <= ROUTE_TIMER_WARN_MS,
    duration
  };
}

export function activeRouteTimers(data, now = Date.now()) {
  const timers = [];
  for (const route of Array.isArray(data?.routes) ? data.routes : []) {
    for (const stop of Array.isArray(route.stops) ? route.stops : []) {
      const view = routeTimerView(stop.timer, now);
      if (!view.active) continue;
      timers.push({
        routeId: route.id,
        routeName: route.name,
        stopId: stop.id,
        zone: stop.zone,
        timer: stop.timer,
        ...view
      });
    }
  }
  return timers;
}

function timeLabel(at, lang) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit' });
}

function chestsHtml(meta, t, esc, I) {
  const chests = meta?.chests || {};
  if (!Object.keys(chests).length) return '';
  const rows = CHESTS.map(([key, label]) => {
    const count = Number(chests[key]) || 0;
    return '<span class="route-chest">' + I('chest') + esc(t(label)) + ': <b>' + esc(count) + '</b></span>';
  }).join('');
  return '<div class="route-stop-chests">' + rows + '</div>';
}

function notificationHtml(item, lang, esc, I) {
  const t = value => translate(value, lang);
  const expired = item.kind === 'expired';
  const title = expired ? t('Таймер портала истёк') : t('Скоро истекает таймер портала');
  const detail = expired
    ? esc(item.zone) + ' · ' + esc(t('маршрут')) + ' «' + esc(item.routeName) + '»'
    : esc(item.zone) + ' · ' + esc(t('осталось 5 минут')) + ' · «' + esc(item.routeName) + '»';
  return '<div class="route-note ' + (expired ? 'expired' : 'warning') + '" role="alert">' +
    '<span class="route-note-icon">' + I(expired ? 'clock' : 'bell') + '</span>' +
    '<div class="route-note-main"><b>' + esc(title) + '</b><span>' + detail + '</span></div>' +
    '<button class="btn icon-btn route-note-close" type="button" data-route-note-close="' + esc(item.id) + '" title="' + esc(t('Закрыть уведомление')) + '" aria-label="' + esc(t('Закрыть уведомление')) + '">' + I('close') + '</button>' +
    '</div>';
}

export function routeNotificationsHtml(notifications, lang, helpers = {}) {
  const esc = helpers.esc || escDefault;
  const I = helpers.I || (() => '');
  const list = Array.isArray(notifications) ? notifications : [];
  if (!list.length) return '';
  return list.map(item => notificationHtml(item, lang, esc, I)).join('');
}

export function routePlannerBody(state, lang, helpers = {}) {
  const t = value => translate(value, lang);
  const esc = helpers.esc || escDefault;
  const I = helpers.I || (() => '');
  const heading = helpers.heading || ((k, title, sub, actions = '') => '<div class="page-head"><h1>' + esc(title) + '</h1>' + (actions ? '<div class="panel-tools">' + actions + '</div>' : '') + '</div>');
  const button = helpers.button || ((text, icon, action, classes = '') => '<button class="btn ' + classes + '" data-action="' + esc(action) + '">' + (icon ? I(icon) : '') + esc(text) + '</button>');
  const zoneDetails = helpers.zoneDetails || (() => null);
  const zones = helpers.zones && typeof helpers.zones === 'object' ? helpers.zones : {};
  const zoneNames = helpers.zoneNames || (() => Object.keys(zones).sort((a, b) => a.localeCompare(b)));
  const now = helpers.now || Date.now();
  const routes = Array.isArray(state?.data?.routes) ? state.data.routes : [];
  const checks = Array.isArray(state?.data?.checks) ? state.data.checks : [];
  const today = checksToday(checks, now);
  const journeys = historyRoutes(checks, state?.data?.trail, now);
  const todayByZone = new Map(today.map(item => [item.zone, item]));
  const selectedId = state?.selected && routes.some(route => route.id === state.selected) ? state.selected : routes[0]?.id || '';
  const selected = routes.find(route => route.id === selectedId) || null;
  const activeCount = activeRouteTimers(state?.data, now).filter(item => item.remaining > 0).length;
  const liveZone = typeof state?.live === 'string' ? state.live : '';
  const notifyOn = state?.notificationsEnabled === true;

  const headActions =
    '<button class="btn small route-notify-btn' + (notifyOn ? ' active' : '') + '" type="button" data-action="route-notifications-toggle" title="' + esc(t('Системные уведомления')) + '" aria-pressed="' + String(notifyOn) + '">' + I('bell') + esc(t('Уведомления')) + '</button>' +
    button(t('Новый маршрут'), 'plus', 'route-new', 'primary small');
  const header = heading('routes', t('Планировщик маршрутов'), '', headActions);

  if (state?.loading && !state?.data) {
    return header + '<section class="panel"><div class="empty">' + esc(t('Загрузка маршрутов…')) + '</div></section>';
  }
  if (state?.error && !state?.data) {
    return header + '<section class="panel"><div class="panel-body stack"><div class="notice">' + esc(t('Не удалось загрузить маршруты')) + '</div>' +
      button(t('Повторить'), 'refresh', 'route-retry', 'primary') + '</div></section>';
  }

  const metrics = '<div class="metrics route-metrics">' +
    '<div class="metric"><span class="metric-icon">' + I('route') + '</span><div><div class="metric-value">' + routes.length + '</div><div class="metric-label">' + esc(t('Сохранённые маршруты')) + '</div></div></div>' +
    '<div class="metric"><span class="metric-icon">' + I('clock') + '</span><div><div class="metric-value">' + activeCount + '</div><div class="metric-label">' + esc(t('Активные таймеры')) + '</div></div></div>' +
    '<div class="metric"><span class="metric-icon">' + I('check') + '</span><div><div class="metric-value">' + today.length + '</div><div class="metric-label">' + esc(t('Проверено сегодня')) + '</div></div></div>' +
    '</div>';

  const trail = state?.data?.trail && typeof state.data.trail === 'object' ? state.data.trail : {};
  const trailEntryHtml = (label, entry) => {
    const zone = typeof entry?.zone === 'string' ? entry.zone : '';
    const at = Number(entry?.at) || 0;
    return '<div class="route-trail-item"><span class="route-trail-label">' + esc(t(label)) + '</span>' +
      (zone ? '<b>' + esc(zone) + '</b>' + (at ? '<small>' + esc(timeLabel(at, lang)) + '</small>' : '') : '<b class="route-trail-empty">—</b>') +
      '</div>';
  };
  const trailPanel = '<section class="panel route-trail-panel" id="route-trail-panel">' +
    '<div class="panel-head"><div class="panel-title">' + I('route') + esc(t('Обычные зоны')) + '</div></div>' +
    '<div class="route-trail-items">' + trailEntryHtml('Вход в Авалон', trail?.entrance) + trailEntryHtml('Выход из Авалона', trail?.exit) + '</div></section>';

  const routeList = routes.length
    ? routes.map(route => {
        const checked = route.stops.filter(stop => todayByZone.has(stop.zone)).length;
        const active = route.stops.some(stop => routeTimerView(stop.timer, now).active && routeTimerView(stop.timer, now).remaining > 0);
        return '<button type="button" class="route-list-item' + (route.id === selectedId ? ' active' : '') + '" data-route-select="' + esc(route.id) + '">' +
          '<span class="route-list-icon">' + I('route') + '</span>' +
          '<span class="route-list-main"><b>' + esc(route.name) + '</b><small>' + esc(t('Порталов')) + ': ' + route.stops.length + ' · ' + esc(t('Проверено')) + ': ' + checked + '/' + route.stops.length + '</small></span>' +
          (active ? '<span class="route-list-timer" title="' + esc(t('Есть активный таймер')) + '">' + I('clock') + '</span>' : '') +
          '</button>';
      }).join('')
    : '<div class="empty">' + esc(t('Маршрутов пока нет')) + '</div>';

  const sidePanel = '<aside class="panel route-side"><div class="panel-head"><div class="panel-title">' + I('route') + esc(t('Мои маршруты')) + '</div></div>' +
    '<div class="route-list">' + routeList + '</div></aside>';

  let detail;
  if (!selected) {
    detail = '<section class="panel route-empty"><div class="panel-body route-empty-inner">' +
      '<span class="route-empty-icon">' + I('route') + '</span>' +
      '<h2>' + esc(t('Маршрутов пока нет')) + '</h2>' +
      button(t('Создать маршрут'), 'plus', 'route-new', 'primary') +
      '</div></section>';
  } else {
    const checkedCount = selected.stops.filter(stop => todayByZone.has(stop.zone)).length;
    const total = selected.stops.length;
    const progress = total ? Math.round(checkedCount / total * 100) : 0;
    const liveHas = liveZone && selected.stops.some(stop => stop.zone === liveZone);
    const liveBanner = liveZone
      ? '<div class="route-live"><span>' + I('portal') + esc(t('Оверлей видит портал')) + ': <b>' + esc(liveZone) + '</b></span>' +
        (liveHas ? '<span class="pill">' + esc(t('Уже в маршруте')) + '</span>' : '<button class="btn small" type="button" data-action="route-add-live">' + I('plus') + esc(t('Добавить в маршрут')) + '</button>') +
        '</div>'
      : '';
    const addStop = '<form class="route-add-stop" data-form="route-add-stop">' +
      '<div class="route-add-field"><label class="field" for="route-zone-input">' + esc(t('Добавить портал в маршрут')) +
      '<input id="route-zone-input" name="zone" list="avalon-zone-list" autocomplete="off" spellcheck="false" placeholder="' + esc(t('Например, Hiros-Exozlos')) + '" required></label>' +
      '<button class="btn primary" type="submit">' + I('plus') + esc(t('Добавить')) + '</button></div>' +
      '</form>' +
      '<datalist id="avalon-zone-list">' + zoneNames().map(name => '<option value="' + esc(name) + '"></option>').join('') + '</datalist>';
    const stops = total
      ? '<div class="route-stops">' + selected.stops.map((stop, index) => {
          const meta = zoneDetails(stop.zone) || {};
          const checked = todayByZone.get(stop.zone);
          const timerView = routeTimerView(stop.timer, now);
          const live = liveZone && liveZone === stop.zone;
          const timerMinutes = Number(stop.timer?.minutes) || 30;
          const timerBlock = timerView.active
            ? '<span class="route-timer-caption">' + esc(t('Таймер портала')) + '</span>' +
              '<b class="route-timer-count' + (timerView.overdue ? ' overdue' : timerView.warning ? ' warning' : '') + '" data-route-timer data-timer-route="' + esc(selected.id) + '" data-timer-stop="' + esc(stop.id) + '">' + esc(timerView.text) + '</b>' +
              '<button class="btn small" type="button" data-route-timer-reset="' + esc(stop.id) + '">' + I('refresh') + esc(t('Сбросить')) + '</button>'
            : '<form class="route-timer-form" data-form="route-timer-start" data-stop-id="' + esc(stop.id) + '">' +
              '<label class="route-timer-caption" for="route-timer-' + esc(stop.id) + '">' + esc(t('Таймер, мин')) + '</label>' +
              '<div class="route-timer-row"><input id="route-timer-' + esc(stop.id) + '" name="minutes" type="number" min="1" max="1440" step="1" value="' + timerMinutes + '" required>' +
              '<button class="btn small primary" type="submit">' + I('clock') + esc(t('Запустить')) + '</button></div></form>';
          return '<article class="route-stop' + (checked ? ' checked' : '') + (timerView.overdue ? ' timer-overdue' : timerView.warning ? ' timer-warning' : '') + '">' +
            '<div class="route-stop-index">' + (index + 1) + '</div>' +
            '<div class="route-stop-main"><div class="route-stop-head"><div class="route-stop-name"><b>' + esc(stop.zone) + '</b>' +
            (meta.tier ? '<span class="pill">T' + esc(meta.tier) + (meta.type ? ' · ' + esc(meta.type) : '') + '</span>' : '') +
            (live ? '<span class="pill route-live-pill">' + I('portal') + esc(t('Оверлей видит портал')) + '</span>' : '') +
            (checked ? '<span class="route-check-badge">' + I('check') + esc(t('Проверено сегодня')) + ' · ' + esc(timeLabel(checked.at, lang)) + '</span>' : '<span class="route-unchecked">' + esc(t('Ещё не проверен')) + '</span>') +
            '</div><div class="route-stop-tools">' +
            '<button class="btn small" type="button" data-route-check="' + esc(stop.id) + '">' + I('check') + esc(t('Проверить')) + '</button>' +
            '<button class="btn icon-btn" type="button" data-route-move="' + esc(stop.id) + '" data-dir="-1"' + (index === 0 ? ' disabled' : '') + ' title="' + esc(t('Выше')) + '" aria-label="' + esc(t('Выше')) + '">' + I('up') + '</button>' +
            '<button class="btn icon-btn" type="button" data-route-move="' + esc(stop.id) + '" data-dir="1"' + (index === total - 1 ? ' disabled' : '') + ' title="' + esc(t('Ниже')) + '" aria-label="' + esc(t('Ниже')) + '">' + I('down') + '</button>' +
            '<button class="btn icon-btn" type="button" data-route-remove="' + esc(stop.id) + '" title="' + esc(t('Убрать из маршрута')) + '" aria-label="' + esc(t('Убрать из маршрута')) + '">' + I('trash') + '</button>' +
            '</div></div>' + chestsHtml(meta, t, esc, I) + '</div>' +
            '<div class="route-timer-box">' + timerBlock + '</div>' +
            '</article>';
        }).join('') + '</div>'
      : '<div class="empty">' + esc(t('Добавьте первый портал в маршрут.')) + '</div>';

    detail = '<section class="panel route-detail"><div class="panel-head"><div class="panel-title">' + I('route') + esc(selected.name) + '</div>' +
      '<div class="panel-tools">' +
      '<button class="btn small" type="button" data-action="route-rename">' + I('edit') + esc(t('Переименовать')) + '</button>' +
      '<button class="btn small danger" type="button" data-action="route-delete">' + I('trash') + esc(t('Удалить маршрут')) + '</button>' +
      '</div></div><div class="panel-body">' +
      (total ? '<div class="route-progress"><div class="route-progress-head"><span>' + esc(t('Проверено сегодня')) + '</span><b>' + checkedCount + ' / ' + total + '</b></div><div class="route-progress-track"><i style="width:' + progress + '%"></i></div></div>' : '') +
      liveBanner + addStop + stops +
      '</div></section>';
  }

  const historyRows = journeys.length
    ? '<div class="route-history-list">' + journeys.map(journey => {
        const open = journey.open === true;
        const routeLabel = '<span class="route-history-from">' + esc(journey.from || t('Вход не определён')) + '</span>' +
          '<span class="route-history-arrow">→</span>' +
          '<span class="route-history-to">' + esc(journey.to || (open ? t('В пути') : t('Выход не определён'))) + '</span>';
        const tags = '<span class="pill' + (open ? ' route-history-open' : '') + '">' + esc(open ? t('В пути') : t('Пройден')) + '</span>' +
          (journey.manual ? '<span class="pill">' + esc(t('Вручную')) + '</span>' : '');
        const chips = journey.stops.map(stop => {
          const meta = zoneDetails(stop.zone) || {};
          const info = [meta.tier ? 'T' + esc(meta.tier) : '', meta.type ? esc(meta.type) : ''].filter(Boolean).join(' · ');
          return '<span class="route-history-stop"><b>' + esc(stop.zone) + '</b>' +
            (info ? '<small>' + info + '</small>' : '') +
            '<small>' + esc(timeLabel(stop.at, lang)) + '</small></span>';
        }).join('<span class="route-history-arrow">→</span>');
        const rangeEnd = journey.exitAt && journey.exitAt > journey.startedAt ? '–' + timeLabel(journey.exitAt, lang) : '';
        const closing = journey.closesAt
          ? historyCountdownHtml(journey.closesAt, now, t, esc)
          : '<span class="route-history-closing muted">' + esc(t('Время закрытия не распознано')) + '</span>';
        return '<article class="route-history-card"><div class="route-history-card-head">' +
          '<span class="route-history-time">' + esc(timeLabel(journey.startedAt, lang) + rangeEnd) + '</span>' +
          '<div class="route-history-route">' + routeLabel + '</div>' +
          '<div class="route-history-tags">' + tags + '</div></div>' +
          '<div class="route-history-path">' + chips + '</div>' +
          '<div class="route-history-foot">' + closing +
          '<div class="route-history-actions">' +
          '<button class="btn small" type="button" data-history-detail="' + esc(journey.id) + '">' + I('route') + esc(t('Подробнее')) + '</button>' +
          '<button class="btn small primary" type="button" data-history-save="' + esc(journey.id) + '">' + I('plus') + esc(t('Сохранить маршрут')) + '</button>' +
          '</div></div></article>';
      }).join('') + '</div>'
    : '<div class="empty">' + esc(t('Сегодня порталы ещё не проверялись.')) + '</div>';
  const historyPanel = '<section class="panel route-history-panel"><div class="panel-head"><div class="panel-title">' + I('clock') + esc(t('История за сегодня')) +
    (journeys.length ? '<span class="pill">' + journeys.length + '</span>' : '') + '</div>' +
    (journeys.length ? '<button class="btn small danger" type="button" data-action="route-history-clear">' + I('trash') + esc(t('Очистить')) + '</button>' : '') +
    '</div><div class="panel-body">' + historyRows + '</div></section>';

  return header + (state?.error ? '<div class="notice route-error">' + esc(t('Не удалось загрузить маршруты')) + '</div>' : '') +
    metrics + trailPanel + '<div class="route-layout">' + sidePanel + '<div class="stack">' + detail + historyPanel + '</div></div>';
}
