import { localeOf } from './i18n.js';
const locale = lang => localeOf(lang);
const numFmt = (value, lang, digits = 0) => Number(value || 0).toLocaleString(locale(lang), { maximumFractionDigits: digits });
const clock = (ts, lang) => ts ? new Date(ts).toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const duration = ms => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
};

export const NPCAP_INSTALL_URL = 'https://npcap.com/';
export const NPCAP_ERROR_CODES = ['npcap_missing', 'npcap_bad_arch'];
export const npcapInstallLink = () =>
  '<a class="npcap-link" href="' + NPCAP_INSTALL_URL + '" target="_blank" rel="noopener noreferrer">Установить Npcap</a>';
export function npcapBanner(code) {
  if (!NPCAP_ERROR_CODES.includes(code)) return '';
  const message = code === 'npcap_bad_arch'
    ? 'Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap и перезапустите AO Liana.'
    : 'Npcap не установлен. Лут-логер, DPS-метр и оверлей используют пассивный захват трафика: установите Npcap в режиме WinPcap API-compatible и перезапустите AO Liana.';
  return '<div class="npcap-banner" role="status"><div class="npcap-banner-copy"><span class="npcap-banner-badge">Npcap</span><span>' + message + '</span></div>' +
    '<div class="npcap-banner-actions">' + npcapInstallLink() +
    '<button class="btn icon-btn npcap-dismiss" type="button" data-action="npcap-dismiss" title="Скрыть" aria-label="Скрыть">' +
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12 M18 6 6 18"/></svg></button></div></div>';
}

const errorText = {
  npcap_missing: 'Npcap не установлен. Установите Npcap с сайта npcap.com (режим WinPcap API-compatible) и перезапустите AO Liana.',
  npcap_bad_arch: 'Библиотека Npcap несовместима с этой версией приложения.',
  helper_missing: 'Не найден модуль захвата capture-host.exe. Переустановите приложение.',
  helper_failed: 'Не удалось запустить модуль захвата.',
  no_adapter: 'Не найдено активное сетевое подключение. Подключитесь к сети и обновите список адаптеров.',
  adapter_not_found: 'Выбранный сетевой адаптер не найден. Обновите список адаптеров.',
  open_failed: 'Не удалось открыть сетевой адаптер. Проверьте Npcap и выбранный адаптер.',
  filter_failed: 'Не удалось применить фильтр захвата.',
  unsupported_linktype: 'Этот сетевой адаптер не поддерживается для захвата.',
  list_timeout: 'Модуль захвата не ответил вовремя.',
  start_timeout: 'Захват не запустился вовремя.',
  capture_failed: 'Ошибка во время захвата трафика.',
  unexpected: 'Непредвиденная ошибка модуля захвата.',
  server_unreachable: 'Сервер AO Liana не отвечает. Перезапустите приложение.'
};

const statusText = data => {
  if (!data) return 'Загрузка…';
  if (data.status === 'running') return 'Захват активен';
  if (data.status === 'starting') return 'Запуск захвата…';
  if (data.status === 'error') return 'Ошибка захвата';
  return 'Захват остановлен';
};

function metric(I, icon, value, label) {
  return '<div class="metric"><div class="metric-icon">' + I(icon) + '</div><div><div class="metric-value">' + value +
    '</div><div class="metric-label">' + label + '</div></div></div>';
}

function trafficLine(data, lang) {
  const t = data?.traffic || {};
  const parts = ['Пакетов: ' + numFmt(t.datagrams, lang), 'Событий: ' + numFmt(t.events, lang)];
  if (t.errors) parts.push('Ошибок: ' + numFmt(t.errors, lang));
  if (t.encrypted) parts.push('Зашифровано: ' + numFmt(t.encrypted, lang));
  return parts.join(' · ');
}

