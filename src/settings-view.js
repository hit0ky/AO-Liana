import { translate, normalizeLanguage, localeOf, notesForLanguage } from './i18n.js';
import { mascotImg } from './mascot.js';
import { NPCAP_INSTALL_URL, NPCAP_FUNCTIONAL_CODES, npcapInstallErrorMessage, npcapCaptureErrorMessage, npcapDiagnosticsHtml, captureAdapterBody } from './capture-view.js';
import { PERF_RATES } from './perf.js';

export const WINDOW_RESOLUTIONS = [
  { id: 'auto', width: 0, height: 0, label: 'Авто (по размеру экрана)' },
  { id: '1280x720', width: 1280, height: 720, label: '1280 × 720' },
  { id: '1366x768', width: 1366, height: 768, label: '1366 × 768' },
  { id: '1600x900', width: 1600, height: 900, label: '1600 × 900' },
  { id: '1920x1080', width: 1920, height: 1080, label: '1920 × 1080' },
  { id: '2560x1440', width: 2560, height: 1440, label: '2560 × 1440' }
];

export const THEMES = [
  { id: 'dark', label: 'Тёмная' },
  { id: 'light', label: 'Светлая' }
];

export const DEFAULT_THEME = 'dark';

export const ACCENTS = [
  { id: 'violet', label: 'Фиолетовый', colors: { dark: ['#a371f7', '#b98bff'], light: ['#8250df', '#6639ba'] } },
  { id: 'teal', label: 'Бирюзовый', colors: { dark: ['#39c5cf', '#5dd6df'], light: ['#0e7c86', '#0a5f67'] } },
  { id: 'orange', label: 'Оранжевый', colors: { dark: ['#fb8f44', '#ffa86b'], light: ['#bc4c00', '#953800'] } },
  { id: 'yellow', label: 'Жёлтый', colors: { dark: ['#d29922', '#e3b341'], light: ['#9a6700', '#7d5200'] } },
  { id: 'green', label: 'Зелёный', colors: { dark: ['#3fb950', '#56d364'], light: ['#1a7f37', '#116329'] } },
  { id: 'lime', label: 'Лаймовый', colors: { dark: ['#9be24e', '#b4ee72'], light: ['#4d7c0f', '#3a5f0b'] } },
  { id: 'blue', label: 'Синий', colors: { dark: ['#58a6ff', '#79c0ff'], light: ['#0969da', '#0550ae'] } },
  { id: 'indigo', label: 'Индиго', colors: { dark: ['#818cf8', '#a5b4fc'], light: ['#4f46e5', '#4338ca'] } },
  { id: 'pink', label: 'Розовый', colors: { dark: ['#f778ba', '#ff9bcf'], light: ['#bf3989', '#9e2a6e'] } },
  { id: 'red', label: 'Красный', colors: { dark: ['#f85149', '#ff7b72'], light: ['#cf222e', '#a40e26'] } },
  { id: 'cyan', label: 'Голубой', colors: { dark: ['#38bdf8', '#7dd3fc'], light: ['#0369a1', '#075985'] } },
  { id: 'coral', label: 'Терракотовый', colors: { dark: ['#e07a5f', '#ee957c'], light: ['#a8431f', '#8a3517'] } }
];

export const DEFAULT_ACCENT = 'violet';

export function normalizeTheme(value) {
  return THEMES.some(item => item.id === value) ? value : DEFAULT_THEME;
}

export function normalizeAccent(value) {
  return ACCENTS.some(item => item.id === value) ? value : DEFAULT_ACCENT;
}

