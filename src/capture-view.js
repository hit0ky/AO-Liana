import { translate, normalizeLanguage, localeOf } from './i18n.js';
import { mascotImg } from './mascot.js';
const locale = lang => localeOf(lang);
const numFmt = (value, lang, digits = 0) => Number(value || 0).toLocaleString(locale(lang), { maximumFractionDigits: digits });
const clock = (ts, lang) => ts ? new Date(ts).toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—';
const duration = ms => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
  return h ? h + ':' + mm + ':' + ss : mm + ':' + ss;
};
export const formatTracking = ms => {
  const total = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
};

export const NPCAP_INSTALL_URL = 'https://npcap.com/';
export const NPCAP_FUNCTIONAL_CODES = ['npcap_no_adapters', 'npcap_access_denied', 'npcap_driver_not_running', 'npcap_open_failed', 'npcap_filter_failed', 'npcap_unsupported_adapter'];
export const NPCAP_INSTALL_CODES = ['npcap_missing', 'npcap_bad_arch', 'npcap_unavailable'];
export const NPCAP_ERROR_CODES = [...NPCAP_INSTALL_CODES, ...NPCAP_FUNCTIONAL_CODES];
const NPCAP_BUSY_STATUSES = ['downloading', 'installing', 'uninstalling'];
const installErrorText = {
  download_failed: 'Не удалось скачать установщик Npcap. Проверьте подключение к интернету или скачайте его вручную с npcap.com.',
  verify_failed: 'Не удалось проверить цифровую подпись установщика Npcap. Скачайте установщик вручную с npcap.com.',
  install_failed: 'Установка Npcap не завершилась. Запустите установку ещё раз или скачайте установщик вручную с npcap.com.',
  not_detected: 'Npcap установлен, но пока не обнаружен. Перезапустите AO Liana или компьютер; если не поможет, установите Npcap заново.',
  cancelled: 'Установка Npcap отменена. Вы можете повторить установку или скачать установщик вручную.',
  uninstall_failed: 'Не удалось удалить Npcap. Запустите удаление ещё раз или удалите Npcap через «Установка и удаление программ».',
  uninstaller_missing: 'Установщик удаления Npcap не найден. Удалите Npcap через «Установка и удаление программ».',
  not_removed: 'Npcap не удалился. Перезапустите компьютер или удалите Npcap через «Установка и удаление программ».',
  uninstall_cancelled: 'Удаление Npcap отменено. Npcap остался установлен.',
  helper_missing: 'Не найден модуль захвата capture-host.exe. Переустановите приложение.'
};
export const npcapInstallErrorMessage = (code, language = 'ru') =>
  translate(installErrorText[code] || installErrorText.install_failed, normalizeLanguage(language));
export const npcapInstallLink = () =>
  '<a class="npcap-link" href="' + NPCAP_INSTALL_URL + '" target="_blank" rel="noopener noreferrer">Скачать вручную</a>';
export function npcapAction(state) {
  const status = state?.status || '';
  if (NPCAP_BUSY_STATUSES.includes(status)) {
    return '<span class="npcap-progress">' + (status === 'downloading' ? 'Загрузка установщика Npcap…' : status === 'uninstalling' ? 'Удаление Npcap…' : 'Идёт установка Npcap…') + '</span>';
  }
  return '<button class="btn primary npcap-install-btn" type="button" data-action="npcap-install">Установить Npcap</button> ' +
    '<button class="btn npcap-install-file-btn" type="button" data-action="npcap-install-file">Установить из файла</button> ' +
    npcapInstallLink();
}
export function npcapBanner(code, state = {}) {
  const status = state?.status || '';
  const codeActive = NPCAP_ERROR_CODES.includes(code);
  const stateActive = ['downloading', 'installing', 'uninstalling', 'error', 'cancelled'].includes(status) || (status === 'installed' && codeActive);
  if (!codeActive && !stateActive) return '';
  let message;
  if (status === 'downloading') message = 'Загрузка установщика Npcap… Подождите, это займёт несколько секунд.';
  else if (status === 'installing') message = 'Установите Npcap в открывшемся окне: подтвердите запрос UAC и нажмите «I Agree» → «Install» → «Finish». Параметры уже настроены, захват запустится автоматически.';
  else if (status === 'uninstalling') message = 'Удаление Npcap… Подтвердите запрос UAC. После удаления Npcap можно установить заново одной кнопкой или из файла.';
  else if (status === 'error') message = installErrorText[state.error] || installErrorText.install_failed;
  else if (status === 'cancelled') message = installErrorText[state.error] || installErrorText.cancelled;
  else if (status === 'installed') message = 'Npcap установлен. Запускаем захват…';
  else if (code === 'npcap_bad_arch') message = 'Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap и перезапустите AO Liana.';
  else if (code === 'npcap_unavailable') message = 'Npcap установлен, но недоступен. Переустановите Npcap и перезапустите AO Liana.';
  else if (NPCAP_FUNCTIONAL_CODES.includes(code)) message = errorText[code];
  else message = 'Npcap не установлен. Лут-логер, DPS-метр и оверлей используют пассивный захват трафика: установите Npcap, и захват запустится автоматически.';
  const actions = status === 'installed' ? '' : npcapAction(state) +
    '<button class="btn icon-btn npcap-dismiss" type="button" data-action="npcap-dismiss" title="Скрыть" aria-label="Скрыть">' +
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12 M18 6 6 18"/></svg></button>';
  const mascot = status === 'installed' ? 'happy' : (status === 'error' || status === 'cancelled') ? 'sad' : 'think';
  const diagnostics = codeActive && !['downloading', 'installing', 'uninstalling', 'installed'].includes(status) && NPCAP_DIAGNOSTIC_CODES.includes(code)
    ? npcapDiagnosticsHtml(code, 'ru', { collapsible: true, open: true })
    : '';
  return '<div class="npcap-banner" role="status"><span class="npcap-banner-mascot" aria-hidden="true">' + mascotImg(mascot) + '</span>' +
    '<div class="npcap-banner-copy"><span class="npcap-banner-badge">Npcap</span><span>' + message + '</span></div>' +
    '<div class="npcap-banner-actions">' + actions + '</div>' + diagnostics + '</div>';
}

