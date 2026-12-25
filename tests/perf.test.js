import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERF_PREFS_KEY, PERF_RATES, DEFAULT_PERF,
  normalizePerfPrefs, readPerfPrefs, writePerfPrefs, perfRate, perfDelay, createAdaptiveTimer
} from '../src/perf.js';
import { settingsBody } from '../src/settings-view.js';

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); }
  };
}

test('perf prefs normalize defaults and invalid input', () => {
  assert.deepEqual(normalizePerfPrefs(null), DEFAULT_PERF);
  assert.deepEqual(normalizePerfPrefs({ rate: 'turbo', animations: 0, fps: 'yes' }), DEFAULT_PERF);
  assert.deepEqual(normalizePerfPrefs({ rate: 'fast', animations: false, fps: true }), { rate: 'fast', animations: false });
  assert.deepEqual(normalizePerfPrefs({ rate: 'eco', animations: 'false', fps: 1 }), { rate: 'eco', animations: true });
});

test('perf prefs read and write through storage safely', () => {
  const store = memoryStorage();
  assert.deepEqual(readPerfPrefs(store), DEFAULT_PERF);
  store.setItem(PERF_PREFS_KEY, '{broken');
  assert.deepEqual(readPerfPrefs(store), DEFAULT_PERF);
  const next = writePerfPrefs({ rate: 'fast' }, store);
  assert.deepEqual(next, { rate: 'fast', animations: true });
  const merged = writePerfPrefs({ animations: false, fps: true }, store);
  assert.deepEqual(merged, { rate: 'fast', animations: false });
  assert.deepEqual(readPerfPrefs(store), merged);
  assert.deepEqual(writePerfPrefs({ rate: 'unknown' }, store), { rate: 'normal', animations: false });
  assert.equal(PERF_PREFS_KEY, 'avalon-perf-prefs');
});

test('perf rates map delays for every timer kind', () => {
  const kinds = ['capture', 'trades', 'route', 'config', 'overlay', 'loot', 'state', 'buffs', 'ui'];
  for (const id of ['fast', 'normal', 'eco']) {
    const prefs = { rate: id };
    assert.equal(perfRate(prefs).id, id);
    for (const kind of kinds) {
      assert.equal(perfDelay(prefs, kind), PERF_RATES[id][kind]);
    }
  }
  assert.equal(perfRate({ rate: 'nope' }).id, 'normal');
  assert.equal(perfDelay({ rate: 'nope' }, 'capture'), PERF_RATES.normal.capture);
  assert.equal(perfDelay({ rate: 'fast' }, 'missing'), 1000);
});

test('adaptive timer schedules, reschedules and stops cleanly', async () => {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  let nextId = 0;
  const pending = new Map();
  globalThis.setTimeout = (fn, ms) => {
    const id = ++nextId;
    pending.set(id, { fn, ms });
    return id;
  };
  globalThis.clearTimeout = id => { pending.delete(id); };
  const fire = async () => {
    const [id, entry] = pending.entries().next().value;
    pending.delete(id);
    await entry.fn();
    return entry.ms;
  };
  try {
    let runs = 0;
    let delay = 250;
    const timer = createAdaptiveTimer(() => { runs++; }, () => delay);
    timer.start();
    assert.equal(pending.size, 1);
    assert.equal(await fire(), 250);
    assert.equal(runs, 1);
    assert.equal(pending.size, 1);
    delay = 400;
    timer.reschedule();
    assert.equal(pending.size, 1);
    assert.equal(await fire(), 400);
    assert.equal(runs, 2);
    timer.stop();
    assert.equal(pending.size, 0);
    assert.equal(timer.active, false);

    let resolveTask;
    const slow = createAdaptiveTimer(() => new Promise(resolve => { resolveTask = resolve; }), () => 150);
    slow.start();
    const entry = pending.entries().next().value;
    pending.delete(entry[0]);
    const running = entry[1].fn();
    slow.stop();
    resolveTask();
    await running;
    assert.equal(pending.size, 0);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
});

test('performance settings card renders live rate, animation toggle and actions', () => {
  const settings = { version: 1, autostart: false, width: 0, height: 0 };
  const html = settingsBody(settings, {
    language: 'ru',
    simplified: true,
    performance: { rate: 'eco', animations: false }
  });
  assert.match(html, /id="settings-performance-panel"/);
  assert.match(html, /Упрощённый интерфейс · Экономная/);
  assert.match(html, /data-setting-live-rate/);
  assert.match(html, /<option value="fast">Быстрая<\/option>/);
  assert.match(html, /<option value="normal">Стандартная<\/option>/);
  assert.match(html, /<option value="eco" selected>Экономная<\/option>/);
  assert.match(html, /data-setting-animations>/);
  assert.doesNotMatch(html, /data-setting-animations checked/);
  assert.match(html, /Переходы и анимации интерфейса\./);
  assert.doesNotMatch(html, /data-setting-show-fps|Показывать FPS|Счётчик кадров|fps-badge|FPS/);
  assert.doesNotMatch(html, /perf-diagnostics|data-perf-fps|data-perf-frame|data-perf-nodes|data-perf-memory/);
  assert.match(html, /data-action="perf-reset"/);
  assert.match(html, /data-action="perf-reload"/);
  assert.match(html, /Перезагрузить интерфейс/);

  const defaults = settingsBody(settings, { language: 'ru' });
  assert.match(defaults, /<option value="normal" selected>Стандартная<\/option>/);
  assert.match(defaults, /data-setting-animations checked/);
  assert.doesNotMatch(defaults, /Упрощённый интерфейс ·/);

  const english = settingsBody(settings, { language: 'en', performance: { rate: 'fast', animations: true } });
  for (const text of ['Refresh rate', 'Fast', 'Standard', 'Eco', 'Smooth animations', 'Interface transitions and animations', 'Reload interface', 'Reset']) {
    assert.match(english, new RegExp(text));
  }
  const panelOf = html => html.match(/<section[^>]*id="settings-performance-panel"[\s\S]*?<\/section>/)[0];
  const englishPanel = panelOf(english);
  assert.equal(/[А-Яа-яЁё]/.test(englishPanel), false);
  assert.doesNotMatch(englishPanel, /FPS|Frame counter/);
  const german = settingsBody(settings, { language: 'de' });
  for (const text of ['Aktualisierungsrate', 'Schnell', 'Standard', 'Sparsam', 'Weiche Animationen', 'Übergänge und Animationen']) {
    assert.match(german, new RegExp(text));
  }
  assert.doesNotMatch(panelOf(german), /FPS|Bildratenzähler/);
  const spanish = settingsBody(settings, { language: 'es' });
  for (const text of ['Frecuencia de actualización', 'Rápida', 'Estándar', 'Económica', 'Animaciones suaves', 'Transiciones y animaciones']) {
    assert.match(spanish, new RegExp(text));
  }
  assert.doesNotMatch(panelOf(spanish), /FPS|Contador de fotogramas/);
});