export function captureStatus(data, lang, h) {
  const status = data?.status || 'stopped';
  const cls = status === 'running' ? 'ok' : status === 'error' ? 'err' : status === 'starting' ? 'busy' : 'idle';
  let html = '<div class="capture-status"><span class="capture-dot ' + cls + '"></span><div class="capture-status-main"><b>' +
    statusText(data) + '</b><span>' + (data?.adapter?.description ? escName(data.adapter.description) : 'Адаптер не выбран') + '</span></div>';
  if (status === 'running' || status === 'starting') html += '<div class="capture-traffic">' + trafficLine(data, lang) + '</div>';
  html += '</div>';
  if (status === 'error' && data?.error) {
    const message = errorText[data.error] || errorText.unexpected;
    html += '<div class="notice capture-error">' + message + (data.errorDetail ? ' <span class="capture-error-detail">' + escName(data.errorDetail) + '</span>' : '') +
      (NPCAP_ERROR_CODES.includes(data.error) ? ' ' + npcapInstallLink() : '') + '</div>';
  }
  if (status === 'running' && data?.lastPacketAt && Date.now() - data.lastPacketAt > 20000) {
    html += '<div class="notice capture-hint">Пакеты Albion Online не поступают. Убедитесь, что игра запущена и вы находитесь в мире, либо выберите другой сетевой адаптер.</div>';
  }
  if (status === 'running' && (data?.traffic?.events || 0) > 0 && data?.identity && !data.identity.auto) {
    html += '<div class="notice capture-hint">Захват запущен после входа в игру: ники уже загруженных персонажей появятся после смены локации или перезахода в игру. Чтобы видеть всю группу с первого боя, запускайте захват до входа в Albion Online.</div>';
  }
  return html;
}

