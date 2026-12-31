import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../src/i18n.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => readFileSync(path.join(root, 'src', name), 'utf8');
const app = read('app.js');
const client = read('overlay.js');
const css = read('style.css');

test('overlay client resolves window id and passes it to snapshot, config and move APIs', () => {
  assert.ok(client.includes("new URLSearchParams(location.search).get('window') || 'main'"));
  assert.ok(client.includes("'/api/overlay/snapshot?window=' + encodeURIComponent(windowId)"));
  assert.ok(client.includes("body: JSON.stringify({ collapsed: !config.collapsed, windowId })"));
  assert.ok(client.includes("body: JSON.stringify({ active: active === true, windowId })"));
});

test('overlay settings UI wires windows, widget order and per-window API fields', () => {
  for (const snippet of [
    "selectedWindowId:'main'",
    'const OVERLAY_MAX_WINDOWS=4;',
    'function overlayWindows(c){',
    'function selectedOverlayWindow(c){',
    'function resolveOverlayWindowSelection(c){',
    'function applyOverlayConfig(next){',
    'function overlayWindowLabel(id){',
    'async function selectOverlayWindow(id){',
    'async function addOverlayWindow(){',
    'async function removeOverlayWindow(id){',
    'function moveOverlayWidget(id,direction){',
    'function overlayWindowTabs(c,selected){',
    'function overlayWidgetOrder(widgets){',
    'data-overlay-window="',
    'data-overlay-window-add',
    'data-overlay-window-remove',
    'data-overlay-widget-up="',
    'data-overlay-widget-down="',
    'data-overlay-order="',
    "const remove=list.length>1&&selected.id!=='main'?",
    "const up=index===0?' disabled':'';",
    "const down=index===list.length-1?' disabled':'';",
    "apiPost('/api/overlay/config',{addWindow:true})",
    "apiPost('/api/overlay/config',{removeWindow:id})",
    "{windowId:w.id,opacity:Number(t.value)/100}",
    "{windowId:w.id,hidden:t.checked}",
    "{windowId:w.id,collapsed:!w.collapsed}",
    "{active,windowId:w.id}",
    "{active:false,windowId:overlayState.selectedWindowId||'main'}",
    "'/api/overlay/snapshot?window='+encodeURIComponent(windowId)",
    'saveOverlay({windowId:w.id,widgets},true)',
    "if(!widgets.length){t.checked=true;toast('Выберите хотя бы один блок');return;}",
    'saveOverlay({buffAlerts:t.checked},true)',
    "const widgets=t.checked?[...current,t.dataset.overlayWidget]:current.filter(id=>id!==t.dataset.overlayWidget);"
  ]) {
    assert.ok(app.includes(snippet), snippet);
  }
});

test('overlay window and order styles cover layout, states and narrow screens', () => {
  for (const selector of [
    '.overlay-windows', '.overlay-window-chip', '.overlay-window-chip.active',
    '.overlay-window-add', '.overlay-window-remove', '.overlay-window-hint',
    '.overlay-order', '.overlay-order-list', '.overlay-order-item', '.overlay-order-num',
    '.overlay-order-name', '.overlay-order-actions', '.overlay-order-btn', '.overlay-order-btn:disabled'
  ]) {
    assert.ok(css.includes(selector + '{') || css.includes(selector + ',') || css.includes(selector + ' ') || css.includes(selector + ':'), selector);
  }
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*\.overlay-window-chip,\.overlay-window-add,\.overlay-window-remove\{flex:1 1 auto;justify-content:center\}/);
});

test('overlay window strings are translated in all supported locales', () => {
  const keys = [
    'Окна оверлея', 'Окно', 'Добавить окно', 'Удалить окно', 'Что показывать в этом окне',
    'Порядок в окне', 'Выше', 'Ниже', 'Настроить окно', 'Окно добавлено', 'Окно удалено',
    'Не удалось добавить окно', 'Не удалось удалить окно',
    'Каждое окно настраивается отдельно и показывается поверх игры.',
    'Выберите хотя бы один блок', 'Выберите, что показывать в настройках оверлея.'
  ];
  for (const key of keys) {
    assert.equal(translate(key, 'ru'), key, 'ru keeps ' + key);
    for (const lang of ['en', 'de', 'es']) {
      const value = translate(key, lang);
      assert.ok(value && value !== key, lang + ' translates ' + key);
      assert.doesNotMatch(value, /[А-Яа-яЁё]/, lang + ' has no Cyrillic in ' + key + ': ' + value);
    }
  }
  assert.equal(translate('Окно 2', 'en'), 'Window 2');
  assert.equal(translate('Окно 2', 'de'), 'Fenster 2');
  assert.equal(translate('Окно 2', 'es'), 'Ventana 2');
});
