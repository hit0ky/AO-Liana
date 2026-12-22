import test from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, normalizeLanguage, localeOf, translate } from './i18n.js';

test('language helpers normalize and map supported locales', () => {
  assert.deepEqual(LANGUAGES, ['ru', 'en', 'de', 'es']);
  assert.equal(normalizeLanguage('de'), 'de');
  assert.equal(normalizeLanguage('es'), 'es');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('', 'ru'), 'ru');
  assert.equal(normalizeLanguage('fr'), 'ru');
  assert.equal(normalizeLanguage(null), 'ru');
  assert.equal(localeOf('ru'), 'ru-RU');
  assert.equal(localeOf('en'), 'en-US');
  assert.equal(localeOf('de'), 'de-DE');
  assert.equal(localeOf('es'), 'es-ES');
  assert.equal(localeOf('xx'), 'ru-RU');
});

test('German and Spanish dictionaries translate settings and portal history', () => {
  assert.equal(translate('Настройки', 'de'), 'Einstellungen');
  assert.equal(translate('Тема окна', 'de'), 'Fensterthema');
  assert.equal(translate('История поиска', 'de'), 'Suchverlauf');
  assert.equal(translate('Последний проверенный портал', 'de'), 'Zuletzt geprüftes Portal');
  assert.equal(translate('Настройки', 'es'), 'Ajustes');
  assert.equal(translate('Тема окна', 'es'), 'Tema de la ventana');
  assert.equal(translate('История поиска', 'es'), 'Historial de búsqueda');
  assert.equal(translate('Последний проверенный портал', 'es'), 'Último portal comprobado');
  assert.equal(translate('Настройки', 'ru'), 'Настройки');
  assert.equal(translate('Настройки', 'en'), 'Settings');
  assert.equal(translate('Неизвестная строка', 'de'), 'Неизвестная строка');
});

test('translate replaces embedded keys for German and Spanish', () => {
  assert.equal(translate('Партнёр отдал', 'de'), 'Partner gab');
  assert.equal(translate('Партнёр получил', 'es'), 'Socio recibió');
  assert.equal(translate('Общий лут: 1 000', 'de'), 'Gesamtbeute: 1 000');
  assert.equal(translate('Нажмите, чтобы сделать основным', 'es'), 'Haz clic para marcar como principal');
});
