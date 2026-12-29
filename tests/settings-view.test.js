import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolutionId, settingsBody, npcapPanelBody, updatePanelBody, uninstallPanelBody,
  uninstallModalBody, uninstallErrorMessage, UNINSTALL_ERRORS,
  THEMES, ACCENTS, WINDOW_RESOLUTIONS, DEFAULT_THEME, DEFAULT_ACCENT,
  normalizeTheme, normalizeAccent
} from '../src/settings-view.js';

test('resolution mapping matches presets', () => {
  assert.equal(resolutionId(0, 0), 'auto');
  assert.equal(resolutionId(1920, 1080), '1920x1080');
  assert.equal(resolutionId('1366', '768'), '1366x768');
  assert.equal(resolutionId(999, 999), 'auto');
  assert.equal(DEFAULT_THEME, 'dark');
  assert.equal(DEFAULT_ACCENT, 'violet');
  assert.deepEqual(THEMES.map(item => item.id), ['dark', 'light']);
  assert.deepEqual(THEMES.map(item => item.label), ['Тёмная', 'Светлая']);
  assert.deepEqual(ACCENTS.map(item => item.id), ['violet', 'teal', 'orange', 'yellow', 'green', 'lime', 'blue', 'indigo', 'pink', 'red', 'cyan', 'coral']);
  for (const accent of ACCENTS) {
    assert.ok(accent.label);
    assert.equal(Array.isArray(accent.colors.dark), true);
    assert.equal(Array.isArray(accent.colors.light), true);
    for (const theme of ['dark', 'light']) {
      assert.equal(accent.colors[theme].length, 2);
      for (const hex of accent.colors[theme]) assert.match(hex, /^#[0-9a-f]{6}$/i);
      assert.notEqual(accent.colors[theme][0], accent.colors[theme][1]);
    }
  }
  assert.equal(new Set(ACCENTS.map(item => item.colors.dark[0])).size, ACCENTS.length);
  assert.equal(new Set(ACCENTS.map(item => item.colors.light[0])).size, ACCENTS.length);
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('orange'), 'dark');
  assert.equal(normalizeTheme(''), 'dark');
  assert.equal(normalizeTheme(undefined), 'dark');
  assert.equal(normalizeAccent('violet'), 'violet');
  assert.equal(normalizeAccent('teal'), 'teal');
  assert.equal(normalizeAccent('lime'), 'lime');
  assert.equal(normalizeAccent('blue'), 'blue');
  assert.equal(normalizeAccent('coral'), 'coral');
  assert.equal(normalizeAccent('magenta'), 'violet');
  assert.equal(normalizeAccent(''), 'violet');
  assert.equal(normalizeAccent(undefined), 'violet');
  for (const preset of WINDOW_RESOLUTIONS) {
    assert.equal(resolutionId(preset.width, preset.height), preset.id);
  }
});