const errorText = {
  npcap_missing: 'Npcap не установлен. Запустите автоматическую установку или скачайте установщик с npcap.com (режим WinPcap API-compatible).',
  npcap_bad_arch: 'Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap.',
  npcap_unavailable: 'Npcap установлен, но недоступен. Переустановите Npcap и перезапустите AO Liana.',
  npcap_no_adapters: 'Npcap установлен, но не нашёл ни одного активного сетевого адаптера для проверки захвата.',
  npcap_access_denied: 'Npcap установлен, но Windows не разрешает открыть драйвер захвата.',
  npcap_driver_not_running: 'Драйвер Npcap установлен, но служба захвата не запущена.',
  npcap_open_failed: 'Npcap установлен, но не удалось открыть сетевой адаптер для захвата.',
  npcap_filter_failed: 'Npcap установлен, но не удалось применить фильтр захвата.',
  npcap_unsupported_adapter: 'Npcap установлен, но активный сетевой адаптер не поддерживается для захвата.',
  helper_missing: 'Не найден модуль захвата capture-host.exe. Переустановите приложение.',
  helper_failed: 'Не удалось запустить модуль захвата.',
  no_adapter: 'Не найдено активное сетевое подключение. Подключитесь к сети и обновите список адаптеров.',
  adapter_not_found: 'Выбранный сетевой адаптер не найден. Обновите список адаптеров.',
  open_failed: 'Не удалось открыть сетевой адаптер. Проверьте Npcap и выбранный адаптер.',
  open_denied: 'Npcap ограничивает доступ к захвату только администраторами. Переустановите Npcap без ограничения доступа (галочка «Restrict Npcap driver’s access to Administrators only» должна быть снята) и перезапустите AO Liana.',
  filter_failed: 'Не удалось применить фильтр захвата.',
  unsupported_linktype: 'Этот сетевой адаптер не поддерживается для захвата.',
  windivert_missing: 'WinDivert не найден. Установите zapret (Flowseal) или положите WinDivert.dll и WinDivert64.sys рядом с capture-host.exe.',
  windivert_unavailable: 'WinDivert найден, но не удалось загрузить WinDivert.dll.',
  windivert_bad_arch: 'WinDivert.dll несовместим с этой версией приложения.',
  windivert_driver_missing: 'Не найден драйвер WinDivert64.sys. Переустановите zapret или положите драйвер рядом с WinDivert.dll.',
  windivert_driver_blocked: 'Windows заблокировал драйвер WinDivert. Проверьте политику драйверов и антивирус.',
  windivert_driver_conflict: 'В системе уже загружена несовместимая версия драйвера WinDivert. Перезагрузите компьютер и повторите.',
  windivert_no_admin: 'Для захвата через WinDivert нужны права администратора. Перезапустите AO Liana от имени администратора.',
  windivert_access_denied: 'Windows не разрешает открыть WinDivert. Проверьте антивирус и права администратора.',
  windivert_open_failed: 'Не удалось открыть WinDivert для захвата трафика.',
  windivert_recv_failed: 'Ошибка захвата WinDivert. Перезапустите захват.',
  windivert_elevation_cancelled: 'Запрос прав администратора (UAC) отклонён. Запуск WinDivert отменён.',
  windivert_elevation_failed: 'Не удалось запросить права администратора для WinDivert.',
  windivert_listen_failed: 'Не удалось подготовить локальный канал для WinDivert.',
  windivert_connect_failed: 'Модуль захвата WinDivert не смог подключиться к AO Liana.',
  windivert_failed: 'Захват через WinDivert не запустился.',
  probe_timeout: 'Модуль захвата не ответил вовремя.',
  list_timeout: 'Модуль захвата не ответил вовремя.',
  start_timeout: 'Захват не запустился вовремя.',
  capture_failed: 'Ошибка во время захвата трафика.',
  unexpected: 'Непредвиденная ошибка модуля захвата.',
  server_unreachable: 'Сервер AO Liana не отвечает. Перезапустите приложение.'
};
export const npcapCaptureErrorMessage = (code, language = 'ru') =>
  translate(errorText[code] || errorText.helper_failed, normalizeLanguage(language));

