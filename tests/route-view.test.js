import test from 'node:test';
import assert from 'node:assert/strict';
import { localDateKey, checksToday, formatRouteCountdown, routeTimerView, activeRouteTimers, routeNotificationsHtml, routePlannerBody, historyRoutes, historyDetailHtml, ROUTE_TIMER_WARN_MS } from '../src/route-view.js';
import { translate } from '../src/i18n.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const helpers = {
  esc,
  I: name => '<svg data-icon="' + name + '"></svg>',
  heading: (k, title, sub, actions = '') => '<div class="page-head"><h1>' + esc(title) + '</h1>' + actions + '</div>',
  button: (text, icon, action, classes = '') => '<button class="btn ' + classes + '" data-action="' + esc(action) + '">' + esc(text) + '</button>',
  zoneDetails: name => name === 'Hiros-Exozlos' ? { tier: 6, type: 'Чёрная зона', chests: { 'Big Gold Chest': 1, 'Blue Chest': 2 } } : null,
  zones: { 'Hiros-Exozlos': {}, 'Honos-Oyezam': {} }
};

function localTime(y, m, d, h = 10, min = 0) {
  return new Date(y, m - 1, d, h, min, 0).getTime();
}

test('checksToday groups checks by local day and zone', () => {
  const now = localTime(2026, 12, 23, 15);
  const checks = [
    { zone: 'Hiros-Exozlos', at: localTime(2026, 12, 23, 9), source: 'manual', routeId: 'r1' },
    { zone: 'Hiros-Exozlos', at: localTime(2026, 12, 23, 11), source: 'detected', routeId: 'r2' },
    { zone: 'Honos-Oyezam', at: localTime(2026, 12, 23, 10), source: 'detected' },
    { zone: 'Old-Zone', at: localTime(2026, 12, 22, 23, 59), source: 'manual' },
    { zone: '', at: now, source: 'manual' },
    null
  ];
  const today = checksToday(checks, now);
  assert.equal(today.length, 2);
  assert.equal(today[0].zone, 'Hiros-Exozlos');
  assert.equal(today[0].count, 2);
  assert.equal(today[0].at, localTime(2026, 12, 23, 11));
  assert.equal(today[0].routeId, 'r2');
  assert.equal(today[0].manual, true);
  assert.equal(today[0].detected, true);
  assert.equal(today[1].zone, 'Honos-Oyezam');
  assert.equal(localDateKey(now), '2026-12-23');
  assert.equal(localDateKey('bad'), '');
  assert.deepEqual(checksToday(null, now), []);
});

test('countdown and timer views handle active, warning and overdue states', () => {
  assert.equal(formatRouteCountdown(0), '00:00');
  assert.equal(formatRouteCountdown(-5000), '00:00');
  assert.equal(formatRouteCountdown(59999), '01:00');
  assert.equal(formatRouteCountdown(61000), '01:01');
  assert.equal(formatRouteCountdown(3661000), '1:01:01');
  assert.deepEqual(routeTimerView(null), { active: false, remaining: 0, text: '', overdue: false, warning: false, duration: 0 });
  const now = 1_000_000;
  const base = { minutes: 30, startedAt: now - 10 * 60000, endsAt: now + 20 * 60000 };
  const normal = routeTimerView(base, now);
  assert.equal(normal.active, true);
  assert.equal(normal.text, '20:00');
  assert.equal(normal.warning, false);
  assert.equal(normal.overdue, false);
  assert.equal(normal.duration, 30 * 60000);
  const warning = routeTimerView({ ...base, endsAt: now + ROUTE_TIMER_WARN_MS - 1000 }, now);
  assert.equal(warning.warning, true);
  const overdue = routeTimerView({ ...base, endsAt: now - 1 }, now);
  assert.equal(overdue.overdue, true);
  assert.equal(overdue.remaining, -1);

  const data = {
    routes: [{ id: 'r1', name: 'Route', stops: [
      { id: 's1', zone: 'Hiros-Exozlos', timer: base },
      { id: 's2', zone: 'Honos-Oyezam', timer: { minutes: 30, startedAt: 0, endsAt: 0 } },
      { id: 's3', zone: 'Third', timer: { minutes: 5, startedAt: now, endsAt: now + 60000 } }
    ] }]
  };
  const timers = activeRouteTimers(data, now);
  assert.equal(timers.length, 2);
  assert.equal(timers[0].routeName, 'Route');
  assert.equal(timers[0].zone, 'Hiros-Exozlos');
  assert.equal(timers[1].stopId, 's3');
});

