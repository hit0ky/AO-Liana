import { translate, normalizeLanguage } from './i18n.js';

export const WINDOW_RESOLUTIONS = [
  { id: 'auto', width: 0, height: 0, label: 'Авто (по размеру экрана)' },
  { id: '1280x720', width: 1280, height: 720, label: '1280 × 720' },
  { id: '1366x768', width: 1366, height: 768, label: '1366 × 768' },
  { id: '1600x900', width: 1600, height: 900, label: '1600 × 900' },
  { id: '1920x1080', width: 1920, height: 1080, label: '1920 × 1080' },
  { id: '2560x1440', width: 2560, height: 1440, label: '2560 × 1440' }
];

export const THEMES = [
  { id: 'dark', label: 'Тёмная', note: 'Фиолетовые, синие и бирюзовые акценты' },
  { id: 'light', label: 'Светлая', note: 'Светлые поверхности с фиолетовыми, синими и бирюзовыми акцентами' }
];

export const DEFAULT_THEME = 'dark';

export function resolutionId(width, height) {
  const match = WINDOW_RESOLUTIONS.find(item => item.width === Number(width) && item.height === Number(height));
  return match ? match.id : 'auto';
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function settingsBody(settings, prefs = {}, h = {}) {
  const language = normalizeLanguage(prefs.language);
  const t = text => translate(text, language);
  const esc = typeof h.esc === 'function' ? h.esc : escape;
  const I = typeof h.I === 'function' ? h.I : () => '';
  const region = prefs.region || 'eu';
  const theme = THEMES.some(item => item.id === prefs.theme) ? prefs.theme : DEFAULT_THEME;

  const header = '<div class="page-head"><div><h1>' + esc(t('Настройки')) + '</h1>' +
    '<p>' + esc(t('Язык, регион, тема оформления, размер окна и автозапуск с Albion Online.')) + '</p></div></div>';

  if (!settings) {
    const state = prefs.error
      ? '<div class="notice settings-error">' + esc(t(prefs.error)) + '</div>' +
        '<div class="below">' + '<button class="btn primary" data-action="settings-retry">' + esc(t('Повторить')) + '</button></div>'
      : '<div class="empty">' + esc(t('Загрузка…')) + '</div>';
    return header + '<section class="panel"><div class="pad">' + state + '</div></section>';
  }

  const resolution = resolutionId(settings.width, settings.height);
  const autostart = settings.autostart === true;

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
      '<span class="theme-copy"><b>' + esc(t(item.label)) + '</b><small>' + esc(t(item.note)) + '</small></span>' +
    '</label>').join('');

  return header +
    '<div class="settings-grid">' +
      '<div class="settings-stack">' +
        '<section class="panel settings-panel">' +
          '<div class="panel-head"><div class="panel-title">' + I('globe') + esc(t('Язык и регион')) + '</div></div>' +
          '<div class="pad stack">' +
            '<div class="form-grid">' +
              '<label class="field settings-field"><span>' + esc(t('Язык интерфейса')) + '</span>' +
                '<select id="language" aria-label="' + esc(t('Язык интерфейса')) + '">' + languageOptions + '</select></label>' +
              '<label class="field settings-field"><span>' + esc(t('Регион сервера')) + '</span>' +
                '<select id="region" aria-label="' + esc(t('Регион сервера')) + '">' + regionOptions + '</select></label>' +
            '</div>' +
            '<div class="section-label settings-section-label">' + esc(t('Тема окна')) + '</div>' +
            '<div class="theme-grid" role="radiogroup" aria-label="' + esc(t('Тема окна')) + '">' + themeOptions + '</div>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<div class="settings-stack">' +
        '<section class="panel settings-panel">' +
          '<div class="panel-head"><div class="panel-title">' + I('resize') + esc(t('Окно')) + '</div></div>' +
          '<div class="pad stack">' +
            '<label class="field settings-field"><span>' + esc(t('Разрешение окна')) + '</span>' +
              '<select id="window-resolution" data-setting-resolution aria-label="' + esc(t('Разрешение окна')) + '">' + resolutionOptions + '</select></label>' +
            '<p class="muted settings-hint">' + esc(t('Выберите размер окна AO Liana. Слишком большое разрешение автоматически подстроится под экран.')) + '</p>' +
          '</div>' +
        '</section>' +
        '<section class="panel settings-panel">' +
          '<div class="panel-head"><div class="panel-title">' + I('play') + esc(t('Запуск и трей')) + '</div></div>' +
          '<div class="pad stack">' +
            '<label class="settings-toggle">' +
              '<input type="checkbox" data-setting-autostart' + (autostart ? ' checked' : '') + '>' +
              '<span><b>' + esc(t('Автозапуск с Albion Online')) + '</b>' +
              '<small>' + esc(t('AO Liana появится в системном трее при входе в Windows и запустит рабочую часть вместе с Albion Online. Закрытие окна будет сворачивать программу в трей; полный выход — через меню значка в трее.')) + '</small></span>' +
            '</label>' +
          '</div>' +
        '</section>' +
      '</div>' +
    '</div>';
}