const NPCAP_DIAGNOSTICS = {
  npcap_unavailable: {
    problems: [
      'Файлы Npcap повреждены или установлены не полностью (wpcap.dll, Packet.dll).',
      'Служба драйвера Npcap (NPF) остановлена или отключена.',
      'Драйвер Npcap отключён в системе или не запустился после установки.',
      'Антивирус, Defender или EDR блокирует драйвер Npcap.',
      'После установки Npcap требуется перезагрузка Windows.'
    ],
    fixes: [
      'Перезапустите компьютер и проверьте Npcap снова.',
      'Проверьте службу «Npcap Packet Driver (NPF)» в services.msc и запустите её.',
      'Переустановите Npcap из AO Liana или вручную с npcap.com, затем перезапустите AO Liana.',
      'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.'
    ]
  },
  npcap_no_adapters: {
    problems: [
      'Нет активного сетевого подключения или все сетевые адаптеры отключены.',
      'Выбранный или основной сетевой адаптер отключён.',
      'Трафик идёт через VPN/прокси, и физический адаптер не видит игровые пакеты.'
    ],
    fixes: [
      'Подключитесь к сети или включите сетевой адаптер.',
      'Включите отключённый сетевой адаптер в параметрах Windows.',
      'Нажмите «Обновить адаптеры» в разделе «Захват трафика».',
      'Выберите другой активный адаптер в разделе «Настройки» → «Захват трафика».',
      'Если используется VPN или zapret, попробуйте по очереди VPN/TUN-адаптер и физический адаптер.'
    ]
  },
  npcap_access_denied: {
    problems: [
      'В Npcap включено ограничение доступа к драйверу только для администраторов.',
      'Недостаточно прав Windows для открытия драйвера захвата.',
      'Политика безопасности или антивирус запрещает драйверу Npcap доступ к сети.'
    ],
    fixes: [
      'Переустановите Npcap и снимите галочку «Restrict Npcap driver’s access to Administrators only».',
      'Запустите AO Liana от имени администратора и нажмите «Проверить снова».',
      'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.',
      'Перезапустите AO Liana после установки или переустановки Npcap.'
    ]
  },
  npcap_driver_not_running: {
    problems: [
      'Служба драйвера Npcap (NPF) остановлена или отключена.',
      'Драйвер Npcap отключён в системе или не запустился после установки.',
      'После установки Npcap требуется перезагрузка Windows.',
      'Антивирус, Defender или EDR блокирует драйвер Npcap.',
      'Конфликт со старым WinPcap или другим драйвером захвата.'
    ],
    fixes: [
      'Проверьте службу «Npcap Packet Driver (NPF)» в services.msc и запустите её.',
      'Перезапустите компьютер и проверьте Npcap снова.',
      'Удалите старый WinPcap и установите свежий Npcap.',
      'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.',
      'Переустановите Npcap из AO Liana или вручную с npcap.com, затем перезапустите AO Liana.'
    ]
  },
  npcap_open_failed: {
    problems: [
      'Выбранный или основной сетевой адаптер отключён.',
      'Файлы Npcap повреждены или установлены не полностью (wpcap.dll, Packet.dll).',
      'Служба драйвера Npcap (NPF) остановлена или отключена.',
      'Конфликт со старым WinPcap или другим драйвером захвата.',
      'Антивирус, Defender или EDR блокирует драйвер Npcap.'
    ],
    fixes: [
      'Нажмите «Обновить адаптеры» в разделе «Захват трафика».',
      'Выберите другой активный адаптер в разделе «Настройки» → «Захват трафика».',
      'Проверьте службу «Npcap Packet Driver (NPF)» в services.msc и запустите её.',
      'Переустановите Npcap из AO Liana или вручную с npcap.com, затем перезапустите AO Liana.',
      'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.'
    ]
  },
  npcap_filter_failed: {
    problems: [
      'Npcap не смог скомпилировать или применить фильтр захвата.',
      'Файлы Npcap повреждены или установлены не полностью (wpcap.dll, Packet.dll).',
      'Конфликт со старым WinPcap или другим драйвером захвата.',
      'Политика безопасности или антивирус запрещает драйверу Npcap доступ к сети.'
    ],
    fixes: [
      'Переустановите Npcap из AO Liana или вручную с npcap.com, затем перезапустите AO Liana.',
      'Удалите старый WinPcap и установите свежий Npcap.',
      'Перезапустите компьютер и проверьте Npcap снова.',
      'Добавьте AO Liana и папку Npcap в исключения антивируса или защитника Windows.'
    ]
  },
  npcap_unsupported_adapter: {
    problems: [
      'Этот сетевой адаптер не поддерживается Npcap для захвата.',
      'Выбранный или основной сетевой адаптер отключён.',
      'Трафик идёт через VPN/прокси, и физический адаптер не видит игровые пакеты.',
      'Установлена несовместимая разрядность или устаревшая версия Npcap.'
    ],
    fixes: [
      'Выберите другой активный адаптер в разделе «Настройки» → «Захват трафика».',
      'Обновите драйвер сетевого адаптера и Npcap.',
      'Установите 64-битную версию Npcap для Windows x64.',
      'Если используется VPN или zapret, попробуйте по очереди VPN/TUN-адаптер и физический адаптер.'
    ]
  }
};
const NPCAP_DIAGNOSTIC_ALIASES = {
  no_adapter: 'npcap_no_adapters',
  open_denied: 'npcap_access_denied',
  open_failed: 'npcap_open_failed',
  filter_failed: 'npcap_filter_failed',
  unsupported_linktype: 'npcap_unsupported_adapter'
};
export const NPCAP_DIAGNOSTIC_CODES = [...Object.keys(NPCAP_DIAGNOSTICS), ...Object.keys(NPCAP_DIAGNOSTIC_ALIASES)];
export function npcapDiagnosticCode(code) {
  const key = String(code || '');
  if (NPCAP_DIAGNOSTICS[key]) return key;
  return NPCAP_DIAGNOSTIC_ALIASES[key] || '';
}
export function npcapDiagnostics(code, language = 'ru') {
  const canonical = npcapDiagnosticCode(code);
  if (!canonical) return null;
  const lang = normalizeLanguage(language);
  const data = NPCAP_DIAGNOSTICS[canonical];
  return {
    code: canonical,
    problems: data.problems.map(item => translate(item, lang)),
    fixes: data.fixes.map(item => translate(item, lang))
  };
}
export function npcapDiagnosticsHtml(code, language = 'ru', options = {}) {
  const diag = npcapDiagnostics(code, language);
  if (!diag) return '';
  const lang = normalizeLanguage(language);
  const heading = key => escName(translate(key, lang));
  const block = '<div class="npcap-diagnostics" data-npcap-diagnostics="' + escName(diag.code) + '">' +
    '<div class="npcap-diagnostics-col"><b>' + heading('Возможные проблемы') + '</b><ul>' +
    diag.problems.map(item => '<li>' + escName(item) + '</li>').join('') + '</ul></div>' +
    '<div class="npcap-diagnostics-col"><b>' + heading('Как исправить') + '</b><ul>' +
    diag.fixes.map(item => '<li>' + escName(item) + '</li>').join('') + '</ul></div></div>';
  if (!options.collapsible) return block;
  return '<details class="npcap-diagnostics-details"' + (options.open !== false ? ' open' : '') + '>' +
    '<summary>' + heading('Возможные проблемы') + ' · ' + heading('Как исправить') + '</summary>' + block + '</details>';
}
const backendLabel = backend => ({ npcap: 'Npcap', windivert: 'WinDivert' }[backend] || '');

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
  const backend = (status === 'running' || status === 'starting') ? backendLabel(data?.backend) : '';
  const adapterDesc = data?.adapter?.description ? escName(data.adapter.description) : 'Адаптер не выбран';
  const adapterText = adapterDesc + (backend && backend !== data?.adapter?.description ? ' · ' + backend : '');
  let html = '<div class="capture-status"><span class="capture-dot ' + cls + '"></span><div class="capture-status-main"><b>' +
    statusText(data) + '</b><span>' + adapterText + '</span></div>';
  if (status === 'running' || status === 'starting') html += '<div class="capture-traffic">' + trafficLine(data, lang) + '</div>';
  html += '</div>';
  if (status === 'error' && data?.error) {
    const message = errorText[data.error] || errorText.unexpected;
    html += '<div class="notice capture-error">' + message + (data.errorDetail ? ' <span class="capture-error-detail">' + escName(data.errorDetail) + '</span>' : '') +
      (NPCAP_ERROR_CODES.includes(data.error) ? ' ' + npcapAction(data?.npcap) : '') + '</div>' +
      (NPCAP_DIAGNOSTIC_CODES.includes(data.error) ? npcapDiagnosticsHtml(data.error, 'ru', { collapsible: true, open: true }) : '');
  }
  if (status === 'running' && data?.lastPacketAt && Date.now() - data.lastPacketAt > 20000) {
    html += '<div class="notice capture-hint">Пакеты Albion Online не поступают. Убедитесь, что игра запущена и вы находитесь в мире, либо выберите другой адаптер в настройках — его можно сменить во время захвата. Если используется VPN, zapret или GearUP, попробуйте по очереди VPN/TUN и физический адаптер (для GearUP включите Routing Mode), а если пакеты всё равно не поступают — переключите способ захвата на WinDivert в настройках → «Захват трафика».</div>';
  }
  if (status === 'running' && (data?.traffic?.events || 0) > 0 && data?.identity && !data.identity.auto) {
    html += '<div class="notice capture-hint">Захват запущен после входа в игру: ники уже загруженных персонажей появятся после смены локации или перезахода в игру, либо укажите имя из группы в строке игрока. Чтобы видеть всю группу с первого боя, запускайте захват до входа в Albion Online.</div>';
  }
  return html;
}