test('notifications render kinds, escape content and translate', () => {
  const html = routeNotificationsHtml([
    { id: 'n1', kind: 'warning', zone: 'Hiros-Exozlos', routeName: '<Route>' },
    { id: 'n2', kind: 'expired', zone: 'Honos-Oyezam', routeName: 'Road' }
  ], 'en', { esc, I: helpers.I });
  assert.match(html, /Portal timer expires soon/);
  assert.match(html, /Portal timer expired/);
  assert.match(html, /5 minutes left/);
  assert.match(html, /&lt;Route&gt;/);
  assert.match(html, /data-route-note-close="n1"/);
  assert.match(html, /data-route-note-close="n2"/);
  assert.match(html, /role="alert"/);
  assert.equal(routeNotificationsHtml([], 'en', helpers), '');
  assert.equal(routeNotificationsHtml(null, 'en'), '');
});

test('planner body renders loading, error, empty and intro states', () => {
  const loading = routePlannerBody({ loading: true }, 'en', helpers);
  assert.match(loading, /Route planner/);
  assert.match(loading, /Loading routes/);
  const error = routePlannerBody({ error: 'fail' }, 'en', helpers);
  assert.match(error, /Could not load routes/);
  assert.match(error, /data-action="route-retry"/);
  const empty = routePlannerBody({ data: { routes: [], checks: [] } }, 'en', helpers);
  assert.match(empty, /No routes yet/);
  assert.match(empty, /Create route/);
  assert.match(empty, /data-action="route-new"/);
  assert.match(empty, /data-action="route-notifications-toggle"/);
  assert.match(empty, /Today(?:&#39;|')s history/);
  assert.match(empty, /No portals checked today yet/);
  assert.equal((empty.match(/data-action="route-new"/g) || []).length, 2);
});

test('planner body renders routes, stops, timers, live banner and history', () => {
  const now = localTime(2026, 12, 23, 15);
  const timedHelpers = { ...helpers, now };
  const state = {
    selected: 'r1',
    live: 'Hiros-Exozlos',
    notificationsEnabled: true,
    data: {
      routes: [
        { id: 'r1', name: 'Black <Road>', stops: [
          { id: 's1', zone: 'Hiros-Exozlos', timer: { minutes: 30, startedAt: now, endsAt: now + 20 * 60000 } },
          { id: 's2', zone: 'Honos-Oyezam', timer: { minutes: 20, startedAt: 0, endsAt: 0 } }
        ] },
        { id: 'r2', name: 'Other', stops: [] }
      ],
      checks: [
        { zone: 'Hiros-Exozlos', at: now - 1000, source: 'detected', routeId: 'r1' },
        { zone: 'Honos-Oyezam', at: now - 10000, source: 'manual', routeId: 'r1' }
      ],
      trail: {
        entrance: { zone: 'Thetford', at: now - 5000 },
        exit: { zone: 'Fort <Sterling>', at: now - 4000 }
      }
    }
  };
  const html = routePlannerBody(state, 'en', timedHelpers);
  assert.match(html, /Black &lt;Road&gt;/);
  assert.doesNotMatch(html, /Black <Road>/);
  assert.match(html, /Overlay sees portal/);
  assert.match(html, /Hiros-Exozlos/);
  assert.match(html, /Already in route/);
  assert.match(html, /data-route-timer data-timer-route="r1" data-timer-stop="s1"/);
  assert.match(html, /data-route-timer-reset="s1"/);
  assert.match(html, /data-form="route-timer-start" data-stop-id="s2"/);
  assert.match(html, /data-route-check="s1"/);
  assert.match(html, /data-route-move="s1" data-dir="-1" disabled/);
  assert.match(html, /data-route-remove="s2"/);
  assert.match(html, /data-route-select="r2"/);
  assert.match(html, /data-route-select="r1"[^>]*>|class="route-list-item active"[^>]*data-route-select="r1"/);
  assert.match(html, /Checked today/);
  assert.match(html, /T6/);
  assert.match(html, /Large gold|Большой золотой/);
  assert.match(html, /Traversed/);
  assert.match(html, /Ordinary zones/);
  assert.match(html, /Entered Avalon from/);
  assert.match(html, /Exited Avalon to/);
  assert.match(html, /id="route-trail-panel"/);
  assert.match(html, /Thetford/);
  assert.match(html, /Fort &lt;Sterling&gt;/);
  assert.doesNotMatch(html, /Fort <Sterling>/);
  assert.match(html, /Checked: 2\/2/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /data-form="route-add-stop"/);
  assert.match(html, /datalist id="avalon-zone-list"/);
  const noLive = routePlannerBody({ ...state, live: 'Unseen-Zone' }, 'en', timedHelpers);
  assert.match(noLive, /data-action="route-add-live"/);
  const noChecked = routePlannerBody({ ...state, data: { ...state.data, checks: [] } }, 'en', timedHelpers);
  assert.match(noChecked, /Not checked yet/);
  assert.match(noChecked, /No portals checked today yet/);
  const selectedNone = routePlannerBody({ ...state, selected: 'gone' }, 'en', timedHelpers);
  assert.match(selectedNone, /Black &lt;Road&gt;/);
});

test('historyRoutes groups trip checks into from-to journeys with closing times', () => {
  const now = localTime(2026, 12, 23, 15);
  const start = localTime(2026, 12, 23, 12);
  const checks = [
    { zone: 'Hiros-Exozlos', at: start, source: 'detected', routeId: '', tripId: 'tr_a', from: 'Thetford', closesAt: start + 3600000 },
    { zone: 'Honos-Oyezam', at: start + 600000, source: 'detected', routeId: '', tripId: 'tr_a', from: 'Thetford', closesAt: start + 7200000 },
    { zone: 'Cases-Ugumlos', at: start + 1200000, source: 'detected', routeId: '', tripId: 'tr_a', from: 'Thetford', to: 'Fort Sterling', exitAt: start + 1300000, closesAt: start + 10800000, exitClosesAt: start + 14400000 },
    { zone: 'Honos-Oyezam', at: now - 1000, source: 'detected', routeId: '', tripId: 'tr_open', from: 'Martlock', closesAt: now + 600000 }
  ];
  const journeys = historyRoutes(checks, null, now);
  assert.equal(journeys.length, 2);
  const completed = journeys.find(item => item.id === 'tr_a');
  assert.equal(completed.from, 'Thetford');
  assert.equal(completed.to, 'Fort Sterling');
  assert.equal(completed.open, false);
  assert.equal(completed.startedAt, start);
  assert.equal(completed.exitAt, start + 1300000);
  assert.equal(completed.exitClosesAt, start + 14400000);
  assert.equal(completed.closesAt, start + 10800000);
  assert.equal(completed.stops.length, 3);
  assert.equal(completed.manual, false);
  assert.equal(completed.detected, true);
  const open = journeys.find(item => item.id === 'tr_open');
  assert.equal(open.open, true);
  assert.equal(open.to, '');
  assert.equal(open.closesAt, now + 600000);

  const legacy = historyRoutes([{ zone: 'Hiros-Exozlos', at: now - 5000, source: 'manual', routeId: '' }], {
    entrance: { zone: 'Thetford', at: now - 8000 },
    exit: { zone: 'Fort Sterling', at: now - 2000 }
  }, now);
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].id, 'legacy');
  assert.equal(legacy[0].from, 'Thetford');
  assert.equal(legacy[0].to, 'Fort Sterling');
  assert.equal(legacy[0].open, false);
  assert.equal(legacy[0].manual, true);
  assert.deepEqual(historyRoutes(null, null, now), []);
});