function escName(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function captureShell(view, data, lang, h, ui = {}) {
  const { heading, button, I } = h;
  const isLoot = view === 'loot';
  const title = isLoot ? 'Лут-логер' : 'DPS-метр';
  const subtitle = isLoot
    ? 'Живой журнал добычи из игровых событий: кто, что и откуда забрал.'
    : 'Урон и исцеление участников боя в реальном времени.';
  const actions = isLoot
    ? button('Экспорт CSV', 'download', 'capture-export-loot') + button('Очистить лог', 'trash', 'capture-reset-loot')
    : button('Сбросить бой', 'trash', 'capture-reset-dps');
  const running = data?.status === 'running' || data?.status === 'starting';
  const adapters = Array.isArray(ui.adapters) ? ui.adapters : [];
  const activeName = running && data?.adapter?.name ? data.adapter.name : '';
  const selected = activeName || ui.adapterChoice || '';
  const options = adapters.filter(a => a.up && a.running && !a.loopback);
  const preferred = options.filter(a => !/wan miniport|bluetooth|wi-fi direct|virtual|vpn|tap|tun|hyper-v|vmware|virtualbox|radmin|wintun|loopback/i.test(String(a.description || '')));
  const visible = preferred.length ? preferred : (options.length ? options : adapters);
  const identityValue = ui.identityDraft !== undefined && ui.identityDraft !== '' ? ui.identityDraft : (data?.identity?.name || '');
  const selectOptions = ['<option value=""' + (selected ? '' : ' selected') + '>Авто (рекомендуется)</option>']
    .concat(visible.map(a => '<option value="' + escName(a.name) + '"' + (a.name === selected ? ' selected' : '') + '>' +
      escName(a.description || a.name) + (a.ipv4?.length ? ' · ' + escName(a.ipv4[0]) : '') + '</option>'));
  if (selected && !visible.some(a => a.name === selected)) {
    selectOptions.push('<option value="' + escName(selected) + '" selected>' + escName(selected) + '</option>');
  }
  const disabled = running || ui.busy ? ' disabled' : '';
  const startStop = running
    ? '<button class="btn danger" data-action="capture-stop"' + (ui.busy ? ' disabled' : '') + '>' + I('close') + 'Остановить</button>'
    : '<button class="btn primary" data-action="capture-start"' + (ui.busy ? ' disabled' : '') + '>' + I('play') + 'Запустить захват</button>';
  return heading('Захват', title, subtitle, actions) +
    '<section class="panel capture-controls"><div class="panel-head"><div class="panel-title">' + I('target') + 'Пассивный захват трафика</div>' +
    '<div class="panel-tools">' + button('Обновить адаптеры', 'route', 'capture-adapters-refresh', 'small') + '</div></div>' +
    '<div class="panel-body"><div id="capture-status-wrap">' + captureStatus(data, lang, h) + '</div>' +
    '<div class="capture-form">' +
    '<label class="field">Сетевой адаптер<select id="capture-adapter"' + disabled + '>' + selectOptions.join('') + '</select></label>' +
    '<form class="capture-identity" data-form="capture-identity"><label class="field">Ваш персонаж' +
    '<input id="capture-identity" name="name" data-capture-identity maxlength="40" placeholder="Ник в игре" autocomplete="off" value="' + escName(identityValue) + '"></label>' +
    '<button type="submit" class="btn">' + I('user') + 'Сохранить</button></form>' +
    '<div class="capture-start">' + startStop + '</div></div>' +
    (ui.adaptersError ? '<div class="notice capture-error">' + (errorText[ui.adaptersError] || errorText.helper_failed) +
      (NPCAP_ERROR_CODES.includes(ui.adaptersError) ? ' ' + npcapInstallLink() : '') + '</div>' : '') +
    '<div class="muted capture-note">Ники и состав группы определяются по игровым событиям: запускайте захват до входа в Albion Online, чтобы вся группа распозналась сразу. Пассивный захват пакетов Photon через Npcap: приложение не читает память игры, не изменяет клиент и не рисует поверх игры.</div>' +
    '</div></section>' +
    '<div id="capture-live" class="capture-live">' + captureLive(view, data, lang, h, ui) + '</div>';
}

export function captureLive(view, data, lang, h, ui = {}) {
  if (!data) return '<div class="empty">Загрузка…</div>';
  return view === 'loot' ? lootLive(data, lang, h) : dpsLive(data, lang, h);
}

export function topStats(stats, lang, I, t = value => value) {
  const s = stats || {};
  const might = Number(s.might || 0), favor = Number(s.favor || 0);
  const rows = [
    ['pveFame', 'sword', 'Слава PvE', numFmt(s.pveFame, lang)],
    ['fameCredits', 'spark', 'Свободка', numFmt(s.fameCredits, lang)],
    ['might', 'might', 'Могущество', numFmt(might, lang, might < 1000 ? 1 : 0)],
    ['favor', 'favor', 'Благосклонность', numFmt(favor, lang, favor < 1000 ? 1 : 0)]
  ];
  return rows.map(([id, icon, label, value]) => {
    const name = escName(t(label));
    return '<div class="top-stat" data-top-stat="' + id + '" title="' + name + '">' + I(icon) + '<div><b>' + value + '</b><span>' + name + '</span></div></div>';
  }).join('');
}

function itemName(id, h) {
  if (!id) return '';
  try { return h.itemLabel(id) || id; } catch { return id; }
}

function statBox(I, icon, value, label) {
  return '<div class="stat-box stat-icon-box"><span class="stat-icon">' + I(icon) + '</span><div><b>' + value +
    '</b><span>' + label + '</span></div></div>';
}

function playerStatsPanel(data, lang, h) {
  const { I } = h;
  const stats = data?.stats || {};
  const might = (stats.might || 0) < 1000 ? numFmt(stats.might, lang, 1) : numFmt(stats.might, lang);
  const favor = (stats.favor || 0) < 1000 ? numFmt(stats.favor, lang, 1) : numFmt(stats.favor, lang);
  return '<section class="panel player-stats-panel"><div class="panel-head"><div class="panel-title">' + I('spark') + 'Статистика игрока</div>' +
    '<div class="panel-tools">' + h.button('Сбросить', 'trash', 'capture-reset-stats', 'small') + '</div></div>' +
    '<div class="panel-body"><div class="stat-grid stats-cols-4">' +
    statBox(I, 'sword', numFmt(stats.pveFame, lang), 'Слава PvE') +
    statBox(I, 'spark', numFmt(stats.fameCredits, lang), 'Свободка') +
    statBox(I, 'might', might, 'Могущество') +
    statBox(I, 'favor', favor, 'Благосклонность') +
    '</div><div class="muted capture-note">Получено за текущую сессию захвата из игровых событий: слава PvE, свободка (очки славы воителя), могущество и благосклонность.</div></div></section>';
}

function lootLive(data, lang, h) {
  const { I, itemImage } = h;
  const loot = data.loot || { rows: [], totalEvents: 0, totals: [] };
  const rows = loot.rows || [];
  const totals = loot.totals || [];
  const itemCount = totals.reduce((sum, item) => sum + (item.quantity || 0), 0);
  const identityName = data.identity?.name || '';
  const party = new Set(data.party || []);
  let html = '<div class="metrics metrics-3">' +
    metric(I, 'chest', numFmt(itemCount, lang), 'Предметов') +
    metric(I, 'layers', numFmt(totals.length, lang), 'Видов предметов') +
    metric(I, 'clock', numFmt(loot.totalEvents, lang), 'Событий лута') +
    '</div>' + playerStatsPanel(data, lang, h);
  if (totals.length) {
    html += '<section class="panel capture-summary"><div class="panel-head"><div class="panel-title">' + I('layers') + 'Сводка по предметам</div></div>' +
      '<div class="panel-body"><div class="capture-totals">' + totals.slice(0, 16).map(item => {
        const label = item.itemId ? itemName(item.itemId, h) : 'Предмет #' + item.itemIndex;
        return '<div class="capture-total"><span class="capture-total-item">' + (item.itemId ? itemImage(item.itemId) : I('diamond')) +
          '<span>' + escName(label) + '</span></span><b>×' + numFmt(item.quantity, lang) + '</b></div>';
      }).join('') + '</div></div></section>';
  }
  html += '<section class="panel capture-log"><div class="panel-head"><div class="panel-title">' + I('chest') + 'Журнал лута</div>' +
    '<div class="panel-tools muted">Показаны последние события · всего: ' + numFmt(loot.totalEvents, lang) + '</div></div>';
  if (!rows.length) {
    html += '<div class="empty">Лут пока не обнаружен. Запустите захват и играйте в Albion Online.</div>';
  } else {
    html += '<div class="capture-table-wrap"><table class="table capture-table"><thead><tr>' +
      '<th>Время</th><th>Кто лутал</th><th>Откуда</th><th>Предмет</th><th class="capture-num">Кол-во</th></tr></thead><tbody>' +
      rows.map(row => {
        const looterBadges = (row.looter && identityName && row.looter === identityName ? '<span class="pill capture-you">Вы</span>' : '') +
          (row.looter && party.has(row.looter) && row.looter !== identityName ? '<span class="pill capture-party">Группа</span>' : '');
        const itemCell = '<span class="capture-item">' + (row.itemId ? itemImage(row.itemId) : '') + '<span>' +
          escName(row.itemId ? itemName(row.itemId, h) : 'Предмет #' + row.itemIndex) + '</span></span>';
        return '<tr><td class="capture-time">' + clock(row.ts, lang) + '</td>' +
          '<td><span class="capture-player">' + escName(row.looter || '—') + looterBadges + '</span></td>' +
          '<td>' + escName(row.lootedFrom || '—') + '</td>' +
          '<td>' + itemCell + '</td>' +
          '<td class="capture-num">' + numFmt(row.quantity, lang) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  html += '</section>';
  return html;
}

const samePlayer = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();
const isUnknownName = name => !name || /^#\d+$/.test(String(name));

function dpsUnknownName(row) {
  return '<span class="dps-unknown">Ник неизвестен<small>' + escName(row.name || ('#' + row.id)) + '</small></span>';
}

function dpsAvatar(row, unknown) {
  const cls = 'dps-avatar' + (row.isLocal ? ' local' : row.isParty ? ' party' : unknown ? ' unknown' : '');
  const letter = unknown ? '?' : String(row.name || '').trim().charAt(0).toUpperCase();
  return '<span class="' + cls + '">' + escName(letter || '?') + '</span>';
}

const DPS_TONES = 8;

function dpsRow(row, index, maxShare, lang) {
  const unknown = isUnknownName(row.name);
  const badges = (row.isLocal ? '<span class="pill capture-you">Вы</span>' : '') +
    (row.isParty ? '<span class="pill capture-party">Группа</span>' : '');
  const bind = row.isLocal ? '' :
    '<button class="btn small capture-bind" data-action="capture-bind-' + escName(row.id) + '">Это я</button>';
  const share = Math.max(0, Math.min(1, row.share || 0));
  const bar = maxShare > 0 ? Math.max(0, Math.min(1, share / maxShare)) : 0;
  const guild = row.guild ? '<small class="dps-guild">' + escName(row.guild) + '</small>' : '';
  const cls = 'dps-row dps-tone-' + (index % DPS_TONES) +
    (row.isLocal ? ' capture-local-row local' : row.isParty ? ' party' : '') + (unknown ? ' unknown' : '');
  const heal = (row.healing || 0) > 0
    ? '<div class="dps-row-heal"><span>Исцеление</span><b>' + numFmt(row.healing, lang) + '</b>' +
      '<span class="dps-meta">HPS ' + numFmt(row.hps, lang, 1) + '</span></div>'
    : '';
  return '<div class="' + cls + '">' + dpsAvatar(row, unknown) +
    '<div class="dps-row-body"><div class="dps-row-head">' +
    '<div class="dps-row-name"><span class="capture-player">' +
    (unknown ? dpsUnknownName(row) : '<span class="dps-name">' + escName(row.name) + '</span>') + badges + bind + '</span>' + guild + '</div>' +
    '<div class="dps-row-nums"><b>' + numFmt(row.damage, lang) + '</b>' +
    '<span class="dps-meta">DPS ' + numFmt(row.dps, lang, 1) + '</span>' +
    '<span class="dps-meta">' + (share * 100).toFixed(1) + '%</span></div></div>' +
    '<div class="dps-bar"><span style="width:' + (bar * 100).toFixed(1) + '%"></span></div>' + heal +
    '</div></div>';
}

function dpsGroup(label, rows, maxShare, lang) {
  if (!rows.length) return '';
  return '<div class="dps-group"><div class="dps-group-head"><span>' + label + '</span><b>' + rows.length + '</b></div>' +
    '<div class="dps-list">' + rows.map((row, index) => dpsRow(row, index, maxShare, lang)).join('') + '</div></div>';
}

function dpsLive(data, lang, h) {
  const { I } = h;
  const dps = data.dps || { encounter: null };
  const enc = dps.encounter;
  const rows = enc?.rows || [];
  const seconds = enc ? Math.max(1, (enc.elapsedMs || 0) / 1000) : 0;
  const totalDps = enc ? (enc.totalDamage || 0) / seconds : 0;
  const identityName = data.identity?.name || '';
  const party = (data.party || []).filter(Boolean);
  const rosterVisible = party.length > 0 && (data.partyKnown || party.some(name => !samePlayer(name, identityName)));
  const status = !rows.length ? 'Ожидание боя' : enc.active ? 'Бой идёт' : 'Пауза';
  let html = '<div class="metrics">' +
    metric(I, 'clock', enc ? duration(enc.elapsedMs) : '—', 'Длительность боя') +
    metric(I, 'swords', numFmt(enc?.totalDamage || 0, lang), 'Всего урона') +
    metric(I, 'target', numFmt(totalDps, lang, 1), 'Общий DPS') +
    metric(I, 'heart', numFmt(enc?.totalHealing || 0, lang), 'Исцеление') +
    '</div>' + playerStatsPanel(data, lang, h);
  if (rosterVisible) {
    html += '<div class="dps-roster"><span class="dps-roster-label">Группа</span><div class="dps-roster-list">' +
      party.map(name => '<span class="dps-roster-chip' + (samePlayer(name, identityName) ? ' local' : '') + '">' +
        (samePlayer(name, identityName) ? '<span class="pill capture-you">Вы</span>' : '') + escName(name) + '</span>').join('') +
      '</div></div>';
  }
  html += '<section class="panel capture-fight"><div class="panel-head"><div class="panel-title">' + I('target') + 'Метр урона</div>' +
    '<div class="panel-tools muted">' + status + '</div></div>';
  if (!rows.length) {
    html += '<div class="empty">Боевых событий пока нет. Запустите захват и начните бой в Albion Online.</div>';
  } else {
    const teamRows = rows.filter(row => row.isLocal || row.isParty);
    const otherRows = rows.filter(row => !row.isLocal && !row.isParty);
    const maxShare = rows.reduce((max, row) => Math.max(max, row.share || 0), 0);
    const notes = [];
    if (rows.some(row => isUnknownName(row.name))) {
      notes.push('Ник неизвестен у части игроков: он появится, когда персонаж снова попадёт в зону видимости (смена локации или перезаход в игру с запущенным захватом).');
    }
    if (!rows.some(row => row.isLocal)) {
      notes.push('Нажмите «Это я» в строке своего персонажа, чтобы отметить себя и учитывать полученный урон.');
    }
    notes.push('Метр суммирует весь бой до нажатия «Сбросить бой» или смены локации.');
    html += '<div class="capture-fight-meta"><span>Длительность: <b>' + duration(enc.elapsedMs) + '</b></span>' +
      '<span>Получено урона: <b>' + numFmt(enc.taken || 0, lang) + '</b></span>' +
      '<span>Игроков в бою: <b>' + rows.length + '</b></span></div>' +
      '<div class="dps-groups">' +
      dpsGroup('Вы и группа', teamRows, maxShare, lang) +
      dpsGroup('Другие игроки', otherRows, maxShare, lang) +
      '</div>' +
      '<div class="muted capture-note capture-fight-note">' + notes.map(note => '<div>' + note + '</div>').join('') + '</div>';
  }
  html += '</section>';
  return html;
}

export function lootCsv(data, lang, h) {
  const rows = (data?.loot?.rows || []).slice().reverse();
  const quote = value => {
    const text = String(value ?? '');
    return /[";\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const header = ['timestamp_utc', 'looted_by', 'looted_from', 'item_id', 'item_name', 'quantity'];
  const lines = rows.map(row => [
    new Date(row.ts).toISOString(),
    row.looter,
    row.lootedFrom,
    row.itemId || '#' + row.itemIndex,
    row.itemId ? itemName(row.itemId, h) : 'Item #' + row.itemIndex,
    row.quantity
  ].map(quote).join(';'));
  return [header.join(';')].concat(lines).join('\n') + '\n';
}