function escName(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const GEARUP_ADAPTER_RE = /gear\s*up|gearup|gunet/i;
const VPN_ADAPTER_RE = /vpn|wireguard|openvpn|wintun|\btap\b|tap-|tunnel|\btun\b|clash|mihomo|sing-?box|amnezia|outline|nekoray|nekobox|v2ray|xray|hiddify|tailscale|zerotier|cloudflare.?warp|nordlynx|proxy/i;
const VIRTUAL_ADAPTER_RE = /virtual|hyper-v|vmware|virtualbox|radmin|docker|windivert|zapret/i;
const LOOPBACK_ADAPTER_RE = /loopback/i;
const UNUSED_ADAPTER_RE = /wan miniport|bluetooth|wi-fi direct/i;

function adapterDesc(adapter) {
  return String(adapter?.description || adapter?.name || '');
}

function adapterKind(adapter) {
  const desc = adapterDesc(adapter);
  if (adapter?.loopback || LOOPBACK_ADAPTER_RE.test(desc)) return 'loopback';
  if (GEARUP_ADAPTER_RE.test(desc) || VPN_ADAPTER_RE.test(desc)) return 'vpn';
  if (VIRTUAL_ADAPTER_RE.test(desc)) return 'virtual';
  return 'physical';
}

function adapterActive(adapter) {
  return !!adapter?.up && !!adapter?.running && !adapter?.loopback;
}

function adapterRank(adapter) {
  const kind = adapterKind(adapter);
  const desc = adapterDesc(adapter);
  if (adapter?.loopback || kind === 'loopback') return -1000;
  const active = adapterActive(adapter);
  const kindScore = kind === 'physical' ? 40 : kind === 'vpn' ? 30 : 10;
  let score = (active ? 1000 : 0) + (adapter?.defaultRoute ? 200 : 0) + kindScore;
  if (UNUSED_ADAPTER_RE.test(desc)) score -= active ? 300 : 100;
  return score;
}

export function hasVpnAdapter(adapters = []) {
  return (Array.isArray(adapters) ? adapters : []).some(a => adapterKind(a) === 'vpn');
}

export function hasGearUpAdapter(adapters = []) {
  return (Array.isArray(adapters) ? adapters : []).some(a => GEARUP_ADAPTER_RE.test(adapterDesc(a)));
}

function adapterOptionText(adapter) {
  const parts = [];
  if (adapter?.ipv4?.length) parts.push(escName(adapter.ipv4[0]));
  if (adapter?.defaultRoute) parts.push('основной маршрут');
  const kind = adapterKind(adapter);
  if (kind === 'vpn') parts.push(GEARUP_ADAPTER_RE.test(adapterDesc(adapter)) ? 'GearUP' : 'VPN/TUN');
  else if (kind === 'virtual') parts.push('виртуальный');
  else if (kind === 'loopback') parts.push('loopback');
  if (!adapterActive(adapter) && kind !== 'loopback') parts.push('не активен');
  return escName(adapter?.description || adapter?.name || '') + (parts.length ? ' · ' + parts.join(' · ') : '');
}

function adapterOptionsMarkup(adapters, selected) {
  const options = (Array.isArray(adapters) ? adapters : []).slice().sort((a, b) => adapterRank(b) - adapterRank(a));
  const selectOptions = ['<option value=""' + (selected ? '' : ' selected') + '>Авто (рекомендуется)</option>']
    .concat(options.map(a => '<option value="' + escName(a.name) + '"' + (a.name === selected ? ' selected' : '') + '>' +
      adapterOptionText(a) + '</option>'));
  if (selected && !options.some(a => a.name === selected)) {
    selectOptions.push('<option value="' + escName(selected) + '" selected>' + escName(selected) + '</option>');
  }
  return selectOptions.join('');
}

export function captureAdapterBody(ui = {}, h = {}) {
  const I = typeof h.I === 'function' ? h.I : () => '';
  const button = typeof h.button === 'function'
    ? h.button
    : (label, icon, action, classes = '') => '<button class="btn ' + classes + '" data-action="' + action + '">' + escName(label) + '</button>';
  const adapters = Array.isArray(ui.adapters) ? ui.adapters : [];
  const gearup = ui.gearup === true || hasGearUpAdapter(adapters);
  const running = ui.running === true;
  const selected = running && !ui.busy && ui.activeAdapterName ? String(ui.activeAdapterName) : String(ui.adapterChoice || '');
  const backendMode = ui.backendMode === 'windivert' ? 'windivert' : 'npcap';
  const windivert = ui.windivert && typeof ui.windivert === 'object' ? ui.windivert : null;
  const windivertAvailable = !!(windivert && windivert.ok !== false && windivert.available);
  const disabled = ui.busy ? ' disabled' : '';
  const adapterDisabled = ui.busy ? ' disabled' : '';
  const windivertError = windivert && typeof windivert.error === 'string' ? windivert.error : '';
  const error = ui.adaptersError
    ? '<div class="notice capture-error">' + (errorText[ui.adaptersError] || errorText.helper_failed) +
      (NPCAP_ERROR_CODES.includes(ui.adaptersError) ? ' ' + npcapAction(ui.npcap) : '') + '</div>' +
      (NPCAP_DIAGNOSTIC_CODES.includes(ui.adaptersError) ? npcapDiagnosticsHtml(ui.adaptersError, 'ru', { collapsible: true, open: true }) : '')
    : '';
  const backendOptions = '<option value="npcap"' + (backendMode === 'npcap' ? ' selected' : '') + '>Npcap (по умолчанию)</option>' +
    '<option value="windivert"' + (backendMode === 'windivert' ? ' selected' : '') + (windivertAvailable || backendMode === 'windivert' ? '' : ' disabled') + '>WinDivert (zapret, VPN, WARP)</option>';
  const windivertHints = windivert
    ? (windivertAvailable || backendMode === 'windivert'
      ? (backendMode === 'windivert'
        ? (windivertAvailable
          ? '<p class="muted settings-hint capture-windivert-hint">WinDivert перехватывает игровые пакеты на системном уровне — на том же уровне, где работает zapret, поэтому видит трафик через zapret, VPN и WARP. Сетевой адаптер при этом не используется: выберите адаптер в списке ниже, чтобы переключиться на захват через Npcap. При запуске Windows запросит права администратора (UAC).</p>'
          : '<p class="muted settings-hint capture-windivert-missing">' + (errorText[windivertError] || errorText.windivert_missing) + ' Выберите адаптер в списке ниже, чтобы переключиться на Npcap, или нажмите «Обновить адаптеры» и проверьте установку WinDivert.</p>')
        : (hasVpnAdapter(adapters) ? '<p class="muted settings-hint capture-windivert-hint">Если пакеты не поступают через VPN или zapret, переключите способ захвата на WinDivert.</p>' : ''))
      : '<p class="muted settings-hint capture-windivert-missing">WinDivert не найден. Установите zapret (Flowseal) или положите WinDivert.dll и WinDivert64.sys рядом с capture-host.exe, затем нажмите «Обновить адаптеры».</p>')
    : '';
  const gearupHint = gearup
    ? (backendMode === 'windivert'
      ? '<p class="muted settings-hint capture-gearup-hint">Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация): в Process Mode трафик игры упаковывается драйвером GearUP в туннель и может быть не виден пассивному захвату. Если пакеты не поступают, смените режим GearUP и перезапустите захват.</p>'
      : (windivertAvailable || backendMode === 'windivert'
        ? '<p class="muted settings-hint capture-gearup-hint">Обнаружен GearUP Booster. GearUP заворачивает игровые пакеты в свой туннель, поэтому через Npcap захват часто не видит Albion Online. Переключите способ захвата на WinDivert и включите в GearUP режим Routing Mode (маршрутизация). Если WinDivert не используется, в Routing Mode можно выбрать адаптер GearUP в списке ниже. В Process Mode игровые пакеты скрыты внутри туннеля GearUP.</p>'
        : '<p class="muted settings-hint capture-gearup-hint">Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация) и выберите адаптер GearUP в списке ниже: через Npcap на физическом адаптере игровые пакеты не видны, а в Process Mode они скрыты внутри туннеля GearUP. Для захвата без привязки к адаптеру нужен WinDivert.</p>'))
    : '';
  return '<div class="panel-head"><div class="panel-title">' + I('route') + 'Захват трафика</div>' +
    '<div class="panel-tools">' + button('Обновить адаптеры', 'route', 'capture-adapters-refresh', 'small') + '</div></div>' +
    '<div class="pad stack">' +
      '<label class="field settings-field"><span>Способ захвата</span>' +
        '<select id="capture-backend" aria-label="Способ захвата"' + disabled + '>' + backendOptions + '</select></label>' +
      '<label class="field settings-field"><span>Сетевой адаптер</span>' +
        '<select id="capture-adapter" aria-label="Сетевой адаптер"' + adapterDisabled + '>' + adapterOptionsMarkup(adapters, selected) + '</select></label>' +
      windivertHints +
      gearupHint +
      error +
      '<p class="muted settings-hint capture-adapters-note">Показаны все адаптеры Npcap, включая VPN/TUN, виртуальные, неактивные и loopback. Если «Авто» выбирает не тот адаптер, выберите нужный вручную.</p>' +
      (running ? '<p class="muted settings-hint">Захват активен. Смените адаптер или способ захвата — захват перезапустится автоматически.</p>' : '') +
      (hasVpnAdapter(adapters)
        ? '<p class="muted settings-hint">Обнаружен VPN/прокси-адаптер. Если Albion Online работает через VPN, выберите его в списке адаптеров: игровые пакеты могут идти мимо физического адаптера. Если пакеты не поступают, переключитесь на другой адаптер.</p>'
        : '') +
    '</div>';
}

export function captureShell(view, data, lang, h, ui = {}) {
  const { heading, button, I } = h;
  const isLoot = view === 'loot';
  const title = isLoot ? 'Лут-логер' : 'DPS-метр';
  const subtitle = isLoot
    ? 'Живой журнал добычи из игровых событий: кто, что и откуда забрал.'
    : 'Урон и исцеление вашей группы в реальном времени.';
  const actions = isLoot
    ? button('Экспорт CSV', 'download', 'capture-export-loot') + button('Очистить лог', 'trash', 'capture-reset-loot')
    : button('Сбросить бой', 'trash', 'capture-reset-dps');
  const running = data?.status === 'running' || data?.status === 'starting';
  const adapters = Array.isArray(ui.adapters) ? ui.adapters : [];
  const gearup = ui.gearup === true || hasGearUpAdapter(adapters);
  const identityValue = ui.identityDraft !== undefined && ui.identityDraft !== '' ? ui.identityDraft : (data?.identity?.name || '');
  const startStop = running
    ? '<button class="btn danger" data-action="capture-stop"' + (ui.busy ? ' disabled' : '') + '>' + I('close') + 'Остановить</button>'
    : '<button class="btn primary" data-action="capture-start"' + (ui.busy ? ' disabled' : '') + '>' + I('play') + 'Запустить захват</button>';
  return heading('Захват', title, subtitle, actions) +
    '<section class="panel capture-controls"><div class="panel-head"><div class="panel-title">' + I('target') + 'Пассивный захват трафика</div></div>' +
    '<div class="panel-body"><div id="capture-status-wrap">' + captureStatus(data, lang, h) + '</div>' +
    '<div class="capture-form">' +
    '<form class="capture-identity" data-form="capture-identity"><label class="field">Ваш персонаж' +
    '<input id="capture-identity" name="name" data-capture-identity maxlength="40" placeholder="Ник в игре" autocomplete="off" value="' + escName(identityValue) + '"></label>' +
    '<button type="submit" class="btn">' + I('user') + 'Сохранить</button></form>' +
    '<div class="capture-start">' + startStop + '</div></div>' +
    (ui.adaptersError ? '<div class="notice capture-error">' + (errorText[ui.adaptersError] || errorText.helper_failed) +
      (NPCAP_ERROR_CODES.includes(ui.adaptersError) ? ' ' + npcapAction(ui.npcap) : '') + '</div>' +
      (NPCAP_DIAGNOSTIC_CODES.includes(ui.adaptersError) ? npcapDiagnosticsHtml(ui.adaptersError, 'ru', { collapsible: true, open: true }) : '') : '') +
    '<div class="muted capture-note">Ники и состав группы определяются по игровым событиям: запускайте захват до входа в Albion Online, чтобы вся группа распозналась сразу. Пассивный захват пакетов Photon через Npcap или WinDivert: приложение не читает память игры, не изменяет клиент и не рисует поверх игры. Установщик Npcap можно запустить прямо из приложения; WinDivert используется, если установлен zapret или трафик идёт через VPN.</div>' +
    (hasVpnAdapter(adapters) ? '<div class="muted capture-note">Обнаружен VPN/прокси-адаптер. Если Albion Online работает через VPN, выберите его в настройках → «Захват трафика» или переключите способ захвата на WinDivert: игровые пакеты могут идти мимо физического адаптера.</div>' : '') +
    (gearup ? '<div class="muted capture-note capture-gearup-note">Обнаружен GearUP Booster. Включите в GearUP режим Routing Mode (маршрутизация) и выберите адаптер GearUP в настройках → «Захват трафика» или переключите способ захвата на WinDivert: в Process Mode игровые пакеты скрыты внутри туннеля GearUP.</div>' : '') +
    '</div></section>' +
    '<div id="capture-live" class="capture-live">' + captureLive(view, data, lang, h, ui) + '</div>';
}

export function captureLive(view, data, lang, h, ui = {}) {
  if (!data) return '<div class="empty">Загрузка…</div>';
  return view === 'loot' ? lootLive(data, lang, h) : dpsLive(data, lang, h, ui);
}

export function topStats(stats, lang, I, t = value => value, trackingMs = 0) {
  const s = stats || {};
  const might = Number(s.might || 0), favor = Number(s.favor || 0);
  const rows = [
    ['pveFame', 'sword', 'Слава PvE', numFmt(s.pveFame, lang)],
    ['fameCredits', 'spark', 'Свободка', numFmt(s.fameCredits, lang)],
    ['might', 'might', 'Могущество', numFmt(might, lang, might < 1000 ? 1 : 0)],
    ['favor', 'favor', 'Благосклонность', numFmt(favor, lang, favor < 1000 ? 1 : 0)],
    ['tracking', 'clock', 'Отслеживание', formatTracking(trackingMs)]
  ];
  return rows.map(([id, icon, label, value]) => {
    const name = escName(t(label));
    if (id === 'tracking') {
      const resetLabel = escName(t('Сбросить статистику и отсчёт'));
      return '<div class="top-stat" data-top-stat="tracking" title="' + name + '">' + I(icon) + '<b data-tracking-elapsed>' + value + '</b>' +
        '<button class="top-stat-reset" type="button" data-action="capture-reset-stats" title="' + resetLabel + '" aria-label="' + resetLabel + '">' + I('refresh') + '</button></div>';
    }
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
    '<div class="panel-tools">' + h.button('Сбросить отсчёт', 'refresh', 'capture-reset-tracking', 'small') + h.button('Сбросить', 'trash', 'capture-reset-stats', 'small') + '</div></div>' +
    '<div class="panel-body"><div class="stat-grid stats-cols-4">' +
    statBox(I, 'sword', numFmt(stats.pveFame, lang), 'Слава PvE') +
    statBox(I, 'spark', numFmt(stats.fameCredits, lang), 'Свободка') +
    statBox(I, 'might', might, 'Могущество') +
    statBox(I, 'favor', favor, 'Благосклонность') +
    '</div><div class="capture-tracking">' + I('clock') + '<span>Время отслеживания: <b data-tracking-elapsed>' + formatTracking(data?.trackingMs) + '</b></span></div>' +
    '<div class="muted capture-note">Получено за всё время отслеживания из игровых событий: слава PvE, свободка (очки славы воителя), могущество и благосклонность. Статистика сохраняется между запусками, а время идёт только при активном захвате.</div></div></section>';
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

export const WEAPON_COLORS = {
  sword: '#FAA307', spear: '#DAB10B', quarterstaff: '#9F5EC5', shapeshifter: '#1D9090',
  nature: '#2DB53D', mace: '#D35F91', holy: '#AFAFAF', hammer: '#7373D9', frost: '#0797DF',
  fire: '#C9561D', dagger: '#A2AD1F', cursed: '#61358D', crossbow: '#00576E', bow: '#004D39',
  axe: '#C5242E', arcane: '#732653', knuckles: '#914210', unknown: '#5A6577'
};

const WEAPON_RULES = [
  ['shapeshifter', /SHAPESHIFTER/],
  ['fire', /FIRESTAFF|INFERNO|FIRE_RINGPAIR|BLAZING/],
  ['frost', /FROSTSTAFF|GLACIAL|ICECRYSTAL|ICESTAFF|PERMAFROST/],
  ['cursed', /CURSEDSTAFF|DEMONICSTAFF|SKULLORB|LIFECURSE/],
  ['arcane', /ARCANESTAFF|ARCANE_RINGPAIR|ENIGMATIC/],
  ['holy', /HOLYSTAFF|DIVINESTAFF|REDEMPTION|FALLENSTAFF/],
  ['nature', /NATURESTAFF|WILDSTAFF|DRUIDSTAFF|BLIGHTSTAFF/],
  ['quarterstaff', /QUARTERSTAFF|DOUBLEBLADEDSTAFF|IRONCLADEDSTAFF|COMBATSTAFF|ROCKSTAFF/],
  ['crossbow', /CROSSBOW/],
  ['bow', /BOW/],
  ['dagger', /DAGGER|CLAWPAIR|RAPIER/],
  ['spear', /SPEAR|GLAIVE|TRIDENT|HARPOON/],
  ['knuckles', /KNUCKLES|GAUNTLETS/],
  ['hammer', /HAMMER|RAM_KEEPER/],
  ['mace', /MACE|FLAIL/],
  ['axe', /_AXE|AXE_|DUALAXE|HALBERD|SCYTHE|SICKLE|CLEAVER/],
  ['sword', /SWORD|CLAYMORE|SCIMITAR|KINGMAKER|GALATINE/]
];

export function weaponType(itemId) {
  const id = String(itemId || '').toUpperCase();
  if (!id) return 'unknown';
  const rule = WEAPON_RULES.find(([, pattern]) => pattern.test(id));
  return rule ? rule[0] : 'unknown';
}

const DPS_TABS = ['meter', 'top', 'self'];
const DPS_SORTS = ['damage', 'dps', 'healing', 'hps'];
const dpsMetric = (row, key) => Number(row?.[key] || 0);
const dpsDigits = key => key === 'dps' || key === 'hps' ? 1 : 0;

function dpsShares(rows, enc, key) {
  const healing = key === 'healing' || key === 'hps';
  const total = healing
    ? (enc?.totalHealing || rows.reduce((sum, row) => sum + (row.healing || 0), 0))
    : (enc?.totalDamage || rows.reduce((sum, row) => sum + (row.damage || 0), 0));
  return row => total > 0
    ? Math.max(0, Math.min(1, (healing ? (row.healing || 0) : (row.damage || 0)) / total))
    : 0;
}

function dpsUnknownName(row) {
  return '<span class="dps-unknown">Ник неизвестен<small>' + escName(row.name || ('#' + row.id)) + '</small></span>';
}

function dpsAvatar(row, unknown) {
  const cls = 'dps-avatar' + (row.isLocal ? ' local' : row.isParty ? ' party' : unknown ? ' unknown' : '');
  const letter = unknown ? '?' : String(row.name || '').trim().charAt(0).toUpperCase();
  return '<span class="' + cls + '">' + escName(letter || '?') + '</span>';
}

function dpsSlot(row, unknown, h) {
  if (!row.weaponId) return dpsAvatar(row, unknown);
  const type = weaponType(row.weaponId);
  return '<span class="dps-slot weapon" data-weapon="' + type + '">' + h.itemImage(row.weaponId) + '</span>';
}

function dpsRow(row, index, opts, lang, h, partyChoices) {
  const unknown = isUnknownName(row.name);
  const type = weaponType(row.weaponId);
  const color = WEAPON_COLORS[type] || WEAPON_COLORS.unknown;
  const value = dpsMetric(row, opts.sortKey);
  const width = opts.maxValue > 0 ? Math.max(0, Math.min(1, value / opts.maxValue)) * 100 : 0;
  const share = opts.shareOf(row);
  const healWidth = opts.maxHeal > 0 ? Math.max(0, Math.min(1, (row.healing || 0) / opts.maxHeal)) * 100 : 0;
  const badges = (row.isLocal ? '<span class="pill capture-you">Вы</span>' : '') +
    (row.isParty ? '<span class="pill capture-party">Группа</span>' : '');
  const weapon = row.weaponId
    ? '<span class="dps-weapon"><span class="dps-weapon-name">' + escName(itemName(row.weaponId, h)) + '</span></span>'
    : '';
  const assign = unknown && partyChoices && partyChoices.length
    ? '<select class="capture-assign" data-capture-assign="' + escName(row.id) + '" title="Выбрать имя из группы" aria-label="Выбрать имя из группы">' +
      '<option value="">Выбрать имя из группы</option>' +
      partyChoices.map(name => '<option value="' + escName(name) + '">' + escName(name) + '</option>').join('') +
      '</select>'
    : '';
  const meta = weapon || assign || (row.healing || 0) > 0;
  const guild = row.guild ? '<small class="dps-guild">' + escName(row.guild) + '</small>' : '';
  let secondary = 'DPS ' + numFmt(row.dps, lang, 1);
  if (opts.sortKey === 'dps') secondary = 'Урон ' + numFmt(row.damage, lang);
  else if (opts.sortKey === 'healing') secondary = 'HPS ' + numFmt(row.hps, lang, 1);
  else if (opts.sortKey === 'hps') secondary = 'Исцеление ' + numFmt(row.healing, lang);
  const healText = (row.healing || 0) > 0
    ? '<div class="dps-row-heal"><span>Исцеление</span><b>' + numFmt(row.healing, lang) + '</b>' +
      '<span class="dps-meta">HPS ' + numFmt(row.hps, lang, 1) + '</span></div>'
    : '';
  return '<div class="dps-row dps-type-' + type + (row.isLocal ? ' capture-local-row local' : row.isParty ? ' party' : '') +
    (unknown ? ' unknown' : '') + '" data-weapon="' + type + '" style="--bar:' + color + '">' +
    '<div class="dps-bar" style="width:' + width.toFixed(1) + '%" aria-hidden="true">' +
    ((row.healing || 0) > 0 ? '<span class="dps-heal-line" style="width:' + healWidth.toFixed(1) + '%"></span>' : '') + '</div>' +
    '<div class="dps-row-content"><span class="dps-rank">' + (index + 1) + '</span>' + dpsSlot(row, unknown, h) +
    '<div class="dps-row-body"><div class="dps-row-head">' +
    '<div class="dps-row-name"><span class="capture-player">' +
    (unknown ? dpsUnknownName(row) : '<span class="dps-name">' + escName(row.name) + '</span>') + badges + '</span>' + guild + '</div>' +
    '<div class="dps-row-nums"><b class="dps-pct">' + (share * 100).toFixed(1) + '%</b>' +
    '<b class="dps-value">' + numFmt(value, lang, dpsDigits(opts.sortKey)) + '</b>' +
    '<span class="dps-meta">' + secondary + '</span></div></div>' +
    (meta ? '<div class="dps-row-meta">' + weapon + healText + assign + '</div>' : '') +
    '</div></div></div>';
}

function dpsTabs(active, h) {
  const tabs = [['meter', 'swords', 'Метр'], ['top', 'star', 'Топ'], ['self', 'user', 'Мои статы']];
  return '<div class="dps-tabs" role="tablist">' + tabs.map(([id, icon, label]) =>
    '<button type="button" role="tab" class="dps-tab' + (active === id ? ' active' : '') + '" data-action="capture-dps-tab-' + id +
    '" aria-selected="' + (active === id ? 'true' : 'false') + '">' + h.I(icon) + '<span>' + label + '</span></button>').join('') +
    h.button('Скопировать для чата', 'copy', 'capture-copy-dps', 'small dps-copy') + '</div>';
}

function dpsSelect(attr, label, options, current) {
  return '<label class="dps-control"><span>' + label + '</span><select ' + attr + ' aria-label="' + label + '">' +
    options.map(([value, text]) => '<option value="' + value + '"' + (value === current ? ' selected' : '') + '>' + text + '</option>').join('') +
    '</select></label>';
}

function dpsMeter(rows, enc, lang, h, partyChoices, ui) {
  const sortKey = DPS_SORTS.includes(ui?.dpsSort) ? ui.dpsSort : 'damage';
  let html = '<div class="dps-toolbar">' +
    dpsSelect('data-capture-dps-sort', 'Показ', [['damage', 'По урону'], ['dps', 'По DPS'], ['healing', 'По исцелению'], ['hps', 'По HPS']], sortKey) +
    '</div>' +
    '<div class="capture-fight-meta"><span>Длительность: <b>' + duration(enc.elapsedMs) + '</b></span>' +
    '<span>Получено урона: <b>' + numFmt(enc.taken || 0, lang) + '</b></span>' +
    '<span>Игроков в бою: <b>' + rows.length + '</b></span></div>';
  if (!rows.length) return html + '<div class="empty">В бою пока нет игроков.</div>';
  const sorted = rows.slice().sort((a, b) => dpsMetric(b, sortKey) - dpsMetric(a, sortKey) || (b.damage || 0) - (a.damage || 0));
  const maxValue = sorted.reduce((max, row) => Math.max(max, dpsMetric(row, sortKey)), 0);
  const maxHeal = sorted.reduce((max, row) => Math.max(max, row.healing || 0), 0);
  const shareOf = dpsShares(sorted, enc, sortKey);
  html += '<div class="dps-list">' +
    sorted.map((row, index) => dpsRow(row, index, { sortKey, maxValue, maxHeal, shareOf }, lang, h, partyChoices)).join('') +
    '</div>';
  return html;
}

function dpsTopName(row) {
  return isUnknownName(row.name) ? '<span class="dps-top-unknown">#' + escName(row.id) + '</span>' : escName(row.name);
}

function dpsHighlight(title, icon, key, rows, lang, h) {
  const top = rows.filter(row => dpsMetric(row, key) > 0).sort((a, b) => dpsMetric(b, key) - dpsMetric(a, key))[0];
  return '<div class="dps-highlight dps-highlight-' + key + '"><span class="dps-highlight-icon">' + h.I(icon) + '</span>' +
    '<div class="dps-highlight-body"><span class="dps-highlight-label">' + title + '</span>' +
    '<b>' + (top ? numFmt(dpsMetric(top, key), lang, dpsDigits(key)) : '—') + '</b>' +
    '<span class="dps-highlight-who">' + (top ? dpsTopName(top) : 'Нет данных') + '</span></div></div>';
}

function dpsTopList(title, key, rows, lang, emptyText) {
  const sorted = rows.filter(row => dpsMetric(row, key) > 0)
    .sort((a, b) => dpsMetric(b, key) - dpsMetric(a, key)).slice(0, 5);
  let html = '<div class="dps-top-card"><div class="dps-top-card-head"><span>' + title + '</span></div>';
  if (!sorted.length) return html + '<div class="empty small">' + (emptyText || 'Нет данных') + '</div></div>';
  const max = dpsMetric(sorted[0], key) || 1;
  html += '<div class="dps-top-rows">' + sorted.map((row, index) => {
    const type = weaponType(row.weaponId);
    const color = WEAPON_COLORS[type] || WEAPON_COLORS.unknown;
    const width = Math.max(0, Math.min(1, dpsMetric(row, key) / max)) * 100;
    return '<div class="dps-top-row" data-weapon="' + type + '" style="--bar:' + color + '">' +
      '<div class="dps-top-fill" style="width:' + width.toFixed(1) + '%"></div>' +
      '<span class="dps-top-rank">' + (index + 1) + '</span>' +
      '<span class="dps-top-name">' + dpsTopName(row) + '</span>' +
      '<b>' + numFmt(dpsMetric(row, key), lang, dpsDigits(key)) + '</b></div>';
  }).join('') + '</div></div>';
  return html;
}

function dpsTop(rows, lang, h) {
  return '<div class="dps-top-highlights">' +
    dpsHighlight('Лучший урон', 'swords', 'damage', rows, lang, h) +
    dpsHighlight('Лучший DPS', 'target', 'dps', rows, lang, h) +
    dpsHighlight('Лучший хилер', 'heart', 'healing', rows, lang, h) +
    dpsHighlight('Лучший HPS', 'spark', 'hps', rows, lang, h) +
    '</div><div class="dps-top-grid">' +
    dpsTopList('Топ по урону', 'damage', rows, lang) +
    dpsTopList('Топ по DPS', 'dps', rows, lang) +
    dpsTopList('Топ по исцелению', 'healing', rows, lang, 'Исцеления в этом бою пока нет.') +
    dpsTopList('Топ по HPS', 'hps', rows, lang, 'Исцеления в этом бою пока нет.') +
    '</div>';
}

function dpsSelf(rows, enc, lang, h) {
  const local = rows.find(row => row.isLocal);
  if (!local) return '<div class="empty">Ваш персонаж пока не определён. Укажите свой ник в поле «Ваш персонаж» выше.</div>';
  const type = weaponType(local.weaponId);
  const color = WEAPON_COLORS[type] || WEAPON_COLORS.unknown;
  const rank = rows.slice().sort((a, b) => (b.damage || 0) - (a.damage || 0)).findIndex(row => row.id === local.id) + 1;
  const totalDamage = enc?.totalDamage || rows.reduce((sum, row) => sum + (row.damage || 0), 0);
  const share = totalDamage > 0 ? (local.damage || 0) / totalDamage : 0;
  const unknown = isUnknownName(local.name);
  const badges = '<span class="pill capture-you">Вы</span>' + (local.isParty ? '<span class="pill capture-party">Группа</span>' : '');
  const guild = local.guild ? '<small class="dps-guild">' + escName(local.guild) + '</small>' : '';
  const weapon = local.weaponId
    ? '<span class="dps-weapon"><span class="dps-weapon-name">' + escName(itemName(local.weaponId, h)) + '</span></span>'
    : '';
  const boxes = [
    ['Ваш урон', numFmt(local.damage, lang)],
    ['Ваш DPS', numFmt(local.dps, lang, 1)],
    ['Доля урона', (share * 100).toFixed(1) + '%'],
    ['Ваше исцеление', numFmt(local.healing, lang)],
    ['Ваш HPS', numFmt(local.hps, lang, 1)],
    ['Получено урона', numFmt(enc?.taken || 0, lang)],
    ['Место в бою', '#' + rank + ' / ' + rows.length]
  ];
  return '<div class="dps-self-card" data-weapon="' + type + '" style="--bar:' + color + '">' +
    '<div class="dps-self-head">' + dpsSlot(local, unknown, h) +
    '<div class="dps-self-who"><div class="dps-row-name">' +
    (unknown ? dpsUnknownName(local) : '<span class="dps-name">' + escName(local.name) + '</span>') + badges + '</div>' + guild + weapon + '</div>' +
    '<div class="dps-self-main"><b>' + numFmt(local.damage, lang) + '</b><span>Ваш урон</span></div></div>' +
    '<div class="dps-self-grid">' + boxes.map(([label, value]) =>
      '<div class="dps-self-stat"><b>' + value + '</b><span>' + label + '</span></div>').join('') + '</div></div>';
}

function dpsLive(data, lang, h, ui = {}) {
  const { I } = h;
  const dps = data.dps || { encounter: null };
  const enc = dps.encounter;
  const rows = (enc?.rows || []).filter(row => row.isLocal || row.isParty);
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
    const tab = DPS_TABS.includes(ui?.dpsTab) ? ui.dpsTab : 'meter';
    const boundNames = new Set();
    if (identityName) boundNames.add(String(identityName).toLowerCase());
    for (const row of rows) {
      if (!isUnknownName(row.name)) boundNames.add(String(row.name).toLowerCase());
    }
    const partyChoices = [...new Set(party)].filter(name =>
      name && !isUnknownName(name) && !boundNames.has(String(name).toLowerCase()));
    const notes = [];
    if (rows.some(row => isUnknownName(row.name))) {
      notes.push('Ник неизвестен у части игроков: выберите имя из группы в строке игрока или дождитесь, когда персонаж снова попадёт в зону видимости (смена локации или перезаход в игру с запущенным захватом).');
    }
    if (!rows.some(row => row.isLocal)) {
      notes.push('Укажите свой ник в поле «Ваш персонаж» выше, чтобы отметить себя и учитывать полученный урон.');
    }
    notes.push('Метр суммирует весь бой до нажатия «Сбросить бой».');
    html += dpsTabs(tab, h);
    if (tab === 'top') html += dpsTop(rows, lang, h);
    else if (tab === 'self') html += dpsSelf(rows, enc, lang, h);
    else html += dpsMeter(rows, enc, lang, h, partyChoices, ui);
    html += '<div class="muted capture-note capture-fight-note">' + notes.map(note => '<div>' + note + '</div>').join('') + '</div>';
  }
  html += '</section>';
  return html;
}

export function dpsChatText(data, lang, sort = 'damage') {
  const enc = data?.dps?.encounter;
  const rows = (enc?.rows || []).filter(row => row.isLocal || row.isParty);
  if (!rows.length) return '';
  const key = DPS_SORTS.includes(sort) ? sort : 'damage';
  const sorted = rows.slice().sort((a, b) => dpsMetric(b, key) - dpsMetric(a, key) || (b.damage || 0) - (a.damage || 0));
  const shareOf = dpsShares(sorted, enc, key);
  const fixed = value => Number(value || 0).toLocaleString(locale(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return sorted.map((row, index) => {
    const name = isUnknownName(row.name) ? '#' + (row.id ?? '') : String(row.name);
    let value;
    if (key === 'damage' || key === 'healing') value = fixed(shareOf(row) * 100) + '%';
    else value = fixed(dpsMetric(row, key)) + (key === 'hps' ? ' HPS' : ' DPS');
    return (index + 1) + '. ' + name + ': ' + value;
  }).join('\n');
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
