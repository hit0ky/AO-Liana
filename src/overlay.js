import { overlayBody, formatBuffTime, normalizeOverlayTheme, DEFAULT_OVERLAY_THEME, buildZoneKeyIndex, resolveOverlayZone } from './overlay-view.js';
import { translate, normalizeLanguage } from './i18n.js';
import { readPerfPrefs, PERF_PREFS_KEY, perfDelay, createAdaptiveTimer } from './perf.js';

const root = document.getElementById('overlay-body');
const stage = document.getElementById('ov-stage');
const moveBar = document.getElementById('ov-move');
const moveText = document.getElementById('ov-move-text');
const moveHint = document.getElementById('ov-move-hint');
const moveDone = document.getElementById('ov-move-done');
const THEME_KEY = 'avalon-window-theme';
const hosted = !!(window.chrome && window.chrome.webview);
let zones = {}, worldZones = {}, zoneKeys = new Map(), worldZoneKeys = new Map(), config = null, state = null, language = 'en', lastHeight = 0, detectedZone = '', detectedKind = 'avalon', moveMode = false, lastHtml = '';
let simpleUi = false;
let lastMoveLanguage = '';
let perfPrefs = readPerfPrefs();
let simpleRaw = null, perfRaw = null, themeRaw = null, noAnim = false;
let dragging = false, resizing = false, dragId = null, pointerMode = '', lastX = 0, lastY = 0, accX = 0, accY = 0;
let uiScale = 1, lastScaleMsg = -1e9;
try { language = normalizeLanguage(localStorage.getItem('avalon-language')); } catch { }
const windowId = (() => {
  try { return new URLSearchParams(location.search).get('window') || 'main'; } catch { return 'main'; }
})();

const busy = () => dragging || resizing;

function post(message) {
  try { window.chrome && window.chrome.webview && window.chrome.webview.postMessage(message); } catch { }
}

function setUiScale(next) {
  const value = Math.round(Math.min(2, Math.max(0.5, Number(next) || 1)) * 100) / 100;
  if (Math.abs(value - uiScale) < 0.001) return;
  uiScale = value;
  document.documentElement.style.setProperty('--ui-scale', String(value));
  postHeight();
  requestAnimationFrame(postHeight);
}

function postHeight() {
  if (!stage) return;
  const height = Math.min(720, Math.max(40, Math.ceil(stage.offsetHeight / uiScale)));
  if (height === lastHeight) return;
  lastHeight = height;
  post('h:' + height);
}

function refreshMoveLabels() {
  if (moveText) moveText.textContent = translate('Перетащите оверлей мышью', language);
  if (moveHint) moveHint.textContent = translate('Потяните за уголок, чтобы изменить размер', language);
  if (moveDone) moveDone.textContent = translate('Готово', language);
}

function resolveZone() {
  if (!detectedZone) return null;
  return detectedKind === 'ordinary'
    ? resolveOverlayZone(worldZones, worldZoneKeys, detectedZone, 'ordinary')
    : resolveOverlayZone(zones, zoneKeys, detectedZone, 'avalon');
}

function buffViewState(value) {
  if (!value || !Array.isArray(value.buffs)) return value;
  return {
    ...value,
    buffs: value.buffs
      .filter(buff => buff && typeof buff.name === 'string' && buff.name)
      .map(buff => ({ id: buff.id, name: buff.name, stacks: buff.stacks, durationMs: buff.durationMs, endsAt: buff.endsAt }))
  };
}

function tickBuffs() {
  if (!root || document.hidden) return;
  const buffs = root.querySelectorAll('.ov-buff');
  if (!buffs.length) return;
  const now = Date.now();
  for (const el of buffs) {
    const ends = Number(el.dataset.buffEnds);
    if (!Number.isFinite(ends) || ends <= 0) continue;
    const duration = Number(el.dataset.buffDur) || 0;
    const remaining = ends - now;
    const expired = remaining <= 0;
    if (expired !== el.classList.contains('expired')) el.classList.toggle('expired', expired);
    if (expired) continue;
    const warn = remaining <= 10000;
    if (warn !== el.classList.contains('warn')) el.classList.toggle('warn', warn);
    const timeText = formatBuffTime(remaining);
    const time = el.querySelector('.ov-buff-time');
    if (time && time.textContent !== timeText) time.textContent = timeText;
    const bar = el.querySelector('.ov-buff-bar > i');
    if (bar) {
      const width = (duration > 0 ? Math.max(0, Math.min(100, Math.round(remaining / duration * 100))) : 0) + '%';
      if (bar.dataset.width !== width) { bar.dataset.width = width; bar.style.width = width; }
    }
  }
}

