import test from 'node:test';
import assert from 'node:assert/strict';
import { resolutionId, settingsBody, THEMES, WINDOW_RESOLUTIONS, DEFAULT_THEME } from './settings-view.js';

test('resolution mapping matches presets', () => {
  assert.equal(resolutionId(0, 0), 'auto');
  assert.equal(resolutionId(1920, 1080), '1920x1080');
  assert.equal(resolutionId('1366', '768'), '1366x768');
  assert.equal(resolutionId(999, 999), 'auto');
  assert.equal(DEFAULT_THEME, 'dark');
  assert.deepEqual(THEMES.map(item => item.id), ['dark', 'light']);
  for (const preset of WINDOW_RESOLUTIONS) {
    assert.equal(resolutionId(preset.width, preset.height), preset.id);
  }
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
  assert.doesNotMatch(html, /value="ocean"/);
  assert.doesNotMatch(html, /settings-note|настольной версии/);
  assert.match(html, /Автозапуск с Albion Online/);
  assert.match(html, /Тема окна/);

  const english = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'en', region: 'east', theme: 'light'
  });
  assert.match(english, /Window theme/);
  assert.match(english, /Start with Albion Online/);
  assert.match(english, /Auto \(fit screen\)/);
  assert.match(english, /<option value="east" selected>/);
  assert.doesNotMatch(english, /data-setting-autostart checked/);
  assert.doesNotMatch(english, /Автозапуск/);

  const german = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'de', region: 'eu', theme: 'dark' });
  assert.match(german, /Einstellungen/);
  assert.match(german, /Fensterthema/);
  assert.match(german, /Mit Albion Online starten/);
  assert.match(german, /<option value="de" selected>/);

  const spanish = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, { language: 'es', region: 'eu', theme: 'dark' });
  assert.match(spanish, /Ajustes/);
  assert.match(spanish, /Tema de la ventana/);
  assert.match(spanish, /Iniciar con Albion Online/);
  assert.match(spanish, /<option value="es" selected>/);
  assert.doesNotMatch(spanish, /Автозапуск/);
});

test('settings view escapes injected values through provided helpers', () => {
  const calls = [];
  const html = settingsBody({ version: 1, autostart: false, width: 0, height: 0 }, {
    language: 'ru', region: 'eu', theme: 'unknown'
  }, {
    esc: value => { calls.push(value); return String(value); },
    I: name => '<svg data-icon="' + name + '"></svg>'
  });
  assert.match(html, /data-icon="globe"/);
  assert.match(html, /data-icon="resize"/);
  assert.match(html, /data-icon="play"/);
  assert.match(html, /name="window-theme" value="dark" data-setting-theme checked/);
  assert.ok(calls.includes('Настройки'));
});