test('history detail renders route, portals, closing countdown and save action', () => {
  const now = localTime(2026, 12, 23, 15);
  const deadline = now + 90 * 60000;
  const journey = {
    id: 'tr_<1>', from: 'Thetford', to: 'Fort <Sterling>', open: false, manual: true,
    startedAt: now - 3600000, exitAt: now - 600000, exitClosesAt: now + 1200000,
    stops: [
      { zone: 'Hiros-Exozlos', at: now - 3000000, source: 'detected', closesAt: deadline },
      { zone: 'Honos-Oyezam', at: now - 2000000, source: 'manual', closesAt: 0 }
    ]
  };
  const html = historyDetailHtml(journey, 'en', { ...helpers, now });
  assert.match(html, /Thetford/);
  assert.match(html, /Fort &lt;Sterling&gt;/);
  assert.doesNotMatch(html, /Fort <Sterling>/);
  assert.match(html, /Hiros-Exozlos/);
  assert.match(html, /T6/);
  assert.match(html, /Portal closes/);
  assert.match(html, /Closes in/);
  assert.ok(html.includes('data-route-history-timer data-ends-at="' + deadline + '"'));
  assert.match(html, /Exit portal/);
  assert.match(html, /data-history-save="tr_&lt;1&gt;"/);
  assert.match(html, /data-action="close"/);
  assert.match(html, /Closing time not detected/);
  const open = historyDetailHtml({ id: 'x', from: '', to: '', open: true, startedAt: now, stops: [{ zone: 'Honos-Oyezam', at: now, source: 'detected', closesAt: 0 }] }, 'en', { ...helpers, now });
  assert.match(open, /Entrance unknown/);
  assert.match(open, /In transit/);
  assert.equal(historyDetailHtml({ stops: [] }, 'en', helpers), '<div class="empty">No portals checked today yet.</div>');
});