test('settings view renders theme and twelve accent choices with swatch pairs', () => {
  const settings = { version: 1, autostart: false, width: 0, height: 0 };
  const html = settingsBody(settings, { language: 'ru', theme: 'dark', accent: 'teal' });
  assert.match(html, /<div class="theme-grid" role="radiogroup" aria-label="Тема окна">/);
  assert.match(html, /type="radio" name="window-theme" value="dark" data-setting-theme checked/);
  assert.match(html, /type="radio" name="window-theme" value="light" data-setting-theme>/);
  assert.match(html, /theme-preview-dark/);
  assert.match(html, /theme-preview-light/);
  assert.doesNotMatch(html, /theme-preview-orange/);
  assert.doesNotMatch(html, /value="orange" data-setting-theme/);
  assert.match(html, /<div class="accent-grid" role="radiogroup" aria-label="Основной цвет">/);
  assert.equal((html.match(/class="accent-option/g) || []).length, 12);
  assert.equal((html.match(/data-setting-accent/g) || []).length, 12);
  assert.match(html, /class="accent-option active" style="--swatch-a:#39c5cf;--swatch-b:#5dd6df"><input type="radio" name="window-accent" value="teal" data-setting-accent checked>/);
  assert.match(html, /name="window-accent" value="violet" data-setting-accent>/);
  assert.match(html, /value="lime" data-setting-accent>/);
  assert.match(html, /<span class="accent-name">Бирюзовый<\/span>/);
  assert.match(html, /Тёмная · Бирюзовый · Авто/);
  for (const accent of ACCENTS) {
    assert.match(html, new RegExp('--swatch-a:' + accent.colors.dark[0] + ';--swatch-b:' + accent.colors.dark[1]));
  }

  const light = settingsBody(settings, { language: 'ru', theme: 'light', accent: 'violet' });
  assert.match(light, /type="radio" name="window-theme" value="light" data-setting-theme checked/);
  assert.match(light, /class="accent-option active" style="--swatch-a:#8250df;--swatch-b:#6639ba"><input type="radio" name="window-accent" value="violet" data-setting-accent checked>/);
  assert.match(light, /Светлая · Фиолетовый · Авто/);
  for (const accent of ACCENTS) {
    assert.match(light, new RegExp('--swatch-a:' + accent.colors.light[0] + ';--swatch-b:' + accent.colors.light[1]));
  }
  const fallback = settingsBody(settings, { language: 'ru', theme: 'orange', accent: 'magenta' });
  assert.match(fallback, /value="dark" data-setting-theme checked/);
  assert.match(fallback, /value="violet" data-setting-accent checked/);
  assert.match(fallback, /Тёмная · Фиолетовый/);
});

test('settings view renders loading, error and full controls in both languages', () => {
  const loading = settingsBody(null, { language: 'ru' });
  assert.match(loading, /Настройки/);
  assert.match(loading, /Загрузка/);

  const error = settingsBody(null, { language: 'en', error: 'Не удалось загрузить настройки' });
  assert.match(error, /Settings/);
  assert.match(error, /Could not load settings/);
  assert.match(error, /data-action="settings-retry"/);

  const html = settingsBody({ version: 1, autostart: true, width: 1920, height: 1080 }, {
    language: 'ru', region: 'west', theme: 'light'
  });
  assert.match(html, /id="language"/);
  assert.match(html, /<option value="de">Deutsch<\/option>/);
  assert.match(html, /<option value="es">Español<\/option>/);
  assert.match(html, /id="region"/);
  assert.match(html, /<option value="west" selected>/);
  assert.match(html, /id="window-resolution"/);
  assert.match(html, /<option value="1920x1080" selected>/);
  assert.match(html, /data-setting-autostart checked/);
  assert.match(html, /type="radio" name="window-theme" value="light" data-setting-theme checked/);
  assert.match(html, /type="radio" name="window-theme" value="dark" data-setting-theme>/);
  assert.doesNotMatch(html, /value="orange" data-setting-theme/);
  assert.match(html, /Светлая/);
  assert.match(html, /Основной цвет/);
  assert.match(html, /Фиолетовый/);
  assert.match(html, /id="capture-adapter-panel"/);
  assert.match(html, /id="capture-adapter"/);
  assert.doesNotMatch(html, /value="ocean"/);
  assert.doesNotMatch(html, /settings-note|настольной версии/);
  assert.match(html, /Автозапуск с Albion Online/);
  assert.match(html, /Тема окна/);

  const english = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'en', region: 'east', theme: 'light'
  });
  assert.match(english, /Window theme/);
  assert.match(english, /Accent color/);
  for (const label of ['Violet', 'Teal', 'Orange', 'Yellow', 'Green', 'Lime', 'Blue', 'Indigo', 'Pink', 'Red', 'Sky blue', 'Terracotta']) assert.match(english, new RegExp('>' + label + '<'));
  assert.match(settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'en', theme: 'orange' }), /value="dark" data-setting-theme checked/);
  assert.match(settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'en', accent: 'green' }), /value="green" data-setting-accent checked/);
  assert.match(english, /Start with Albion Online/);
  assert.match(english, /Auto \(fit screen\)/);
  assert.match(english, /<option value="east" selected>/);
  assert.doesNotMatch(english, /data-setting-autostart checked/);
  assert.doesNotMatch(english, /Автозапуск/);

  const german = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'de', region: 'eu', theme: 'dark' });
  assert.match(german, /Einstellungen/);
  assert.match(german, /Fensterthema/);
  assert.match(german, /Akzentfarbe/);
  for (const label of ['Violett', 'Türkis', 'Orange', 'Gelb', 'Grün', 'Limette', 'Blau', 'Indigo', 'Rosa', 'Rot', 'Himmelblau', 'Terrakotta']) assert.match(german, new RegExp('>' + label + '<'));
  assert.match(german, /Mit Albion Online starten/);
  assert.match(german, /<option value="de" selected>/);

  const spanish = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'es', region: 'eu', theme: 'dark' });
  assert.match(spanish, /Ajustes/);
  assert.match(spanish, /Tema de la ventana/);
  assert.match(spanish, /Color de acento/);
  for (const label of ['Violeta', 'Turquesa', 'Naranja', 'Amarillo', 'Verde', 'Lima', 'Azul', 'Índigo', 'Rosa', 'Rojo', 'Celeste', 'Terracota']) assert.match(spanish, new RegExp('>' + label + '<'));
  assert.match(spanish, /Iniciar con Albion Online/);
  assert.match(spanish, /<option value="es" selected>/);
  assert.doesNotMatch(spanish, /Автозапуск/);
});

test('settings view renders simplified interface toggle and translates it', () => {
  const settings = { version: 1, autostart: false, width: 0, height: 0 };
  const off = settingsBody(settings, { language: 'ru' });
  assert.doesNotMatch(off, /data-setting-simplified checked/);
  assert.match(off, /Упрощённый интерфейс/);
  assert.match(off, /Производительность/);
  const on = settingsBody(settings, { language: 'ru', simplified: true });
  assert.match(on, /data-setting-simplified checked/);
  const english = settingsBody(settings, { language: 'en', simplified: true });
  assert.match(english, /Simplified interface/);
  assert.match(english, /Performance/);
  assert.match(english, /data-setting-simplified checked/);
  assert.equal(english.includes('Упрощённый интерфейс'), false);
  const german = settingsBody(settings, { language: 'de' });
  assert.match(german, /Vereinfachte Oberfläche/);
  const spanish = settingsBody(settings, { language: 'es' });
  assert.match(spanish, /Interfaz simplificado/);
});