export function resolutionId(width, height) {
  const match = WINDOW_RESOLUTIONS.find(item => item.width === Number(width) && item.height === Number(height));
  return match ? match.id : 'auto';
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

const UPDATE_ERRORS = {
  'update-check-failed': 'Не удалось проверить обновления',
  'update-download-failed': 'Не удалось скачать обновление',
  'update-checksum-mismatch': 'Контрольная сумма обновления не совпала',
  'update-extract-failed': 'Не удалось распаковать обновление',
  'update-archive-missing': 'В релизе не найден установочный архив',
  'update-archive-invalid': 'Архив обновления повреждён или не соответствует версии',
  'update-no-checksum': 'В релизе не указана контрольная сумма',
  'update-not-writable': 'Недостаточно прав для установки обновления',
  'update-apply-failed': 'Не удалось запустить установку обновления',
  'update-not-ready': 'Обновление ещё не готово к установке',
  'update-not-found': 'Обновление не найдено',
  'update-desktop-only': 'Установка обновлений доступна только в настольной версии AO Liana.',
  'update-prepare-failed': 'Не удалось скачать обновление'
};

const BARE_UPDATE_ICON = () => '';
const accordionSummary = (I, esc, icon, title, meta = '') =>
  '<summary class="panel-head settings-summary"><div class="panel-title">' + I(icon) + esc(title) + '</div>' +
  '<div class="panel-tools settings-summary-tools">' + (meta ? '<span class="settings-summary-meta">' + esc(meta) + '</span>' : '') +
  '<span class="settings-chevron" aria-hidden="true">' + I('down') + '</span></div></summary>';
const staticPanelHead = (I, esc, icon, title, meta = '') =>
  '<div class="panel-head settings-static-head"><div class="panel-title">' + I(icon) + esc(title) + '</div>' +
  '<div class="panel-tools settings-static-tools">' + (meta ? '<span class="settings-static-meta">' + esc(meta) + '</span>' : '') + '</div></div>';
const safeHref = value => {
  const text = String(value ?? '');
  return /^https:\/\/github\.com\//i.test(text) ? text : '';
};

function formatMegabytes(bytes, language) {
  return (Number(bytes || 0) / 1048576).toLocaleString(localeOf(language), { maximumFractionDigits: 1 }) + ' MB';
}

export function updatePanelBody(update, prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : BARE_UPDATE_ICON;
  const status = update?.status || 'idle';
  const currentVersion = update?.currentVersion || '—';
  const latestVersion = update?.latestVersion || '';
  const progress = Math.max(0, Math.min(100, Math.round(Number(update?.progress) || 0)));
  const desktop = update?.desktop === true;
  const busy = ['checking', 'downloading', 'verifying', 'extracting', 'installing'].includes(status);
  const releaseUrl = safeHref(update?.releaseUrl);
  const autoCheck = prefs.autoCheckUpdates !== false;
  const hasAsset = Boolean(update?.assetName);
  const notes = notesForLanguage(update?.releaseNotes, language).slice(0, 6);
  const notesBlock = notes.length
    ? '<div class="update-notes"><b>' + esc(t('Что нового')) + '</b><ul>' + notes.map(note => '<li>' + esc(note) + '</li>').join('') + '</ul></div>'
    : '';

  const head = accordionSummary(I, esc, 'download', t('Обновления'), 'v' + currentVersion);
  const checkButton = '<button class="btn small" data-action="update-check"' + (busy ? ' disabled' : '') + '>' +
    I('refresh') + '<span>' + esc(t('Проверить обновления')) + '</span></button>';

  const currentRow = '<div class="update-current"><span>' + esc(t('Текущая версия')) + '</span><b>v' + esc(currentVersion) + '</b></div>';
  const autoCheckRow = '<label class="settings-toggle update-auto-check">' +
    '<input type="checkbox" data-setting-auto-update-check' + (autoCheck ? ' checked' : '') + '>' +
    '<span><b>' + esc(t('Проверять обновления автоматически')) + '</b>' +
    '<small>' + esc(t('При запуске и раз в 30 минут.')) + '</small></span></label>';
  const releaseLink = releaseUrl && latestVersion
    ? '<a class="update-link" href="' + esc(releaseUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(t('Открыть релиз на GitHub')) + '</a>'
    : '';
  const installButton = '<button class="btn primary" data-action="update-install">' + I('download') + '<span>' + esc(t('Установить обновление')) + '</span></button>';
  const retryButton = '<button class="btn primary" data-action="update-install">' + I('download') + '<span>' + esc(t('Повторить установку')) + '</span></button>';
  const manualButton = '<a class="btn" href="' + esc(releaseUrl || 'https://github.com/hit0ky/AO-Liana/releases/latest') + '" target="_blank" rel="noopener noreferrer">' + esc(t('Скачать вручную')) + '</a>';
  const applyButton = '<button class="btn primary" data-action="update-apply">' + I('refresh') + '<span>' + esc(t('Перезапустить и установить')) + '</span></button>';
  const cancelButton = '<button class="btn" data-action="update-cancel">' + I('close') + '<span>' + esc(t('Отменить обновление')) + '</span></button>';

  const progressBar = (value, indeterminate = false) =>
    '<div class="update-progress' + (indeterminate ? ' indeterminate' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + value + '"><i style="width:' + value + '%"></i></div>';

  let body = '';
  if (status === 'checking') {
    body = '<div class="update-status"><span class="update-spinner" aria-hidden="true"></span><b>' + esc(t('Проверяем обновления…')) + '</b></div>';
  } else if (status === 'up-to-date') {
    body = '<div class="update-status update-ok">' + I('check') + '<b>' + esc(t('Установлена последняя версия.')) + '</b></div>' +
      '<p class="muted settings-hint">' + esc(t(autoCheck ? 'Обновления проверяются автоматически при запуске.' : 'Автопроверка обновлений выключена. Ручная проверка доступна по кнопке.')) + '</p>';
  } else if (status === 'available') {
    body = '<div class="update-status"><div><b>' + esc(t('Доступно обновление')) + ' v' + esc(latestVersion) + '</b>' +
      (publishedLabel(update?.publishedAt, language) ? '<small>' + esc(t('Опубликовано')) + ': ' + esc(publishedLabel(update.publishedAt, language)) + '</small>' : '') +
      '</div></div>' + notesBlock +
      (desktop
        ? (hasAsset ? '<div class="update-actions">' + installButton + releaseLink + '</div>' : '<div class="update-actions">' + manualButton + '</div>')
        : '<p class="muted settings-hint">' + esc(t('Установка обновлений доступна только в настольной версии AO Liana.')) + '</p><div class="update-actions">' + manualButton + '</div>');
  } else if (status === 'downloading') {
    const sizeLabel = update?.assetSize > 0
      ? ' · ' + formatMegabytes(update?.downloaded, language) + ' / ' + formatMegabytes(update.assetSize, language)
      : '';
    body = '<div class="update-status"><b>' + esc(t('Доступно обновление')) + ' v' + esc(latestVersion) + '</b></div>' +
      progressBar(progress) +
      '<div class="update-progress-meta"><span>' + esc(t('Загрузка обновления…')) + '</span><b>' + progress + '%' + sizeLabel + '</b></div>' +
      '<div class="update-actions">' + cancelButton + '</div>';
  } else if (status === 'verifying') {
    body = '<div class="update-status"><span class="update-spinner" aria-hidden="true"></span><b>' + esc(t('Проверка контрольной суммы…')) + '</b></div>' + progressBar(100) +
      '<div class="update-actions">' + cancelButton + '</div>';
  } else if (status === 'extracting') {
    body = '<div class="update-status"><span class="update-spinner" aria-hidden="true"></span><b>' + esc(t('Распаковка обновления…')) + '</b></div>' + progressBar(100, true) +
      '<div class="update-actions">' + cancelButton + '</div>';
  } else if (status === 'ready') {
    body = '<div class="update-status update-ok">' + I('download') + '<div><b>' + esc(t('Обновление готово к установке.')) + ' v' + esc(latestVersion) + '</b>' +
      '<small>' + esc(t('AO Liana перезапустится и установит обновление.')) + '</small></div></div>' +
      notesBlock +
      '<div class="update-actions">' + applyButton + '</div>';
  } else if (status === 'installing') {
    body = '<div class="update-status"><span class="update-spinner" aria-hidden="true"></span><b>' + esc(t('Перезапуск AO Liana для установки…')) + '</b></div>';
  } else if (status === 'error') {
    const key = UPDATE_ERRORS[update?.error] || 'Не удалось проверить обновления';
    const detail = String(update?.errorDetail || '').trim();
    const canRetry = desktop && hasAsset && update?.updateAvailable && !['update-archive-missing', 'update-no-checksum', 'update-desktop-only'].includes(update?.error);
    body = '<div class="notice settings-error update-error"><b>' + esc(t(key)) + '</b>' + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</div>' +
      '<div class="update-actions">' + (canRetry ? retryButton : '') + (releaseUrl && latestVersion ? releaseLink : manualButton) + '</div>';
  } else {
    body = '<div class="update-status"><b>' + esc(t(autoCheck ? 'Обновления проверяются автоматически при запуске.' : 'Автопроверка обновлений выключена. Ручная проверка доступна по кнопке.')) + '</b></div>';
  }

  const installError = status !== 'error' && update?.installError
    ? '<div class="notice settings-error update-error"><b>' + esc(t('Не удалось установить обновление')) + '</b><small>' + esc(String(update.installError)) + '</small></div>'
    : '';

  return head + '<div class="pad stack">' + '<div class="settings-panel-actions">' + checkButton + '</div>' + currentRow + autoCheckRow + installError + body + '</div>';
}

function publishedLabel(value, language) {
  const time = Date.parse(value || '');
  if (!Number.isFinite(time)) return '';
  try { return new Date(time).toLocaleDateString(localeOf(language), { year: 'numeric', month: 'short', day: 'numeric' }); }
  catch { return ''; }
}

export const UNINSTALL_ERRORS = {
  'uninstall-desktop-only': 'Удаление доступно только в настольной версии AO Liana.',
  'uninstall-confirm-required': 'Подтвердите удаление AO Liana.',
  'uninstall-start-failed': 'Не удалось запустить удаление. Закройте AO Liana и удалите папку программы и %LOCALAPPDATA%\\AvalonAtlas вручную.'
};

export function uninstallErrorMessage(code, language = 'ru') {
  const key = UNINSTALL_ERRORS[code] || UNINSTALL_ERRORS['uninstall-start-failed'];
  return translate(key, normalizeLanguage(language));
}

function mascotStage(emotion, extraClass = '') {
  return '<div class="mascot-stage mascot-stage-' + emotion + (extraClass ? ' ' + extraClass : '') + '">' + mascotImg(emotion) + '</div>';
}

export function uninstallPanelBody(prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : BARE_UPDATE_ICON;
  return accordionSummary(I, esc, 'trash', t('Удаление программы')) +
    '<div class="pad stack uninstall-body">' +
      '<div class="uninstall-intro">' +
        mascotStage('angry', 'mascot-stage-sm') +
        '<div class="uninstall-copy"><b>' + esc(t('Удалить AO Liana с компьютера?')) + '</b>' +
        '<p class="muted">' + esc(t('Будут удалены файлы программы, автозапуск, история, настройки и кэш в профиле Windows.')) + '</p></div>' +
      '</div>' +
      '<div class="update-actions"><button class="btn danger" data-action="uninstall-open">' + I('trash') + '<span>' + esc(t('Удалить AO Liana')) + '</span></button></div>' +
    '</div>';
}

export function uninstallModalBody(state = {}, prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : BARE_UPDATE_ICON;
  const status = state?.state || 'confirm';
  if (status === 'uninstalling') {
    return '<div class="uninstall-modal-body uninstall-busy" role="status" aria-live="polite">' +
      mascotStage('angry', 'uninstall-stage') +
      '<div class="uninstall-message"><b>' + esc(t('Лиана злится и удаляет AO Liana…')) + '</b>' +
      '<p class="muted">' + esc(t('Приложение закроется, а все файлы и данные AO Liana будут удалены.')) + '</p></div>' +
      '<div class="update-progress indeterminate uninstall-progress" aria-hidden="true"><i></i></div></div>';
  }
  if (status === 'error') {
    const code = String(state?.error || '').trim();
    const message = UNINSTALL_ERRORS[code] ? translate(UNINSTALL_ERRORS[code], language) : (code || translate(UNINSTALL_ERRORS['uninstall-start-failed'], language));
    return '<div class="uninstall-modal-body">' +
      mascotStage('angry', 'uninstall-stage') +
      '<div class="uninstall-message"><b>' + esc(t('Не удалось удалить AO Liana')) + '</b>' +
      '<p class="muted">' + esc(message) + '</p></div>' +
      '<div class="modal-actions"><button class="btn" type="button" data-action="close">' + I('check') + '<span>' + esc(t('Понятно')) + '</span></button></div></div>';
  }
  return '<div class="uninstall-modal-body">' +
    mascotStage('angry', 'uninstall-stage') +
    '<div class="uninstall-message"><b>' + esc(t('Лиана злится, но удалит AO Liana.')) + '</b>' +
    '<p class="muted">' + esc(t('Папка программы, автозапуск, история, настройки и кэш в %LOCALAPPDATA%\\AvalonAtlas будут удалены безвозвратно.')) + '</p></div>' +
    '<div class="modal-actions"><button class="btn" type="button" data-action="close">' + I('close') + '<span>' + esc(t('Отмена')) + '</span></button>' +
    '<button class="btn danger" type="button" data-action="uninstall-confirm">' + I('trash') + '<span>' + esc(t('Удалить AO Liana')) + '</span></button></div></div>';
}

export function npcapPanelBody(npcap = {}, prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : BARE_UPDATE_ICON;
  const installer = npcap?.installer || {};
  const installStatus = installer.status || '';
  const canInstall = npcap?.canInstall !== false;
  const rawState = npcap?.state || 'checking';
  const code = String(npcap?.code || '');
  const busy = rawState === 'installing' || ['downloading', 'installing', 'uninstalling'].includes(installStatus);
  const progressBar = label => '<div class="update-progress indeterminate" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="' + esc(t(label)) + '"><i></i></div>';
  const checkButton = disabled => '<button class="btn" type="button" data-action="npcap-check"' + (disabled ? ' disabled' : '') + '>' +
    I('refresh') + '<span>' + esc(t('Проверить снова')) + '</span></button>';
  const manualLink = '<a class="btn" href="' + NPCAP_INSTALL_URL + '" target="_blank" rel="noopener noreferrer">' + esc(t('Скачать вручную')) + '</a>';
  const installButton = '<button class="btn primary" type="button" data-action="npcap-install">' + I('download') + '<span>' + esc(t('Установить Npcap')) + '</span></button>';
  const fileButton = '<button class="btn" type="button" data-action="npcap-install-file">' + I('upload') + '<span>' + esc(t('Установить из файла')) + '</span></button>';
  const uninstallButton = '<button class="btn danger" type="button" data-action="npcap-uninstall" title="' + esc(t('Удалить Npcap, чтобы установить заново')) + '">' + I('trash') + '<span>' + esc(t('Удалить Npcap')) + '</span></button>';
  const fileInput = canInstall ? '<input type="file" id="npcap-file" accept=".exe,application/x-msdownload,application/octet-stream" hidden>' : '';
  const fileHint = canInstall
    ? '<p class="muted settings-hint">' + esc(t('Скачайте npcap-*.exe вручную и нажмите «Установить из файла». Цифровая подпись проверяется перед запуском.')) + '</p>'
    : '';
  let emotion = 'think';
  let headline = '';
  let detail = '';
  let detailError = false;
  let actions = '';
  let progressHtml = '';
  let probeHtml = '';
  const functional = NPCAP_FUNCTIONAL_CODES.includes(code);
  const diagnosticsHtml = !busy ? npcapDiagnosticsHtml(code, language) : '';
  const unavailableItems = [
    'Лут-логер и DPS-метр',
    'История трейдов',
    'Живая статистика и таймеры эффектов в оверлее'
  ];
  const unavailableHtml = !busy && (rawState === 'missing' || rawState === 'error')
    ? '<div class="npcap-unavailable"><b>' + esc(t('Без Npcap не будут работать:')) + '</b><ul>' +
      unavailableItems.map(item => '<li>' + esc(t(item)) + '</li>').join('') + '</ul></div>'
    : '';
  const guideHtml = !busy && rawState === 'missing' && canInstall
    ? '<div class="npcap-guide"><b>' + esc(t('Установка Npcap')) + '</b><ol>' +
      '<li>' + esc(t('Нажмите «Установить Npcap».')) + '</li>' +
      '<li>' + esc(t('Подтвердите UAC и нажмите «I Agree» → «Install» → «Finish» — параметры уже настроены.')) + '</li>' +
      '<li>' + esc(t('Захват запустится автоматически после проверки Npcap.')) + '</li>' +
      '</ol></div>'
    : '';

  if (busy) {
    if (installStatus === 'downloading') {
      headline = t('Загрузка установщика Npcap…');
      detail = t('Загрузка установщика Npcap… Подождите, это займёт несколько секунд.');
      progressHtml = progressBar('Загрузка установщика Npcap…');
    } else if (installStatus === 'uninstalling') {
      headline = t('Удаление Npcap…');
      detail = t('Удаление Npcap… Подтвердите запрос UAC. После удаления Npcap можно установить заново одной кнопкой или из файла.');
      progressHtml = progressBar('Удаление Npcap…');
    } else {
      headline = t('Идёт установка Npcap…');
      detail = t('Установите Npcap в открывшемся окне: подтвердите запрос UAC и нажмите «I Agree» → «Install» → «Finish». Параметры уже настроены, захват запустится автоматически.');
      progressHtml = progressBar('Идёт установка Npcap…');
    }
    actions = checkButton(true);
  } else if (rawState === 'working') {
    const uninstallFailed = installStatus === 'error' && ['uninstall_failed', 'uninstaller_missing', 'not_removed'].includes(installer.error);
    const uninstallCancelled = installStatus === 'cancelled' && installer.error === 'uninstall_cancelled';
    emotion = uninstallFailed ? 'sad' : 'happy';
    headline = t('Npcap работает');
    if (uninstallFailed) {
      detail = npcapInstallErrorMessage(installer.error, language);
      detailError = true;
    } else if (uninstallCancelled) {
      detail = npcapInstallErrorMessage('uninstall_cancelled', language);
    } else {
      detail = t('Npcap работает: пассивный захват готов, лут-логер, DPS-метр, история трейдов и оверлей получают данные из игры.');
    }
    if (npcap?.probe?.ok && npcap.probe.adapter) {
      probeHtml = '<p class="npcap-probe">' + esc(t('Проверено: адаптер') + ' ' + String(npcap.probe.adapter) + ' — ' + t('открыт, фильтр захвата применён.')) + '</p>';
    }
    actions = checkButton(false) + (canInstall ? uninstallButton : '');
  } else if (rawState === 'missing') {
    const installedBroken = functional || code === 'npcap_bad_arch' || code === 'npcap_unavailable';
    const broken = installStatus === 'error' || installStatus === 'cancelled' || installedBroken;
    emotion = broken ? 'sad' : 'think';
    headline = functional ? t('Npcap не работает') : t('Npcap не найден');
    if (installStatus === 'error') {
      detail = npcapInstallErrorMessage(installer.error, language);
      detailError = true;
    } else if (installStatus === 'cancelled') {
      detail = npcapInstallErrorMessage(installer.error || 'cancelled', language);
      detailError = true;
    } else if (functional) {
      detail = npcapCaptureErrorMessage(code, language);
      detailError = true;
    } else if (code === 'npcap_bad_arch') {
      detail = t('Библиотека Npcap несовместима с этой версией приложения. Переустановите Npcap и перезапустите AO Liana.');
    } else if (code === 'npcap_unavailable') {
      detail = t('Npcap установлен, но недоступен. Переустановите Npcap и перезапустите AO Liana.');
    } else {
      detail = t('Для лут-логера, DPS-метра, истории трейдов, эффектов и статистики в оверлее нужен Npcap. Установите его прямо отсюда: откроется установщик с запросом UAC.');
    }
    actions = (canInstall ? installButton + fileButton + (installedBroken ? uninstallButton : '') : '') + manualLink + checkButton(false);
  } else if (rawState === 'error') {
    emotion = 'sad';
    headline = t('Не удалось проверить Npcap');
    detail = npcapCaptureErrorMessage(code || 'helper_failed', language);
    detailError = true;
    actions = (canInstall ? fileButton : '') + manualLink + checkButton(false);
  } else {
    headline = t('Проверяю Npcap…');
    detail = t('Проверяю, работает ли Npcap на этом компьютере…');
    actions = checkButton(true);
  }

  let meta = t('Проверяю Npcap…');
  if (busy) meta = installStatus === 'downloading' ? t('Загрузка установщика Npcap…') : installStatus === 'uninstalling' ? t('Удаление Npcap…') : t('Идёт установка Npcap…');
  else if (rawState === 'working') meta = t('Npcap работает');
  else if (rawState === 'missing') meta = functional ? t('Npcap не работает') : t('Npcap не найден');
  else if (rawState === 'error') meta = t('Не удалось проверить Npcap');
  return accordionSummary(I, esc, 'route', t('Npcap'), meta) +
    '<div class="pad stack npcap-body">' +
      '<div class="npcap-intro">' +
        mascotStage(emotion, 'mascot-stage-sm') +
        '<div class="npcap-copy"><b>' + esc(headline) + '</b>' +
        '<p class="muted' + (detailError ? ' npcap-copy-error' : '') + '">' + esc(detail) + '</p></div>' +
      '</div>' +
      diagnosticsHtml +
      probeHtml +
      guideHtml +
      unavailableHtml +
      progressHtml +
      '<div class="npcap-actions">' + actions + '</div>' +
      fileInput + fileHint +
      '<p class="muted settings-hint">' + esc(t('Npcap нужен только для пассивного захвата трафика. AO Liana не читает память игры и не изменяет клиент.')) + '</p>' +
    '</div>';
}

export function settingsBody(settings, prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : () => '';
  const region = prefs.region || 'eu';
  const theme = normalizeTheme(prefs.theme);
  const accent = normalizeAccent(prefs.accent);
  const simplified = prefs.simplified === true;
  const openSections = new Set(Array.isArray(prefs.openSections) ? prefs.openSections : []);
  const isOpen = id => openSections.has(id) ? ' open' : '';

  const header = '<div class="page-head settings-head"><div><h1>' + esc(t('Настройки')) + '</h1></div>' +
    '<div class="settings-head-actions">' +
      '<button class="btn small" type="button" data-action="settings-expand-all">' + I('expand') + '<span>' + esc(t('Развернуть всё')) + '</span></button>' +
      '<button class="btn small" type="button" data-action="settings-collapse-all">' + I('collapse') + '<span>' + esc(t('Свернуть всё')) + '</span></button>' +
    '</div></div>';

  if (!settings) {
    const state = prefs.error
      ? '<div class="notice settings-error">' + esc(t(prefs.error)) + '</div>' +
        '<div class="below">' + '<button class="btn primary" data-action="settings-retry">' + esc(t('Повторить')) + '</button></div>'
      : '<div class="empty">' + esc(t('Загрузка…')) + '</div>';
    return header + '<section class="panel"><div class="pad">' + state + '</div></section>';
  }

  const resolution = resolutionId(settings.width, settings.height);
  const autostart = settings.autostart === true;
  const windowTransparent = settings.transparent === true;

  const languageNames = { ru: 'Русский', en: 'English', de: 'Deutsch', es: 'Español' };
  const regionNames = { eu: 'Европа', west: 'Америка', east: 'Азия' };
  const resolutionLabel = t(WINDOW_RESOLUTIONS.find(item => item.id === resolution)?.label || 'Авто (по размеру экрана)');
  const languageMeta = (languageNames[language] || 'English') + ' · ' + t(regionNames[region] || regionNames.eu);
  const themeLabel = t(THEMES.find(item => item.id === theme)?.label || 'Тёмная');
  const accentLabel = t(ACCENTS.find(item => item.id === accent)?.label || 'Фиолетовый');
  const interfaceMeta = themeLabel + ' · ' + accentLabel + ' · ' + resolutionLabel + (windowTransparent ? ' · ' + t('Прозрачный интерфейс') : '');
  const perf = prefs.performance && typeof prefs.performance === 'object' ? prefs.performance : {};
  const liveRate = Object.prototype.hasOwnProperty.call(PERF_RATES, perf.rate) ? perf.rate : 'normal';
  const animations = perf.animations !== false;
  const perfMeta = [simplified ? t('Упрощённый интерфейс') : '', t(PERF_RATES[liveRate].label)].filter(Boolean).join(' · ');
  const liveRateOptions = ['fast', 'normal', 'eco'].map(id =>
    '<option value="' + id + '"' + (liveRate === id ? ' selected' : '') + '>' + esc(t(PERF_RATES[id].label)) + '</option>').join('');

  const languageOptions = [['ru', 'Русский'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español']].map(([value, label]) =>
    '<option value="' + value + '"' + (language === value ? ' selected' : '') + '>' + label + '</option>').join('');
  const regionOptions = [['eu', 'Европа'], ['west', 'Америка'], ['east', 'Азия']].map(([value, label]) =>
    '<option value="' + value + '"' + (region === value ? ' selected' : '') + '>' + esc(t(label)) + '</option>').join('');
  const resolutionOptions = WINDOW_RESOLUTIONS.map(item =>
    '<option value="' + item.id + '"' + (resolution === item.id ? ' selected' : '') + '>' + esc(t(item.label)) + '</option>').join('');

  const themeOptions = THEMES.map(item =>
    '<label class="theme-option' + (theme === item.id ? ' active' : '') + '">' +
      '<input type="radio" name="window-theme" value="' + item.id + '" data-setting-theme' + (theme === item.id ? ' checked' : '') + '>' +
      '<span class="theme-preview theme-preview-' + item.id + '" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="theme-copy"><b>' + esc(t(item.label)) + '</b></span>' +
    '</label>').join('');

  const accentOptions = ACCENTS.map(item => {
    const [first, second] = item.colors[theme] || item.colors.dark;
    return '<label class="accent-option' + (accent === item.id ? ' active' : '') + '" style="--swatch-a:' + first + ';--swatch-b:' + second + '">' +
      '<input type="radio" name="window-accent" value="' + item.id + '" data-setting-accent' + (accent === item.id ? ' checked' : '') + '>' +
      '<span class="accent-swatch" aria-hidden="true"><i></i><i></i></span>' +
      '<span class="accent-name">' + esc(t(item.label)) + '</span>' +
    '</label>';
  }).join('');

  const windowTransparentToggle = prefs.windowTransparency === true
    ? '<label class="settings-toggle">' +
        '<input type="checkbox" data-setting-window-transparent' + (windowTransparent ? ' checked' : '') + '>' +
        '<span><b>' + esc(t('Прозрачный интерфейс')) + '</b>' +
        '<small>' + esc(t('Фон, рамки и подложки программы исчезают — остаются иконки и текст.')) + '</small></span>' +
      '</label>'
    : '';

  return header +
    '<div class="settings-core-grid">' +
      '<section class="panel settings-panel settings-core" id="settings-language-panel">' +
        staticPanelHead(I, esc, 'globe', t('Язык и регион'), languageMeta) +
        '<div class="settings-core-body">' +
          '<div class="form-grid">' +
            '<label class="field settings-field"><span>' + esc(t('Язык интерфейса')) + '</span>' +
              '<select id="language" aria-label="' + esc(t('Язык интерфейса')) + '">' + languageOptions + '</select></label>' +
            '<label class="field settings-field"><span>' + esc(t('Регион сервера')) + '</span>' +
              '<select id="region" aria-label="' + esc(t('Регион сервера')) + '">' + regionOptions + '</select></label>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="panel settings-panel settings-core" id="settings-startup-panel">' +
        staticPanelHead(I, esc, 'play', t('Запуск и трей'), autostart ? t('Автозапуск с Albion включён') : t('Автозапуск с Albion выключен')) +
        '<div class="settings-core-body">' +
          '<label class="settings-toggle">' +
            '<input type="checkbox" data-setting-autostart' + (autostart ? ' checked' : '') + '>' +
            '<span><b>' + esc(t('Автозапуск с Albion Online')) + '</b>' +
            '<small>' + esc(t('Запуск из трея вместе с Albion Online.')) + '</small></span>' +
          '</label>' +
        '</div>' +
      '</section>' +
      '<section class="panel settings-panel settings-core" id="settings-performance-panel">' +
        staticPanelHead(I, esc, 'overlay', t('Производительность'), perfMeta) +
        '<div class="settings-core-body perf-body">' +
          '<label class="settings-toggle">' +
            '<input type="checkbox" data-setting-simplified' + (simplified ? ' checked' : '') + '>' +
            '<span><b>' + esc(t('Упрощённый интерфейс')) + '</b>' +
            '<small>' + esc(t('Меньше анимаций и эффектов для слабых ПК.')) + '</small></span>' +
          '</label>' +
          '<div class="perf-controls">' +
            '<label class="field settings-field perf-field"><span>' + esc(t('Частота обновления')) + '</span>' +
              '<select data-setting-live-rate aria-label="' + esc(t('Частота обновления')) + '">' + liveRateOptions + '</select></label>' +
            '<div class="perf-toggles">' +
              '<label class="settings-toggle settings-toggle-compact">' +
                '<input type="checkbox" data-setting-animations' + (animations ? ' checked' : '') + '>' +
                '<span><b>' + esc(t('Плавные анимации')) + '</b>' +
                '<small>' + esc(t('Переходы и анимации интерфейса.')) + '</small></span>' +
              '</label>' +
            '</div>' +
          '</div>' +
          '<div class="perf-actions">' +
            '<button class="btn small" type="button" data-action="perf-reset">' + I('refresh') + '<span>' + esc(t('Сбросить')) + '</span></button>' +
            '<button class="btn small" type="button" data-action="perf-reload">' + I('refresh') + '<span>' + esc(t('Перезагрузить интерфейс')) + '</span></button>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="panel settings-panel settings-core" id="settings-interface-panel">' +
        staticPanelHead(I, esc, 'settings', t('Интерфейс'), interfaceMeta) +
        '<div class="settings-core-body">' +
          '<div class="settings-interface-layout">' +
            '<div class="settings-interface-block">' +
              '<div class="section-label settings-section-label">' + esc(t('Тема окна')) + '</div>' +
              '<div class="theme-grid" role="radiogroup" aria-label="' + esc(t('Тема окна')) + '">' + themeOptions + '</div>' +
            '</div>' +
            '<div class="settings-interface-block">' +
              '<div class="section-label settings-section-label">' + esc(t('Основной цвет')) + '</div>' +
              '<div class="accent-grid" role="radiogroup" aria-label="' + esc(t('Основной цвет')) + '">' + accentOptions + '</div>' +
            '</div>' +
            '<div class="settings-interface-block">' +
              '<label class="field settings-field"><span>' + esc(t('Разрешение окна')) + '</span>' +
                '<select id="window-resolution" data-setting-resolution aria-label="' + esc(t('Разрешение окна')) + '">' + resolutionOptions + '</select></label>' +
              windowTransparentToggle +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<section class="panel settings-panel settings-core" id="settings-sync-panel">' +
        staticPanelHead(I, esc, 'refresh', t('Проверка данных')) +
        '<div class="settings-core-body settings-sync-body">' +
          '<p class="muted settings-hint">' + esc(t('Статус локальных данных и серверов Albion. Нажмите, чтобы проверить и обновить сейчас.')) + '</p>' +
          '<button class="sync-status settings-sync-status" id="sync-status" type="button" data-action="sync-now"></button>' +
        '</div>' +
      '</section>' +
    '</div>' +
    '<details class="panel settings-panel settings-accordion capture-adapter-settings" id="capture-adapter-panel"' + isOpen('capture-adapter-panel') + '>' + captureAdapterBody(prefs.capture || {}, h) + '</details>' +
    '<details class="panel settings-panel settings-accordion update-panel" id="update-panel"' + isOpen('update-panel') + '>' + updatePanelBody(prefs.update, prefs, h) + '</details>' +
    '<details class="panel settings-panel settings-accordion npcap-panel" id="npcap-panel"' + isOpen('npcap-panel') + '>' + npcapPanelBody(prefs.npcap, prefs, h) + '</details>' +
    (prefs.desktop === true ? '<details class="panel settings-panel settings-accordion uninstall-panel" id="uninstall-panel"' + isOpen('uninstall-panel') + '>' + uninstallPanelBody(prefs, h) + '</details>' : '');
}