test('route UI strings are translated in every language', () => {
  const keys = [
    'Маршруты', 'Планировщик маршрутов', 'Сохраняйте маршруты по порталам Авалона, следите за таймерами и историей проверок.',
    'Обычные зоны', 'Вход в Авалон', 'Выход из Авалона', 'Пройден',
    'Таймер портала истёк', 'Скоро истекает таймер портала', 'маршрут', 'осталось 5 минут', 'Закрыть уведомление',
    'Системные уведомления', 'Уведомления', 'Новый маршрут', 'Загрузка маршрутов…', 'Не удалось загрузить маршруты',
    'Сохранённые маршруты', 'Активные таймеры', 'Проверено сегодня', 'Порталов', 'Есть активный таймер',
    'Маршрутов пока нет', 'Мои маршруты', 'Создайте первый маршрут и добавьте порталы Авалона.', 'Создать маршрут',
    'Оверлей видит портал', 'Уже в маршруте', 'Добавить в маршрут', 'Добавить портал в маршрут', 'Например, Hiros-Exozlos',
    'Добавить', 'Таймер портала', 'Таймер, мин', 'Запустить', 'Ещё не проверен', 'Проверить', 'Выше', 'Ниже',
    'Убрать из маршрута', 'Добавьте первый портал в маршрут.', 'Переименовать', 'Удалить маршрут', 'Проверок',
    'История за сегодня', 'Очистить', 'Сегодня порталы ещё не проверялись.', 'Название маршрута',
    'Например, Маршрут по чёрным зонам', 'Переименовать маршрут', 'Удалить',
    'Маршрут и его порталы будут удалены. История проверок сохранится.', 'Очистить историю',
    'Удалить все проверки порталов за сегодня?', 'Системные уведомления выключены', 'Уведомления недоступны',
    'Разрешите уведомления в браузере', 'Системные уведомления включены', 'Маршрут создан', 'Маршрут переименован',
    'Маршрут удалён', 'История очищена', 'Портал добавлен', 'Портал убран из маршрута', 'Портал отмечен проверенным',
    'Таймер запущен', 'Таймер сброшен', 'Введите название маршрута', 'Зона не найдена в базе Авалона',
    'Этот портал уже есть в маршруте', 'Достигнут лимит маршрутов', 'В маршруте уже 20 порталов',
    'Маршрут не найден', 'Портал не найден', 'Не удалось сохранить маршрут', 'Введите название портала',
    'Проверьте параметры таймера', 'Вход не определён', 'Выход не определён', 'В пути', 'Подробнее', 'Сохранить маршрут',
    'До закрытия', 'Закрытие портала', 'Время закрытия не распознано', 'Портал выхода', 'Маршрут из истории',
    'Маршрут из истории сохранён', 'Начало', 'Конец', 'Порталы по пути', 'Нет данных истории для сохранения'
  ];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key);
    for (const language of ['en', 'de', 'es']) {
      const value = translate(key, language);
      assert.ok(value && value !== key, language + ' misses translation for ' + key);
    }
  }
});