function readSimpleUi() {
  try { return localStorage.getItem('avalon-simplified-ui') === '1'; } catch { return false; }
}

function readTheme() {
  try { return normalizeOverlayTheme(localStorage.getItem(THEME_KEY)); } catch { return DEFAULT_OVERLAY_THEME; }
}

function applyTheme(next) {
  const theme = normalizeOverlayTheme(next);
  if (document.documentElement.dataset.theme === theme) return;
  document.documentElement.dataset.theme = theme;
}

function applySimpleUi(active) {
  const next = active === true;
  if (next === simpleUi && document.documentElement.classList.contains('simple-ui') === next) return;
  simpleUi = next;
  document.documentElement.classList.toggle('simple-ui', simpleUi);
}

function applyAnimations(active) {
  const next = active === true;
  if (next === noAnim && document.documentElement.classList.contains('no-anim') === next) return;
  noAnim = next;
  document.documentElement.classList.toggle('no-anim', noAnim);
}

function syncUiPrefs() {
  let simpleValue = '', perfValue = '', themeValue = '';
  try {
    simpleValue = localStorage.getItem('avalon-simplified-ui') || '';
    perfValue = localStorage.getItem(PERF_PREFS_KEY) || '';
    themeValue = localStorage.getItem(THEME_KEY) || '';
  } catch { }
  if (themeValue !== themeRaw) {
    themeRaw = themeValue;
    applyTheme(readTheme());
  }
  if (simpleValue !== simpleRaw) {
    simpleRaw = simpleValue;
    applySimpleUi(readSimpleUi());
  }
  if (perfValue !== perfRaw) {
    perfRaw = perfValue;
    perfPrefs = readPerfPrefs();
  }
  applyAnimations(perfPrefs.animations === false);
}

function render() {
  if (!config || busy()) return;
  const html = overlayBody(buffViewState(state), config, resolveZone(), language);
  if (html === lastHtml) return;
  lastHtml = html;
  root.innerHTML = html;
  tickBuffs();
  postHeight();
}

async function toggleCollapsed() {
  if (!config || !config.enabled) return;
  try {
    const next = await fetch('/api/overlay/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ collapsed: !config.collapsed, windowId })
    }).then(res => res.json());
    if (next && typeof next === 'object') { config = next; render(); }
  } catch { }
}

async function setMove(active) {
  try {
    const next = await fetch('/api/overlay/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: active === true, windowId })
    }).then(res => res.json());
    applyMove(next && next.active === true);
  } catch { }
}

function applyMove(next) {
  const active = next === true;
  if (active === moveMode) return;
  if (!active && busy()) finishInteraction();
  moveMode = active;
  document.body.classList.toggle('movable', moveMode);
  if (moveBar) moveBar.hidden = !moveMode;
  postHeight();
}

let stateBusy = false;
async function pollSnapshot() {
  if (stateBusy || document.hidden) return;
  stateBusy = true;
  try {
    const snapshot = await fetch('/api/overlay/snapshot?window=' + encodeURIComponent(windowId)).then(res => res.json());
    const nextConfig = snapshot?.config;
    if (nextConfig) {
      let nextLanguage = language;
      try { nextLanguage = normalizeLanguage(localStorage.getItem('avalon-language')); } catch { }
      language = nextLanguage;
      if (language !== lastMoveLanguage) {
        lastMoveLanguage = language;
        refreshMoveLabels();
      }
      config = nextConfig;
      const capture = snapshot.capture && typeof snapshot.capture === 'object' ? snapshot.capture : {};
      const buffs = Array.isArray(capture.buffs) ? capture.buffs : Array.isArray(snapshot.live?.buffs) ? snapshot.live.buffs : [];
      state = { status: capture.status, stats: capture.stats, buffs };
      detectedZone = typeof snapshot.live?.zone === 'string' ? snapshot.live.zone : '';
      detectedKind = snapshot.live?.kind === 'ordinary' ? 'ordinary' : 'avalon';
      syncUiPrefs();
      if (config && !resizing && performance.now() - lastScaleMsg > 1500) setUiScale(config.scaleY);
      applyMove(snapshot.move?.active === true);
      render();
    }
  } catch { }
  stateBusy = false;
}