test('core settings stay open while secondary sections collapse with persisted state', () => {
  const settings = { version: 1, autostart: false, width: 0, height: 0, transparent: true };
  const html = settingsBody(settings, { language: 'ru' });
  for (const id of ['settings-language-panel', 'settings-startup-panel', 'settings-performance-panel', 'settings-interface-panel']) {
    assert.match(html, new RegExp('<section class="panel settings-panel settings-core" id="' + id + '">'));
    assert.doesNotMatch(html, new RegExp('<details[^>]*id="' + id + '"'));
  }
  assert.equal((html.match(/<details class="panel settings-panel settings-accordion/g) || []).length, 3);
  assert.match(html, /<summary class="panel-head settings-summary">/);
  assert.match(html, /settings-chevron/);
  assert.match(html, /settings-static-head/);
  assert.match(html, /data-action="settings-expand-all"/);
  assert.match(html, /data-action="settings-collapse-all"/);
  assert.match(html, /Развернуть всё/);
  assert.match(html, /Свернуть всё/);
  assert.doesNotMatch(html, / open>/);
  assert.doesNotMatch(html, /data-setting-window-transparent/);
  assert.match(html, /id="capture-adapter-panel"><summary class="panel-head settings-summary"/);
  assert.match(html, /settings-panel-actions/);
  assert.match(html, /id="update-panel"><summary class="panel-head settings-summary"/);
  assert.match(html, /id="npcap-panel"><summary class="panel-head settings-summary"/);

  const languagePanel = html.match(/<section[^>]*id="settings-language-panel"[\s\S]*?<\/section>/)[0];
  assert.match(languagePanel, /Язык и регион/);
  assert.doesNotMatch(languagePanel, /Тема окна/);
  assert.doesNotMatch(languagePanel, /<details/);
  const interfacePanel = html.match(/<section[^>]*id="settings-interface-panel"[\s\S]*?<\/section>/)[0];
  assert.match(interfacePanel, /Интерфейс/);
  assert.match(interfacePanel, /Тема окна/);
  assert.match(interfacePanel, /data-setting-theme/);
  assert.match(interfacePanel, /data-setting-resolution/);
  assert.doesNotMatch(interfacePanel, /<details/);
  assert.match(interfacePanel, /settings-interface-layout/);

  const open = settingsBody(settings, { language: 'ru', openSections: ['settings-interface-panel', 'update-panel', 'capture-adapter-panel'] });
  assert.match(open, /id="update-panel" open>/);
  assert.match(open, /id="capture-adapter-panel" open>/);
  assert.doesNotMatch(open, /id="npcap-panel" open>/);
  assert.doesNotMatch(open, /id="settings-interface-panel"[^>]* open/);
  assert.match(open, /Прозрачный интерфейс<\/span>/);

  const desktop = settingsBody(settings, { language: 'ru', windowTransparency: true });
  assert.match(desktop, /data-setting-window-transparent checked/);
  assert.match(desktop, /Фон, рамки и подложки программы исчезают/);
  const desktopOff = settingsBody({ ...settings, transparent: false }, { language: 'ru', windowTransparency: true });
  assert.doesNotMatch(desktopOff, /data-setting-window-transparent checked/);

  const desktopFull = settingsBody(settings, { language: 'ru', desktop: true, windowTransparency: true });
  assert.match(desktopFull, /id="uninstall-panel"><summary class="panel-head settings-summary"/);
  assert.doesNotMatch(desktopFull, /id="macros-panel"|data-setting-spammer/);
  const desktopFullEn = settingsBody(settings, { language: 'en', desktop: true, windowTransparency: true });
  assert.match(desktopFullEn, /Uninstall AO Liana/);

  const en = settingsBody(settings, { language: 'en', windowTransparency: true });
  assert.match(en, /Expand all/);
  assert.match(en, /Collapse all/);
  assert.match(en, /Transparent interface/);
  assert.match(en, />Interface</);
  assert.doesNotMatch(en, /Развернуть всё/);
  const de = settingsBody(settings, { language: 'de', windowTransparency: true });
  assert.match(de, /Alle ausklappen/);
  assert.match(de, /Transparente Oberfläche/);
  assert.match(de, />Oberfläche</);
  const es = settingsBody(settings, { language: 'es', windowTransparency: true });
  assert.match(es, /Expandir todo/);
  assert.match(es, /Interfaz transparente/);
  assert.match(es, />Interfaz</);
});

test('settings view escapes injected values through provided helpers', () => {
  const calls = [];
  const html = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'ru', region: 'eu', theme: 'unknown', accent: 'unknown'
  }, {
    esc: value => { calls.push(value); return String(value); },
    I: name => '<svg data-icon="' + name + '"></svg>'
  });
  assert.match(html, /data-icon="globe"/);
  assert.match(html, /data-icon="settings"/);
  assert.match(html, /data-icon="play"/);
  assert.match(html, /data-icon="download"/);
  assert.match(html, /id="update-panel"/);
  assert.match(html, /name="window-theme" value="dark" data-setting-theme checked/);
  assert.match(html, /name="window-accent" value="violet" data-setting-accent checked/);
  assert.ok(calls.includes('Настройки'));
  assert.ok(calls.includes('Обновления'));
});

test('update panel renders availability, progress and ready states in all languages', () => {
  const base = {
    desktop: true, currentVersion: '2.4.2', latestVersion: '2.5.0',
    releaseUrl: 'https://github.com/hit0ky/AO-Liana/releases/tag/v2.5.0',
    publishedAt: '2026-12-22T10:00:00Z', assetName: 'AO-Liana-2.5.0-Windows-x64.zip',
    assetSize: 2097152, downloaded: 0, progress: 0, updateAvailable: true,
    releaseNotes: ['Новый блок Npcap', 'Напоминание об обновлении']
  };
  const ruAvailable = updatePanelBody({ ...base, status: 'available' }, { language: 'ru' });
  assert.match(ruAvailable, /Обновления/);
  assert.match(ruAvailable, /Текущая версия/);
  assert.match(ruAvailable, /v2\.4\.2/);
  assert.match(ruAvailable, /Доступно обновление/);
  assert.match(ruAvailable, /v2\.5\.0/);
  assert.match(ruAvailable, /data-action="update-check"/);
  assert.match(ruAvailable, /data-setting-auto-update-check checked/);
  assert.match(ruAvailable, /Проверять обновления автоматически/);
  assert.match(ruAvailable, /data-action="update-install"/);
  assert.match(ruAvailable, /Установить обновление/);
  assert.match(ruAvailable, /href="https:\/\/github\.com\/hit0ky\/AO-Liana\/releases\/tag\/v2\.5\.0"/);
  assert.match(ruAvailable, /Открыть релиз на GitHub/);
  assert.match(ruAvailable, /Опубликовано/);
  assert.match(ruAvailable, /<b>Что нового<\/b><ul><li>Новый блок Npcap<\/li><li>Напоминание об обновлении<\/li><\/ul>/);
  assert.doesNotMatch(ruAvailable, /настольной версии/);

  const enAvailable = updatePanelBody({ ...base, status: 'available' }, { language: 'en' });
  assert.match(enAvailable, /Updates/);
  assert.match(enAvailable, /Update available/);
  assert.match(enAvailable, /Install update/);
  assert.match(enAvailable, /Open release on GitHub/);
  assert.match(enAvailable, /<b>What’s new<\/b>/);
  assert.doesNotMatch(enAvailable, /Обновления/);

  const deAvailable = updatePanelBody({ ...base, status: 'available' }, { language: 'de' });
  assert.match(deAvailable, /Aktualisierungen/);
  assert.match(deAvailable, /Update verfügbar/);
  assert.match(deAvailable, /Update installieren/);
  assert.match(deAvailable, /<b>Neuigkeiten<\/b>/);

  const esAvailable = updatePanelBody({ ...base, status: 'available' }, { language: 'es' });
  assert.match(esAvailable, /Actualizaciones/);
  assert.match(esAvailable, /Actualización disponible/);
  assert.match(esAvailable, /Instalar actualización/);
  assert.match(esAvailable, /<b>Novedades<\/b>/);

  const checking = updatePanelBody({ ...base, status: 'checking' }, { language: 'ru' });
  assert.match(checking, /Проверяем обновления…/);
  assert.match(checking, /data-action="update-check" disabled/);

  const upToDate = updatePanelBody({ ...base, status: 'up-to-date', updateAvailable: false }, { language: 'ru' });
  assert.match(upToDate, /Установлена последняя версия\./);
  assert.doesNotMatch(upToDate, /data-action="update-install"/);

  const downloading = updatePanelBody({ ...base, status: 'downloading', progress: 42, downloaded: 1048576 }, { language: 'ru' });
  assert.match(downloading, /Загрузка обновления…/);
  assert.match(downloading, /role="progressbar"[^>]*aria-valuenow="42"/);
  assert.match(downloading, /42%/);
  assert.match(downloading, /MB/);
  assert.match(downloading, /data-action="update-check" disabled/);
  assert.match(downloading, /data-action="update-cancel"/);
  assert.match(downloading, /Отменить обновление/);

  const verifying = updatePanelBody({ ...base, status: 'verifying' }, { language: 'en' });
  assert.match(verifying, /Verifying checksum…/);
  assert.match(verifying, /data-action="update-cancel"/);
  assert.match(verifying, /Cancel update/);
  const extracting = updatePanelBody({ ...base, status: 'extracting' }, { language: 'en' });
  assert.match(extracting, /Extracting update…/);
  assert.match(extracting, /update-progress indeterminate/);
  assert.match(extracting, /data-action="update-cancel"/);
  assert.match(extracting, /Cancel update/);

  const ready = updatePanelBody({ ...base, status: 'ready' }, { language: 'ru' });
  assert.match(ready, /Обновление готово к установке\./);
  assert.match(ready, /data-action="update-apply"/);
  assert.doesNotMatch(ready, /data-action="update-cancel"/);
  assert.match(ready, /Перезапустить и установить/);
  assert.match(ready, /AO Liana перезапустится и установит обновление\./);
  assert.match(ready, /<b>Что нового<\/b>/);

  const noNotes = updatePanelBody({ ...base, status: 'available', releaseNotes: [] }, { language: 'ru' });
  assert.doesNotMatch(noNotes, /update-notes|Что нового/);

  const unsafeNotes = updatePanelBody({ ...base, status: 'available', releaseNotes: ['<img src=x onerror=alert(1)>'] }, { language: 'ru' });
  assert.match(unsafeNotes, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(unsafeNotes, /<img src=x/);

  const installing = updatePanelBody({ ...base, status: 'installing' }, { language: 'ru' });
  assert.match(installing, /Перезапуск AO Liana для установки…/);
  assert.doesNotMatch(installing, /data-action="update-cancel"/);

  const idle = updatePanelBody(null, { language: 'ru' });
  assert.match(idle, /Обновления проверяются автоматически при запуске\./);

  const disabledAuto = updatePanelBody(null, { language: 'ru', autoCheckUpdates: false });
  assert.match(disabledAuto, /data-setting-auto-update-check>/);
  assert.match(disabledAuto, /Автопроверка обновлений выключена\. Ручная проверка доступна по кнопке\./);
  const disabledAutoEn = updatePanelBody({ ...base, status: 'up-to-date', updateAvailable: false }, { language: 'en', autoCheckUpdates: false });
  assert.match(disabledAutoEn, /Automatic update checks are disabled\. Use the button to check manually\./);
});

test('update panel handles desktop-only, missing asset, errors and escaping', () => {
  const base = {
    desktop: true, currentVersion: '2.4.2', latestVersion: '2.5.0',
    releaseUrl: 'https://github.com/hit0ky/AO-Liana/releases/tag/v2.5.0',
    assetName: 'AO-Liana-2.5.0-Windows-x64.zip', assetSize: 2097152, updateAvailable: true
  };
  const browser = updatePanelBody({ ...base, desktop: false, status: 'available' }, { language: 'ru' });
  assert.match(browser, /Установка обновлений доступна только в настольной версии AO Liana\./);
  assert.match(browser, /Скачать вручную/);
  assert.doesNotMatch(browser, /data-action="update-install"/);

  const manual = updatePanelBody({ ...base, status: 'available', assetName: '' }, { language: 'ru' });
  assert.match(manual, /Скачать вручную/);
  assert.doesNotMatch(manual, /data-action="update-install"/);

  const mismatch = updatePanelBody({ ...base, status: 'error', error: 'update-checksum-mismatch', errorDetail: '<img src=x>' }, { language: 'ru' });
  assert.match(mismatch, /Контрольная сумма обновления не совпала/);
  assert.match(mismatch, /&lt;img src=x&gt;/);
  assert.doesNotMatch(mismatch, /<img src=x>/);
  assert.match(mismatch, /data-action="update-install"/);
  assert.match(mismatch, /Повторить установку/);

  const missing = updatePanelBody({ ...base, status: 'error', error: 'update-archive-missing' }, { language: 'ru' });
  assert.match(missing, /В релизе не найден установочный архив/);
  assert.doesNotMatch(missing, /data-action="update-install"/);
  assert.match(missing, /Открыть релиз на GitHub/);

  const checkFailed = updatePanelBody({
    desktop: true, currentVersion: '2.5.10', status: 'error',
    error: 'update-check-failed', errorDetail: 'GitHub API 403'
  }, { language: 'ru' });
  assert.match(checkFailed, /Не удалось проверить обновления/);
  assert.match(checkFailed, /GitHub API 403/);
  assert.match(checkFailed, /Скачать вручную/);
  assert.match(checkFailed, /https:\/\/github\.com\/hit0ky\/AO-Liana\/releases\/latest/);

  const unsafe = updatePanelBody({ ...base, status: 'available', releaseUrl: 'javascript:alert(1)', latestVersion: '2.5.0<b>' }, { language: 'ru' });
  assert.doesNotMatch(unsafe, /javascript:/);
  assert.match(unsafe, /v2\.5\.0&lt;b&gt;/);
  assert.doesNotMatch(unsafe, /v2\.5\.0<b>/);

  const installError = updatePanelBody({ ...base, status: 'ready', installError: 'Could not replace files' }, { language: 'ru' });
  assert.match(installError, /Не удалось установить обновление/);
  assert.match(installError, /Could not replace files/);

  const calls = [];
  const custom = updatePanelBody({ ...base, status: 'available' }, { language: 'ru' }, {
    esc: value => { calls.push(value); return String(value); },
    I: name => '<svg data-icon="' + name + '"></svg>'
  });
  assert.match(custom, /data-icon="download"/);
  assert.match(custom, /data-icon="refresh"/);
  assert.ok(calls.includes('Обновления'));
  assert.ok(calls.includes('Установить обновление'));
});

test('uninstall panel and modal render mascot states in all languages', () => {
  assert.match(UNINSTALL_ERRORS['uninstall-desktop-only'], /настольной версии/);
  assert.equal(uninstallErrorMessage('uninstall-desktop-only', 'en'), 'Uninstall is available only in the desktop version of AO Liana.');
  assert.equal(uninstallErrorMessage('uninstall-confirm-required', 'de'), 'Bestätige die Deinstallation von AO Liana.');
  assert.equal(uninstallErrorMessage('uninstall-start-failed', 'es'), 'No se pudo iniciar la desinstalación. Cierra AO Liana y elimina la carpeta del programa y %LOCALAPPDATA%\\AvalonAtlas manualmente.');
  assert.equal(uninstallErrorMessage('unknown', 'ru'), UNINSTALL_ERRORS['uninstall-start-failed']);

  const settings = { version: 1, autostart: true, width: 0, height: 0 };
  assert.doesNotMatch(settingsBody(settings, { language: 'ru' }), /id="uninstall-panel"/);
  const desktop = settingsBody(settings, { language: 'ru', desktop: true });
  assert.match(desktop, /id="uninstall-panel"/);
  assert.match(desktop, /data-action="uninstall-open"/);
  assert.match(desktop, /src="\/assets\/mascot-angry\.png"/);
  assert.match(desktop, /Удалить AO Liana с компьютера\?/);
  assert.match(desktop, /история, настройки и кэш/);
  assert.doesNotMatch(desktop, /останутся/);
  assert.match(desktop, /Удалить AO Liana/);

  const enPanel = uninstallPanelBody({ language: 'en' });
  assert.match(enPanel, /Uninstall/);
  assert.match(enPanel, /Remove AO Liana from this computer\?/);
  assert.match(enPanel, /Uninstall AO Liana/);
  assert.doesNotMatch(enPanel, /Удалить/);
  assert.match(uninstallPanelBody({ language: 'de' }), /AO Liana vom Computer entfernen\?/);
  assert.match(uninstallPanelBody({ language: 'es' }), /¿Quitar AO Liana del equipo\?/);

  const confirm = uninstallModalBody({ state: 'confirm' }, { language: 'en' });
  assert.match(confirm, /mascot-angry\.png/);
  assert.match(confirm, /Liana is angry, but she will uninstall AO Liana\./);
  assert.match(confirm, /data-action="close"/);
  assert.match(confirm, /data-action="uninstall-confirm"/);
  assert.match(confirm, /%LOCALAPPDATA%\\AvalonAtlas/);
  assert.match(confirm, /history, settings and cache/);
  assert.match(confirm, /permanently removed/);
  assert.doesNotMatch(confirm, /will stay/);
  assert.match(uninstallModalBody({ state: 'confirm' }, { language: 'de' }), /Liana ist wütend, aber sie deinstalliert AO Liana\./);
  assert.match(uninstallModalBody({ state: 'confirm' }, { language: 'es' }), /Liana está enfadada, pero desinstalará AO Liana\./);

  const busy = uninstallModalBody({ state: 'uninstalling' }, { language: 'ru' });
  assert.match(busy, /uninstall-busy/);
  assert.match(busy, /role="status"/);
  assert.match(busy, /update-progress indeterminate/);
  assert.match(busy, /Лиана злится и удаляет AO Liana…/);
  assert.doesNotMatch(busy, /uninstall-confirm/);
  assert.doesNotMatch(busy, /data-action="close"/);

  const error = uninstallModalBody({ state: 'error', error: 'uninstall-confirm-required' }, { language: 'ru' });
  assert.match(error, /Не удалось удалить AO Liana/);
  assert.match(error, /Подтвердите удаление AO Liana\./);
  assert.match(error, /data-action="close"/);
  assert.match(error, /Понятно/);

  const calls = [];
  const custom = uninstallModalBody({ state: 'error', error: '<img src=x>' }, { language: 'ru' }, {
    esc: value => { calls.push(value); return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); },
    I: name => '<svg data-icon="' + name + '"></svg>'
  });
  assert.match(custom, /&lt;img src=x&gt;/);
  assert.doesNotMatch(custom, /<img src=x>/);
  assert.match(custom, /data-icon="check"/);
  assert.ok(calls.includes('Понятно'));
});

test('npcap panel renders status mascot, install and recheck actions', () => {
  const h = { I: name => '<svg data-icon="' + name + '"></svg>' };
  const checking = npcapPanelBody({ state: 'checking' }, { language: 'ru' }, h);
  assert.match(checking, /mascot-think\.png/);
  assert.match(checking, /Проверяю Npcap…/);
  assert.match(checking, /data-action="npcap-check" disabled/);
  assert.doesNotMatch(checking, /data-action="npcap-install"/);

  const working = npcapPanelBody({ state: 'working' }, { language: 'ru' }, h);
  assert.match(working, /mascot-happy\.png/);
  assert.match(working, /Npcap работает/);
  assert.match(working, /data-action="npcap-check"/);
  assert.match(working, /data-action="npcap-uninstall"/);
  assert.match(working, /Удалить Npcap/);
  assert.match(working, /data-icon="trash"/);
  assert.doesNotMatch(working, /data-action="npcap-check" disabled/);
  assert.doesNotMatch(working, /data-action="npcap-install"/);
  assert.doesNotMatch(working, /npcap-unavailable/);

  const manualWorking = npcapPanelBody({ state: 'working', canInstall: false }, { language: 'ru' }, h);
  assert.doesNotMatch(manualWorking, /data-action="npcap-uninstall"/);
  assert.match(manualWorking, /data-action="npcap-check"/);

  const missing = npcapPanelBody({ state: 'missing', code: 'npcap_missing' }, { language: 'ru' }, h);
  assert.match(missing, /mascot-think\.png/);
  assert.match(missing, /Npcap не найден/);
  assert.match(missing, /class="npcap-guide"/);
  assert.match(missing, /Установка Npcap/);
  assert.match(missing, /Нажмите «Установить Npcap»\./);
  assert.match(missing, /«I Agree» → «Install» → «Finish»/);
  assert.match(missing, /Захват запустится автоматически после проверки Npcap\./);
  assert.doesNotMatch(working, /class="npcap-guide"/);
  assert.doesNotMatch(checking, /class="npcap-guide"/);
  assert.match(missing, /data-icon="download"/);
  assert.match(missing, /data-action="npcap-install"/);
  assert.match(missing, /data-action="npcap-install-file"/);
  assert.doesNotMatch(missing, /data-action="npcap-uninstall"/);
  assert.match(missing, /id="npcap-file"/);
  assert.match(missing, /Установить из файла/);
  assert.match(missing, /href="https:\/\/npcap\.com\/"/);
  assert.match(missing, /target="_blank" rel="noopener noreferrer"/);
  assert.match(missing, /Скачать вручную/);
  assert.match(missing, /data-action="npcap-check"/);
  assert.match(missing, /не читает память игры/);
  assert.match(missing, /class="npcap-unavailable"><b>Без Npcap не будут работать:<\/b><ul><li>Лут-логер и DPS-метр<\/li><li>История трейдов<\/li><li>Живая статистика и таймеры эффектов в оверлее<\/li><\/ul><\/div>/);
  assert.doesNotMatch(checking, /npcap-unavailable/);

  const manualOnly = npcapPanelBody({ state: 'missing', code: 'npcap_missing', canInstall: false }, { language: 'ru' }, h);
  assert.doesNotMatch(manualOnly, /data-action="npcap-install"/);
  assert.doesNotMatch(manualOnly, /data-action="npcap-install-file"/);
  assert.doesNotMatch(manualOnly, /id="npcap-file"/);
  assert.match(manualOnly, /Скачать вручную/);
  assert.match(manualOnly, /data-action="npcap-check"/);

  const downloading = npcapPanelBody({ state: 'installing', installer: { status: 'downloading' } }, { language: 'ru' }, h);
  assert.match(downloading, /Загрузка установщика Npcap…/);
  assert.match(downloading, /update-progress indeterminate/);
  assert.doesNotMatch(downloading, /data-action="npcap-install"/);
  assert.match(downloading, /data-action="npcap-check" disabled/);
  assert.doesNotMatch(downloading, /npcap-unavailable/);

  const installing = npcapPanelBody({ state: 'installing', installer: { status: 'installing' } }, { language: 'ru' }, h);
  assert.match(installing, /Идёт установка Npcap…/);
  assert.match(installing, /UAC/);
  assert.match(installing, /«I Agree» → «Install» → «Finish»/);
  assert.match(installing, /Параметры уже настроены/);
  assert.doesNotMatch(installing, /class="npcap-guide"/);
  assert.match(installing, /update-progress indeterminate/);
  assert.doesNotMatch(installing, /data-action="npcap-install"/);

  const uninstalling = npcapPanelBody({ state: 'installing', installer: { status: 'uninstalling' } }, { language: 'ru' }, h);
  assert.match(uninstalling, /Удаление Npcap…/);
  assert.match(uninstalling, /Подтвердите запрос UAC/);
  assert.match(uninstalling, /После удаления Npcap можно установить заново/);
  assert.match(uninstalling, /update-progress indeterminate/);
  assert.match(uninstalling, /data-action="npcap-check" disabled/);
  assert.doesNotMatch(uninstalling, /data-action="npcap-install"/);
  assert.doesNotMatch(uninstalling, /data-action="npcap-uninstall"/);

  const uninstallFailed = npcapPanelBody({ state: 'working', installer: { status: 'error', error: 'uninstall_failed' } }, { language: 'ru' }, h);
  assert.match(uninstallFailed, /mascot-sad\.png/);
  assert.match(uninstallFailed, /Не удалось удалить Npcap/);
  assert.match(uninstallFailed, /npcap-copy-error/);
  assert.match(uninstallFailed, /data-action="npcap-uninstall"/);
  const uninstallCancelled = npcapPanelBody({ state: 'working', installer: { status: 'cancelled', error: 'uninstall_cancelled' } }, { language: 'ru' }, h);
  assert.match(uninstallCancelled, /Удаление Npcap отменено\. Npcap остался установлен\./);
  assert.match(uninstallCancelled, /data-action="npcap-uninstall"/);
  const uninstalled = npcapPanelBody({ state: 'missing', code: 'npcap_missing', installer: { status: 'uninstalled' } }, { language: 'ru' }, h);
  assert.match(uninstalled, /Npcap не найден/);
  assert.match(uninstalled, /data-action="npcap-install"/);
  assert.match(uninstalled, /data-action="npcap-install-file"/);
  assert.doesNotMatch(uninstalled, /npcap-copy-error/);
  assert.doesNotMatch(uninstalled, /data-action="npcap-uninstall"/);

  const failed = npcapPanelBody({ state: 'missing', code: 'npcap_missing', installer: { status: 'error', error: 'verify_failed' } }, { language: 'ru' }, h);
  assert.match(failed, /mascot-sad\.png/);
  assert.match(failed, /Npcap не найден/);
  assert.match(failed, /цифровую подпись/);
  assert.match(failed, /npcap-copy-error/);
  assert.match(failed, /data-action="npcap-install"/);

  const badArch = npcapPanelBody({ state: 'missing', code: 'npcap_bad_arch' }, { language: 'ru' }, h);
  assert.match(badArch, /mascot-sad\.png/);
  assert.match(badArch, /несовместима/);

  const workingProbe = npcapPanelBody({ state: 'working', probe: { ok: true, checked: 1, adapter: 'RZ616 Wi-Fi 6E <wifi>', linktype: 1 } }, { language: 'ru' }, h);
  assert.match(workingProbe, /class="npcap-probe"/);
  assert.match(workingProbe, /Проверено: адаптер RZ616 Wi-Fi 6E &lt;wifi&gt; — открыт, фильтр захвата применён\./);
  const workingProbeEn = npcapPanelBody({ state: 'working', probe: { ok: true, checked: 1, adapter: 'RZ616 Wi-Fi 6E', linktype: 1 } }, { language: 'en' }, h);
  assert.match(workingProbeEn, /Verified: adapter RZ616 Wi-Fi 6E — opened and the capture filter was applied\./);
  assert.doesNotMatch(npcapPanelBody({ state: 'working' }, { language: 'ru' }, h), /class="npcap-probe"/);

  const notRunning = npcapPanelBody({ state: 'missing', code: 'npcap_driver_not_running' }, { language: 'ru' }, h);
  assert.match(notRunning, /mascot-sad\.png/);
  assert.match(notRunning, /<b>Npcap не работает<\/b>/);
  assert.doesNotMatch(notRunning, /Npcap не найден/);
  assert.match(notRunning, /Драйвер Npcap установлен, но служба захвата не запущена\./);
  assert.match(notRunning, /npcap-copy-error/);
  assert.match(notRunning, /data-npcap-diagnostics="npcap_driver_not_running"/);
  assert.match(notRunning, /<b>Возможные проблемы<\/b>/);
  assert.match(notRunning, /<b>Как исправить<\/b>/);
  assert.match(notRunning, /Npcap Packet Driver \(NPF\)/);
  assert.match(notRunning, /data-action="npcap-install"/);
  assert.match(notRunning, /data-action="npcap-uninstall"/);
  assert.match(notRunning, /data-action="npcap-check"/);
  assert.match(notRunning, /npcap-unavailable/);

  const notRunningEn = npcapPanelBody({ state: 'missing', code: 'npcap_access_denied' }, { language: 'en' }, h);
  assert.match(notRunningEn, /<b>Npcap is not working<\/b>/);
  assert.match(notRunningEn, /Windows does not allow opening the capture driver/);
  assert.match(notRunningEn, /Possible problems/);
  assert.match(notRunningEn, /How to fix/);
  assert.match(notRunningEn, /administrators only/);
  const notRunningDe = npcapPanelBody({ state: 'missing', code: 'npcap_no_adapters' }, { language: 'de' }, h);
  assert.match(notRunningDe, /<b>Npcap funktioniert nicht<\/b>/);
  assert.match(notRunningDe, /Mögliche Probleme/);
  assert.match(notRunningDe, /So behebst du das Problem/);
  const notRunningEs = npcapPanelBody({ state: 'missing', code: 'npcap_filter_failed' }, { language: 'es' }, h);
  assert.match(notRunningEs, /<b>Npcap no funciona<\/b>/);
  assert.match(notRunningEs, /Posibles problemas/);
  assert.match(notRunningEs, /Cómo solucionarlo/);

  const error = npcapPanelBody({ state: 'error', code: 'helper_missing' }, { language: 'ru' }, h);
  assert.match(error, /mascot-sad\.png/);
  assert.match(error, /Не удалось проверить Npcap/);
  assert.match(error, /capture-host\.exe/);
  assert.doesNotMatch(error, /data-action="npcap-install"/);
  assert.match(error, /data-action="npcap-check"/);
  assert.match(error, /npcap-unavailable/);
  assert.match(error, /Лут-логер и DPS-метр/);
  assert.match(error, /История трейдов/);
  assert.match(error, /Живая статистика и таймеры эффектов в оверлее/);
  assert.doesNotMatch(error, /Оверлей подбираемых предметов/);

  const en = npcapPanelBody({ state: 'working' }, { language: 'en' }, h);
  assert.match(en, /Npcap is working/);
  assert.match(en, /Uninstall Npcap/);
  assert.match(en, /Uninstall Npcap to install it again/);
  assert.doesNotMatch(en, /Npcap работает/);
  assert.doesNotMatch(en, /npcap-unavailable/);
  const enUninstalling = npcapPanelBody({ state: 'installing', installer: { status: 'uninstalling' } }, { language: 'en' }, h);
  assert.match(enUninstalling, /Uninstalling Npcap…/);
  assert.match(enUninstalling, /Confirm the UAC prompt/);
  const enMissing = npcapPanelBody({ state: 'missing', code: 'npcap_missing' }, { language: 'en' }, h);
  assert.match(enMissing, /Without Npcap, these features will not work:/);
  assert.match(enMissing, /Npcap installation/);
  assert.match(enMissing, /Click “Install Npcap”\./);
  assert.match(enMissing, /“I Agree” → “Install” → “Finish”/);
  assert.match(enMissing, /Capture starts automatically after Npcap is verified\./);
  assert.match(enMissing, /Loot logger and DPS meter/);
  assert.match(enMissing, /Trade history/);
  assert.match(enMissing, /Live stats and effect timers in the overlay/);
  assert.doesNotMatch(enMissing, /Picked-up items overlay/);
  const de = npcapPanelBody({ state: 'missing', code: 'npcap_missing' }, { language: 'de' }, h);
  assert.match(de, /Npcap nicht gefunden/);
  assert.match(de, /Npcap installieren/);
  assert.match(de, /Npcap-Installation/);
  assert.match(de, /Klicke auf „Npcap installieren“\./);
  assert.match(de, /Ohne Npcap funktionieren diese Funktionen nicht:/);
  assert.match(de, /Loot-Logger und DPS-Meter/);
  assert.match(de, /Handelsverlauf/);
  assert.match(de, /Live-Statistiken und Effekt-Timer im Overlay/);
  assert.doesNotMatch(de, /Overlay für aufgesammelte Gegenstände/);
  const es = npcapPanelBody({ state: 'missing', code: 'npcap_missing' }, { language: 'es' }, h);
  assert.match(es, /No se encontró Npcap/);
  assert.match(es, /Instalar Npcap/);
  assert.match(es, /Instalación de Npcap/);
  assert.match(es, /Haz clic en «Instalar Npcap»\./);
  assert.match(es, /Sin Npcap no funcionarán estas funciones:/);
  assert.match(es, /Registro de botín y medidor DPS/);
  assert.match(es, /Historial de intercambios/);
  assert.match(es, /Estadísticas en vivo y temporizadores de efectos en el overlay/);
  assert.doesNotMatch(es, /Overlay de objetos recogidos/);

  const settings = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'ru',
    npcap: { state: 'missing', code: 'npcap_missing' },
    capture: {
      adapters: [{ name: '\\Device\\NPF_VPN', description: 'WireGuard Tunnel', ipv4: ['10.8.0.2'], up: true, running: true, defaultRoute: true }],
      adapterChoice: '\\Device\\NPF_VPN',
      adaptersError: ''
    }
  }, h);
  assert.match(settings, /id="npcap-panel"/);
  assert.match(settings, /data-action="npcap-install"/);
  assert.match(settings, /id="capture-adapter-panel"/);
  assert.match(settings, /id="capture-adapter"/);
  assert.match(settings, /WireGuard Tunnel/);
  assert.match(settings, /VPN\/TUN/);
  assert.match(settings, /основной маршрут/);
  assert.match(settings, /id="update-panel"/);
  assert.ok(settings.indexOf('id="update-panel"') < settings.indexOf('id="npcap-panel"'));
});

test('desktop settings include uninstall panel with custom helpers', () => {
  const calls = [];
  const html = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'ru', desktop: true
  }, {
    esc: value => { calls.push(value); return String(value); },
    I: name => '<svg data-icon="' + name + '"></svg>'
  });
  assert.match(html, /data-icon="trash"/);
  assert.match(html, /data-action="uninstall-open"/);
  assert.match(html, /id="uninstall-panel"/);
  assert.ok(calls.includes('Удаление программы'));
  assert.ok(calls.includes('Удалить AO Liana'));
});
