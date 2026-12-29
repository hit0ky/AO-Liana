import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACCENTS, DEFAULT_ACCENT, THEMES } from '../src/settings-view.js';
import { translate } from '../src/i18n.js';

const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

function ruleBody(selector) {
  const start = css.indexOf(selector + '{');
  assert.notEqual(start, -1, 'missing selector: ' + selector);
  let depth = 0;
  for (let i = start + selector.length; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(start + selector.length + 1, i);
    }
  }
  assert.fail('unclosed block: ' + selector);
}

function vars(body) {
  const out = {};
  for (const match of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+)(?:;|$)/gi)) out[match[1]] = match[2].trim();
  return out;
}

test('styles define accent pairs for every accent in dark and light themes', () => {
  assert.equal(DEFAULT_ACCENT, 'violet');
  assert.deepEqual(THEMES.map(item => item.id), ['dark', 'light']);
  assert.equal(ACCENTS.length, 12);

  const darkBase = vars(ruleBody(':root,html[data-theme="dark"]'));
  const lightBase = vars(ruleBody('html[data-theme="light"]'));
  for (const name of ['accent', 'accent-2', 'accent-fg', 'accent-subtle', 'accent-border', 'accent-focus']) {
    assert.ok(darkBase[name], 'dark base defines --' + name);
  }
  assert.ok(lightBase.accent && lightBase['accent-2'] && lightBase['accent-fg'], 'light base defines accent vars');
  assert.match(darkBase['accent-subtle'], /var\(--accent\)/);
  assert.match(darkBase['accent-border'], /var\(--accent\)/);
  assert.match(darkBase['accent-focus'], /var\(--accent\)/);

  for (const accent of ACCENTS) {
    const dark = accent.id === DEFAULT_ACCENT ? darkBase : vars(ruleBody('html[data-theme="dark"][data-accent="' + accent.id + '"]'));
    const light = accent.id === DEFAULT_ACCENT ? lightBase : vars(ruleBody('html[data-theme="light"][data-accent="' + accent.id + '"]'));
    assert.equal(dark.accent, accent.colors.dark[0], accent.id + ' dark base');
    assert.equal(dark['accent-2'], accent.colors.dark[1], accent.id + ' dark hover');
    assert.equal(light.accent, accent.colors.light[0], accent.id + ' light base');
    assert.equal(light['accent-2'], accent.colors.light[1], accent.id + ' light hover');
  }

  assert.ok(css.includes('var(--accent)'), 'accent variable is used');
  assert.ok(css.includes('var(--accent-2)'), 'second accent variable is used');
  assert.ok(css.includes('var(--accent-subtle)'));
  assert.ok(css.includes('var(--accent-border)'));
  assert.doesNotMatch(css, /radial-gradient/i);
  assert.doesNotMatch(css, /data-theme="orange"/);
  assert.doesNotMatch(css, /theme-preview-orange/);
});

test('accent strings are translated in all locales', () => {
  const ru = ['Фиолетовый', 'Бирюзовый', 'Оранжевый', 'Жёлтый', 'Зелёный', 'Лаймовый', 'Синий', 'Индиго', 'Розовый', 'Красный', 'Голубой', 'Терракотовый'];
  const dict = {
    en: ['Violet', 'Teal', 'Orange', 'Yellow', 'Green', 'Lime', 'Blue', 'Indigo', 'Pink', 'Red', 'Sky blue', 'Terracotta', 'Accent color'],
    de: ['Violett', 'Türkis', 'Orange', 'Gelb', 'Grün', 'Limette', 'Blau', 'Indigo', 'Rosa', 'Rot', 'Himmelblau', 'Terrakotta', 'Akzentfarbe'],
    es: ['Violeta', 'Turquesa', 'Naranja', 'Amarillo', 'Verde', 'Lima', 'Azul', 'Índigo', 'Rosa', 'Rojo', 'Celeste', 'Terracota', 'Color de acento']
  };
  assert.deepEqual(ACCENTS.map(item => item.label), ru);
  for (const item of ACCENTS) assert.equal(translate(item.label, 'ru'), item.label);
  for (const [language, values] of Object.entries(dict)) {
    ACCENTS.forEach((item, index) => assert.equal(translate(item.label, language), values[index], language + ': ' + item.id));
    assert.equal(translate('Основной цвет', language), values[12]);
    assert.equal(translate('Тёмная', language), { en: 'Dark', de: 'Dunkel', es: 'Oscura' }[language]);
    assert.equal(translate('Светлая', language), { en: 'Light', de: 'Hell', es: 'Clara' }[language]);
    const changed = translate('Основной цвет изменён', language);
    assert.notEqual(changed, 'Основной цвет изменён');
    assert.ok(changed.length > 0);
  }
  assert.equal(translate('Основной цвет изменён', 'ru'), 'Основной цвет изменён');
});

test('accent picker keeps two columns and never truncates labels', () => {
  const grid = ruleBody('.accent-grid');
  assert.match(grid, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  const name = ruleBody('.accent-name');
  assert.match(name, /white-space:\s*normal/);
  assert.match(name, /min-width:\s*0/);
  assert.doesNotMatch(name, /white-space:\s*nowrap/);
  assert.doesNotMatch(name, /text-overflow:\s*ellipsis/);
  assert.doesNotMatch(name, /overflow:\s*hidden/);
  for (const match of css.matchAll(/\.accent-name\{([^}]*)\}/g)) {
    assert.doesNotMatch(match[1], /white-space:\s*nowrap|text-overflow:\s*ellipsis|overflow(?:-x)?:\s*hidden/);
  }
});