document.addEventListener('pointerdown', event => {
  if (!moveMode || event.button !== 0 || busy()) return;
  const target = event.target && event.target.closest ? event.target : null;
  if (!target) return;
  if (target.closest('#ov-resize')) {
    resizing = true;
    pointerMode = 'resize';
  } else if (target.closest('#ov-move, [data-ov-toggle], [data-ov-move]')) {
    return;
  } else {
    dragging = true;
    pointerMode = 'move';
  }
  dragId = event.pointerId;
  lastX = event.screenX;
  lastY = event.screenY;
  accX = 0;
  accY = 0;
  event.preventDefault();
  try { document.documentElement.setPointerCapture(event.pointerId); } catch { }
  document.body.classList.add(pointerMode === 'resize' ? 'resizing' : 'dragging');
});

document.addEventListener('pointermove', event => {
  if (!dragId || event.pointerId !== dragId) return;
  accX += event.screenX - lastX;
  accY += event.screenY - lastY;
  lastX = event.screenX;
  lastY = event.screenY;
  const dx = Math.trunc(accX), dy = Math.trunc(accY);
  if (!dx && !dy) return;
  accX -= dx;
  accY -= dy;
  post((pointerMode === 'resize' ? 'r:' : 'd:') + dx + ':' + dy);
}, { passive: true });

function finishInteraction() {
  if (!pointerMode) return;
  const mode = pointerMode;
  dragging = false;
  resizing = false;
  pointerMode = '';
  dragId = null;
  document.body.classList.remove('dragging', 'resizing');
  post(mode === 'resize' ? 'r:end' : 'd:end');
  postHeight();
}

function endPointer(event) {
  if (!dragId || event.pointerId !== dragId) return;
  finishInteraction();
}
document.addEventListener('pointerup', endPointer);
document.addEventListener('pointercancel', endPointer);

document.addEventListener('click', event => {
  const target = event.target && event.target.closest ? event.target : null;
  if (!target || busy()) return;
  if (target.closest('[data-ov-move]')) { void setMove(!moveMode); return; }
  if (target.closest('[data-ov-toggle]')) void toggleCollapsed();
});

if (moveDone) moveDone.addEventListener('click', () => {
  moveDone.blur();
  void setMove(false);
});

if (root) root.addEventListener('error', event => {
  const img = event.target;
  if (img && img.tagName === 'IMG' && img.closest && img.closest('.ov-buff-icon')) img.remove();
}, true);

if (hosted) window.chrome.webview.addEventListener('message', event => {
  const data = event.data;
  if (typeof data !== 'string') return;
  if (!data.startsWith('s:')) return;
  const parts = data.split(':');
  const sy = Number(parts[2]);
  if (!Number.isFinite(sy)) return;
  lastScaleMsg = performance.now();
  setUiScale(sy);
});
const pollTimer = createAdaptiveTimer(() => pollSnapshot(), () => perfDelay(perfPrefs, 'overlay'));
const buffTimer = createAdaptiveTimer(() => tickBuffs(), () => perfDelay(perfPrefs, 'buffs'));
const timers = [pollTimer, buffTimer];
const startTimers = () => { for (const timer of timers) timer.start(); };
const stopTimers = () => { for (const timer of timers) timer.stop(); };
const rescheduleTimers = () => { for (const timer of timers) timer.reschedule(); };
fetch('/data/zones.json').then(res => res.json()).then(data => {
  zones = data && typeof data === 'object' ? data : {};
  zoneKeys = buildZoneKeyIndex(zones);
  render();
}).catch(() => { });
fetch('/data/world-zones.json').then(res => res.json()).then(data => {
  const list = Array.isArray(data?.zones) ? data.zones : [];
  worldZones = Object.fromEntries(list.filter(zone => zone && typeof zone.name === 'string').map(zone => [zone.name, zone]));
  worldZoneKeys = buildZoneKeyIndex(worldZones);
  render();
}).catch(() => { });
refreshMoveLabels();
lastMoveLanguage = language;
syncUiPrefs();
window.addEventListener('storage', event => {
  if (event.key !== 'avalon-simplified-ui' && event.key !== PERF_PREFS_KEY && event.key !== THEME_KEY) return;
  syncUiPrefs();
  if (event.key === PERF_PREFS_KEY) rescheduleTimers();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopTimers(); return; }
  syncUiPrefs();
  void pollSnapshot();
  startTimers();
});
if (window.ResizeObserver) new ResizeObserver(() => postHeight()).observe(stage || root);
void pollSnapshot();
if (!document.hidden) startTimers();
